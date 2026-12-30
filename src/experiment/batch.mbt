///|
/// A fully materialized external workload shared by all policies.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Case {
  seed : Int32
  scenario : @wh.Scenario
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Trial {
  seed : Int32
  algorithm : String
  end : @swarm.End
  metrics : @wh.Metrics
  reward : Double
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Scores {
  completion : Double
  throughput : Double
  mean_wait : Double
  attempts : Double
  deadlock_rate : Double
  efficiency : Double
  reward : Double
  steps : Double
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Aggregate {
  algorithm : String
  n : Int32
  truncated : Int32
  mean : Scores
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Delta {
  seed : Int32
  difference : Scores
}

///|
/// The sign is always candidate minus reference. Wins compare completion only.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Comparison {
  reference : String
  candidate : String
  wins : Int32
  ties : Int32
  losses : Int32
  mean : Scores
  deltas : Array[Delta]
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct Report {
  schema : String
  model : @learn.Model?
  net : @learn.Net?
  cases : Array[Case]
  trials : Array[Trial]
  aggregates : Array[Aggregate]
  comparisons : Array[Comparison]
}

///|
fn scores(trial : Trial) -> Scores {
  let m = trial.metrics
  {
    completion: m.completion,
    throughput: m.throughput,
    mean_wait: m.mean_wait,
    attempts: m.attempts.to_double(),
    deadlock_rate: m.deadlock_rate,
    efficiency: m.efficiency,
    reward: trial.reward,
    steps: m.steps.to_double(),
  }
}

///|
fn difference(a : Scores, b : Scores) -> Scores {
  {
    completion: a.completion - b.completion,
    throughput: a.throughput - b.throughput,
    mean_wait: a.mean_wait - b.mean_wait,
    attempts: a.attempts - b.attempts,
    deadlock_rate: a.deadlock_rate - b.deadlock_rate,
    efficiency: a.efficiency - b.efficiency,
    reward: a.reward - b.reward,
    steps: a.steps - b.steps,
  }
}

///|
fn mean(rows : Array[Scores]) -> Scores {
  fn average(get : (Scores) -> Double) -> Double {
    let mut sum = 0.0
    for row in rows {
      sum += get(row)
    }
    sum / rows.length().to_double()
  }
  {
    completion: average(r => r.completion),
    throughput: average(r => r.throughput),
    mean_wait: average(r => r.mean_wait),
    attempts: average(r => r.attempts),
    deadlock_rate: average(r => r.deadlock_rate),
    efficiency: average(r => r.efficiency),
    reward: average(r => r.reward),
    steps: average(r => r.steps),
  }
}

///|
fn compare(
  reference : String,
  candidate : String,
  base : Array[Trial],
  other : Array[Trial],
) -> Comparison {
  let mut wins = 0
  let mut losses = 0
  let deltas : Array[Delta] = other.mapi((i, trial) => {
    let diff = difference(scores(trial), scores(base[i]))
    if diff.completion > 0.0 {
      wins += 1
    }
    if diff.completion < 0.0 {
      losses += 1
    }
    { seed: trial.seed, difference: diff, }
  })
  {
    reference,
    candidate,
    wins,
    ties: deltas.length() - wins - losses,
    losses,
    mean: mean(deltas.map(d => d.difference)),
    deltas,
  }
}

///|
/// Never omit a truncated episode. Reject repeated seeds and policy labels
/// because they would make the paired key ambiguous.
pub fn paired(
  cases : Array[Case],
  policies : Array[Policy],
) -> Report raise @swarm.SimError {
  guard !cases.is_empty() && !policies.is_empty() else {
    raise @swarm.Invalid("paired requires at least one case and one policy")
  }
  let labels = []
  let mut model = None
  let mut net = None
  for policy in policies {
    if policy.model is Some(weights) {
      model = Some(saved(weights))
    }
    if policy.net is Some(weights) {
      net = Some(saved_net(weights))
    }
    guard !labels.contains(policy.name) else {
      raise @swarm.Invalid("duplicate policy name")
    }
    labels.push(policy.name)
  }
  let seen : Map[Int32, Bool] = Map([])
  let inputs : Array[Case] = cases.map(c => {
    guard c.seed >= 0 && !seen.contains(c.seed) else {
      raise @swarm.Invalid("expected unique non-negative evaluation seeds")
    }
    seen[c.seed] = true
    c.scenario.validate()
    { seed: c.seed, scenario: c.scenario.copy(), }
  })
  let trials : Array[Trial] = []
  let by_policy : Array[Array[Trial]] = Array::makei(policies.length(), _ => [])
  for input in inputs {
    for i, policy in policies {
      let world = @wh.World::new(input.scenario, seed=input.seed)
      let result = execute(
        world,
        policy,
        input.seed,
        input.scenario.settings.horizon,
      )
      let mut reward = 0.0
      for value in result.returns {
        reward += value
      }
      let trial : Trial = {
        seed: input.seed,
        algorithm: policy.name,
        end: result.end,
        metrics: world.metrics(),
        reward,
      }
      trials.push(trial)
      by_policy[i].push(trial)
    }
  }
  let aggregates : Array[Aggregate] = by_policy.mapi((i, rows) => {
    algorithm: labels[i],
    n: rows.length(),
    truncated: rows.filter(t => t.end == Truncated).length(),
    mean: mean(rows.map(scores)),
  })
  let comparisons = Array::makei(labels.length() - 1, i => {
    compare(labels[0], labels[i + 1], by_policy[0], by_policy[i + 1])
  })
  {
    schema: "swarm-it/report-v1",
    model,
    net,
    cases: inputs,
    trials,
    aggregates,
    comparisons,
  }
}

///|
pub fn benchmark(
  recipe : @scenarios.Recipe,
  seeds : Array[Int32],
  policies : Array[Policy],
) -> Report raise @swarm.SimError {
  let cases : Array[Case] = seeds.map(seed => {
    seed,
    scenario: recipe.build(seed),
  })
  paired(cases, policies)
}

///|
/// A tidy row per seed and algorithm. Policy names are restricted to safe
/// identifiers before interpolation, so commas and formulas cannot be injected.
pub fn Report::csv(self : Report) -> String raise @swarm.SimError {
  let lines = [
    "seed,algorithm,end,steps,tasks,completed,completion,throughput,mean_wait,waits,voluntary,attempts,conflicts,impacts,deadlocks,deadlock_ticks,deadlock_rate,recoveries,moves,shortest,traveled,efficiency,reward",
  ]
  for t in self.trials {
    check_name(t.algorithm)
    let m = t.metrics
    let status = match t.end {
      Completed => "Completed"
      Truncated => "Truncated"
      Running => "Running"
    }
    lines.push(
      "\{t.seed},\{t.algorithm},\{status},\{m.steps},\{m.tasks},\{m.completed},\{m.completion},\{m.throughput},\{m.mean_wait},\{m.waits},\{m.voluntary},\{m.attempts},\{m.conflicts},\{m.impacts},\{m.deadlocks},\{m.deadlock_ticks},\{m.deadlock_rate},\{m.recoveries},\{m.moves},\{m.shortest},\{m.traveled},\{m.efficiency},\{t.reward}",
    )
  }
  lines.join("\n") + "\n"
}
