///|
/// Decode untrusted text exactly once. Duplicate keys must never let two
/// parsers choose different seeds or experimental conditions.
pub fn parse(text : String) -> Json raise @swarm.SimError {
  @json.parse(text[:], reject_duplicate_keys=true) catch {
    e => raise @swarm.Invalid("Invalid JSON: \{e}")
  }
}

///|
fn[T : @json.FromJson + @json.ToJson] decode(
  value : Json,
  label : String,
) -> T raise @swarm.SimError {
  let parsed : T = @json.from_json(value) catch {
    e => raise @swarm.Invalid("\{label}: \{e}")
  }
  guard @json.to_json(parsed) == value else {
    raise @swarm.Invalid("\{label}: unknown fields or noncanonical value")
  }
  parsed
}

///|
fn allowed(
  fields : Map[String, Json],
  keys : Array[String],
) -> Unit raise @swarm.SimError {
  for key in fields.keys() {
    guard key == "op" || keys.contains(key) else {
      raise @swarm.Invalid("unexpected option '\{key}'")
    }
  }
}

///|
fn get_recipe(
  fields : Map[String, Json],
) -> @scenarios.Recipe raise @swarm.SimError {
  match fields.get("config") {
    None => @scenarios.standard()
    Some(v) => decode(v, "config")
  }
}

///|
fn materialize(
  fields : Map[String, Json],
  seed : Int32,
) -> @wh.Scenario raise @swarm.SimError {
  guard seed >= 0 else {
    raise @swarm.Invalid("evaluation seed must be non-negative")
  }
  if fields.get("config") is Some(Object(obj)) && obj.contains("rows") {
    let scenario : @wh.Scenario = decode(Json::object(obj), "scenario")
    scenario.validate()
    scenario
  } else {
    get_recipe(fields).build(seed)
  }
}

///|
fn pick(
  name : String,
  fields : Map[String, Json],
) -> @exp.Policy raise @swarm.SimError {
  match name {
    "independent" => @exp.independent()
    "coordinated" => @exp.coordinated()
    "q" => {
      guard fields.get("model") is Some(input) else {
        raise @swarm.Invalid("q requires a saved model from train")
      }
      let model = match input {
        Object(obj) => obj.get_or_default("model", input)
        _ => input
      }
      @exp.trained(decode(model, "model"))
    }
    _ => raise @swarm.Invalid("unknown algorithm '\{name}'")
  }
}

///|
/// Dispatch a typed command shared by the native executable and JS module.
pub fn execute(request : Json) -> Json raise @swarm.SimError {
  guard request is Object(fields) && fields.get("op") is Some(String(op)) else {
    raise @swarm.Invalid("request must have an op")
  }
  match op {
    "defaults" => {
      allowed(fields, [])
      @json.to_json(@scenarios.standard())
    }
    "generate" => {
      allowed(fields, ["config", "seed"])
      let seed : Int32 = decode(fields.get_or_default("seed", 42), "seed")
      @json.to_json(materialize(fields, seed))
    }
    "run" => {
      allowed(fields, ["config", "seed", "algorithm", "model"])
      let seed : Int32 = decode(fields.get_or_default("seed", 42), "seed")
      let name : String = decode(
        fields.get_or_default("algorithm", "coordinated"),
        "algorithm",
      )
      guard name == "q" || !fields.contains("model") else {
        raise @swarm.Invalid("model requires algorithm q")
      }
      let scenario = materialize(fields, seed)
      let policy = pick(name, fields)
      @json.to_json(@exp.record(scenario, policy, seed~))
    }
    "batch" => {
      allowed(fields, ["config", "seeds", "algorithms", "model", "format"])
      let seeds : Array[Int32] = decode(
        fields.get_or_default("seeds", [1, 2, 3, 4, 5]),
        "seeds",
      )
      let names : Array[String] = decode(
        fields.get_or_default("algorithms", ["independent", "coordinated"]),
        "algorithms",
      )
      let format : String = decode(
        fields.get_or_default("format", "json"),
        "format",
      )
      guard ["json", "csv", "both"].contains(format) else {
        raise @swarm.Invalid("unknown format")
      }
      guard seeds.length() <= 512 && names.length() <= 3 else {
        raise @swarm.Invalid("maximum batch is 512 seeds and 3 policies")
      }
      guard names.contains("q") || !fields.contains("model") else {
        raise @swarm.Invalid("model requires q in algorithms")
      }
      let policies = names.map(name => pick(name, fields))
      let cases : Array[@exp.Case] = seeds.map(seed => {
        seed,
        scenario: materialize(fields, seed),
      })
      let report = @exp.paired(cases, policies)
      match format {
        "csv" => Json::string(report.csv())
        "both" =>
          { "report": @json.to_json(report), "csv": Json::string(report.csv()) }
        _ => @json.to_json(report)
      }
    }
    "train" => {
      allowed(fields, ["config", "episodes"])
      let episodes : Int32 = decode(
        fields.get_or_default("episodes", 80),
        "episodes",
      )
      @json.to_json(@learn.train(get_recipe(fields), episodes~))
    }
    "verify" | "audit" => {
      allowed(fields, ["trace"])
      guard fields.get("trace") is Some(input) else {
        raise @swarm.Invalid("missing trace")
      }
      let trace : @exp.Trace = decode(input, "trace")
      @json.to_json(if op == "audit" { trace.audit() } else { trace.verify() })
    }
    _ => raise @swarm.Invalid("unknown operation '\{op}'")
  }
}

///|
/// JSON envelope for browser workers. Errors cross the FFI as data.
pub fn dispatch(text : String) -> String {
  let response : Json = try {
    let value = execute(parse(text))
    { "ok": true, "value": value }
  } catch {
    e => { "ok": false, "error": Json::string(e.message()) }
  }
  response.stringify()
}
