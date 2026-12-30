///|
/// A memoryless example policy. It can get stuck behind a wall.
fn greedy(input : @wh.Observation) -> @wh.Action {
  guard input.target is Some(goal) else { return @wh.act(Wait) }
  let mut distance = input.position.distance(goal)
  let mut action : @wh.Move = Wait
  let order : Array[@wh.Move] = [East, North, South, West]
  for direction in order {
    let next = input.position.advance(direction)
    if input.tile(next.x - input.position.x, next.y - input.position.y)
      is (Wall | Peer | Gate) {
      continue
    }
    if next.distance(goal) < distance {
      action = direction
      distance = next.distance(goal)
    }
  }
  @wh.act(action)
}

///|
fn example() -> @exp.StressReport raise @swarm.SimError {
  let policy = @exp.custom("greedy", (_, _) => greedy)
  let recipe = { ..@scenarios.standard(), agents: 3, }
  let cases : Array[@exp.Case] = [7, 9].map(seed => {
    seed,
    scenario: recipe.build(seed),
  })
  let plan = {
    ..@exp.default_stress(),
    axes: ["loss", "closures"],
    levels: [0, 50, 100],
  }
  let result = @exp.stress(cases, [@exp.independent(), policy], plan~)
  let trace = result.replay(100, 7, "greedy", policy~)
  ignore(trace.verify(policy~))
  result
}

///|
fn main {
  let report = example() catch { error => abort(error.message()) }
  println(
    @json.to_json(report.points.map(point => point.aggregates)).stringify(),
  )
}
