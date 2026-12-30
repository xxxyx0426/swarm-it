///|
/// Tidy trial rows. Empty recovery_rate means no stall crossed the threshold.
/// closure_steps counts the scheduled cell-steps before early termination.
pub fn StressReport::csv(self : StressReport) -> String raise @swarm.SimError {
  self.plan.validate()
  let header = "axes,level,noise,loss,delay,dropout,closure_steps," +
    TRIAL_HEADER +
    ",unresolved,recovery_rate,completion_change,throughput_change,attempts_change,wait_change,deadlock_rate_change"
  let lines = [header]
  guard self.points.length() > 0 && self.points[0].level == 0 else {
    raise @swarm.Invalid("missing zero control")
  }
  let axes = self.plan.axes.join("+")
  let control = self.points[0].trials
  for point in self.points {
    guard point.trials.length() == control.length() else {
      raise @swarm.Invalid("incomplete point")
    }
    let conditions : Map[Int32, String] = Map([])
    for c in self.sources {
      let scenario = self.plan.apply_to(c.scenario, point.level)
      let s = scenario.settings
      let mut steps = 0
      for gate in scenario.closures {
        steps += gate.until - gate.start
      }
      conditions[c.seed] = "\{axes},\{point.level},\{s.noise},\{s.loss},\{s.delay},\{s.dropout},\{steps}"
    }
    for i, trial in point.trials {
      guard control[i].seed == trial.seed &&
        control[i].algorithm == trial.algorithm &&
        conditions.get(trial.seed) is Some(config) else {
        raise @swarm.Invalid("unpaired trial")
      }
      let delta = difference(scores(trial), scores(control[i]))
      let m = trial.metrics
      let ratio = if m.deadlocks == 0 {
        ""
      } else {
        (m.recoveries.to_double() / m.deadlocks.to_double()).to_string()
      }
      lines.push(
        "\{config},\{trial.csv_row()},\{m.deadlocks - m.recoveries},\{ratio},\{delta.completion},\{delta.throughput},\{delta.attempts},\{delta.mean_wait},\{delta.deadlock_rate}",
      )
    }
  }
  lines.join("\n") + "\n"
}
