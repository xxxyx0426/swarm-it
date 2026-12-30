///|
let usage =
  #|Swarm it! 0.2.0    Local multi-agent experiments
  #|
  #|swarm defaults                                      print a recipe
  #|swarm generate [--seed 42]                          materialize a scenario
  #|swarm run [--algorithm coordinated] [--seed 42]     emit a complete trace
  #|swarm batch [--seeds 1,2,3] [--format json|csv]     compare on paired seeds
  #|swarm stress-defaults                               print a fault sweep plan
  #|swarm stress [--axes noise,loss] [--levels 0,50,100] sweep paired conditions
  #|swarm replay --report FILE --level 100 --seed 3 --algorithm coordinated
  #|swarm train [--algorithm q|mlp] [--episodes 80]     fit a Q table or MLP net
  #|swarm think --trace FILE [--tick 0] [--agent 0] [--net FILE]  inspect neural pass
  #|swarm verify --trace FILE                           recompute a trace
  #|swarm audit --trace FILE                            also recompute policy decisions
  #|
  #|--config FILE        recipe or explicit scenario (train takes a recipe)
  #|--plan FILE          stress plan JSON, optional --axes / --levels take precedence
  #|--algorithms LIST    batch or stress policies, e.g. independent,coordinated,q,mlp
  #|--model FILE         saved training output for q (or mlp)
  #|--net FILE           saved neural weights from train --algorithm mlp
  #|--out FILE           create a new file instead of printing to stdout
  #|--help               show this text
  #|
  #|Evaluation seeds are unique non-negative integers. Training uses negative seeds.

///|
async fn read_input(path : String) -> Json {
  guard @fs.file_size(path) <= 134217728L else {
    raise @protocol.Invalid("file exceeds 128 MiB")
  }
  @driver.parse(@fs.read_text(path))
}

///|
async fn command(args : Array[String]) -> Unit {
  if args.length() < 2 || args[1] == "help" || args.contains("--help") {
    println(usage)
    return
  }
  let request : Map[String, Json] = { "op": Json::string(args[1]) }
  let mut output : String? = None
  let mut index = 2
  while index < args.length() {
    let flag = args[index]
    guard flag.has_prefix("--") && index + 1 < args.length() else {
      raise @protocol.Invalid("expected --option VALUE near '\{flag}'")
    }
    let name = flag[2:].to_owned()
    let value = args[index + 1]
    index += 2
    guard !request.contains(name) && !(name == "out" && output is Some(_)) else {
      raise @protocol.Invalid("duplicate \{flag}")
    }
    match name {
      "out" => output = Some(value)
      "config" | "model" | "net" | "trace" | "plan" | "report" =>
        request[name] = read_input(value)
      "algorithm" | "format" => request[name] = Json::string(value)
      "seed" | "level" | "episodes" | "tick" | "agent" =>
        request[name] = @driver.parse(value)
      "seeds" | "levels" => request[name] = @driver.parse("[\{value}]")
      "algorithms" | "axes" =>
        request[name] = Json::array(
          value.split(",").map(s => Json::string(s.to_owned())).collect(),
        )
      _ => raise @protocol.Invalid("unknown flag \{flag}")
    }
  }
  let result = @driver.execute(Json::object(request))
  let text = match result {
    String(csv) => csv
    json => json.stringify() + "\n"
  }
  match output {
    None => @stdio.stdout.text.write(text)
    Some(path) => @fs.write_text(path, text, create_mode=CreateNew)
  }
}

///|
async fn main {
  command(@env.args()) catch {
    e => {
      let message = match e {
        @protocol.Invalid(msg) => msg
        _ => "\{e}"
      }
      @stdio.stderr.text.write("swarm: \{message}\n")
      @env.exit(2)
    }
  }
}
