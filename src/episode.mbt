///|
/// End of a joint transition. Truncation is a time limit, not a solved task.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) enum End {
  Running
  Completed
  Truncated
}

///|
/// Invalid input or a violated environment contract. No process exit is required.
#derive(Eq, Debug)
pub(all) suberror SimError {
  Invalid(String)
  Closed
  WrongSize(expected~ : Int32, actual~ : Int32)
}

///|
pub fn SimError::message(self : SimError) -> String {
  match self {
    Invalid(msg) => msg
    Closed => "episode ended, call reset first"
    WrongSize(expected~, actual~) =>
      "expected \{expected} agents, got \{actual}"
  }
}

///|
/// Outcomes are in stable agent order. Observations must be detached from hidden state.
pub(all) struct Transition[O] {
  observations : Array[O]
  rewards : Array[Double]
  end : End
}

///|
/// A reset creates a fresh episode. Step consumes exactly one joint action.
pub(all) struct Environment[O, A] {
  reset : (Int32) -> Array[O] raise SimError
  step : (Array[A]) -> Transition[O] raise SimError
}

///|
/// Summary returned even when the caller's own time limit ends a rollout.
#derive(Eq, Debug, ToJson)
pub(all) struct Summary {
  steps : Int32
  returns : Array[Double]
  end : End
}

///|
/// Agent-specific stream used both by the runner and by policy verification.
pub fn policy_seed(seed : Int32, id : Int32) -> Int32 {
  sample(seed, 0, id, 0, 90)
}

///|
/// Each policy receives its own derived random seed, not the scenario seed.
/// Collect all actions before stepping or learning.
/// The optional feedback hook sees individual transitions in agent order.
/// Keep observation and action elements immutable or detached until feedback.
pub fn[O, A] run(
  env : Environment[O, A],
  make : (Int32, Int32) -> (O) -> A,
  seed~ : Int32,
  limit~ : Int32,
  feedback? : (Int32, O, A, Double, O, End) -> Unit,
) -> Summary raise SimError {
  guard limit > 0 else { raise Invalid("limit must be positive") }
  let mut observations = (env.reset)(seed)
  let count = observations.length()
  guard count > 0 else { raise Invalid("empty population") }
  let agents = Array::makei(count, id => make(id, policy_seed(seed, id)))
  let returns = Array::make(count, 0.0)
  for t in 0..<limit {
    let actions = Array::makei(count, id => agents[id](observations[id]))
    let next = (env.step)(
      if feedback is Some(_) {
        actions.copy()
      } else {
        actions
      },
    )
    for n in [next.observations.length(), next.rewards.length()] {
      guard n == count else { raise WrongSize(expected=count, actual=n) }
    }
    let end = if next.end == Running && t + 1 == limit {
      Truncated
    } else {
      next.end
    }
    for id in 0..<count {
      returns[id] += next.rewards[id]
      if feedback is Some(learn) {
        learn(
          id,
          observations[id],
          actions[id],
          next.rewards[id],
          next.observations[id],
          end,
        )
      }
    }
    if end != Running {
      return { steps: t + 1, returns, end, }
    }
    observations = next.observations
  }
  raise Invalid("unreachable end of episode")
}
