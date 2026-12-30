///|
fn invalid(text : String) -> Bool {
  let response = @driver.dispatch(text)
  response.contains("\"ok\":false") && response.contains("\"error\":")
}

///|
test "unknown flags, duplicate keys, fractional counts and absent policies fail explicitly" {
  for
    text in [
      "{", "[]", "{}", "{\"op\":\"run\",\"op\":\"train\"}", "{\"op\":\"run\",\"seed\":1.2}",
      "{\"op\":\"run\",\"seed\":-1}", "{\"op\":\"run\",\"seed\":4294967297}", "{\"op\":\"run\",\"typo\":true}",
      "{\"op\":\"run\",\"algorithm\":\"q\"}", "{\"op\":\"run\",\"algorithm\":\"mlp\"}",
      "{\"op\":\"run\",\"algorithm\":\"oracle\"}", "{\"op\":\"train\",\"config\":{}}",
      "{\"op\":\"train\",\"algorithm\":\"coordinated\"}", "{\"op\":\"run\",\"model\":{}}",
      "{\"op\":\"run\",\"net\":{}}", "{\"op\":\"run\",\"algorithm\":\"q\",\"net\":{}}",
      "{\"op\":\"run\",\"algorithm\":\"mlp\",\"net\":{},\"model\":{}}", "{\"op\":\"verify\"}",
      "{\"op\":\"think\"}", "{\"op\":\"think\",\"trace\":{},\"net\":{},\"model\":{}}",
      "{\"op\":\"think\",\"trace\":{},\"tick\":0.5}", "{\"op\":\"batch\",\"seeds\":[]}",
      "{\"op\":\"batch\",\"net\":{}}", "{\"op\":\"batch\",\"algorithms\":[\"independent\",\"mlp\"],\"net\":{},\"model\":{}}",
      "{\"op\":\"batch\",\"algorithms\":[\"a\",\"b\",\"c\",\"d\",\"e\"]}", "{\"op\":\"batch\",\"format\":\"html\"}",
      "{\"op\":\"other\"}",
    ] {
    assert_true(invalid(text), msg=text)
  }
}

///|
test "strict config decoding catches a misspelled sensor option" {
  let config = @driver.execute({ "op": "defaults" })
  let bad = config
    .stringify()
    .replace(old="\"radius\":3", new="\"radius\":3,\"raduis\":1")
  assert_true(invalid("{\"op\":\"run\",\"config\":" + bad + "}"))
}

///|
test "reloading a materialized scenario is equivalent to generating it at run time" {
  let config = @driver.execute({ "op": "generate", "seed": 109 })
  let a = @driver.execute({ "op": "run", "seed": 109, "config": config })
  let b = @driver.execute({ "op": "run", "seed": 109 })
  assert_true(a == b)
  let result = @driver.execute({ "op": "verify", "trace": a })
  assert_true(result is Object(fields) && fields.contains("completion"))
}

///|
test "both export formats use one report and reject unknown policies" {
  let output = @driver.execute({ "op": "batch", "seeds": [7], "format": "both" })
  guard output is Object(fields) else { fail("expected a report and CSV") }
  assert_true(
    fields.get("csv") ==
    Some(@driver.execute({ "op": "batch", "seeds": [7], "format": "csv" })),
  )
  assert_true(
    fields.get("report") ==
    Some(@driver.execute({ "op": "batch", "seeds": [7] })),
  )
}

///|
test "mlp training, run weight wrappers and think command round-trip through execute" {
  let trained = @driver.execute({
    "op": "train",
    "algorithm": "mlp",
    "episodes": 3,
  })
  guard trained is Object(tf) && tf.get("net") is Some(bare_net) else {
    fail("expected net wrapper from train")
  }
  let via_net = @driver.execute({
    "op": "run",
    "seed": 11,
    "algorithm": "mlp",
    "net": trained,
  })
  let via_model = @driver.execute({
    "op": "run",
    "seed": 11,
    "algorithm": "mlp",
    "model": bare_net,
  })
  assert_true(via_net == via_model)
  let thought = @driver.execute({
    "op": "think",
    "trace": via_net,
    "tick": 1,
    "agent": 0,
  })
  assert_true(
    thought is Object(th) &&
    th.get("schema") == Some(Json::string("swarm-it/thought-v1")),
  )
  let coord = @driver.execute({ "op": "run", "seed": 11 })
  let missing_net = @driver.dispatch(
    ({ "op": "think", "trace": coord } : Json).stringify(),
  )
  assert_true(missing_net.contains("\"ok\":false"))
  let probed = @driver.execute({
    "op": "think",
    "trace": coord,
    "tick": 1,
    "agent": 0,
    "model": trained,
  })
  assert_true(
    probed is Object(pr) &&
    pr.get("algorithm") == Some(Json::string("coordinated")),
  )
}
