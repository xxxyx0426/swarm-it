///|
/// An agent can advertise the intended next move from its arrival cell.
/// On rejection the radio reports the blocked direction instead.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Action {
  direction : Move
  intent : Move?
}

///|
pub fn act(direction : Move, intent? : Move) -> Action {
  { direction, intent, }
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) enum Tile {
  Unknown
  Floor
  Wall
  Gate
  Peer
  SelfCell
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Message {
  sender : Int32
  sent : Int32
  position : Pos
  target : Pos
}

///|
/// Policy input. Tiles are row-major in a square centered on position.
/// Width and height are public. The map and future task queue are not.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Observation {
  id : Int32
  tick : Int32
  width : Int32
  height : Int32
  position : Pos
  target : Pos?
  carrying : Bool
  last : Outcome
  stall : Int32
  recovery : Bool
  radius : Int32
  tiles : Array[Tile]
  messages : Array[Message]
}

///|
pub fn Observation::tile(self : Observation, dx : Int32, dy : Int32) -> Tile {
  let r = self.radius
  if dx < -r || dx > r || dy < -r || dy > r {
    Unknown
  } else {
    self.tiles[(dy + r) * (2 * r + 1) + dx + r]
  }
}

///|
/// Evaluator snapshot. Never pass it to a decentralized policy.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Robot {
  position : Pos
  job : Int32?
  target : Pos?
  carrying : Bool
  last : Outcome
  stall : Int32
  deliveries : Int32
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Frame {
  tick : Int32
  robots : Array[Robot]
  closed : Array[Pos]
  metrics : Metrics
  end : @swarm.End
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Metrics {
  steps : Int32
  tasks : Int32
  completed : Int32
  completion : Double
  throughput : Double
  mean_wait : Double
  waits : Int32
  voluntary : Int32
  attempts : Int32
  conflicts : Int32
  impacts : Int32
  deadlocks : Int32
  deadlock_ticks : Int32
  deadlock_rate : Double
  recoveries : Int32
  moves : Int32
  shortest : Int32
  traveled : Int32
  efficiency : Double
}
