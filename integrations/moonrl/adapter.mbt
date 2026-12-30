///|
/// Single-agent input. The last channel distinguishes an inactive agent
/// from a robot standing on a pickup. No privileged state is exposed.
pub fn encode(o : @wh.Observation) -> Array[Double] {
  let row = @learn.features(o)
  row.push(if o.target is Some(_) { 1.0 } else { 0.0 })
  row
}

///|
pub fn action(index : Int32) -> @wh.Action raise @swarm.SimError {
  let moves : Array[@wh.Move] = [North, East, South, West, Wait]
  guard index >= 0 && index < moves.length() else {
    raise @swarm.Invalid("expected an action index from 0 to 4")
  }
  @wh.act(moves[index])
}

///|
/// Bring a local array-input policy into ordinary paired or stress runs.
pub fn policy(
  name : String,
  make : (Int32, Int32) -> (Array[Double]) -> @wh.Action,
) -> @exp.Policy raise @swarm.SimError {
  @exp.custom(name, (id, seed) => {
    let controller = make(id, seed)
    observation => controller(encode(observation))
  })
}

///|
struct Adapter {
  world : @wh.World
  count : Int32
  seed : Int32
  mut failure : String?
}

///|
pub fn Adapter::new(
  scenario : @wh.Scenario,
  seed~ : Int32,
) -> Adapter raise @swarm.SimError {
  let world = @wh.World::new(scenario, seed~)
  { world, seed, count: scenario.starts.length(), failure: None, }
}

///|
pub fn Adapter::last_error(self : Adapter) -> String? {
  self.failure
}

///|
pub fn Adapter::metrics(self : Adapter) -> @wh.Metrics {
  self.world.metrics()
}

///|
pub fn Adapter::checked_step(
  self : Adapter,
  indices : Array[Int32],
) -> (Array[Array[Double]], Array[Double], Array[Bool], Array[Bool]) raise @swarm.SimError {
  let t = self.world.step(indices.map(action))
  (
    t.observations.map(encode),
    t.rewards,
    Array::make(self.count, t.end == Completed),
    Array::make(self.count, t.end == Truncated),
  )
}

///|
pub impl @marl.ParallelEnv for Adapter with fn n_agents(self) {
  self.count
}

///|
pub impl @marl.ParallelEnv for Adapter with fn reset_all(self) {
  self.failure = None
  self.world.reset(self.seed).map(encode)
}

///|
/// MoonRL's interface cannot raise. A rejected call produces no transition:
/// empty output arrays and last_error(), without changing the world.
pub impl @marl.ParallelEnv for Adapter with fn step_all(self, indices) {
  self.failure = None
  self.checked_step(indices) catch {
    e => {
      self.failure = Some(e.message())
      ([], [], [], [])
    }
  }
}

///|
pub impl @marl.MultiEnv for Adapter with fn num_agents(self) {
  self.count
}

///|
pub impl @marl.MultiEnv for Adapter with fn reset(self) {
  @marl.ParallelEnv::reset_all(self)
}

///|
pub impl @marl.MultiEnv for Adapter with fn step(self, indices) {
  let (inputs, rewards, done, truncated) = @marl.ParallelEnv::step_all(
    self, indices,
  )
  (inputs, rewards, done.is_empty() || done[0] || truncated[0])
}
