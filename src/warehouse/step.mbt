///|
/// The only reward shaping uses the agent's own Manhattan distance to its
/// current target. Points are accumulated in hundredths before conversion.
fn apply_action(
  robot : Driver,
  direction : Move,
  result : Outcome,
  s : Scenario,
  totals : Counters,
) -> Double {
  let before = robot.position
  robot.last = result
  let mut points = 0
  match result {
    Moved => {
      robot.position = before.advance(direction)
      totals.moves += 1
    }
    WallHit | GateHit => totals.impacts += 1
    Blocked | Vertex | Swap => totals.conflicts += 1
    Waited => ()
  }
  if result.rejected() {
    points -= 50
  }
  if robot.target(s.jobs) is Some(goal) {
    points += 10 * (before.distance(goal) - robot.position.distance(goal)) - 5
    if result == Moved {
      if robot.stall >= s.settings.deadlock {
        totals.recoveries += 1
      }
      robot.stall = 0
      robot.traveled += 1
    } else {
      totals.waits += 1
      if result == Waited {
        totals.voluntary += 1
      }
      robot.stall += 1
      if robot.stall == s.settings.deadlock {
        totals.deadlocks += 1
      }
    }
    if robot.position == goal {
      match robot.duty {
        Collect(i) => {
          robot.duty = Carry(i)
          points += 200
        }
        Carry(_) => {
          robot.cursor += 1
          robot.duty = Idle
          totals.completed += 1
          totals.shortest += robot.shortest
          totals.traveled += robot.traveled
          points += 1000
        }
        Idle => ()
      }
    }
  } else if result == Moved {
    points -= 1
  }
  points.to_double() / 100.0
}

///|
/// Clear only the consumed inbox. Each sender can contribute at most one
/// message per receiver per tick, independent of when observations are read.
fn radio(state : State, cfg : Settings, actions : Array[Action]) -> Unit {
  let slots = state.mail.length()
  for messages in state.mail[state.tick % slots] {
    messages.clear()
  }
  if cfg.radio == 0 || cfg.dropout == 100 {
    return
  }
  let delivery = state.mail[(state.tick + 1 + cfg.delay) % slots]
  for sender, action in actions {
    guard action.intent is Some(intent) else { continue }
    let from = state.drivers[sender]
    let position = from.position
    let target = position.advance(
      if from.last.rejected() {
        action.direction
      } else {
        intent
      },
    )
    for id, receiver in state.drivers {
      if sender == id || position.distance(receiver.position) > cfg.radio {
        continue
      }
      if cfg.dropout > 0 &&
        @swarm.sample(state.seed, state.tick, sender, id, 12) % 100 <
        cfg.dropout {
        continue
      }
      delivery[id].push({ sender, sent: state.tick, position, target, })
    }
  }
}

///|
pub fn World::step(
  self : World,
  actions : Array[Action],
) -> @swarm.Transition[Observation] raise @swarm.SimError {
  let state = self.state
  let s = self.scenario
  guard state.end == Running else { raise @swarm.Closed }
  guard actions.length() == state.drivers.length() else {
    raise @swarm.WrongSize(
      expected=state.drivers.length(),
      actual=actions.length(),
    )
  }
  let outcomes = resolve(
    s.rows,
    state.drivers.map(r => r.position),
    actions.map(a => a.direction),
    state.closed,
    state.drivers.map(r => r.stall >= s.settings.deadlock),
    state.tick,
  )
  let rewards = state.drivers.mapi((i, r) => {
    apply_action(r, actions[i].direction, outcomes[i], s, state.totals)
  })
  if state.drivers.any(r => r.stall >= s.settings.deadlock) {
    state.totals.deadlock_ticks += 1
  }
  radio(state, s.settings, actions)
  state.tick += 1
  state.closed = closed_at(s, state.tick)
  for r in state.drivers {
    r.release(s, state.tick)
  }
  state.end = if state.totals.completed == s.jobs.length() {
    Completed
  } else if state.tick >= s.settings.horizon {
    Truncated
  } else {
    Running
  }
  { observations: self.observations(), rewards, end: state.end, }
}

///|
fn World::observe(
  self : World,
  id : Int32,
  positions : Array[Pos],
) -> Observation {
  let s = self.scenario
  let state = self.state
  let r = state.drivers[id]
  {
    id,
    tick: state.tick,
    width: s.rows[0].length(),
    height: s.rows.length(),
    position: r.position,
    target: r.target(s.jobs),
    carrying: r.duty is Carry(_),
    last: r.last,
    stall: r.stall,
    recovery: r.stall >= s.settings.deadlock,
    radius: s.settings.radius,
    tiles: sense(s, state.seed, state.tick, id, positions, state.closed),
    messages: state.mail[state.tick % state.mail.length()][id].copy(),
  }
}

///|
pub fn World::observation(
  self : World,
  id : Int32,
) -> Observation raise @swarm.SimError {
  guard id >= 0 && id < self.state.drivers.length() else {
    raise @swarm.Invalid("agent index out of range")
  }
  self.observe(id, self.state.drivers.map(r => r.position))
}

///|
pub fn World::observations(self : World) -> Array[Observation] {
  let positions = self.state.drivers.map(r => r.position)
  Array::makei(positions.length(), i => self.observe(i, positions))
}

///|
pub fn World::reset(self : World, seed : Int32) -> Array[Observation] {
  self.state = initial(self.scenario, seed)
  self.observations()
}

///|
pub fn World::environment(
  self : World,
) -> @swarm.Environment[Observation, Action] {
  { reset: seed => self.reset(seed), step: actions => self.step(actions), }
}
