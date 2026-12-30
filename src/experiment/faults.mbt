///|
/// A level is a percentage of each selected endpoint. Unselected fault
/// channels are off. Geometry, jobs, radius, occlusion and radio range stay fixed.
#derive(Eq, Debug, ToJson, FromJson)
pub(all) struct StressPlan {
  axes : Array[String]
  levels : Array[Int32]
  noise : Int32
  loss : Int32
  delay : Int32
  dropout : Int32
}

///|
pub fn default_stress() -> StressPlan {
  {
    axes: ["noise", "loss", "delay", "dropout", "closures"],
    levels: [0, 25, 50, 75, 100],
    noise: 36,
    loss: 50,
    delay: 8,
    dropout: 70,
  }
}

///|
pub fn StressPlan::validate(self : StressPlan) -> Unit raise @swarm.SimError {
  let known = default_stress().axes
  guard !self.axes.is_empty() else {
    raise @swarm.Invalid("select at least one fault axis")
  }
  let seen = []
  for name in self.axes {
    guard known.contains(name) && !seen.contains(name) else {
      raise @swarm.Invalid("unknown or repeated fault axis '\{name}'")
    }
    seen.push(name)
  }
  guard self.levels.length() >= 2 &&
    self.levels.length() <= 21 &&
    self.levels[0] == 0 else {
    raise @swarm.Invalid("expected 2..21 stress levels starting at zero")
  }
  let mut previous = -1
  for level in self.levels {
    guard level > previous && level <= 100 else {
      raise @swarm.Invalid("stress levels must increase strictly within 0..100")
    }
    previous = level
  }
  let limits = {
    ..@wh.defaults(),
    noise: self.noise,
    loss: self.loss,
    delay: self.delay,
    dropout: self.dropout,
  }
  limits.validate()
}

///|
/// A moving disruption is a contiguous run of one-tick closures in source
/// order. Retain the same prefix of its path, just as for a stationary gate.
fn gate_prefix(
  events : Array[@wh.Closure],
  level : Int32,
) -> Array[@wh.Closure] {
  let out : Array[@wh.Closure] = []
  let mut i = 0
  while i < events.length() {
    let event = events[i]
    let duration = event.until - event.start
    if duration == 1 {
      let mut end = i + 1
      while end < events.length() &&
            events[end].start == events[end - 1].until &&
            events[end].until - events[end].start == 1 {
        end += 1
      }
      let retained = ((end - i) * level + 50) / 100
      for j in 0..<retained {
        out.push(events[i + j])
      }
      i = end
    } else {
      let retained = (duration * level + 50) / 100
      if retained > 0 {
        out.push({ ..event, until: event.start + retained, })
      }
      i += 1
    }
  }
  out
}

///|
pub fn StressPlan::apply_to(
  self : StressPlan,
  source : @wh.Scenario,
  level : Int32,
) -> @wh.Scenario raise @swarm.SimError {
  self.validate()
  source.validate()
  guard self.levels.contains(level) else {
    raise @swarm.Invalid("level missing from plan")
  }
  fn scale(axis : String, peak : Int32) -> Int32 {
    if self.axes.contains(axis) {
      (peak * level + 50) / 100
    } else {
      0
    }
  }
  let settings = {
    ..source.settings,
    noise: scale("noise", self.noise),
    loss: scale("loss", self.loss),
    delay: scale("delay", self.delay),
    dropout: scale("dropout", self.dropout),
  }
  let closures = if self.axes.contains("closures") {
    gate_prefix(source.closures, level)
  } else {
    []
  }
  { ..source.copy(), settings, closures, }
}
