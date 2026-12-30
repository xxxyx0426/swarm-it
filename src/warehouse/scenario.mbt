///|
/// Zero-based column and row. North reduces y.
#derive(Eq, Hash, Debug, ToJson, FromJson)
pub(all) struct Pos {
  x : Int32
  y : Int32
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) enum Move {
  Wait
  North
  East
  South
  West
}

///|
pub fn Pos::advance(self : Pos, direction : Move) -> Pos {
  match direction {
    Wait => self
    North => { ..self, y: self.y - 1, }
    East => { ..self, x: self.x + 1, }
    South => { ..self, y: self.y + 1, }
    West => { ..self, x: self.x - 1, }
  }
}

///|
pub fn Pos::distance(self : Pos, other : Pos) -> Int32 {
  (self.x - other.x).abs() + (self.y - other.y).abs()
}

///|
pub fn Pos::inside(self : Pos, width : Int32, height : Int32) -> Bool {
  self.x >= 0 && self.y >= 0 && self.x < width && self.y < height
}

///|
/// One transport request. Jobs of the same agent are serviced in input order.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Job {
  agent : Int32
  release : Int32
  pickup : Pos
  dropoff : Pos
}

///|
/// A temporary no-entry zone on [start, until). Occupants can always leave.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Closure {
  cell : Pos
  start : Int32
  until : Int32
}

///|
/// Noise, missing tiles and radio packet loss are percentages. Delay adds
/// whole steps to the minimum one-step transit time.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Settings {
  radius : Int32
  occlusion : Bool
  noise : Int32
  loss : Int32
  delay : Int32
  radio : Int32
  dropout : Int32
  deadlock : Int32
  horizon : Int32
}

///|
pub fn defaults() -> Settings {
  {
    radius: 3,
    occlusion: true,
    noise: 0,
    loss: 0,
    delay: 0,
    radio: 5,
    dropout: 0,
    deadlock: 6,
    horizon: 120,
  }
}

///|
/// All exogenous events are materialized here before an episode starts.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Scenario {
  rows : Array[String]
  starts : Array[Pos]
  jobs : Array[Job]
  closures : Array[Closure]
  settings : Settings
}

///|
pub fn Scenario::copy(self : Scenario) -> Scenario {
  {
    ..self,
    rows: self.rows.copy(),
    starts: self.starts.copy(),
    jobs: self.jobs.copy(),
    closures: self.closures.copy(),
  }
}

///|
pub fn Settings::validate(self : Settings) -> Unit raise @swarm.SimError {
  for
    (name, value, low, high) in [
      ("radius", self.radius, 0, 8),
      ("noise", self.noise, 0, 100),
      ("loss", self.loss, 0, 100),
      ("delay", self.delay, 0, 32),
      ("radio", self.radio, 0, 128),
      ("dropout", self.dropout, 0, 100),
      ("deadlock", self.deadlock, 2, 4096),
      ("horizon", self.horizon, 1, 4096),
    ] {
    guard value >= low && value <= high else {
      raise @swarm.Invalid("\{name} must be in [\{low}, \{high}]")
    }
  }
}

///|
fn floor_cell(rows : Array[String], p : Pos) -> Bool {
  p.inside(rows[0].length(), rows.length()) && rows[p.y][p.x] == '.'
}

///|
/// Label connected components once. Disconnected rooms are allowed when
/// every task can be reached in its assigned component.
fn components(rows : Array[String]) -> Array[Int32] {
  let width = rows[0].length()
  let labels = Array::make(width * rows.length(), -1)
  for y in 0..<rows.length() {
    for x in 0..<width {
      let key = y * width + x
      if labels[key] >= 0 || rows[y][x] != '.' {
        continue
      }
      let open : Array[Pos] = [{ x, y, }]
      labels[key] = key
      while open.pop() is Some(p) {
        for d in [North, East, South, West] {
          let q = p.advance(d)
          let i = q.y * width + q.x
          if floor_cell(rows, q) && labels[i] == -1 {
            labels[i] = key
            open.push(q)
          }
        }
      }
    }
  }
  labels
}

///|
pub fn Scenario::validate(self : Scenario) -> Unit raise @swarm.SimError {
  self.settings.validate()
  let rows = self.rows
  guard rows.length() > 0 && rows.length() <= 64 else {
    raise @swarm.Invalid("map height must be 1..64")
  }
  let w = rows[0].length()
  guard w > 0 && w <= 64 else {
    raise @swarm.Invalid("map width must be 1..64")
  }
  for row in rows {
    guard row.length() == w else { raise @swarm.Invalid("ragged map") }
    for x in 0..<w {
      guard row[x] == '.' || row[x] == '#' else {
        raise @swarm.Invalid("map uses '.' for floor and '#' for walls")
      }
    }
  }
  let n = self.starts.length()
  guard n >= 1 && n <= 64 else { raise @swarm.Invalid("expected 1..64 agents") }
  let seen = Array::make(w * rows.length(), false)
  for id, p in self.starts {
    guard floor_cell(rows, p) else {
      raise @swarm.Invalid("invalid start for agent \{id}")
    }
    let i = p.y * w + p.x
    guard !seen[i] else {
      raise @swarm.Invalid("duplicate start at agent \{id}")
    }
    seen[i] = true
  }
  guard self.jobs.length() > 0 && self.jobs.length() <= 1024 else {
    raise @swarm.Invalid("expected 1..1024 jobs")
  }
  let labels = components(rows)
  let releases = Array::make(n, 0)
  for i, j in self.jobs {
    guard j.agent >= 0 && j.agent < n else {
      raise @swarm.Invalid("unknown agent on job \{i}")
    }
    guard j.release >= releases[j.agent] && j.release < self.settings.horizon else {
      raise @swarm.Invalid("invalid release order or time on job \{i}")
    }
    releases[j.agent] = j.release
    guard j.pickup != j.dropoff else {
      raise @swarm.Invalid("zero-length job \{i}")
    }
    let origin = self.starts[j.agent]
    for p in [j.pickup, j.dropoff] {
      guard floor_cell(rows, p) &&
        labels[p.y * w + p.x] == labels[origin.y * w + origin.x] else {
        raise @swarm.Invalid("invalid or unreachable endpoint on job \{i}")
      }
    }
  }
  guard self.closures.length() <= 1024 else {
    raise @swarm.Invalid("too many closures")
  }
  for i, c in self.closures {
    guard floor_cell(rows, c.cell) &&
      c.start >= 0 &&
      c.start < c.until &&
      c.until <= self.settings.horizon else {
      raise @swarm.Invalid("invalid closure \{i}")
    }
  }
}
