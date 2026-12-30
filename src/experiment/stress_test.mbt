///|
test "levels nest the same schedule without changing jobs, occlusion or the original" {
  let base = @scenarios.standard()
  let recipe = {
    ..base,
    faults: 4,
    settings: { ..base.settings, noise: 91, delay: 12, dropout: 34, },
  }
  let source = recipe.build(17)
  let before = source.copy()
  let plan = @experiment.default_stress()
  let mut previous : Array[@wh.Closure] = []
  let mut previous_count = -1
  for level in plan.levels {
    let scenario = plan.apply_to(source, level)
    let mut count = 0
    for c in scenario.closures {
      count += c.until - c.start
      assert_true(
        source.closures.any(g => {
          g.cell == c.cell && g.start == c.start && c.until <= g.until
        }),
      )
    }
    for c in previous {
      assert_true(
        scenario.closures.any(g => {
          g.cell == c.cell && g.start == c.start && c.until <= g.until
        }),
      )
    }
    assert_eq(count, 48 * level / 100)
    assert_true(count > previous_count)
    assert_eq(scenario.starts, before.starts)
    assert_eq(scenario.rows, before.rows)
    assert_eq(scenario.jobs, before.jobs)
    assert_eq(scenario.settings.radio, before.settings.radio)
    assert_eq(scenario.settings.occlusion, before.settings.occlusion)
    assert_eq(scenario.settings.horizon, before.settings.horizon)
    assert_eq(scenario.settings.noise, (plan.noise * level + 50) / 100)
    assert_eq(scenario.settings.delay, (plan.delay * level + 50) / 100)
    previous = scenario.closures
    previous_count = count
  }
  assert_eq(previous, before.closures)
  assert_eq(source, before)
  let single = { ..plan, axes: ["loss"], }
  let single_high = single.apply_to(source, 100)
  assert_eq(single_high.settings.loss, plan.loss)
  assert_eq(single_high.settings.delay, 0)
  assert_eq(single_high.settings.noise, 0)
  assert_eq(single_high.settings.dropout, 0)
  assert_eq(single_high.closures.length(), 0)
  single_high.rows[0] = "modified"
  assert_eq(source, before)
}

///|
test "stalls split into resolved, unresolved and not applicable with paired losses retained" {
  let s : @wh.Scenario = {
    rows: [".."],
    starts: [{ x: 0, y: 0, }],
    jobs: [
      {
        agent: 0,
        release: 0,
        pickup: { x: 0, y: 0, },
        dropoff: { x: 1, y: 0, },
      },
    ],
    closures: [],
    settings: { ..@wh.defaults(), horizon: 5, deadlock: 2, },
  }
  let cases : Array[@experiment.Case] = [
    { seed: 7, scenario: s, },
    { seed: 8, scenario: s, },
  ]
  let delayed = @experiment.custom("delayed", (_, _) => {
    o => @wh.act(if o.tick < 2 { Wait } else { East })
  })
  let plan = {
    ..@experiment.default_stress(),
    axes: ["delay"],
    levels: [0, 100],
  }
  let report = @experiment.stress(
    cases,
    [@experiment.independent(), stop(), delayed],
    plan~,
  )
  for point in report.points {
    let independent = point.aggregates[0]
    assert_eq(independent.deadlocks, 0)
    assert_eq(independent.recovery_rate, None)
    let waiting = point.aggregates[1]
    assert_eq(waiting.n, 2)
    assert_eq(waiting.truncated, 2)
    assert_eq(waiting.deadlocks, 2)
    assert_eq(waiting.unresolved, 2)
    assert_eq(waiting.recovery_rate, Some(0.0))
    assert_eq(waiting.delta.completion, 0.0)
    let recovered = point.aggregates[2]
    assert_eq(recovered.recovery_rate, Some(1.0))
    assert_eq(recovered.recoveries, 2)
    assert_eq(recovered.unresolved, 0)
    assert_eq(recovered.mean.completion, 1.0)
  }
  let trace = report.replay(100, 8, "delayed", policy=delayed)
  assert_eq(trace.verify(policy=delayed).recoveries, 1)
}

///|
test "reject ambiguous sweeps and out of range intensities" {
  let plan = @experiment.default_stress()
  let s = @scenarios.standard().build(0)
  for
    p in [
      { ..plan, levels: [25, 100], },
      { ..plan, levels: [0, 20, 20, 100], },
      { ..plan, levels: [0, 101], },
      { ..plan, axes: [], },
      { ..plan, axes: ["gate"], },
      { ..plan, axes: ["noise", "noise"], },
      { ..plan, delay: 33, },
      { ..plan, loss: -1, },
      { ..plan, dropout: 101, },
    ] {
    let rejected = try {
      ignore(p.apply_to(s, 0))
      false
    } catch {
      _ => true
    }
    assert_true(rejected)
  }
}
