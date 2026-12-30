///|
/// Recipe for a paired experiment. A materialized Scenario can also be
/// supplied directly to run a user-authored map and release schedule.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Recipe {
  layout : String
  agents : Int32
  waves : Int32
  interval : Int32
  faults : Int32
  settings : @warehouse.Settings
}

///|
pub fn standard() -> Recipe {
  {
    layout: "aisles",
    agents: 8,
    waves: 2,
    interval: 28,
    faults: 2,
    settings: @warehouse.defaults(),
  }
}

///|
pub fn layout(name : String) -> Array[String] raise @swarm.SimError {
  match name {
    "aisles" =>
      [
        ".....................", ".....................", "..###..##...##..###..",
        "..###..##...##..###..", "..###..##...##..###..", ".....................",
        ".....................", ".....................", "..###..##...##..###..",
        "..###..##...##..###..", "..###..##...##..###..", ".....................",
        ".....................",
      ]
    "crossdock" =>
      [
        ".........#.........", ".........#.........", "..###....#....###..", "..###....#....###..",
        ".........#.........", "...................", ".........#.........", "..###....#....###..",
        "..###....#....###..", ".........#.........", ".........#.........",
      ]
    "sortation" =>
      [
        ".................", ".##..##...##..##.", ".##..##...##..##.", ".................",
        "...##..###..##...", "...##..###..##...", ".................", "...##..###..##...",
        "...##..###..##...", ".................", ".##..##...##..##.", ".##..##...##..##.",
        ".................",
      ]
    "open" => Array::make(7, ".........")
    _ => raise @swarm.Invalid("unknown layout '\{name}'")
  }
}

///|
pub fn Recipe::validate(self : Recipe) -> Unit raise @swarm.SimError {
  self.settings.validate()
  ignore(layout(self.layout))
  guard self.agents >= 1 && self.agents <= 32 else {
    raise @swarm.Invalid("agents must be 1..32")
  }
  guard self.waves >= 1 &&
    self.waves <= 16 &&
    self.interval >= 0 &&
    self.interval <= 4096 else {
    raise @swarm.Invalid("waves must be 1..16 and interval 0..4096")
  }
  guard (self.waves - 1) * self.interval < self.settings.horizon else {
    raise @swarm.Invalid("the last wave must be released before the horizon")
  }
  guard self.faults >= 0 && self.faults <= 12 else {
    raise @swarm.Invalid("faults must be 0..12")
  }
}

///|
fn shuffle(
  cells : Array[@warehouse.Pos],
  seed : Int32,
  wave : Int32,
  stream : Int32,
) -> Unit {
  for i = cells.length() - 1; i > 0; i = i - 1 {
    let j = @swarm.sample(seed, wave, 0, i, stream) % (i + 1)
    let tmp = cells[i]
    cells[i] = cells[j]
    cells[j] = tmp
  }
}

///|
/// Job endpoints tend to be on opposite halves. Picking a free delivery
/// endpoint without replacement keeps final parking spots distinct per wave.
fn destination(
  pool : Array[@warehouse.Pos],
  from : @warehouse.Pos,
  width : Int32,
) -> @warehouse.Pos {
  let mid = width / 2
  let mut fallback = -1
  for i, p in pool {
    if p == from {
      continue
    }
    if fallback == -1 {
      fallback = i
    }
    if (from.x < mid && p.x > mid) || (from.x >= mid && p.x < mid) {
      return pool.remove(i)
    }
  }
  pool.remove(fallback)
}

///|
fn disruptions(
  rows : Array[String],
  count : Int32,
  horizon : Int32,
  seed : Int32,
) -> Array[@warehouse.Closure] {
  let events : Array[@warehouse.Closure] = []
  let x = rows[0].length() / 2
  let y = rows.length() / 2
  let span = (horizon / 10).max(2).min(12)
  for k in 0..<count {
    let offset = @swarm.sample(seed, k, 0, 0, 24) % 5
    let start = (k * horizon / count + 3 + offset).min(horizon - 1)
    let until = (start + span).min(horizon)
    if k % 2 == 0 {
      events.push({ cell: { x, y, }, start, until, })
    } else {
      let step = if offset % 2 == 0 { 1 } else { -1 }
      for t in start..<until {
        let col = x + step * ((t - start) % 7 - 3)
        events.push({ cell: { x: col, y, }, start: t, until: t + 1, })
      }
    }
  }
  events
}

///|
pub fn Recipe::build(
  self : Recipe,
  seed : Int32,
) -> @warehouse.Scenario raise @swarm.SimError {
  self.validate()
  let rows = layout(self.layout)
  let width = rows[0].length()
  let floor : Array[@warehouse.Pos] = []
  for y, row in rows {
    for x in 0..<width {
      if row[x] == '.' {
        floor.push({ x, y, })
      }
    }
  }
  let spawn = floor.copy()
  shuffle(spawn, seed, 0, 20)
  let starts = Array::makei(self.agents, i => spawn[i])
  let jobs : Array[@warehouse.Job] = []
  for wave in 0..<self.waves {
    let picks = floor.copy()
    let drops = floor.copy()
    shuffle(picks, seed, wave, 21)
    shuffle(drops, seed, wave, 22)
    for agent in 0..<self.agents {
      let pickup = if wave == 0 { starts[agent] } else { picks[agent] }
      let dropoff = destination(drops, pickup, width)
      jobs.push({ agent, release: wave * self.interval, pickup, dropoff, })
    }
  }
  let scenario : @warehouse.Scenario = {
    rows,
    starts,
    jobs,
    settings: self.settings,
    closures: disruptions(rows, self.faults, self.settings.horizon, seed),
  }
  scenario.validate()
  scenario
}
