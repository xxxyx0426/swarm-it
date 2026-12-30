///|
/// Portable 32-bit mixing for simulations. An address has no mutable cursor.
fn mix(x : UInt32) -> UInt32 {
  let a = (x ^ (x >> 16)) * 0x7feb352dU
  let b = (a ^ (a >> 15)) * 0x846ca68bU
  b ^ (b >> 16)
}

///|
/// A deterministic sample in [0, 2^31). Assign distinct channels to distinct
/// sources of randomness. Call order and unrelated samples do not affect it.
pub fn sample(
  seed : Int32,
  tick : Int32,
  agent : Int32,
  index : Int32,
  channel : Int32,
) -> Int32 {
  let a = mix(seed.reinterpret_as_uint() + 0x9e3779b9U)
  let b = mix(a ^ tick.reinterpret_as_uint())
  let c = mix(b ^ agent.reinterpret_as_uint())
  let d = mix(c ^ index.reinterpret_as_uint())
  (mix(d ^ channel.reinterpret_as_uint()) >> 1).reinterpret_as_int()
}
