///|
/// Mean changes use the same seed and policy at level zero. Recovery counts
/// are pooled over individual stalls, including unfinished stalls at timeout.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct StressAverage {
  algorithm : String
  n : Int32
  truncated : Int32
  mean : Scores
  delta : Scores
  improved : Int32
  unchanged : Int32
  degraded : Int32
  deadlocks : Int32
  recoveries : Int32
  unresolved : Int32
  recovery_rate : Double?
}

///|
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct StressPoint {
  level : Int32
  trials : Array[Trial]
  aggregates : Array[StressAverage]
  comparisons : Array[Comparison]
}

///|
/// Sources retain the *full* schedule. Each evaluated scenario is reconstructed
/// with plan.apply_to(source.scenario, level), including the zero control.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct StressReport {
  schema : String
  plan : StressPlan
  sources : Array[Case]
  model : @learn.Model?
  net : @learn.Net?
  points : Array[StressPoint]
}

///|
const STRESS_SCHEMA = "swarm-it/stress-v1"

///|
fn stress_point(
  level : Int32,
  batch : Report,
  control : Array[Trial],
) -> StressPoint {
  let aggregates : Array[StressAverage] = batch.aggregates.map(group => {
    let rows = batch.trials.filter(t => t.algorithm == group.algorithm)
    let reference = control.filter(t => t.algorithm == group.algorithm)
    let paired_change = compare(
      group.algorithm,
      group.algorithm,
      reference,
      rows,
    )
    let mut deadlocks = 0
    let mut recoveries = 0
    for row in rows {
      deadlocks += row.metrics.deadlocks
      recoveries += row.metrics.recoveries
    }
    {
      algorithm: group.algorithm,
      n: group.n,
      truncated: group.truncated,
      mean: group.mean,
      delta: paired_change.mean,
      improved: paired_change.wins,
      unchanged: paired_change.ties,
      degraded: paired_change.losses,
      deadlocks,
      recoveries,
      unresolved: deadlocks - recoveries,
      recovery_rate: if deadlocks == 0 {
        None
      } else {
        Some(recoveries.to_double() / deadlocks.to_double())
      },
    }
  })
  { level, trials: batch.trials, aggregates, comparisons: batch.comparisons, }
}

///|
/// Freeze inputs before the first run. Every point is an ordinary paired
/// experiment with fresh controllers. No fitting takes place in this loop.
pub fn stress(
  cases : Array[Case],
  policies : Array[Policy],
  plan~ : StressPlan = default_stress(),
) -> StressReport raise @swarm.SimError {
  plan.validate()
  let fixed = { ..plan, axes: plan.axes.copy(), levels: plan.levels.copy(), }
  let sources : Array[Case] = cases.map(c => {
    seed: c.seed,
    scenario: c.scenario.copy(),
  })
  let controllers = policies.copy()
  let points : Array[StressPoint] = []
  let mut model = None
  let mut net = None
  for level in fixed.levels {
    let paired_cases : Array[Case] = sources.map(c => {
      seed: c.seed,
      scenario: fixed.apply_to(c.scenario, level),
    })
    let batch = paired(paired_cases, controllers)
    if level == 0 {
      model = batch.model
      net = batch.net
    }
    let base = if level == 0 { batch.trials } else { points[0].trials }
    points.push(stress_point(level, batch, base))
  }
  { schema: STRESS_SCHEMA, plan: fixed, sources, model, net, points, }
}

///|
fn StressReport::built_in(
  self : StressReport,
  name : String,
) -> Policy raise @swarm.SimError {
  match name {
    "independent" => independent()
    "coordinated" => coordinated()
    "q" => {
      guard self.model is Some(m) else {
        raise @swarm.Invalid("missing frozen Q table")
      }
      trained(m)
    }
    "mlp" => {
      guard self.net is Some(n) else {
        raise @swarm.Invalid("missing frozen network")
      }
      neural(n)
    }
    _ =>
      raise @swarm.Invalid("provide the original factory for a custom policy")
  }
}

///|
/// Re-run just one cell. Verify its termination, final metrics and team return.
/// This checks consistency for the selected cell only, not report authenticity.
pub fn StressReport::replay(
  self : StressReport,
  level : Int32,
  seed : Int32,
  algorithm : String,
  policy? : Policy,
) -> Trace raise @swarm.SimError {
  guard self.schema == STRESS_SCHEMA else {
    raise @swarm.Invalid("unsupported stress schema")
  }
  let source = self.sources.filter(c => c.seed == seed)
  let point = self.points.filter(p => p.level == level)
  guard source.length() == 1 && point.length() == 1 else {
    raise @swarm.Invalid("missing or ambiguous seed or level")
  }
  let rows = point[0].trials.filter(t => {
    t.seed == seed && t.algorithm == algorithm
  })
  guard rows.length() == 1 else {
    raise @swarm.Invalid("missing or ambiguous trial")
  }
  let desired = rows[0]
  let controller = match policy {
    Some(p) => {
      guard p.name == algorithm else {
        raise @swarm.Invalid("policy label mismatch")
      }
      p
    }
    None => self.built_in(algorithm)
  }
  let trace = record(
    self.plan.apply_to(source[0].scenario, level),
    controller,
    seed~,
  )
  let last = trace.records[trace.records.length() - 1].frame
  let mut reward = 0.0
  for r in trace.returns {
    reward += r
  }
  guard last.end == desired.end &&
    last.metrics == desired.metrics &&
    reward == desired.reward else {
    raise @swarm.Invalid("selected trial does not match replay")
  }
  trace
}
