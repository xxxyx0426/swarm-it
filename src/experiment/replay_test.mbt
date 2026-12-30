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
  let custom : @experiment.Policy = {
    name: "park",
    make: (_, _) => {
      o => {
        o.tiles.clear()
        o.messages.clear()
        @wh.act(Wait)
      }
    },
  }
  let trace = @experiment.record(fixture(), custom, seed=17)
  let m = trace.verify()
  assert_eq(m.completed, 0)
  assert_eq(m.deadlocks, 4)
  assert_true(trace.records[0].views[0].tiles.length() > 0)
}
