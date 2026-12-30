///|
fn example() -> @warehouse.Scenario {
  let a : @warehouse.Pos = { x: 0, y: 0, }
  let b : @warehouse.Pos = { x: 2, y: 0, }
  {
    rows: ["..."],
    starts: [a],
    jobs: [{ agent: 0, release: 0, pickup: a, dropoff: b, }],
    closures: [],
    settings: @warehouse.defaults(),
  }
}

///|
test "scenario rejects invalid geometry and unavailable jobs" {
  let s = example()
  s.validate()
  let p = s.starts[0]
  let j = s.jobs[0]
  for
    invalid in [
      { ..s, rows: [], },
      { ..s, rows: [""], },
      { ..s, rows: ["...", ".."], },
      { ..s, rows: ["..X"], },
      { ..s, rows: [".#."], },
      { ..s, starts: [], },
      { ..s, starts: [p, p], },
      { ..s, starts: [{ x: -1, y: 0, }], },
      { ..s, jobs: [], },
      { ..s, jobs: [{ ..j, agent: 1, }], },
      { ..s, jobs: [{ ..j, dropoff: p, }], },
      { ..s, jobs: [{ ..j, release: 1, }, j], },
      { ..s, jobs: [{ ..j, release: 120, }], },
      { ..s, closures: [{ cell: p, start: 3, until: 3, }], },
      { ..s, settings: { ..s.settings, noise: -1, }, },
      { ..s, settings: { ..s.settings, delay: 33, }, },
      { ..s, settings: { ..s.settings, radius: 9, }, },
      { ..s, settings: { ..s.settings, loss: 101, }, },
    ] {
    let ok = try {
      invalid.validate()
      true
    } catch {
      _ => false
    }
    assert_false(ok)
  }
}

///|
test "scenario copies have independent event lists" {
  let s = example()
  let other = s.copy()
  other.rows[0] = "###"
  other.starts.clear()
  other.jobs.clear()
  other.closures.push({ cell: s.starts[0], start: 0, until: 1, })
  assert_true(s == example())
}
