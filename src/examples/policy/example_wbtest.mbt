///|
test "local policy enters sweep and replays with its factory" {
  let report = example()
  assert_eq(report.points.length(), 3)
  assert_eq(report.points[2].trials.length(), 4)
  assert_eq(report.points[2].aggregates[1].algorithm, "greedy")
}
