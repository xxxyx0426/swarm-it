///|
/// Two senders receive only their own acknowledgement after each slot.
fn channel() -> @swarm.Environment[Bool, Bool] {
  let mut slot = 0
  {
    reset: _ => {
      slot = 0
      [false, false]
    },
    step: send => {
      guard send.length() == 2 else {
        raise @swarm.WrongSize(expected=2, actual=send.length())
      }
      guard slot < 8 else { raise @swarm.Closed }
      slot += 1
      let ack = [send[0] && !send[1], send[1] && !send[0]]
      {
        observations: ack,
        rewards: ack.map(ok => if ok { 1.0 } else { 0.0 }),
        end: if slot == 8 {
          Completed
        } else {
          Running
        },
      }
    },
  }
}

///|
fn alternate(id : Int32, _seed : Int32) -> (Bool) -> Bool {
  let mut first = true
  ack => {
    let send = if first { id == 0 } else { !ack }
    first = false
    send
  }
}

///|
fn main {
  let result = @swarm.run(channel(), alternate, seed=7, limit=8) catch {
    error => abort(error.message())
  }
  println(@json.to_json(result).stringify())
}
