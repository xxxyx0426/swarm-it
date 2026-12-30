///|
fn stop() -> @experiment.Policy raise @swarm.SimError {
  @experiment.custom("always_wait", (_, _) => _ => @wh.act(Wait))
}

///|
test "order, extra random consumption and repeated evaluation cannot alter a paired workload" {
  let r = @scenarios.standard()
  let recipe = {
    ..r,
    agents: 5,
    settings: { ..r.settings, noise: 12, loss: 8, delay: 2, horizon: 60, },
  }
  let seeds = [3, 5, 8, 13, 21]
  let a = @experiment.independent()
  let b = @experiment.coordinated()
  let noisy = @experiment.custom("waste_rng", (id, seed) => {
    let decide = @policies.independent(id, seed)
    o => {
      for i in 0..<40 {
        ignore(@swarm.sample(seed, o.tick, id, i, 10))
      }
      decide(o)
    }
  })
  let x = @experiment.benchmark(recipe, seeds, [a, b, noisy])
  let y = @experiment.benchmark(recipe, seeds, [b, a])
  assert_true(x.cases == y.cases)
  assert_eq(x.trials.length(), 15)
  for i, c in x.cases {
    let solo = x.trials[i * 3]
    let team = x.trials[i * 3 + 1]
    assert_true(solo == y.trials[i * 2 + 1])
    assert_true(team == y.trials[i * 2])
    assert_true(solo == { ..x.trials[i * 3 + 2], algorithm: a.name, })
    assert_true(
      team.metrics == @experiment.record(c.scenario, b, seed=c.seed).verify(),
    )
    assert_eq(x.comparisons[0].deltas[i].seed, c.seed)
    assert_eq(
      x.comparisons[0].deltas[i].difference.completion,
      team.metrics.completion - solo.metrics.completion,
    )
  }
  assert_eq(x.comparisons[1].ties, 5)
  assert_eq(x.comparisons[1].mean.attempts, 0.0)
  assert_true(x == @experiment.paired(x.cases, [a, b, noisy]))
}

///|
test "exact paired statistics count failures with no survivor filtering" {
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
    settings: { ..@wh.defaults(), horizon: 3, deadlock: 2, },
  }
  let cases : Array[@experiment.Case] = [
    { seed: 1, scenario: s, },
    { seed: 2, scenario: s, },
  ]
  let result = @experiment.paired(cases, [stop(), @experiment.independent()])
  assert_eq(result.aggregates[0].truncated, 2)
  assert_eq(result.aggregates[1].truncated, 0)
  let diff = result.comparisons[0]
  assert_eq(diff.wins, 2)
  assert_eq(diff.mean.completion, 1.0)
  assert_eq(diff.mean.throughput, 100.0)
  assert_eq(diff.mean.mean_wait, -3.0)
  assert_eq(diff.mean.deadlock_rate, -1.0)
  assert_eq(diff.mean.efficiency, 1.0)
  assert_eq(diff.mean.steps, -2.0)
  assert_true(result.csv().contains("1,always_wait,Truncated,3,1,0,"))
  assert_true(result.csv().contains("2,independent,Completed,1,1,1,"))
}

///|
test "invalid pairing keys and reserved training seeds fail before execution" {
  let recipe = @scenarios.standard()
  let p = stop()
  for
    (seeds, policies) in [
      ([], [p]),
      ([-1], [p]),
      ([1, 1], [p]),
      ([2], []),
      ([1], [p, p]),
    ] {
    let ok = try {
      ignore(@experiment.benchmark(recipe, seeds, policies))
      true
    } catch {
      _ => false
    }
    assert_false(ok)
  }
  for
    bad in ["=formula", "comma,name", "q", "mlp", "independent", "coordinated"] {
    let ok = try {
      ignore(@experiment.custom(bad, p.make))
      true
    } catch {
      _ => false
    }
    assert_false(ok)
  }
}

///|
test "held-out tabular evaluation and independent controllers use the same cases" {
  let standard = @scenarios.standard()
  let recipe = {
    ..standard,
    layout: "open",
    agents: 2,
    waves: 1,
    settings: { ..standard.settings, horizon: 12, },
  }
  let training = @learn.train(recipe, episodes=4)
  let frozen = @experiment.trained(training.model)
  let report = @experiment.benchmark(recipe, [0, 1], [
    frozen,
    @experiment.independent(),
  ])
  assert_eq(report.trials.length(), 4)
  assert_true(report.cases.all(c => training.curve.all(p => p.seed != c.seed)))
  for i, c in report.cases {
    assert_true(
      report.trials[2 * i].metrics ==
      @experiment.record(c.scenario, frozen, seed=c.seed).verify(),
    )
  }
}

///|
test "four-policy paired benchmark preserves both tabular model and neural net" {
  let standard = @scenarios.standard()
  let recipe = {
    ..standard,
    layout: "open",
    agents: 2,
    waves: 1,
    settings: { ..standard.settings, horizon: 12, },
  }
  let q_train = @learn.train(recipe, episodes=4)
  let mlp_train = @learn.train_mlp(recipe, episodes=4)
  let policies = [
    @experiment.independent(),
    @experiment.coordinated(),
    @experiment.trained(q_train.model),
    @experiment.neural(mlp_train.net),
  ]
  let report = @experiment.benchmark(recipe, [0, 1], policies)
  assert_eq(report.trials.length(), 8)
  assert_eq(report.aggregates.length(), 4)
  assert_eq(report.comparisons.length(), 3)
  assert_eq(report.model, Some(q_train.model))
  assert_eq(report.net, Some(mlp_train.net))
  for i, c in report.cases {
    assert_true(
      report.trials[4 * i + 3].metrics ==
      @experiment.record(c.scenario, policies[3], seed=c.seed).audit(),
    )
  }
}
