///|
fn[E : @marl.ParallelEnv] parallel(env : E) -> Unit raise {
  assert_eq(env.n_agents(), 2)
  let start = env.reset_all()
  assert_eq(start.length(), 2)
  assert_eq(start[0].length(), 15)
  let (_, rewards, done, truncated) = env.step_all([4, 4])
  assert_eq(rewards.length(), 2)
  assert_eq(done, [false, false])
  assert_eq(truncated, [true, true])
  assert_eq(env.reset_all(), start)
}

///|
fn[E : @marl.MultiEnv] multi(env : E) -> Unit raise {
  assert_eq(env.num_agents(), 2)
  let start = env.reset()
  let (_, scores, ended) = env.step([4, 4])
  assert_eq(start.length(), scores.length())
  assert_true(ended)
}

///|
test "MoonRL generic consumers use actual parallel and multi interfaces" {
  let standard = @scenarios.standard()
  let config = {
    ..standard,
    agents: 2,
    waves: 1,
    settings: { ..standard.settings, horizon: 1, },
  }
  let env = @adapter.Adapter::new(config.build(2), seed=2)
  parallel(env)
  multi(env)
  assert_eq(env.metrics().steps, 1)
}

///|
test "completion agrees with warehouse and invalid inputs are atomic" {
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
    settings: { ..@wh.defaults(), horizon: 5, },
  }
  let env = @adapter.Adapter::new(s, seed=5)
  let world = @wh.World::new(s, seed=5)
  assert_eq(
    @marl.ParallelEnv::reset_all(env),
    world.observations().map(@adapter.encode),
  )
  let (invalid, _, _, _) = @marl.ParallelEnv::step_all(env, [5])
  assert_true(invalid.is_empty())
  assert_true(env.last_error() is Some(_))
  assert_eq(env.metrics().steps, 0)
  for i in [4, 1] {
    let (obs, rewards, done, cut) = @marl.ParallelEnv::step_all(env, [i])
    let t = world.step([@adapter.action(i)])
    assert_eq(obs, t.observations.map(@adapter.encode))
    assert_eq(rewards, t.rewards)
    assert_eq(done, [i == 1])
    assert_eq(cut, [false])
    assert_eq(env.metrics(), world.metrics())
  }
  let p = @adapter.policy("linear_east", (_, _) => {
    row => @wh.act(if row[1] > 0.0 { East } else { Wait })
  })
  assert_eq(@exp.record(s, p, seed=5).verify(policy=p).completed, 1)
}
