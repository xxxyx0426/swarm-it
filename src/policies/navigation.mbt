///|
priv enum Terrain {
  Passable
  ReportedWall
  HitWall
  ClosedThrough(Int32)
}

///|
priv struct Memory {
  width : Int32
  height : Int32
  terrain : Array[Terrain]
  mut previous : @warehouse.Move
  mut tick : Int32
  mut yield_until : Int32
  mut detour : (@warehouse.Pos, Int32)?
}

///|
fn Memory::new(obs : @warehouse.Observation) -> Memory {
  {
    width: obs.width,
    height: obs.height,
    terrain: Array::make(obs.width * obs.height, Passable),
    previous: Wait,
    tick: -1,
    yield_until: -1,
    detour: None,
  }
}

///|
fn Memory::key(self : Memory, p : @warehouse.Pos) -> Int32 {
  p.y * self.width + p.x
}

///|
/// Remember a stationary peer briefly so a longer detour does not immediately
/// reverse. Confirmed wall impacts survive later sensor noise.
fn Memory::update(self : Memory, obs : @warehouse.Observation) -> Unit {
  let p = obs.position
  if self.detour is Some((cell, until)) {
    if obs.tick > until ||
      p == cell ||
      obs.tile(cell.x - p.x, cell.y - p.y) == Floor {
      self.detour = None
    }
  }
  if obs.tick == self.tick + 1 && self.previous != Wait {
    let attempted = p.advance(self.previous)
    if attempted.inside(self.width, self.height) {
      let k = self.key(attempted)
      match obs.last {
        WallHit => self.terrain[k] = HitWall
        GateHit => self.terrain[k] = ClosedThrough(obs.tick)
        Blocked | Swap if obs.stall >= 2 =>
          self.detour = Some((attempted, obs.tick + 3))
        _ => ()
      }
    }
  }
  let r = obs.radius
  for dy in -r..<(r + 1) {
    for dx in -r..<(r + 1) {
      let q : @warehouse.Pos = { x: p.x + dx, y: p.y + dy, }
      if !q.inside(self.width, self.height) {
        continue
      }
      let k = self.key(q)
      if self.terrain[k] is HitWall {
        continue
      }
      match obs.tile(dx, dy) {
        Unknown => ()
        Wall => self.terrain[k] = ReportedWall
        Gate => self.terrain[k] = ClosedThrough(obs.tick)
        _ => self.terrain[k] = Passable
      }
    }
  }
  self.tick = obs.tick
}

///|
fn Memory::open(self : Memory, p : @warehouse.Pos, retry : Bool) -> Bool {
  guard p.inside(self.width, self.height) else { return false }
  match self.terrain[self.key(p)] {
    HitWall => false
    ReportedWall => retry
    ClosedThrough(t) => self.tick > t
    Passable => true
  }
}

///|
/// A reverse search gives distances for every equal-cost first step and the
/// advertised second step. Stop when the start leaves the queue.
fn Memory::distances(
  self : Memory,
  start : @warehouse.Pos,
  target : @warehouse.Pos,
  retry : Bool,
  avoid? : @warehouse.Pos,
) -> Array[Int32] {
  let dist = Array::make(self.terrain.length(), -1)
  if !self.open(target, retry) {
    return dist
  }
  let queue = [target]
  dist[self.key(target)] = 0
  let mut front = 0
  let dirs : Array[@warehouse.Move] = [North, East, South, West]
  while front < queue.length() {
    let cell = queue[front]
    front += 1
    if cell == start {
      break
    }
    let d = dist[self.key(cell)] + 1
    for dir in dirs {
      let q = cell.advance(dir)
      if self.open(q, retry) && dist[self.key(q)] < 0 && avoid != Some(q) {
        dist[self.key(q)] = d
        queue.push(q)
      }
    }
  }
  dist
}

///|
fn Memory::descends(
  self : Memory,
  dist : Array[Int32],
  cell : @warehouse.Pos,
  next : @warehouse.Pos,
) -> Bool {
  next.inside(self.width, self.height) &&
  dist[self.key(next)] >= 0 &&
  dist[self.key(next)] + 1 == dist[self.key(cell)]
}
