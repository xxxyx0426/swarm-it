///|
/// Row-major tile codes and the exact messages visible before the next action.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct View {
  tiles : String
  messages : Array[@wh.Message]
}

///|
/// At tick 0 actions and rewards are empty. Later records describe the
/// transition that produced this frame and the views now available.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Record {
  frame : @wh.Frame
  views : Array[View]
  actions : Array[@wh.Action]
  rewards : Array[Double]
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Trace {
  schema : String
  algorithm : String
  seed : Int32
  streams : Array[Int32]
  model : @learn.Model?
  scenario : @wh.Scenario
  records : Array[Record]
  returns : Array[Double]
}

///|
const TRACE_SCHEMA = "swarm-it/trace-v1"

///|
fn streams(seed : Int32, count : Int32) -> Array[Int32] {
  Array::makei(count, id => @swarm.policy_seed(seed, id))
}

///|
/// Bound the retained replay, including fan-out from dense radios. The
/// streaming metric path keeps no history and is not subject to this limit.
fn reserve(
  observations : Array[@wh.Observation],
  available : Int32,
) -> Int32 raise @swarm.SimError {
  let mut remaining = available - 1024
  for o in observations {
    remaining -= 512 + o.tiles.length() + 128 * o.messages.length()
  }
  guard remaining >= 0 else {
    raise @swarm.Invalid(
      "trace budget exceeded (32 MiB estimate). Reduce horizon or radio range, or use batch",
    )
  }
  remaining
}

///|
fn views(observations : Array[@wh.Observation]) -> Array[View] {
  observations.map(o => {
    let cells = o.tiles.map(tile => {
      match tile {
        Unknown => '?'
        Floor => '.'
        Wall => '#'
        Gate => '!'
        Peer => 'o'
        SelfCell => '@'
      }
    })
    { tiles: String::from_array(cells), messages: o.messages.copy(), }
  })
}

///|
fn execute(
  world : @wh.World,
  policy : Policy,
  seed : Int32,
  horizon : Int32,
  records? : Array[Record],
) -> @swarm.Summary raise @swarm.SimError {
  let mut budget = 32 * 1024 * 1024
  guard seed >= 0 else {
    raise @swarm.Invalid("evaluation seed must be non-negative")
  }
  let env : @swarm.Environment[@wh.Observation, @wh.Action] = {
    reset: value => {
      let inputs = world.reset(value)
      if records is Some(history) {
        budget = reserve(inputs, budget)
        history.push({
          frame: world.frame(),
          views: views(inputs),
          actions: [],
          rewards: [],
        })
      }
      inputs
    },
    step: actions => {
      let transition = world.step(actions)
      if records is Some(history) {
        budget = reserve(transition.observations, budget)
        history.push({
          frame: world.frame(),
          views: views(transition.observations),
          actions,
          rewards: transition.rewards,
        })
      }
      transition
    },
  }
  @swarm.run(env, policy.make, seed~, limit=horizon)
}

///|
/// Record a complete episode. Verification consumes only the actions and
/// the initial scenario, so custom policies need not be installed for replay.
pub fn record(
  scenario : @wh.Scenario,
  policy : Policy,
  seed~ : Int32,
) -> Trace raise @swarm.SimError {
  let frozen = scenario.copy()
  let world = @wh.World::new(frozen, seed~)
  let records = []
  let result = execute(world, policy, seed, frozen.settings.horizon, records~)
  {
    schema: TRACE_SCHEMA,
    algorithm: policy.name,
    seed,
    streams: streams(seed, frozen.starts.length()),
    model: policy.model.map(saved),
    scenario: frozen,
    records,
    returns: result.returns,
  }
}

///|
fn compare_tick(
  row : Record,
  world : @wh.World,
  observations : Array[@wh.Observation],
  rewards : Array[Double],
) -> Unit raise @swarm.SimError {
  let frame = world.frame()
  let t = frame.tick
  let field = if row.frame.tick != t {
    "tick"
  } else if row.rewards != rewards {
    "rewards"
  } else if row.frame.robots != frame.robots {
    "robots"
  } else if row.frame.closed != frame.closed {
    "closures"
  } else if row.frame.metrics != frame.metrics {
    "metrics"
  } else if row.frame.end != frame.end {
    "termination"
  } else if row.views != views(observations) {
    "observations"
  } else {
    return
  }
  raise @swarm.Invalid("replay diverged at tick \{t} in \{field}")
}

///|
/// Replay submitted actions. Supply a policy to also recompute its decisions.
pub fn Trace::verify(
  self : Trace,
  policy? : Policy,
) -> @wh.Metrics raise @swarm.SimError {
  guard self.schema == TRACE_SCHEMA && self.seed >= 0 else {
    raise @swarm.Invalid("unsupported trace version or evaluation seed")
  }
  check_name(self.algorithm)
  let world = @wh.World::new(self.scenario, seed=self.seed)
  let count = self.scenario.starts.length()
  guard self.streams == streams(self.seed, count) else {
    raise @swarm.Invalid("inconsistent policy seeds")
  }
  let controllers = match policy {
    None => None
    Some(p) => {
      guard p.name == self.algorithm && p.model == self.model else {
        raise @swarm.Invalid("policy metadata mismatch")
      }
      Some(Array::makei(count, id => (p.make)(id, self.streams[id])))
    }
  }
  guard self.records.length() > 1 && self.records[0].actions.is_empty() else {
    raise @swarm.Invalid("missing initial frame or nonempty initial actions")
  }
  let mut inputs = world.observations()
  compare_tick(self.records[0], world, inputs, [])
  let returns = Array::make(count, 0.0)
  for i in 1..<self.records.length() {
    let row = self.records[i]
    guard world.termination() == Running && row.actions.length() == count else {
      raise @swarm.Invalid("unexpected actions at tick \{i}")
    }
    if controllers is Some(agents) {
      for id in 0..<count {
        guard agents[id](inputs[id]) == row.actions[id] else {
          raise @swarm.Invalid("policy diverged at tick \{i} for agent \{id}")
        }
      }
    }
    let transition = world.step(row.actions)
    compare_tick(row, world, transition.observations, transition.rewards)
    inputs = transition.observations
    for id in 0..<count {
      returns[id] += transition.rewards[id]
    }
  }
  guard world.termination() != Running else {
    raise @swarm.Invalid("incomplete trace")
  }
  guard self.returns == returns else {
    raise @swarm.Invalid("incorrect episode returns")
  }
  world.metrics()
}

///|
/// Check decisions of a built-in policy as well as the replay. This proves
/// consistency under the supplied inputs and does not authenticate the author.
pub fn Trace::audit(self : Trace) -> @wh.Metrics raise @swarm.SimError {
  let policy = match self.algorithm {
    "independent" => independent()
    "coordinated" => coordinated()
    "q" => {
      guard self.model is Some(model) else {
        raise @swarm.Invalid("missing frozen Q table")
      }
      trained(model)
    }
    _ =>
      raise @swarm.Invalid(
        "custom policy requires verify with a supplied policy",
      )
  }
  self.verify(policy~)
}
