///|
fn at(x : Int32, y~ : Int32 = 0) -> Pos {
  { x, y, }
}

///|
fn motion(
  origins : Array[Pos],
  moves : Array[Move],
  rescue~ : Bool = false,
  turn~ : Int32 = 0,
) -> Array[Outcome] {
  resolve(
    [".....", "..#.."],
    origins,
    moves,
    [],
    Array::make(origins.length(), rescue),
    turn,
  )
}

///|
test "a parked agent blocks the whole convoy and a free head releases it" {
  let p = [at(0), at(1), at(2), at(3)]
  assert_true(
    motion(p, [East, East, East, Wait]) == [Blocked, Blocked, Blocked, Waited],
  )
  assert_true(
    motion(p, [East, East, East, East]) == [Moved, Moved, Moved, Moved],
  )
}

///|
test "head-on swaps are forbidden and contested cells stay empty" {
  assert_true(motion([at(1), at(2)], [East, West]) == [Swap, Swap])
  assert_true(
    motion([at(0), at(1), at(3)], [East, East, West]) ==
    [Blocked, Vertex, Vertex],
  )
  assert_true(motion([at(0), at(1)], [East, West], rescue=true) == [Swap, Swap])
}

///|
test "recovery breaks a symmetric contest using rotating priority" {
  let p = [at(0), at(2)]
  assert_true(motion(p, [East, West], rescue=true) == [Moved, Vertex])
  assert_true(motion(p, [East, West], rescue=true, turn=1) == [Vertex, Moved])
}

///|
test "gates block entry, not exit, and distinguish the map boundary" {
  let result = resolve(
    ["...."],
    [at(0), at(2), at(3)],
    [West, West, West],
    [at(1), at(3)],
    [false, false, false],
    0,
  )
  assert_true(result == [WallHit, GateHit, Blocked])
  assert_true(resolve([".."], [at(0)], [East], [at(0)], [false], 0) == [Moved])
  assert_true(motion([at(2)], [South]) == [WallHit])
}

///|
test "both directions of a full rotation are valid, no other 2x2 move can succeed" {
  let p = [at(0), at(1), at(1, y=1), at(0, y=1)]
  let choices : Array[Move] = [Wait, North, East, South, West]
  let mut rotations = 0
  for bits in 0..<625 {
    let moves = [
      choices[bits % 5],
      choices[bits / 5 % 5],
      choices[bits / 25 % 5],
      choices[bits / 125],
    ]
    let result = resolve(
      ["..", ".."],
      p,
      moves,
      [],
      [false, false, false, false],
      0,
    )
    let after = p.mapi((i, origin) => {
      if result[i] == Moved {
        origin.advance(moves[i])
      } else {
        origin
      }
    })
    for i, dest in after {
      assert_true(dest.inside(2, 2))
      for j in 0..<i {
        assert_true(dest != after[j])
        assert_false(dest == p[j] && after[j] == p[i])
      }
    }
    if after != p {
      assert_true(
        after == [p[1], p[2], p[3], p[0]] || after == [p[3], p[0], p[1], p[2]],
      )
      rotations += 1
    }
  }
  assert_eq(rotations, 2)
}
