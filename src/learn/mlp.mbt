///|
const MLP_SCHEMA = "swarm-it/mlp-v1"

///|
const THOUGHT_SCHEMA = "swarm-it/thought-v1"

///|
const INPUTS = 14

///|
const HIDDEN = 12

///|
const ACTIONS = 5

///|
/// Shared two-layer neural value network trained with local observations.
/// All operations use pure IEEE-754 arithmetic for cross-target parity.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Net {
  schema : String
  recipe : @scenarios.Recipe
  episodes : Int32
  updates : Int32
  w1 : Array[Array[Double]]
  b1 : Array[Double]
  w2 : Array[Array[Double]]
  b2 : Array[Double]
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct NetTraining {
  net : Net
  curve : Array[Point]
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Thought {
  schema : String
  algorithm : String
  tick : Int32
  agent : Int32
  has_target : Bool
  features : Array[String]
  inputs : Array[Double]
  pre_hidden : Array[Double]
  hidden : Array[Double]
  q_values : Array[Double]
  probs : Array[Double]
  chosen : @warehouse.Move
  recorded : @warehouse.Move?
  intent : @warehouse.Move?
  tabular_state : Int32?
  tabular_q : Array[Double]?
}

///|
fn activate(z : Double) -> Double {
  z / (1.0 + z.abs())
}

///|
fn activate_grad(z : Double) -> Double {
  let d = 1.0 + z.abs()
  1.0 / (d * d)
}

///|
fn exp_det(u : Double) -> Double {
  let s = u / 16.0
  let p0 = 1.0 +
    s *
    (
      1.0 +
      s /
      2.0 *
      (
        1.0 +
        s /
        3.0 *
        (
          1.0 +
          s /
          4.0 *
          (1.0 + s / 5.0 * (1.0 + s / 6.0 * (1.0 + s / 7.0 * (1.0 + s / 8.0))))
        )
      )
    )
  let p1 = p0 * p0
  let p2 = p1 * p1
  let p3 = p2 * p2
  p3 * p3
}

///|
fn softmax(q_values : Array[Double]) -> Array[Double] {
  let max_q = q_values[best(q_values)]
  let weights = q_values.map(q => {
    let u = ((q - max_q) * 2.5).clamp(min=-12.0, max=0.0)
    exp_det(u)
  })
  let mut sum = 0.0
  for w in weights {
    sum += w
  }
  weights.map(w => w / sum)
}

///|
pub fn feature_names() -> Array[String] {
  [
    "goal_north", "goal_east", "goal_south", "goal_west", "wall_north", "wall_east",
    "wall_south", "wall_west", "peer_north", "peer_east", "peer_south", "peer_west",
    "carrying", "stalled",
  ]
}

///|
pub fn features(o : @warehouse.Observation) -> Array[Double] {
  let out = Array::make(INPUTS, 0.0)
  if o.target is Some(goal) {
    let dx = goal.x - o.position.x
    let dy = goal.y - o.position.y
    if dy < 0 {
      out[0] = (-dy).to_double().min(6.0) / 6.0
    }
    if dx > 0 {
      out[1] = dx.to_double().min(6.0) / 6.0
    }
    if dy > 0 {
      out[2] = dy.to_double().min(6.0) / 6.0
    }
    if dx < 0 {
      out[3] = (-dx).to_double().min(6.0) / 6.0
    }
  }
  for i in 0..<4 {
    let q = o.position.advance(choices[i])
    let inside = q.inside(o.width, o.height)
    let tile = o.tile(q.x - o.position.x, q.y - o.position.y)
    if !inside || tile is (Wall | Gate) {
      out[4 + i] = 1.0
    }
    if inside && (tile is Peer || o.messages.any(m => m.target == q)) {
      out[8 + i] = 1.0
    }
  }
  out[12] = if o.carrying { 1.0 } else { 0.0 }
  out[13] = if o.last.rejected() {
    1.0
  } else {
    (o.stall.to_double() / 6.0).min(1.0)
  }
  out
}

///|
fn forward(
  w1 : Array[Array[Double]],
  b1 : Array[Double],
  w2 : Array[Array[Double]],
  b2 : Array[Double],
  x : Array[Double],
) -> (Array[Double], Array[Double], Array[Double]) {
  let z1 = Array::make(HIDDEN, 0.0)
  let h = Array::make(HIDDEN, 0.0)
  for j in 0..<HIDDEN {
    let mut sum = b1[j]
    let row = w1[j]
    for k in 0..<INPUTS {
      sum += row[k] * x[k]
    }
    z1[j] = sum
    h[j] = activate(sum)
  }
  let q_out = Array::make(ACTIONS, 0.0)
  for a in 0..<ACTIONS {
    let mut sum = b2[a]
    let row = w2[a]
    for j in 0..<HIDDEN {
      sum += row[j] * h[j]
    }
    q_out[a] = sum
  }
  (z1, h, q_out)
}

///|
fn decide_mlp(
  w1 : Array[Array[Double]],
  b1 : Array[Double],
  w2 : Array[Array[Double]],
  b2 : Array[Double],
  o : @warehouse.Observation,
  seed : Int32,
  epsilon : Int32,
) -> @warehouse.Action {
  guard o.target is Some(_) else { return @warehouse.act(Wait) }
  let i = if epsilon > 0 &&
    @swarm.sample(seed, o.tick, o.id, 0, 152) % 100 < epsilon {
    @swarm.sample(seed, o.tick, o.id, 0, 153) % choices.length()
  } else {
    let (_, _, q_out) = forward(w1, b1, w2, b2, features(o))
    best(q_out)
  }
  @warehouse.act(choices[i])
}

///|
fn init_weight(row : Int32, col : Int32, layer : Int32) -> Double {
  let raw = @swarm.sample(-777, row, col, layer, 160)
  (raw.to_double() / 1073741824.0 - 1.0) * 0.20
}

///|
/// Opaque read-only copy of neural weights for deterministic evaluation.
struct FrozenNet {
  w1 : Array[Array[Double]]
  b1 : Array[Double]
  w2 : Array[Array[Double]]
  b2 : Array[Double]
}

///|
pub fn Net::freeze(self : Net) -> FrozenNet raise @swarm.SimError {
  self.recipe.validate()
  guard self.schema == MLP_SCHEMA &&
    self.episodes > 0 &&
    self.episodes <= 2000 &&
    self.updates > 0 &&
    self.w1.length() == HIDDEN &&
    self.w1.all(row => row.length() == INPUTS && row.all(x => x.is_finite())) &&
    self.b1.length() == HIDDEN &&
    self.b1.all(x => x.is_finite()) &&
    self.w2.length() == ACTIONS &&
    self.w2.all(row => row.length() == HIDDEN && row.all(x => x.is_finite())) &&
    self.b2.length() == ACTIONS &&
    self.b2.all(x => x.is_finite()) else {
    raise @swarm.Invalid(
      "expected a trained swarm-it/mlp-v1 net with 12 x 14 and 5 x 12 finite weights",
    )
  }
  {
    w1: self.w1.map(row => row.copy()),
    b1: self.b1.copy(),
    w2: self.w2.map(row => row.copy()),
    b2: self.b2.copy(),
  }
}

///|
pub fn FrozenNet::act(
  self : FrozenNet,
  input : @warehouse.Observation,
) -> @warehouse.Action {
  decide_mlp(self.w1, self.b1, self.w2, self.b2, input, 0, 0)
}

///|
pub fn FrozenNet::inspect(
  self : FrozenNet,
  input : @warehouse.Observation,
  algorithm~ : String,
  recorded? : @warehouse.Move,
  intent? : @warehouse.Move,
  tabular? : Model,
) -> Thought {
  let has_target = input.target is Some(_)
  let x = features(input)
  let (z1, h, q_values) = forward(self.w1, self.b1, self.w2, self.b2, x)
  let probs = softmax(q_values)
  let chosen : @warehouse.Move = if has_target {
    choices[best(q_values)]
  } else {
    Wait
  }
  let tabular_state = state_index(input)
  let tabular_q = match (tabular, tabular_state) {
    (Some(model), Some(s)) =>
      try {
        let frozen_q = model.freeze()
        Some(frozen_q.q[s])
      } catch {
        _ => None
      }
    _ => None
  }
  {
    schema: THOUGHT_SCHEMA,
    algorithm,
    tick: input.tick,
    agent: input.id,
    has_target,
    features: feature_names(),
    inputs: x,
    pre_hidden: z1,
    hidden: h,
    q_values,
    probs,
    chosen,
    recorded,
    intent,
    tabular_state,
    tabular_q,
  }
}

///|
/// Online semi-gradient TD(0) backpropagation across decentralized transitions.
pub fn train_mlp(
  recipe : @scenarios.Recipe,
  episodes~ : Int32,
) -> NetTraining raise @swarm.SimError {
  recipe.validate()
  guard episodes > 0 && episodes <= 2000 else {
    raise @swarm.Invalid("episodes must be 1..2000")
  }
  let w1 = Array::makei(HIDDEN, row => {
    Array::makei(INPUTS, col => init_weight(row, col, 1))
  })
  let b1 = Array::make(HIDDEN, 0.0)
  let w2 = Array::makei(ACTIONS, row => {
    Array::makei(HIDDEN, col => init_weight(row, col, 2))
  })
  let b2 = Array::make(ACTIONS, 0.0)
  let curve : Array[Point] = []
  let mut updates = 0
  let lr = 0.025
  for episode in 0..<episodes {
    let seed = -1 - episode
    let epsilon = 35 - 32 * episode / (episodes - 1).max(1)
    let world = @warehouse.World::new(recipe.build(seed), seed~)
    let result = @swarm.run(
      world.environment(),
      (_, policy_seed) => {
        input => decide_mlp(w1, b1, w2, b2, input, policy_seed, epsilon)
      },
      seed~,
      limit=recipe.settings.horizon,
      feedback=(_, before, action, reward, after, end) => {
        if before.target is Some(_) {
          let x = features(before)
          let (z1, h, q_out) = forward(w1, b1, w2, b2, x)
          let a = column(action.direction)
          let future = if end == Running && after.target is Some(_) {
            let (_, _, next_q) = forward(w1, b1, w2, b2, features(after))
            next_q[best(next_q)]
          } else {
            0.0
          }
          let td = (reward + 0.90 * future - q_out[a]).clamp(min=-1.5, max=1.5)
          b2[a] = (b2[a] + lr * td).clamp(min=-6.0, max=6.0)
          for j in 0..<HIDDEN {
            let old_w2 = w2[a][j]
            let grad_h = td * old_w2 * activate_grad(z1[j])
            w2[a][j] = (old_w2 + lr * td * h[j]).clamp(min=-6.0, max=6.0)
            b1[j] = (b1[j] + lr * grad_h).clamp(min=-6.0, max=6.0)
            let row1 = w1[j]
            for k in 0..<INPUTS {
              row1[k] = (row1[k] + lr * grad_h * x[k]).clamp(min=-6.0, max=6.0)
            }
          }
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
  {
    net: { schema: MLP_SCHEMA, recipe, episodes, updates, w1, b1, w2, b2, },
    curve,
  }
}
