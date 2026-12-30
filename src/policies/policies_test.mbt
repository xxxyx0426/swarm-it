///|
fn point(x : Int32, y : Int32) -> @warehouse.Pos {
  { x, y, }
}

///|
fn view() -> @warehouse.Observation {
  {
    id: 1,
    tick: 1,
    width: 4,
    height: 2,
    position: point(0, 0),
    target: Some(point(3, 0)),
    carrying: true,
    last: Waited,
    stall: 0,
    recovery: false,
    radius: 1,
    tiles: [Wall, Wall, Wall, Wall, SelfCell, Floor, Wall, Floor, Floor],
    messages: [],
  }
}

///|
fn claim(x : Int32, sent~ : Int32 = 0) -> @warehouse.Message {
  { sender: 0, sent, position: point(2, 0), target: point(x, 0), }
}

///|
test "search can start away from a goal and advertise the second edge of the detour" {
  let obs = view()
  obs.tiles[5] = Wall
  let solo = @policies.independent(1, 4)
  let team = @policies.coordinated(1, 4)
  assert_true(solo(obs) == @warehouse.act(South))
  assert_true(team(obs) == @warehouse.act(South, intent=East))
}

///|
test "private map persists across missing tiles and forgets a temporary gate" {
  let hidden = {
    ..view(),
    tick: 2,
    tiles: [Wall, Wall, Wall, Wall, SelfCell, Unknown, Wall, Floor, Floor],
  }
  for make in [@policies.independent, @policies.coordinated] {
    let wall = make(1, 4)
    let gate = make(1, 4)
    let initial = view()
    initial.tiles[5] = Wall
    ignore(wall(initial))
    initial.tiles[5] = Gate
    ignore(gate(initial))
    initial.tiles[5] = Floor
    assert_true(wall(hidden).direction == South)
    assert_true(gate(hidden).direction == East)
    assert_true(make(1, 4)(hidden).direction == East)
    assert_true(wall({ ..initial, tick: 3, }).direction == East)
  }
}

///|
test "no camera data still permits learning a wall from the previous action" {
  let blind = { ..view(), radius: 0, tiles: [SelfCell], }
  let decide = @policies.independent(1, 5)
  assert_true(decide(blind).direction == East)
  assert_true(
    decide({ ..blind, tick: 2, last: WallHit, stall: 1, }).direction == South,
  )
}

///|
test "only coordinated control yields to another agent's reservation" {
  let obs = { ..view(), messages: [claim(1)], }
  assert_true(@policies.independent(1, 4)(obs) == @warehouse.act(East))
  assert_true(
    @policies.coordinated(1, 4)(obs) == @warehouse.act(Wait, intent=East),
  )
  let after = { ..obs, tick: 2, messages: [], }
  assert_true(@policies.coordinated(1, 4)(after).direction == East)
  assert_true(
    @policies.coordinated(0, 4)({
      ..obs,
      id: 0,
      messages: [{ ..claim(1), sender: 1, }],
    }).direction ==
    East,
  )
}

///|
test "delayed reservations expire and a priority reversal prevents permanent ownership" {
  let team = @policies.coordinated(1, 2)
  assert_true(
    team({ ..view(), tick: 2, messages: [claim(1)], }).direction == Wait,
  )
  assert_true(
    team({ ..view(), tick: 4, messages: [claim(1, sent=3)], }).direction == East,
  )
  assert_true(
    team({ ..view(), tick: 8, messages: [claim(1)], }).direction == East,
  )
}

///|
test "a fresh departure permits following but an old packet cannot clear a visible peer" {
  let obs = { ..view(), messages: [{ ..claim(2), position: point(1, 0), }], }
  obs.tiles[5] = Peer
  let team = @policies.coordinated(1, 2)
  assert_true(team(obs).direction == East)
  assert_true(team({ ..obs, tick: 2, }).direction == Wait)
  assert_true(@policies.independent(1, 2)(obs).direction == Wait)
}

///|
test "idle robots vacate a requested cell and pressured robots break a stand-off" {
  let obs = { ..view(), messages: [{ ..claim(0), position: point(1, 0), }], }
  obs.tiles[5] = Peer
  let idle = { ..obs, target: None, }
  assert_true(@policies.independent(1, 4)(idle).direction == Wait)
  assert_true(@policies.coordinated(1, 4)(idle).direction == South)
  assert_true(@policies.coordinated(1, 4)(obs).direction == South)
  let stuck = { ..obs, stall: 6, recovery: true, messages: [], }
  for make in [@policies.independent, @policies.coordinated] {
    assert_true(make(1, 4)(stuck).direction == South)
  }
}

///|
test "no escape remains a wait instead of proposing an out-of-bounds move" {
  let obs = { ..view(), height: 1, recovery: true, stall: 12, }
  obs.tiles[5] = Peer
  assert_true(@policies.coordinated(1, 4)(obs).direction == Wait)
  assert_true(@policies.independent(1, 4)(obs).direction == Wait)
}

///|
test "a persistently occupied shortest route can be bypassed across seeds" {
  for make in [@policies.independent, @policies.coordinated] {
    for seed in 0..<16 {
      let agent = make(1, seed)
      let mut here = point(0, 0)
      let stationary = point(1, 0)
      let goal = point(3, 0)
      let mut stall = 0
      for tick in 0..<16 {
        if here == goal {
          break
        }
        let tiles : Array[@warehouse.Tile] = Array::makei(9, k => {
          let q = point(here.x + k % 3 - 1, here.y + k / 3 - 1)
          if q == stationary {
            Peer
          } else if q == here {
            SelfCell
          } else if q.inside(4, 2) {
            Floor
          } else {
            Wall
          }
        })
        let action = agent({
          ..view(),
          tick,
          tiles,
          position: here,
          stall,
          recovery: stall >= 6,
        })
        let next = here.advance(action.direction)
        assert_true(next != stationary && next.inside(4, 2))
        stall = if here == next { stall + 1 } else { 0 }
        here = next
      }
      assert_true(here == goal)
    }
  }
}
