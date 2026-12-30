///|
test "two independent policies act on one tick and receive individual returns" {
  let env : @swarm-it.Environment[Int32, Int32] = {
    reset: seed => [seed, seed + 1],
    step: actions => {
      guard actions == [10, 12] else { raise Invalid("wrong actions") }
      { observations: [3, 5], rewards: [1.0, -2.0], end: Completed, }
    },
  }
  let summary = @swarm-it.run(
    env,
    (id, _seed) => obs => obs + id,
    seed=10,
    limit=5,
  )
  assert_eq(summary.steps, 1)
  assert_true(summary.returns == [1.0, -2.0])
  assert_true(summary.end == Completed)
}

///|
test "a runner limit stops an endless environment and reaches the feedback callback" {
  let env : @swarm-it.Environment[Int32, Int32] = {
    reset: _ => [0],
    step: a => { observations: [a[0]], rewards: [2.0], end: Running, },
  }
  let endings = []
  let summary = @swarm-it.run(env, (_, _) => n => n + 1, seed=1, limit=3, feedback=(
    _,
    before,
    a,
    _,
    after,
    end,
  ) => {
    if before + 1 != a || after != a {
      abort("wrong feedback")
    }
    endings.push(end)
  })
  assert_true(endings == [Running, Running, Truncated])
  assert_true(summary.end == Truncated)
  assert_eq(summary.returns[0], 6.0)
}

///|
test "invalid runner inputs and malformed transition lengths are rejected" {
  let env : @swarm-it.Environment[Int32, Int32] = {
    reset: n => Array::make(n, 0),
    step: _ => { observations: [0], rewards: [], end: Completed, },
  }
  for (seed, limit) in [(0, 1), (2, 3), (1, 0), (1, 1)] {
    let result = Ok(@swarm-it.run(env, (_, _) => _ => 0, seed~, limit~)) catch {
      e => Err(e)
    }
    match result {
      Err(Invalid(_)) => assert_true(seed == 0 || limit == 0)
      Err(WrongSize(expected~, actual~)) => {
        assert_eq(expected, seed)
        assert_eq(actual, seed - 1)
      }
      _ => fail("accepted a malformed environment")
    }
  }
}

///|
test "addressed samples do not depend on call order" {
  let a = @swarm-it.sample(-1, 1, 2, 3, 4)
  let b = @swarm-it.sample(-1, 1, 2, 3, 5)
  assert_true(a != b && b >= 0)
  assert_eq(@swarm-it.sample(-1, 1, 2, 3, 4), a)
}

///|
test "an environment can consume the joint action without rewriting learning feedback" {
  let env : @swarm-it.Environment[Int32, Int32] = {
    reset: _ => [2, 7],
    step: actions => {
      actions.clear()
      { observations: [0, 0], rewards: [1.0, 1.0], end: Completed, }
    },
  }
  let heard = []
  ignore(
    @swarm-it.run(env, (_, _) => n => n + 3, seed=4, limit=1, feedback=(
      _,
      _,
      chosen,
      _,
      _,
      _,
    ) => heard.push(chosen)),
  )
  assert_true(heard == [5, 10])
}
