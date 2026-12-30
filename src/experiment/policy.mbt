///|
/// Each factory creates a fresh controller for a single agent on each reset.
pub(all) struct Policy {
  name : String
  make : (Int32, Int32) -> (@wh.Observation) -> @wh.Action
}

///|
pub fn independent() -> Policy {
  { name: "independent", make: @policies.independent, }
}

///|
pub fn coordinated() -> Policy {
  { name: "coordinated", make: @policies.coordinated, }
}

///|
pub fn trained(model : @learn.Model) -> Policy raise @swarm.SimError {
  let frozen = model.freeze()
  { name: "q", make: (_, _) => obs => frozen.act(obs), }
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
