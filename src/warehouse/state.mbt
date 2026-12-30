///|
priv enum Duty {
  Idle
  Collect(Int32)
  Carry(Int32)
}

///|
priv struct Driver {
  mut position : Pos
  queue : Array[Int32]
  mut cursor : Int32
  mut duty : Duty
  mut stall : Int32
  mut last : Outcome
  mut shortest : Int32
  mut traveled : Int32
}

///|
fn Driver::target(self : Driver, jobs : Array[Job]) -> Pos? {
  match self.duty {
    Idle => None
    Collect(i) => Some(jobs[i].pickup)
    Carry(i) => Some(jobs[i].dropoff)
  }
}

///|
fn Driver::snapshot(self : Driver, jobs : Array[Job]) -> Robot {
  {
    position: self.position,
    job: match self.duty {
      Idle => None
      Collect(i) | Carry(i) => Some(i)
    },
    target: self.target(jobs),
    carrying: self.duty is Carry(_),
    last: self.last,
    stall: self.stall,
    deliveries: self.cursor,
  }
}

///|
/// This distance is used only by the evaluator. Neither sensors nor rewards
/// expose the length of an unobserved path.
fn shortest_path(rows : Array[String], start : Pos, goal : Pos) -> Int32 {
  if start == goal {
    return 0
  }
  let w = rows[0].length()
  let distances = Array::make(w * rows.length(), -1)
  distances[start.y * w + start.x] = 0
  let queue = [start]
  for i = 0; i < queue.length(); i = i + 1 {
    let p = queue[i]
    let next = distances[p.y * w + p.x] + 1
    for d in [North, East, South, West] {
      let q = p.advance(d)
      if q == goal {
        return next
      }
      let key = q.y * w + q.x
      if floor_cell(rows, q) && distances[key] == -1 {
        distances[key] = next
        queue.push(q)
      }
    }
  }
  abort("validated endpoints must belong to the same component")
}

///|
fn Driver::release(self : Driver, s : Scenario, tick : Int32) -> Unit {
  guard self.duty is Idle && self.cursor < self.queue.length() else { return }
  let i = self.queue[self.cursor]
  let j = s.jobs[i]
  guard j.release <= tick else { return }
  self.duty = if self.position == j.pickup { Carry(i) } else { Collect(i) }
  self.shortest = shortest_path(s.rows, self.position, j.pickup) +
    shortest_path(s.rows, j.pickup, j.dropoff)
  self.traveled = 0
}

///|
priv struct Counters {
  mut completed : Int32
  mut waits : Int32
  mut voluntary : Int32
  mut conflicts : Int32
  mut impacts : Int32
  mut deadlocks : Int32
  mut deadlock_ticks : Int32
  mut recoveries : Int32
  mut moves : Int32
  mut shortest : Int32
  mut traveled : Int32
}

///|
priv struct State {
  seed : Int32
  mut tick : Int32
  mut end : @swarm.End
  drivers : Array[Driver]
  totals : Counters
  mail : Array[Array[Array[Message]]]
  mut closed : Array[Pos]
}

///|
fn closed_at(s : Scenario, tick : Int32) -> Array[Pos] {
  let closed = []
  for c in s.closures {
    if c.start <= tick && tick < c.until && !closed.contains(c.cell) {
      closed.push(c.cell)
    }
  }
  closed
}

///|
fn initial(s : Scenario, seed : Int32) -> State {
  let drivers : Array[Driver] = s.starts.map(position => {
    position,
    queue: [],
    cursor: 0,
    duty: Idle,
    stall: 0,
    last: Waited,
    shortest: 0,
    traveled: 0,
  })
  for i, j in s.jobs {
    drivers[j.agent].queue.push(i)
  }
  for driver in drivers {
    driver.release(s, 0)
  }
  {
    seed,
    tick: 0,
    end: Running,
    drivers,
    totals: {
      completed: 0,
      waits: 0,
      voluntary: 0,
      conflicts: 0,
      impacts: 0,
      deadlocks: 0,
      deadlock_ticks: 0,
      recoveries: 0,
      moves: 0,
      shortest: 0,
      traveled: 0,
    },
    mail: Array::makei(s.settings.delay + 2, _ => {
      Array::makei(drivers.length(), _ => [])
    }),
    closed: closed_at(s, 0),
  }
}

///|
/// World owns a private validated copy of the scenario and all episode state.
struct World {
  scenario : Scenario
  mut state : State
}

///|
pub fn World::new(
  scenario : Scenario,
  seed~ : Int32 = 0,
) -> World raise @swarm.SimError {
  let scenario = scenario.copy()
  scenario.validate()
  { scenario, state: initial(scenario, seed), }
}

///|
fn fraction(a : Int32, b : Int32) -> Double {
  if b == 0 {
    0.0
  } else {
    a.to_double() / b.to_double()
  }
}

///|
pub fn World::metrics(self : World) -> Metrics {
  let t = self.state.totals
  let tasks = self.scenario.jobs.length()
  let steps = self.state.tick
  {
    steps,
    tasks,
    completed: t.completed,
    completion: fraction(t.completed, tasks),
    throughput: fraction(t.completed * 100, steps),
    mean_wait: fraction(t.waits, self.state.drivers.length()),
    waits: t.waits,
    voluntary: t.voluntary,
    attempts: t.impacts + t.conflicts,
    conflicts: t.conflicts,
    impacts: t.impacts,
    deadlocks: t.deadlocks,
    deadlock_ticks: t.deadlock_ticks,
    deadlock_rate: if t.deadlocks > 0 {
      1.0
    } else {
      0.0
    },
    recoveries: t.recoveries,
    moves: t.moves,
    shortest: t.shortest,
    traveled: t.traveled,
    efficiency: fraction(t.shortest, t.traveled),
  }
}

///|
pub fn World::frame(self : World) -> Frame {
  let state = self.state
  {
    tick: state.tick,
    robots: state.drivers.map(d => d.snapshot(self.scenario.jobs)),
    closed: state.closed.copy(),
    metrics: self.metrics(),
    end: state.end,
  }
}

///|
pub fn World::termination(self : World) -> @swarm.End {
  self.state.end
}
