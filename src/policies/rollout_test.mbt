///|
fn opposing() -> @warehouse.Scenario {
  let a = point(0, 0)
  let b = point(2, 0)
  {
    rows: ["...", "..."],
    starts: [a, b],
    jobs: [
      { agent: 0, release: 0, pickup: a, dropoff: b, },
      { agent: 1, release: 0, pickup: b, dropoff: a, },
    ],
    closures: [],
    settings: { ..@warehouse.defaults(), radius: 1, horizon: 24, },
  }
}

///|
test "intent exchange breaks a head-on contest using an adjacent passing bay" {
  let scenario = opposing()
  let world = @warehouse.World::new(scenario)
  for seed in 0..<8 {
    let result = @swarm.run(
      world.environment(),
      @policies.coordinated,
      seed~,
      limit=scenario.settings.horizon,
    )
    assert_true(result.end == Completed)
    assert_eq(world.metrics().completed, 2)
    assert_eq(world.metrics().impacts, 0)
    assert_true(world.metrics().conflicts >= 2)
  }
}

///|
test "an idle robot yields its cell to a delivery request" {
  let s = opposing()
  let world = @warehouse.World::new({ ..s, jobs: [s.jobs[0]], })
  let outcome = @swarm.run(
    world.environment(),
    @policies.coordinated,
    seed=9,
    limit=12,
  )
  assert_true(outcome.end == Completed)
  assert_true(world.frame().robots[1].position != s.starts[1])
}

///|
test "distant map changes cannot influence the first action" {
  let s = opposing()
  let other : @warehouse.Scenario = { ..s, rows: ["...", "..#"], }
  let before = @warehouse.World::new(s).observation(0)
  let changed = @warehouse.World::new(other).observation(0)
  assert_true(before == changed)
  for make in [@policies.independent, @policies.coordinated] {
    assert_true(make(0, 7)(before) == make(0, 7)(changed))
  }
}

///|
test "a blind agent learns from a rejected wall attempt and takes a safe detour" {
  let s = opposing()
  let world = @warehouse.World::new({
    ..s,
    rows: [".#.", "..."],
    starts: [s.starts[0]],
    jobs: [s.jobs[0]],
    settings: { ..s.settings, radius: 0, },
  })
  for make in [@policies.independent, @policies.coordinated] {
    let outcome = @swarm.run(world.environment(), make, seed=11, limit=10)
    assert_true(outcome.end == Completed)
    assert_eq(world.metrics().impacts, 1)
    assert_eq(world.metrics().moves, 4)
  }
}

///|
test "both controllers reach the optimal path length on all 51 connected 3x3 corner problems" {
  let a = point(0, 0)
  let b = point(2, 2)
  let mut tested = 0
  for mask in 0..<128 {
    let rows = Array::makei(3, y => {
      let chars : Array[Char] = Array::makei(3, x => {
        let i = y * 3 + x
        if i == 0 || i == 8 || (mask >> (i - 1)) % 2 == 0 {
          '.'
        } else {
          '#'
        }
      })
      String::from_array(chars)
    })
    let s : @warehouse.Scenario = {
      rows,
      starts: [a],
      jobs: [{ agent: 0, release: 0, pickup: a, dropoff: b, }],
      closures: [],
      settings: { ..@warehouse.defaults(), radius: 2, occlusion: false, },
    }
    let world = @warehouse.World::new(s) catch { _ => continue }
    tested += 1
    for make in [@policies.independent, @policies.coordinated] {
      let result = @swarm.run(world.environment(), make, seed=mask, limit=8)
      assert_true(result.end == Completed)
      assert_eq(result.steps, world.metrics().shortest)
    }
  }
  assert_eq(tested, 51)
}

///|
test "a temporary closure warrants waiting and the path reopens" {
  let s = opposing()
  let world = @warehouse.World::new({
    ..s,
    rows: ["..."],
    starts: [s.starts[0]],
    jobs: [s.jobs[0]],
    closures: [{ cell: point(1, 0), start: 0, until: 2, }],
  })
  for make in [@policies.independent, @policies.coordinated] {
    let result = @swarm.run(world.environment(), make, seed=0, limit=4)
    assert_true(result.end == Completed)
    assert_eq(result.steps, 4)
    assert_eq(world.metrics().voluntary, 2)
    assert_eq(world.metrics().impacts, 0)
  }
}
