///|
fn small_mlp() -> @scenarios.Recipe {
  let r = @scenarios.standard()
  {
    ..r,
    layout: "open",
    agents: 2,
    waves: 1,
    faults: 0,
    settings: { ..r.settings, horizon: 28, radius: 2, },
  }
}

///|
test "mlp training is deterministic, uses negative seeds and updates weights" {
  let r = small_mlp()
  let a = @learn.train_mlp(r, episodes=12)
  let b = @learn.train_mlp(r, episodes=12)
  assert_true(a == b)
  assert_eq(a.net.schema, "swarm-it/mlp-v1")
  assert_eq(a.curve.length(), 12)
  assert_eq(a.curve[0].seed, -1)
  assert_eq(a.curve[11].seed, -12)
  assert_true(a.net.updates > 0)
  assert_eq(a.net.w1.length(), 12)
  assert_true(a.net.w1.all(row => row.length() == 14))
  assert_eq(a.net.b1.length(), 12)
  assert_eq(a.net.w2.length(), 5)
  assert_true(a.net.w2.all(row => row.length() == 12))
  assert_eq(a.net.b2.length(), 5)
  assert_true(a.net.b2.any(x => x != 0.0))
  assert_true(a.net != @learn.train_mlp(r, episodes=1).net)
}

///|
test "frozen neural net survives JSON round trip and isolates caller mutations" {
  let r = small_mlp()
  let result = @learn.train_mlp(r, episodes=10)
  let original = @json.to_json(result.net).stringify()
  let parsed : @learn.Net = @json.from_json(@json.parse(original))
  let policy = parsed.freeze()
  let env = @warehouse.World::new(r.build(44))
  let summary = @swarm.run(
    env.environment(),
    (_, _) => input => policy.act(input),
    seed=44,
    limit=28,
  )
  assert_true(summary.steps > 0 && summary.end != Running)
  assert_eq(@json.to_json(parsed).stringify(), original)
  let obs = env.observations()[0]
  let before_thought = policy.inspect(obs, algorithm="mlp")
  parsed.w1.clear()
  parsed.b1.clear()
  parsed.w2.clear()
  parsed.b2.clear()
  let other = @swarm.run(
    env.environment(),
    (_, _) => input => policy.act(input),
    seed=44,
    limit=28,
  )
  assert_true(summary == other)
  assert_true(policy.inspect(obs, algorithm="mlp") == before_thought)
}

///|
test "bad net shapes, non-finite weights and invalid episode counts are rejected" {
  let r = small_mlp()
  let n = @learn.train_mlp(r, episodes=2).net
  for
    broken in [
      { ..n, schema: "future", },
      { ..n, episodes: 0, },
      { ..n, episodes: 2001, },
      { ..n, updates: 0, },
      { ..n, w1: [], },
      { ..n, w1: Array::make(12, [0.0]), },
      { ..n, b1: [0.0], },
      { ..n, w2: [], },
      { ..n, w2: Array::make(5, [0.0]), },
      { ..n, b2: [0.0], },
    ] {
    let valid = try {
      ignore(broken.freeze())
      true
    } catch {
      _ => false
    }
    assert_false(valid)
  }
  n.w1[0][0] = 0.0 / 0.0
  let nan_ok = try {
    ignore(n.freeze())
    true
  } catch {
    _ => false
  }
  assert_false(nan_ok)
  n.w1[0][0] = 1.0 / 0.0
  let inf_ok = try {
    ignore(n.freeze())
    true
  } catch {
    _ => false
  }
  assert_false(inf_ok)
  for bad_ep in [0, -3, 2001] {
    let ok = try {
      ignore(@learn.train_mlp(r, episodes=bad_ep))
      true
    } catch {
      _ => false
    }
    assert_false(ok)
  }
}

///|
test "sensory features, state_index and forward-pass Thought invariants hold" {
  let r = small_mlp()
  let net = @learn.train_mlp(r, episodes=8).net
  let tab = @learn.train(r, episodes=8).model
  let frozen = net.freeze()
  let obs : @warehouse.Observation = {
    id: 1,
    tick: 5,
    width: 9,
    height: 7,
    position: { x: 0, y: 3, },
    target: Some({ x: 3, y: 1, }),
    carrying: true,
    last: WallHit,
    stall: 2,
    recovery: false,
    radius: 1,
    tiles: [
      Unknown,
      Gate,
      Floor,
      Unknown,
      SelfCell,
      Peer,
      Unknown,
      Floor,
      Floor,
    ],
    messages: [
      {
        sender: 0,
        sent: 4,
        position: { x: 0, y: 5, },
        target: { x: 0, y: 4, },
      },
    ],
  }
  let x = @learn.features(obs)
  assert_eq(x.length(), 14)
  assert_eq(@learn.feature_names().length(), 14)
  assert_true((x[0] - 2.0 / 6.0).abs() < 1.0e-12)
  assert_eq(x[1], 0.5)
  assert_eq(x[2], 0.0)
  assert_eq(x[3], 0.0)
  assert_eq(x[4], 1.0)
  assert_eq(x[5], 0.0)
  assert_eq(x[6], 0.0)
  assert_eq(x[7], 1.0)
  assert_eq(x[8], 0.0)
  assert_eq(x[9], 1.0)
  assert_eq(x[10], 1.0)
  assert_eq(x[11], 0.0)
  assert_eq(x[12], 1.0)
  assert_eq(x[13], 1.0)

  let thought = frozen.inspect(
    obs,
    algorithm="mlp",
    recorded=East,
    intent=North,
    tabular=tab,
  )
  assert_eq(thought.schema, "swarm-it/thought-v1")
  assert_eq(thought.algorithm, "mlp")
  assert_eq(thought.tick, 5)
  assert_eq(thought.agent, 1)
  assert_true(thought.has_target)
  assert_eq(thought.features, @learn.feature_names())
  assert_eq(thought.inputs, x)
  assert_eq(thought.pre_hidden.length(), 12)
  assert_eq(thought.hidden.length(), 12)
  assert_eq(thought.q_values.length(), 5)
  assert_eq(thought.probs.length(), 5)
  let mut sum = 0.0
  for p in thought.probs {
    assert_true(p > 0.0 && p <= 1.0)
    sum += p
  }
  assert_true((sum - 1.0).abs() < 1.0e-12)
  assert_eq(thought.chosen, frozen.act(obs).direction)
  assert_eq(thought.recorded, Some(East))
  assert_eq(thought.intent, Some(North))
  assert_eq(thought.tabular_state, @learn.state_index(obs))
  assert_true(thought.tabular_state is Some(_))
  assert_true(thought.tabular_q is Some(q_row) && q_row.length() == 5)

  let idle = { ..obs, target: None, last: Waited, stall: 3, }
  assert_eq(@learn.state_index(idle), None)
  assert_eq(frozen.act(idle), @warehouse.act(Wait))
  let idle_thought = frozen.inspect(idle, algorithm="mlp", tabular=tab)
  assert_false(idle_thought.has_target)
  assert_eq(idle_thought.chosen, Wait)
  assert_eq(idle_thought.tabular_state, None)
  assert_eq(idle_thought.tabular_q, None)
  assert_eq(idle_thought.inputs[13], 0.5)
}

///|
test "mlp training improves held-out task completion on a small open layout" {
  let base = @scenarios.standard()
  let r : @scenarios.Recipe = {
    layout: "open",
    agents: 4,
    waves: 1,
    interval: 0,
    faults: 0,
    settings: { ..base.settings, radius: 1, radio: 0, horizon: 48, },
  }
  let early = @learn.train_mlp(r, episodes=1).net.freeze()
  let trained = @learn.train_mlp(r, episodes=80).net.freeze()
  let mut early_completion = 0.0
  let mut trained_completion = 0.0
  for seed in 0..<12 {
    let scenario = r.build(seed)
    let w1 = @warehouse.World::new(scenario, seed~)
    ignore(
      @swarm.run(
        w1.environment(),
        (_, _) => o => early.act(o),
        seed~,
        limit=r.settings.horizon,
      ),
    )
    early_completion += w1.metrics().completion
    let w2 = @warehouse.World::new(scenario, seed~)
    ignore(
      @swarm.run(
        w2.environment(),
        (_, _) => o => trained.act(o),
        seed~,
        limit=r.settings.horizon,
      ),
    )
    trained_completion += w2.metrics().completion
  }
  assert_true(trained_completion > early_completion + 6.0)
  assert_true(trained_completion / 12.0 >= 0.70)
}
