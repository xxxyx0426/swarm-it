///|
/// Each factory creates a fresh controller for a single agent on each reset.
pub struct Policy {
  name : String
  make : (Int32, Int32) -> (@wh.Observation) -> @wh.Action
  priv model : @learn.Model?
}

///|
pub fn custom(
  name : String,
  make : (Int32, Int32) -> (@wh.Observation) -> @wh.Action,
) -> Policy raise @swarm.SimError {
  check_name(name)
  guard !["independent", "coordinated", "q"].contains(name) else {
    raise @swarm.Invalid("reserved policy name '\{name}'")
  }
  { name, make, model: None, }
}

///|
fn saved(model : @learn.Model) -> @learn.Model {
  { ..model, q: model.q.map(row => row.copy()), }
}

///|
pub fn independent() -> Policy {
  { name: "independent", make: @policies.independent, model: None, }
}

///|
pub fn coordinated() -> Policy {
  { name: "coordinated", make: @policies.coordinated, model: None, }
}

///|
pub fn trained(model : @learn.Model) -> Policy raise @swarm.SimError {
  let frozen = model.freeze()
  {
    name: "q",
    make: (_, _) => obs => frozen.act(obs),
    model: Some(saved(model)),
  }
}

///|
fn check_name(name : String) -> Unit raise @swarm.SimError {
  guard name.length() > 0 && name.length() <= 48 else {
    raise @swarm.Invalid("policy names must contain 1..48 characters")
  }
  for i in 0..<name.length() {
    let c = name[i]
    guard (c >= 'a' && c <= 'z') ||
      (c >= 'A' && c <= 'Z') ||
      (c >= '0' && c <= '9') ||
      c == '_' ||
      (i > 0 && (c == '-' || c == '.')) else {
      raise @swarm.Invalid(
        "use letters, digits or underscore, with internal hyphens or dots",
      )
    }
  }
}
