///|
fn small() -> @scenarios.Recipe {
  let r = @scenarios.standard()
  {
    ..r,
    layout: "open",
    agents: 2,
    waves: 1,
    faults: 0,
    settings: { ..r.settings, horizon: 24, radius: 1, },
  }
}

///|
test "training changes action values and reproduces from scratch" {
  let r = small()
  let a = @learn.train(r, episodes=12)
  let b = @learn.train(r, episodes=12)
  assert_true(a == b)
  assert_eq(a.curve.length(), 12)
  assert_eq(a.curve[0].seed, -1)
  assert_eq(a.curve[11].seed, -12)
  assert_true(a.model.updates > 0)
  assert_true(a.model.q.any(row => row.any(x => x != 0.0)))
  assert_true(a.model.q != @learn.train(r, episodes=1).model.q)
}

///|
test "a frozen table survives JSON round trip and evaluating a different seed cannot update it" {
  let r = small()
  let result = @learn.train(r, episodes=8)
  let original = @json.to_json(result.model).stringify()
  let parsed : @learn.Model = @json.from_json(@json.parse(original))
  let policy = parsed.freeze()
  let env = @warehouse.World::new(r.build(44))
  let summary = @swarm.run(
    env.environment(),
    (_, _) => input => policy.act(input),
    seed=44,
    limit=24,
  )
  assert_true(summary.steps > 0 && summary.end != Running)
  assert_eq(@json.to_json(parsed).stringify(), original)
  parsed.q.clear()
  let other = @swarm.run(
    env.environment(),
    (_, _) => input => policy.act(input),
    seed=44,
    limit=24,
  )
  assert_true(summary == other)
}

///|
test "bad model shape, invalid numeric data and empty training are rejected" {
  let r = small()
  let m = @learn.train(r, episodes=2).model
  for
    broken in [
      { ..m, q: [], },
      { ..m, schema: "future", },
      { ..m, episodes: 0, },
    ] {
    let valid = try {
      ignore(broken.freeze())
      true
    } catch {
      _ => false
    }
    assert_false(valid)
  }
  m.q[0][0] = 0.0 / 0.0
  let finite = try {
    ignore(m.freeze())
    true
  } catch {
    _ => false
  }
  assert_false(finite)
  let accepted = try {
    ignore(@learn.train(r, episodes=0))
    true
  } catch {
    _ => false
  }
  assert_false(accepted)
}
