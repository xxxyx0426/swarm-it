///|
fn fixture() -> @wh.Scenario raise @swarm.SimError {
  let recipe = @scenarios.standard()
  {
    ..recipe,
    agents: 4,
    interval: 12,
    settings: {
      ..recipe.settings,
      horizon: 40,
      delay: 1,
      noise: 6,
      loss: 10,
      dropout: 12,
    },
  }.build(72)
}

///|
fn replay_error(trace : @experiment.Trace) -> String {
  try {
    ignore(trace.verify())
    ""
  } catch {
    error => error.message()
  }
}

///|
test "a trace round trips including noisy local views, delayed packets and closures" {
  let scenario = fixture()
  let trace = @experiment.record(scenario, @experiment.coordinated(), seed=72)
  let replay : @experiment.Trace = @json.from_json(
    @json.parse(@json.to_json(trace).stringify()),
  )
  assert_true(trace == replay)
  assert_true(
    replay.verify() == trace.records[trace.records.length() - 1].frame.metrics,
  )
  assert_true(
    trace == @experiment.record(scenario, @experiment.coordinated(), seed=72),
  )
  assert_true(
    trace.records.any(row => row.views.any(v => !v.messages.is_empty())),
  )
  assert_true(trace.records.any(row => !row.frame.closed.is_empty()))
  scenario.jobs.clear()
  assert_true(!trace.scenario.jobs.is_empty())
}

///|
test "the first divergent tick is reported and truncated logs cannot pass" {
  let trace = @experiment.record(fixture(), @experiment.independent(), seed=8)
  let original = trace.records[2]
  trace.records[2] = { ..original, rewards: [], }
  assert_eq(replay_error(trace), "replay diverged at tick 2 in rewards")
  trace.records[2] = { ..original, views: [], }
  assert_eq(replay_error(trace), "replay diverged at tick 2 in observations")
  trace.records[2] = { ..original, actions: [], }
  assert_eq(replay_error(trace), "unexpected actions at tick 2")
  trace.records[2] = { ..original, frame: { ..original.frame, robots: [], }, }
  assert_eq(replay_error(trace), "replay diverged at tick 2 in robots")
  trace.records[2] = original
  assert_true(replay_error({ ..trace, returns: [], }) != "")
  assert_true(replay_error({ ..trace, schema: "future", }) != "")
  ignore(trace.records.pop())
  assert_eq(replay_error(trace), "incomplete trace")
}

///|
test "a custom strategy can mutate its own input without changing recorded views" {
  let custom = @experiment.custom("park", (_, _) => {
    o => {
      o.tiles.clear()
      o.messages.clear()
      @wh.act(Wait)
    }
  })
  let trace = @experiment.record(fixture(), custom, seed=17)
  let m = trace.verify()
  assert_eq(m.completed, 0)
  assert_eq(m.deadlocks, 4)
  assert_true(trace.records[0].views[0].tiles.length() > 0)
  assert_true(trace.verify(policy=custom) == m)
  let supported = try {
    ignore(trace.audit())
    true
  } catch {
    _ => false
  }
  assert_false(supported)
}

///|
test "policy audit checks decisions beyond physical replay consistency" {
  let trace = @experiment.record(fixture(), @experiment.coordinated(), seed=8)
  assert_true(trace.verify() == trace.audit())
  let mislabeled = { ..trace, algorithm: "independent", }
  assert_true(mislabeled.verify() == trace.verify())
  let msg = try {
    ignore(mislabeled.audit())
    ""
  } catch {
    e => e.message()
  }
  assert_true(msg.contains("policy diverged at tick 1"))
  assert_eq(replay_error({ ..trace, seed: 0, }), "inconsistent policy seeds")
}

///|
test "a saved Q policy stays reproducible after the caller edits the training result" {
  let r = @scenarios.standard()
  let training = @learn.train(
    { ..r, waves: 1, agents: 2, layout: "open", },
    episodes=5,
  )
  let controller = @experiment.trained(training.model)
  training.model.q.clear()
  let trace = @experiment.record(fixture(), controller, seed=0)
  let report = @experiment.benchmark(r, [1], [controller])
  assert_true(trace.model == report.model)
  guard report.model is Some(model) else { fail("model omitted") }
  model.q.clear()
  assert_true(trace.verify() == trace.audit())
}

///|
test "bounded replay refuses dense fan-out but metrics can still run" {
  let cells : Array[@wh.Pos] = Array::makei(64, x => { x, y: 0, })
  let scenario : @wh.Scenario = {
    rows: [String::from_array(Array::make(64, '.'))],
    starts: cells,
    jobs: cells.mapi((i, p) => {
      agent: i,
      pickup: p,
      dropoff: cells[63 - i],
      release: 0,
    }),
    settings: { ..@wh.defaults(), radius: 0, radio: 128, horizon: 80, },
    closures: [],
  }
  let sender = @experiment.custom("broadcast", (_, _) => {
    _ => @wh.act(Wait, intent=Wait)
  })
  let msg = try {
    ignore(@experiment.record(scenario, sender, seed=8))
    ""
  } catch {
    e => e.message()
  }
  assert_true(msg.contains("trace budget exceeded"))
  let report = @experiment.paired([{ seed: 8, scenario, }], [sender])
  assert_eq(report.trials[0].metrics.steps, 80)
}
