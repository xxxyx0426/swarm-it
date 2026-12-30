///|
fn blocks_sight(tile : Tile) -> Bool {
  tile == Wall || tile == Gate
}

///|
/// Trace from center to center. Compare next grid crossing times via integer
/// cross-products. A corner seals the view only when both sides are opaque.
fn visible(raw : Array[Tile], side : Int32, dx : Int32, dy : Int32) -> Bool {
  let sx = if dx < 0 { -1 } else { 1 }
  let sy = if dy < 0 { -side } else { side }
  let w = dx.abs()
  let h = dy.abs()
  let mut i = raw.length() / 2
  let target = i + dx + dy * side
  let mut vertical = h
  let mut horizontal = w
  while i != target {
    if vertical == horizontal {
      if blocks_sight(raw[i + sx]) && blocks_sight(raw[i + sy]) {
        return false
      }
      i += sx + sy
      vertical += h * 2
      horizontal += w * 2
    } else if vertical < horizontal {
      i += sx
      vertical += h * 2
    } else {
      i += sy
      horizontal += w * 2
    }
    if i != target && blocks_sight(raw[i]) {
      return false
    }
  }
  true
}

///|
fn sense(
  s : Scenario,
  seed : Int32,
  tick : Int32,
  id : Int32,
  positions : Array[Pos],
  closed : Array[Pos],
) -> Array[Tile] {
  let settings = s.settings
  let radius = settings.radius
  let side = radius * 2 + 1
  let w = s.rows[0].length()
  let h = s.rows.length()
  let left = positions[id].x - radius
  let top = positions[id].y - radius
  let raw : Array[Tile] = Array::makei(side * side, i => {
    let p : Pos = { x: left + i % side, y: top + i / side, }
    if floor_cell(s.rows, p) {
      Floor
    } else {
      Wall
    }
  })
  fn mark(p : Pos, tile : Tile) -> Unit {
    let q : Pos = { x: p.x - left, y: p.y - top, }
    if q.inside(side, side) {
      raw[q.y * side + q.x] = tile
    }
  }
  for p in positions {
    mark(p, Peer)
  }
  for p in closed {
    mark(p, Gate)
  }
  raw[raw.length() / 2] = SelfCell
  if !settings.occlusion && settings.noise == 0 && settings.loss == 0 {
    return raw
  }
  raw.mapi((i, tile) => {
    let col = i % side
    let row = i / side
    let p : Pos = { x: left + col, y: top + row, }
    let address = (row - radius + 8) * 17 + col - radius + 8
    if tile == SelfCell || !p.inside(w, h) {
      tile
    } else if settings.loss > 0 &&
      @swarm.sample(seed, tick, id, address, 10) % 100 < settings.loss {
      Unknown
    } else if settings.occlusion &&
      !visible(raw, side, col - radius, row - radius) {
      Unknown
    } else if settings.noise > 0 &&
      @swarm.sample(seed, tick, id, address, 11) % 100 < settings.noise {
      if tile == Floor {
        Wall
      } else {
        Floor
      }
    } else {
      tile
    }
  })
}
