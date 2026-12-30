///|
test "pickup, travel, release, queued transport and deterministic reset" {
  let s = example()
  let j = s.jobs[0]
  s.jobs.push({ agent: 0, release: 4, pickup: j.dropoff, dropoff: j.pickup, })
  let world = @warehouse.World::new(s, seed=11)
  let start = world.frame()
  assert_eq(start.tick, 0)
  assert_true(start.robots[0].carrying)
  assert_eq(world.step([@warehouse.act(East)]).rewards[0], 0.05)
  let first = world.step([@warehouse.act(East)])
  assert_true(first.end == Running && first.observations[0].target == None)
  assert_eq(world.frame().metrics.completed, 1)
  for _ in 0..<2 {
    ignore(world.step([@warehouse.act(Wait)]))
  }
  assert_true(world.frame().robots[0].carrying)
  assert_eq(world.frame().metrics.waits, 0)
  ignore(world.step([@warehouse.act(West)]))
  let last = world.step([@warehouse.act(West)])
  assert_true(last.end == Completed)
  let m = world.frame().metrics
  assert_eq(m.completed, 2)
  assert_eq(m.steps, 6)
  assert_eq(m.traveled, 4)
  assert_eq(m.shortest, 4)
  assert_eq(m.efficiency, 1.0)
  assert_true(last.rewards[0] > 9.0)
  let closed = try {
    ignore(world.step([]))
    false
  } catch {
    Closed => true
    _ => false
  }
  assert_true(closed)
  s.jobs.clear()
  ignore(world.reset(11))
  assert_true(start == world.frame())
}

///|
test "pickup requires reaching its own endpoint, an extra loop costs efficiency" {
  let s = example()
  s.jobs[0] = { ..s.jobs[0], pickup: { x: 1, y: 0, }, }
  let w = @warehouse.World::new(s)
  assert_false(w.frame().robots[0].carrying)
  let next = w.step([@warehouse.act(East)])
  assert_true(next.observations[0].carrying)
  assert_true(next.rewards[0] > 1.0)
  for d in [@warehouse.West, East, East] {
    ignore(w.step([@warehouse.act(d)]))
  }
  let m = w.frame().metrics
  assert_eq(m.traveled, 4)
  assert_eq(m.efficiency, 0.5)
}

///|
test "invalid batch is atomic and active waiting differs from time with no work" {
  let s = example()
  let w = @warehouse.World::new({
    ..s,
    settings: { ..s.settings, horizon: 3, deadlock: 2, },
  })
  let start = w.frame()
  let failed = try {
    ignore(w.step([]))
    false
  } catch {
    WrongSize(..) => true
    _ => false
  }
  assert_true(failed && start == w.frame())
  for _ in 0..<3 {
    ignore(w.step([@warehouse.act(Wait)]))
  }
  let frame = w.frame()
  assert_true(frame.end == Truncated)
  assert_eq(frame.metrics.voluntary, 3)
  assert_eq(frame.metrics.deadlocks, 1)
  assert_eq(frame.metrics.deadlock_ticks, 2)
  assert_eq(frame.metrics.deadlock_rate, 1.0)
  assert_eq(frame.metrics.attempts, 0)
  assert_eq(frame.metrics.efficiency, 0.0)
}

///|
test "gate interval is half-open and the time limit allows a final delivery" {
  let s = example()
  let w = @warehouse.World::new({
    ..s,
    closures: [{ cell: { x: 1, y: 0, }, start: 0, until: 2, }],
    settings: { ..s.settings, horizon: 4, deadlock: 2, },
  })
  for _ in 0..<2 {
    ignore(w.step([@warehouse.act(East)]))
  }
  assert_eq(w.frame().closed.length(), 0)
  assert_true(w.observation(0).recovery)
  ignore(w.step([@warehouse.act(East)]))
  ignore(w.step([@warehouse.act(East)]))
  let frame = w.frame()
  assert_true(frame.end == Completed)
  assert_eq(frame.metrics.attempts, 2)
  assert_eq(frame.metrics.impacts, 2)
  assert_eq(frame.metrics.conflicts, 0)
  assert_eq(frame.metrics.recoveries, 1)
  assert_eq(frame.metrics.throughput, 25.0)
  assert_eq(frame.metrics.mean_wait, 2.0)
}

///|
test "an active standoff recovers one mover without overlapping at a shared destination" {
  let s = example()
  let a = s.starts[0]
  let b = s.jobs[0].dropoff
  let w = @warehouse.World::new({
    ..s,
    starts: [a, b],
    jobs: [s.jobs[0], { agent: 1, pickup: b, dropoff: a, release: 0, }],
    settings: { ..s.settings, deadlock: 2, },
  })
  let challenge = [@warehouse.act(East), @warehouse.act(West)]
  for _ in 0..<2 {
    ignore(w.step(challenge))
  }
  assert_eq(w.metrics().deadlocks, 2)
  assert_eq(w.metrics().deadlock_ticks, 1)
  assert_eq(w.metrics().recoveries, 0)
  let after = w.step(challenge)
  assert_true(after.observations[0].last == Moved)
  assert_true(after.observations[1].last == Vertex)
  assert_eq(w.metrics().recoveries, 1)
  assert_eq(w.metrics().conflicts, 5)
  assert_eq(w.metrics().waits, 5)
}

///|
test "static path reference follows aisles instead of crossing walls" {
  let s = example()
  let world = @warehouse.World::new({ ..s, rows: [".#.", "..."], })
  for d in [@warehouse.South, East, East, North] {
    ignore(world.step([@warehouse.act(d)]))
  }
  assert_eq(world.metrics().shortest, 4)
  assert_eq(world.metrics().traveled, 4)
  assert_eq(world.metrics().efficiency, 1.0)
}

///|
test "overlapping releases respect queue order including pickup on the last dropoff" {
  let s = example()
  let j = s.jobs[0]
  s.jobs.push({ agent: 0, release: 1, pickup: j.dropoff, dropoff: j.pickup, })
  let w = @warehouse.World::new(s)
  ignore(w.step([@warehouse.act(East)]))
  assert_true(w.frame().robots[0].job == Some(0))
  let arrival = w.step([@warehouse.act(East)])
  assert_true(arrival.observations[0].carrying)
  assert_true(w.frame().robots[0].job == Some(1))
  assert_true(arrival.observations[0].target == Some(j.pickup))
}
