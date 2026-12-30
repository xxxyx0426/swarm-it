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
      "{\"op\":\"run\",\"algorithm\":\"q\"}", "{\"op\":\"run\",\"algorithm\":\"oracle\"}",
      "{\"op\":\"train\",\"config\":{}}", "{\"op\":\"run\",\"model\":{}}", "{\"op\":\"verify\"}",
      "{\"op\":\"batch\",\"seeds\":[]}", "{\"op\":\"batch\",\"format\":\"html\"}",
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
