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

///|
test "Trace::observation matches live world.observations bit-for-bit across a noisy delayed episode" {
  let scenario = fixture()
  let trace = @experiment.record(scenario, @experiment.coordinated(), seed=72)
  let world = @wh.World::new(scenario, seed=72)
  let count = scenario.starts.length()
  for tick in 0..<trace.records.length() {
    let live = world.observations()
    for agent in 0..<count {
      assert_eq(trace.observation(tick, agent), live[agent])
    }
    if tick + 1 < trace.records.length() {
      ignore(world.step(trace.records[tick + 1].actions))
    }
  }
  for
    (bad_tick, bad_agent) in [
      (-1, 0),
      (trace.records.length(), 0),
      (0, -1),
      (0, count),
    ] {
    let ok = try {
      ignore(trace.observation(bad_tick, bad_agent))
      true
    } catch {
      _ => false
    }
    assert_false(ok)
  }
}

///|
test "mlp trace verify, audit, tamper checks, mutation isolation and counterfactual think" {
  let r = @scenarios.standard()
  let small_recipe = { ..r, waves: 1, agents: 2, layout: "open", }
  let training = @learn.train_mlp(small_recipe, episodes=6)
  let saved_copy = @learn.train_mlp(small_recipe, episodes=6).net
  let controller = @experiment.neural(training.net)
  training.net.w1.clear()
  training.net.b1.clear()
  training.net.w2.clear()
  training.net.b2.clear()

  let trace = @experiment.record(fixture(), controller, seed=5)
  let report = @experiment.benchmark(r, [1], [controller])
  assert_true(trace.net == report.net)
  guard report.net is Some(rep_net) else { fail("net omitted from report") }
  rep_net.w1.clear()
  assert_true(trace.verify() == trace.audit())
  let missing_err = try {
    ignore({ ..trace, net: None, }.audit())
    ""
  } catch {
    e => e.message()
  }
  assert_true(missing_err.contains("missing frozen neural net"))

  let other_net = @learn.train_mlp(small_recipe, episodes=1).net
  let mismatch_err = try {
    ignore(trace.verify(policy=@experiment.neural(other_net)))
    ""
  } catch {
    e => e.message()
  }
  assert_eq(mismatch_err, "policy metadata mismatch")
  for tick in 0..<(trace.records.length() - 1) {
    let thought = trace.think(tick, 0)
    assert_eq(thought.algorithm, "mlp")
    assert_eq(thought.recorded, Some(thought.chosen))
    assert_eq(thought.intent, None)
    assert_eq(thought.tabular_q, None)
  }
  let terminal_thought = trace.think(trace.records.length() - 1, 0)
  assert_eq(terminal_thought.recorded, None)
  assert_eq(terminal_thought.intent, None)
  let coord_trace = @experiment.record(
    fixture(),
    @experiment.coordinated(),
    seed=5,
  )
  let no_net_ok = try {
    ignore(coord_trace.think(2, 0))
    true
  } catch {
    _ => false
  }
  assert_false(no_net_ok)

  let probe = coord_trace.think(2, 0, net=saved_copy)
  assert_eq(probe.schema, "swarm-it/thought-v1")
  assert_eq(probe.algorithm, "coordinated")
  assert_eq(probe.tick, 2)
  assert_eq(probe.agent, 0)
  assert_eq(probe.recorded, Some(coord_trace.records[3].actions[0].direction))
  assert_eq(probe.intent, coord_trace.records[3].actions[0].intent)
  let q_model = @learn.train(small_recipe, episodes=5).model
  let q_trace = @experiment.record(
    fixture(),
    @experiment.trained(q_model),
    seed=5,
  )
  let q_probe = q_trace.think(0, 0, net=saved_copy)
  assert_eq(q_probe.algorithm, "q")
  assert_true(q_probe.tabular_state is Some(_))
  assert_true(q_probe.tabular_q is Some(row) && row.length() == 5)
}
