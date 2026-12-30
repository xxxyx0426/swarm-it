///|
/// Create a controller with private map memory. Recreate it for every episode.
/// Unknown cells are traversable until a sensor or a movement outcome says otherwise.
pub fn independent(
  id : Int32,
  seed : Int32,
) -> (@warehouse.Observation) -> @warehouse.Action {
  controller(id, seed, false)
}

///|
/// Add one-step intent messages and local yielding to the same map search.
/// Only fresh packets license following. Reservations expire after three steps.
pub fn coordinated(
  id : Int32,
  seed : Int32,
) -> (@warehouse.Observation) -> @warehouse.Action {
  controller(id, seed, true)
}

///|
fn controller(
  id : Int32,
  seed : Int32,
  team : Bool,
) -> (@warehouse.Observation) -> @warehouse.Action {
  let mut memory : Memory? = None
  obs => {
    let mem = match memory {
      Some(prev) if prev.width == obs.width &&
        prev.height == obs.height &&
        prev.tick < obs.tick => prev
      _ => Memory::new(obs)
    }
    mem.update(obs)
    memory = Some(mem)
    let offset = @swarm.sample(
        seed,
        if obs.recovery {
          obs.tick
        } else {
          0
        },
        id,
        0,
        100,
      ) %
      4
    let base : Array[@warehouse.Move] = [North, East, South, West]
    let dirs = Array::makei(4, i => base[(i + offset) % 4])
    let action = mem.decide(obs, id, dirs, team)
    mem.previous = action.direction
    action
  }
}

///|
/// Alternate low and high agent numbers every four steps. All participants
/// can break a tie without learning the population or a central schedule.
fn priority(sender : Int32, id : Int32, tick : Int32) -> Bool {
  if tick / 4 % 2 == 0 {
    sender < id
  } else {
    sender > id
  }
}

///|
/// A clearance is valid for one step only. Older messages can discourage entry
/// into a reserved cell but cannot authorize entering an occupied cell.
fn available(
  obs : @warehouse.Observation,
  id : Int32,
  next : @warehouse.Pos,
  packets : Array[@warehouse.Message],
) -> Bool {
  let here = obs.position
  let mut occupied = obs.tile(next.x - here.x, next.y - here.y) == Peer
  for msg in packets {
    if msg.target == next &&
      (msg.position == next || priority(msg.sender, id, obs.tick)) {
      return false
    }
    if msg.position == next && msg.sent + 1 == obs.tick {
      if msg.target == here {
        return false
      }
      occupied = false
    }
  }
  !occupied
}

///|
fn Memory::decide(
  self : Memory,
  obs : @warehouse.Observation,
  id : Int32,
  dirs : Array[@warehouse.Move],
  team : Bool,
) -> @warehouse.Action {
  let p = obs.position
  let packets = if team {
    obs.messages.filter(m => m.sent < obs.tick && obs.tick - m.sent <= 3)
  } else {
    []
  }
  let yielding = packets.any(m => {
    m.target == p &&
    m.position != p &&
    (obs.target is None || priority(m.sender, id, obs.tick))
  })
  let mut preferred : @warehouse.Move = Wait
  if obs.target is Some(goal) && goal != p && obs.tick > self.yield_until {
    let mut dist = match self.detour {
      Some((avoid, _)) if avoid != goal => {
        let around = self.distances(p, goal, false, avoid~)
        if around[self.key(p)] >= 0 {
          around
        } else {
          self.distances(p, goal, false)
        }
      }
      _ => self.distances(p, goal, false)
    }
    if obs.recovery && dist[self.key(p)] < 0 {
      dist = self.distances(p, goal, true)
    }
    for d in dirs {
      let q = p.advance(d)
      if !self.descends(dist, p, q) {
        continue
      }
      if preferred == Wait {
        preferred = d
      }
      if !available(obs, id, q, packets) {
        if obs.stall >= 2 && obs.tile(q.x - p.x, q.y - p.y) == Peer {
          self.detour = Some((q, obs.tick + 3))
        }
        continue
      }
      if !team {
        return @warehouse.act(d)
      }
      for next in dirs {
        if self.descends(dist, q, q.advance(next)) {
          return @warehouse.act(d, intent=next)
        }
      }
      return @warehouse.act(d, intent=Wait)
    }
  }
  if yielding || (obs.recovery && preferred != Wait) {
    for d in dirs {
      let q = p.advance(d)
      if self.open(q, false) &&
        available(obs, id, q, packets) &&
        !packets.any(m => m.target == q) {
        if !team {
          return @warehouse.act(d)
        }
        self.yield_until = obs.tick + 1
        return @warehouse.act(d, intent=Wait)
      }
    }
  }
  if team {
    @warehouse.act(Wait, intent=preferred)
  } else {
    @warehouse.act(Wait)
  }
}
