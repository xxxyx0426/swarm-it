///|
/// Every proposed action has exactly one outcome, including voluntary waits.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) enum Outcome {
  Moved
  Waited
  WallHit
  GateHit
  Vertex
  Swap
  Blocked
}

///|
pub fn Outcome::rejected(self : Outcome) -> Bool {
  self != Moved && self != Waited
}

///|
/// A surviving move depends on the previous occupant vacating its cell.
/// Reverse edges propagate every rejection without breaking longer cycles.
fn resolve(
  rows : Array[String],
  origins : Array[Pos],
  moves : Array[Move],
  closed : Array[Pos],
  recover : Array[Bool],
  tick : Int32,
) -> Array[Outcome] {
  let n = origins.length()
  let occupancy : Map[Pos, Int32] = Map([])
  let contenders : Map[Pos, Array[Int32]] = Map([])
  let result = Array::make(n, Waited)
  let targets = origins.mapi((i, p) => p.advance(moves[i]))
  for i, p in origins {
    occupancy[p] = i
    let dest = targets[i]
    if moves[i] == Wait {
      continue
    }
    if !floor_cell(rows, dest) {
      result[i] = WallHit
    } else if closed.contains(dest) {
      result[i] = GateHit
    } else {
      result[i] = Moved
      match contenders.get(dest) {
        None => contenders[dest] = [i]
        Some(group) => group.push(i)
      }
    }
  }
  for group in contenders.values() {
    if group.length() <= 1 {
      continue
    }
    let mut winner = -1
    let mut best = n
    for id in group {
      let rank = (id + n - tick % n) % n
      if recover[id] && rank < best {
        winner = id
        best = rank
      }
    }
    for id in group {
      if id != winner {
        result[id] = Vertex
      }
    }
  }
  let follower = Array::make(n, -1)
  for i, dest in targets {
    if result[i] != Moved {
      continue
    }
    if occupancy.get(dest) is Some(j) {
      if result[j] == Moved && targets[j] == origins[i] {
        result[i] = Swap
        result[j] = Swap
      } else {
        follower[j] = i
      }
    }
  }
  let queue = []
  for i, outcome in result {
    if outcome != Moved {
      queue.push(i)
    }
  }
  while queue.pop() is Some(j) {
    let i = follower[j]
    if i >= 0 && result[i] == Moved {
      result[i] = Blocked
      queue.push(i)
    }
  }
  result
}
