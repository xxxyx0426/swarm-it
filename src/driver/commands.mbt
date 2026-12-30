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
fn decode_net(input : Json, label : String) -> @learn.Net raise @swarm.SimError {
  let net = match input {
    Object(obj) => obj.get_or_default("net", input)
    _ => input
  }
  decode(net, label)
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
    "mlp" => {
      let (input, label) = match (fields.get("net"), fields.get("model")) {
        (Some(v), _) => (v, "net")
        (None, Some(v)) => (v, "model")
        (None, None) =>
          raise @swarm.Invalid("mlp requires a saved net from train")
      }
      @exp.neural(decode_net(input, label))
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
      allowed(fields, ["config", "seed", "algorithm", "model", "net"])
      let seed : Int32 = decode(fields.get_or_default("seed", 42), "seed")
      let name : String = decode(
        fields.get_or_default("algorithm", "coordinated"),
        "algorithm",
      )
      guard name == "mlp" || !fields.contains("net") else {
        raise @swarm.Invalid("net requires algorithm mlp")
      }
      guard name == "q" || name == "mlp" || !fields.contains("model") else {
        raise @swarm.Invalid("model requires algorithm q or mlp")
      }
      guard !(fields.contains("net") && fields.contains("model")) else {
        raise @swarm.Invalid("pass either net or model to run, not both")
      }
      let scenario = materialize(fields, seed)
      let policy = pick(name, fields)
      @json.to_json(@exp.record(scenario, policy, seed~))
    }
    "stress-defaults" => {
      allowed(fields, [])
      @json.to_json(@exp.default_stress())
    }
    "replay" => {
      allowed(fields, ["report", "level", "seed", "algorithm"])
      guard fields.get("report") is Some(raw) &&
        fields.get("level") is Some(dose) &&
        fields.get("seed") is Some(key) &&
        fields.get("algorithm") is Some(name) else {
        raise @swarm.Invalid(
          "replay requires report, level, seed and algorithm",
        )
      }
      let report : @exp.StressReport = decode(raw, "report")
      @json.to_json(
        report.replay(
          decode(dose, "level"),
          decode(key, "seed"),
          decode(name, "algorithm"),
        ),
      )
    }
    "batch" | "stress" => {
      let options = ["config", "seeds", "algorithms", "model", "net", "format"]
      if op == "stress" {
        options.push("plan")
        options.push("axes")
        options.push("levels")
      }
      allowed(fields, options)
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
      guard seeds.length() <= 512 && names.length() <= 4 else {
        raise @swarm.Invalid("maximum batch is 512 seeds and 4 policies")
      }
      guard names.contains("mlp") || !fields.contains("net") else {
        raise @swarm.Invalid("net requires mlp in algorithms")
      }
      guard names.contains("q") ||
        (names.contains("mlp") && !fields.contains("net")) ||
        !fields.contains("model") else {
        raise @swarm.Invalid("model requires q or mlp in algorithms")
      }
      guard !(names.contains("q") &&
        names.contains("mlp") &&
        !fields.contains("net")) else {
        raise @swarm.Invalid("mlp requires net when q uses model")
      }
      let policies = names.map(name => pick(name, fields))
      let cases : Array[@exp.Case] = seeds.map(seed => {
        seed,
        scenario: materialize(fields, seed),
      })
      if op == "stress" {
        let base : @exp.StressPlan = match fields.get("plan") {
          None => @exp.default_stress()
          Some(p) => decode(p, "plan")
        }
        let axes = match fields.get("axes") {
          None => base.axes
          Some(a) => decode(a, "axes")
        }
        let levels = match fields.get("levels") {
          None => base.levels
          Some(l) => decode(l, "levels")
        }
        let report = @exp.stress(cases, policies, plan={ ..base, axes, levels, })
        return match format {
          "csv" => Json::string(report.csv())
          "both" =>
            {
              "report": @json.to_json(report),
              "csv": Json::string(report.csv()),
            }
          _ => @json.to_json(report)
        }
      }
      let report = @exp.paired(cases, policies)
      match format {
        "csv" => Json::string(report.csv())
        "both" =>
          { "report": @json.to_json(report), "csv": Json::string(report.csv()) }
        _ => @json.to_json(report)
      }
    }
    "train" => {
      allowed(fields, ["config", "episodes", "algorithm"])
      let episodes : Int32 = decode(
        fields.get_or_default("episodes", 80),
        "episodes",
      )
      let algorithm : String = decode(
        fields.get_or_default("algorithm", "q"),
        "algorithm",
      )
      let recipe = get_recipe(fields)
      match algorithm {
        "q" => @json.to_json(@learn.train(recipe, episodes~))
        "mlp" => @json.to_json(@learn.train_mlp(recipe, episodes~))
        _ => raise @swarm.Invalid("train requires algorithm q or mlp")
      }
    }
    "think" => {
      allowed(fields, ["trace", "tick", "agent", "net", "model"])
      guard fields.get("trace") is Some(input) else {
        raise @swarm.Invalid("missing trace")
      }
      guard !(fields.contains("net") && fields.contains("model")) else {
        raise @swarm.Invalid("pass either net or model to think, not both")
      }
      let trace : @exp.Trace = decode(input, "trace")
      let tick : Int32 = decode(fields.get_or_default("tick", 0), "tick")
      let agent : Int32 = decode(fields.get_or_default("agent", 0), "agent")
      let net : @learn.Net? = match (fields.get("net"), fields.get("model")) {
        (Some(v), None) => Some(decode_net(v, "net"))
        (None, Some(v)) => Some(decode_net(v, "model"))
        _ => None
      }
      @json.to_json(trace.think(tick, agent, net?))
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
