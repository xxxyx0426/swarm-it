///|
fn view_fixture(
  rows : Array[String],
  positions : Array[Pos],
  radius~ : Int32 = 2,
  occlusion~ : Bool = true,
  closed~ : Array[Pos] = [],
  noise~ : Int32 = 0,
  loss~ : Int32 = 0,
  seed~ : Int32 = 7,
  tick~ : Int32 = 1,
  id~ : Int32 = 0,
) -> Array[Tile] {
  let s : Scenario = {
    rows,
    starts: positions,
    jobs: [],
    closures: [],
    settings: { ..defaults(), radius, occlusion, noise, loss, },
  }
  sense(s, seed, tick, id, positions, closed)
}

///|
test "view is row-major, self-centered and padded with public bounds" {
  let starts : Array[Pos] = [{ x: 0, y: 0, }, { x: 1, y: 0, }]
  assert_true(
    view_fixture(["..", ".."], starts, radius=1) ==
    [Wall, Wall, Wall, Wall, SelfCell, Peer, Wall, Floor, Floor],
  )
  assert_true(
    view_fixture(["..", ".."], starts, id=1, radius=1) ==
    [Wall, Wall, Wall, Peer, SelfCell, Wall, Floor, Floor, Wall],
  )
  assert_true(
    view_fixture([".."], starts, radius=0, loss=100, noise=100) == [SelfCell],
  )
}

///|
test "gates and walls hide the far side, including peers, until uncovered" {
  let a : Pos = { x: 0, y: 0, }
  let b : Pos = { x: 2, y: 0, }
  let gate : Pos = { x: 1, y: 0, }
  let tiles = view_fixture([".#."], [a, b])
  assert_true(tiles[13] == Wall && tiles[14] == Unknown)
  assert_true(tiles == view_fixture([".##"], [a]))
  let gated = view_fixture(["..."], [a, b], closed=[gate])
  assert_true(gated[13] == Gate && gated[14] == Unknown)
  assert_true(view_fixture(["..."], [a, gate, b], closed=[gate]) == gated)
  assert_true(view_fixture(["..."], [a, gate, b])[14] == Peer)
  assert_true(view_fixture([".#."], [a, b], occlusion=false)[14] == Peer)
}

///|
test "corners require two opaque neighbors, with reciprocal oblique visibility" {
  let a : Pos = { x: 0, y: 0, }
  let b : Pos = { x: 1, y: 1, }
  let c : Pos = { x: 2, y: 1, }
  assert_true(view_fixture([".#", "#."], [a, b])[18] == Unknown)
  assert_true(view_fixture([".#", "#."], [b, a])[6] == Unknown)
  assert_true(view_fixture([".#", ".."], [a, b])[18] == Peer)
  assert_true(view_fixture([".#", ".."], [b, a])[6] == Peer)
  for rows in [[".#.", "..."], ["...", ".#."]] {
    assert_true(view_fixture(rows, [a, c])[19] == Unknown)
    assert_true(view_fixture(rows, [c, a])[5] == Unknown)
  }
  assert_true(view_fixture(["..#", "#.."], [a, c])[19] == Peer)
}

///|
test "loss precedes noise and neither can reveal hidden cells" {
  let p : Array[Pos] = [{ x: 1, y: 0, }, { x: 0, y: 0, }]
  let flipped = view_fixture(["..#.", "...."], p, noise=100)
  assert_true(
    flipped[10] == Wall && flipped[11] == Floor && flipped[12] == SelfCell,
  )
  assert_true(
    flipped[13] == Floor && flipped[14] == Unknown && flipped[17] == Wall,
  )
  let missing = view_fixture(["..#."], p, loss=100, noise=100)
  assert_true(missing[10] == Wall && missing[12] == SelfCell)
  for i in [11, 13, 14] {
    assert_true(missing[i] == Unknown)
  }
}

///|
test "sensor draws are reproducible, channel independent and monotonic with loss" {
  let rows = Array::make(9, ".........")
  let p : Array[Pos] = [{ x: 4, y: 4, }]
  let a = view_fixture(rows, p, radius=4, noise=32, loss=30)
  let b = view_fixture(rows, p, radius=4, noise=32, loss=75)
  let c = view_fixture(rows, p, radius=4, noise=0, loss=30)
  assert_true(a.contains(Floor) && a.contains(Wall) && a.contains(Unknown))
  assert_true(a == view_fixture(rows, p, radius=4, noise=32, loss=30))
  assert_true(a != view_fixture(rows, p, radius=4, noise=32, loss=30, tick=2))
  assert_true(a != view_fixture(rows, p, radius=4, noise=32, loss=30, seed=8))
  for i, tile in a {
    assert_eq(tile == Unknown, c[i] == Unknown)
    assert_true(b[i] == Unknown || b[i] == tile)
  }
}

///|
test "nested radii share random draws for all common relative coordinates" {
  let rows = Array::make(17, ".................")
  let positions : Array[Pos] = [{ x: 8, y: 8, }]
  for tick in 0..<16 {
    let wide = view_fixture(rows, positions, radius=8, tick~, noise=50, loss=30)
    for r in 1..<8 {
      let narrow = view_fixture(
        rows,
        positions,
        radius=r,
        tick~,
        noise=50,
        loss=30,
      )
      for dy in -r..<(r + 1) {
        for dx in -r..<(r + 1) {
          assert_true(
            narrow[(dy + r) * (2 * r + 1) + dx + r] ==
            wide[(dy + 8) * 17 + dx + 8],
          )
        }
      }
    }
  }
}

///|
test "single blocker agrees with geometric line-square intersection in every octant" {
  let cells : Array[Pos] = Array::makei(25, i => { x: i % 5, y: i / 5, })
  let rows = Array::make(5, ".....")
  for a in cells {
    for blocker in cells {
      if a == blocker {
        continue
      }
      let bx = blocker.x - a.x
      let by = blocker.y - a.y
      let tiles = view_fixture(rows, [a], radius=4, closed=[blocker])
      for target in cells {
        let dx = target.x - a.x
        let dy = target.y - a.y
        let projection = dx * bx + dy * by
        let crossing = 2 * (dx * by - dy * bx).abs() < dx.abs() + dy.abs()
        let hidden = projection > 0 &&
          projection < dx * dx + dy * dy &&
          crossing
        assert_eq(tiles[(4 + dy) * 9 + 4 + dx] == Unknown, hidden)
      }
    }
  }
}
