///|
/// One shared table, trained with decentralized observations. Negative seeds
/// -1 through -episodes are reserved for these rollouts.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Model {
  schema : String
  recipe : @scenarios.Recipe
  episodes : Int32
  updates : Int32
  q : Array[Array[Double]]
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Point {
  seed : Int32
  epsilon : Int32
  steps : Int32
  reward : Double
  completion : Double
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Training {
  model : Model
  curve : Array[Point]
}

///|
let choices : ReadOnlyArray[@warehouse.Move] = [North, East, South, West, Wait]

///|
fn column(direction : @warehouse.Move) -> Int32 {
  match direction {
    North => 0
    East => 1
    South => 2
    West => 3
    Wait => 4
  }
}

///|
const STATES = 288

///|
const SCHEMA = "swarm-it/tabular-v1"

///|
fn state(o : @warehouse.Observation, goal : @warehouse.Pos) -> Int32 {
  let x = (goal.x - o.position.x).clamp(min=-1, max=1) + 1
  let y = (goal.y - o.position.y).clamp(min=-1, max=1) + 1
  let mut bits = 0
  for i in 0..<4 {
    let q = o.position.advance(choices[i])
    if !q.inside(o.width, o.height) ||
      o.tile(q.x - o.position.x, q.y - o.position.y) is (Wall | Peer | Gate) {
      bits = bits | (1 << i)
    }
  }
  (y * 3 + x) * 32 + bits * 2 + (if o.last.rejected() { 1 } else { 0 })
}

///|
pub fn state_index(o : @warehouse.Observation) -> Int32? {
  match o.target {
    Some(goal) => Some(state(o, goal))
    None => None
  }
}

///|
fn best(row : Array[Double]) -> Int32 {
  let mut at = 0
  for i in 1..<row.length() {
    if row[i] > row[at] {
      at = i
    }
  }
  at
}

///|
fn decide(
  q : Array[Array[Double]],
  o : @warehouse.Observation,
  seed : Int32,
  epsilon : Int32,
) -> @warehouse.Action {
  guard o.target is Some(goal) else { return @warehouse.act(Wait) }
  let i = if epsilon > 0 &&
    @swarm.sample(seed, o.tick, o.id, 0, 150) % 100 < epsilon {
    @swarm.sample(seed, o.tick, o.id, 0, 151) % choices.length()
  } else {
    best(q[state(o, goal)])
  }
  @warehouse.act(choices[i])
}

///|
/// Opaque read-only copy for evaluation. No exploration, online updates or
/// controller memory can flow between evaluation episodes.
struct Frozen {
  q : Array[Array[Double]]
}

///|
pub fn Model::freeze(self : Model) -> Frozen raise @swarm.SimError {
  self.recipe.validate()
  guard self.schema == SCHEMA &&
    self.episodes > 0 &&
    self.episodes <= 2000 &&
    self.updates > 0 &&
    self.q.length() == STATES &&
    self.q.all(row => {
      row.length() == choices.length() && row.all(x => x.is_finite())
    }) else {
    raise @swarm.Invalid(
      "expected a trained swarm-it/tabular-v1 model with 288 x 5 finite values",
    )
  }
  { q: self.q.map(row => row.copy()), }
}

///|
pub fn Frozen::act(
  self : Frozen,
  input : @warehouse.Observation,
) -> @warehouse.Action {
  decide(self.q, input, 0, 0)
}

///|
/// Sequential tabular Q updates after each joint action. Both completion
/// and time-limit truncation have zero continuation value in this finite task.
pub fn train(
  recipe : @scenarios.Recipe,
  episodes~ : Int32,
) -> Training raise @swarm.SimError {
  recipe.validate()
  guard episodes > 0 && episodes <= 2000 else {
    raise @swarm.Invalid("episodes must be 1..2000")
  }
  let q = Array::makei(STATES, _ => Array::make(5, 0.0))
  let curve : Array[Point] = []
  let mut updates = 0
  for episode in 0..<episodes {
    let seed = -1 - episode
    let epsilon = 35 - 32 * episode / (episodes - 1).max(1)
    let world = @warehouse.World::new(recipe.build(seed), seed~)
    let result = @swarm.run(
      world.environment(),
      (_, policy_seed) => input => decide(q, input, policy_seed, epsilon),
      seed~,
      limit=recipe.settings.horizon,
      feedback=(_, before, action, reward, after, end) => {
        if before.target is Some(goal) {
          let row = q[state(before, goal)]
          let a = column(action.direction)
          let future = if end == Running && after.target is Some(next) {
            let other = q[state(after, next)]
            other[best(other)]
          } else {
            0.0
          }
          row[a] += 0.22 * (reward + 0.92 * future - row[a])
          updates += 1
        }
      },
    )
    let mut reward = 0.0
    for value in result.returns {
      reward += value
    }
    curve.push({
      seed,
      epsilon,
      steps: result.steps,
      reward,
      completion: world.metrics().completion,
    })
  }
  { model: { schema: SCHEMA, recipe, episodes, updates, q, }, curve, }
}
