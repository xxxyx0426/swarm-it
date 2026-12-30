///|
test "every catalog entry supports maximum density and changing the seed changes the task" {
  let recipe = @scenarios.standard()
  for layout in ["aisles", "sortation", "crossdock", "open"] {
    let r = { ..recipe, layout, agents: 32, waves: 3, faults: 12, }
    for seed in 0..<30 {
      let s = r.build(seed)
      assert_eq(s.starts.length(), 32)
      assert_eq(s.jobs.length(), 96)
      assert_eq(s.jobs[65].release, 56)
      assert_true(s.closures.length() > 12)
      assert_true(s == r.build(seed))
      assert_true(s.starts != r.build(seed + 1).starts)
    }
  }
}

///|
test "perturbing sensory conditions does not resample tasks and gates" {
  let a = @scenarios.standard()
  let b = {
    ..a,
    settings: { ..a.settings, delay: 3, noise: 30, loss: 20, radius: 1, },
  }
  assert_true({ ..a.build(33), settings: b.settings, } == b.build(33))
  let no_faults = { ..a, faults: 0, }
  let base = a.build(33)
  let clear = no_faults.build(33)
  assert_true(clear.starts == base.starts && clear.jobs == base.jobs)
  assert_eq(clear.closures.length(), 0)
}

///|
test "invalid recipes fail before allocation" {
  let r = @scenarios.standard()
  for
    bad in [
      { ..r, layout: "other", },
      { ..r, agents: 0, },
      { ..r, agents: 33, },
      { ..r, waves: 0, },
      { ..r, interval: 120, },
      { ..r, interval: -1, },
      { ..r, faults: -1, },
      { ..r, faults: 13, },
    ] {
    let ok = try {
      ignore(bad.build(0))
      true
    } catch {
      _ => false
    }
    assert_false(ok)
  }
}
