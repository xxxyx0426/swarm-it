///|
fn radio_case(
  delay : Int32,
  dropout~ : Int32 = 0,
  radio~ : Int32 = 4,
) -> @warehouse.Scenario {
  let s = example()
  {
    ..s,
    starts: [{ x: 0, y: 0, }, { x: 2, y: 0, }],
    settings: { ..s.settings, delay, dropout, radio, radius: 0, },
  }
}

///|
test "delay adds whole ticks, rereads do not consume mail, reset clears pending delivery" {
  let w = @warehouse.World::new(radio_case(2))
  let wait = @warehouse.act(Wait)
  let tell = @warehouse.act(Wait, intent=West)
  let first = w.step([wait, tell])
  assert_eq(first.observations[0].messages.length(), 0)
  ignore(w.step([wait, wait]))
  assert_eq(w.observation(0).messages.length(), 0)
  let third = w.step([wait, wait])
  let inbox = third.observations[0].messages
  assert_eq(inbox.length(), 1)
  assert_eq(inbox[0].sent, 0)
  assert_eq(inbox[0].sender, 1)
  assert_true(inbox[0].target == { x: 1, y: 0, })
  inbox.clear()
  assert_eq(w.observation(0).messages.length(), 1)
  assert_eq(w.observation(1).messages.length(), 0)
  ignore(w.step([wait, tell]))
  assert_eq(w.observation(0).messages.length(), 0)
  ignore(w.reset(0))
  for _ in 0..<4 {
    assert_eq(w.step([wait, wait]).observations[0].messages.length(), 0)
  }
}

///|
test "range, opt-in and dropout are separate from the visual window" {
  for
    (scenario, count) in [
      (radio_case(0), 1),
      (radio_case(0, dropout=100), 0),
      (radio_case(0, radio=1), 0),
      (radio_case(0, radio=0), 0),
    ] {
    let w = @warehouse.World::new(scenario)
    let step = w.step([@warehouse.act(Wait), @warehouse.act(Wait, intent=West)])
    assert_eq(step.observations[0].messages.length(), count)
    assert_eq(step.observations[1].messages.length(), 0)
    assert_true(step.observations[0].tiles == [SelfCell])
  }
}

///|
test "observations never alias the world, including arrays in evaluator frames" {
  let w = @warehouse.World::new(example(), seed=1)
  let snapshot = w.frame()
  let o = w.observation(0)
  let changed = w.observation(0)
  changed.tiles.clear()
  let external = w.frame()
  external.robots.clear()
  external.closed.push({ x: 0, y: 0, })
  assert_true(w.frame() == snapshot)
  assert_true(w.observation(0) == o)
  let bad = try {
    ignore(w.observation(1))
    false
  } catch {
    Invalid(_) => true
    _ => false
  }
  assert_true(bad)
}

///|
test "a changed hidden wall and a different future job cannot affect a controller input" {
  let s = example()
  let a : @warehouse.Scenario = {
    ..s,
    rows: ["...", "..."],
    settings: { ..s.settings, radius: 1, },
  }
  let b : @warehouse.Scenario = {
    ..a,
    rows: ["...", "..#"],
    jobs: [s.jobs[0], { ..s.jobs[0], release: 8, }],
  }
  let left = @warehouse.World::new(a)
  let right = @warehouse.World::new(b)
  assert_true(left.observation(0) == right.observation(0))
  let act = [@warehouse.act(Wait)]
  assert_true(left.step(act).observations == right.step(act).observations)
  assert_true(left.frame().metrics.tasks != right.frame().metrics.tasks)
}
