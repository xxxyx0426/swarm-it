///|
test "both senders collide, then independent alternating controllers deliver equally" {
  let env = channel()
  let bad = @swarm.run(env, (_, _) => _ => true, seed=7, limit=8)
  assert_true(bad.returns == [0.0, 0.0])
  let good = @swarm.run(env, alternate, seed=7, limit=8)
  assert_true(good.returns == [4.0, 4.0])
  assert_true(good.end == Completed)
}
