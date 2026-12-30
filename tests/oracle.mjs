import assert from 'node:assert/strict'
import { engine } from '../tools/moon.mjs'

// Consume only the public release build's traces. Never call verify or audit.
const run = await engine()
const defaults = run({ op: 'defaults' })
const dirs = { North: [0,-1], East: [1,0], South: [0,1], West: [-1,0], Wait: [0,0] }
const key = p => p.x + ',' + p.y
const distance = (p,q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y)
function advance(p, direction) {
  const [x,y] = dirs[direction]
  return { x: p.x + x, y: p.y + y }
}

// Resolve proposals by eliminating moves into stationary occupants until
// stable. A legal rotation has no stationary occupant to eliminate.
function motion({ rows, settings }, before, actions) {
  const { robots, tick, closed } = before
  const ids = robots.map((_, i) => i)
  const n = ids.length
  const from = robots.map(r => key(r.position))
  const to = robots.map((r,i) => advance(r.position, actions[i].direction))
  const dest = to.map(key)
  const order = ids.map(i => (i + tick) % n)
  const status = to.map(({x,y}, i) => {
    if (from[i] === dest[i]) return 'Waited'
    if (rows[y]?.[x] !== '.') return 'WallHit'
    if (closed.some(p => key(p) === dest[i])) return 'GateHit'
    const group = order.filter(j => from[j] !== dest[j] && dest[j] === dest[i])
    const winner = group.find(j => robots[j].stall >= settings.deadlock)
    if (group.length > 1 && winner === i) priorityDecisions++
    return group.length > 1 && i !== winner ? 'Vertex' : 'Moved'
  })
  const occupant = dest.map(cell => from.indexOf(cell))
  const moving = i => status[i] === 'Moved'
  const swaps = ids.filter(i => moving(i) && moving(occupant[i]) && occupant[occupant[i]] === i)
  for (const id of swaps) status[id] = 'Swap'
  for (;;) {
    const rejected = ids.filter(i => moving(i) && occupant[i] >= 0 && !moving(occupant[i]))
    if (!rejected.length) return { status, to }
    for (const i of rejected) status[i] = 'Blocked'
  }
}

function path(rows, start, goal) {
  const visited = new Set([key(start)])
  let layer = [start]
  for (let d = 0; layer.length; d++) {
    if (layer.some(p => distance(p, goal) === 0)) return d
    const next = []
    for (const p of layer) for (const [dx,dy] of Object.values(dirs)) {
      const q = { x: p.x + dx, y: p.y + dy }
      if (rows[q.y]?.[q.x] !== '.' || visited.has(key(q))) continue
      visited.add(key(q))
      next.push(q)
    }
    layer = next
  }
  assert.fail('Unreachable job endpoint')
}

// A delayed packet describes the post-move positions at its send step.
function inbox(records, tick, id, { delay, dropout, radio }) {
  const sent = tick - delay - 1
  const actual = records[tick].views[id].messages
  const eligible = new Map()
  if (sent >= 0 && dropout < 100) {
    const { frame: { robots }, actions } = records[sent + 1]
    for (const [sender, { position, last }] of robots.entries()) {
      const { direction, intent } = actions[sender]
      if (sender === id || !intent || distance(position, robots[id].position) > radio) continue
      const target = advance(position, ['Waited', 'Moved'].includes(last) ? intent : direction)
      eligible.set(sender, { sender, sent, position, target })
    }
  }
  for (const packet of actual) {
    assert.deepEqual(packet, eligible.get(packet.sender))
    eligible.delete(packet.sender)
  }
  if (!dropout) assert.equal(eligible.size, 0)
}

const coverage = new Set()
const terminals = new Set()
let episodes = 0, ticks = 0, decisions = 0, packets = 0, priorityDecisions = 0
function check({ scenario, records, returns }) {
  const { starts, jobs, settings, rows, closures } = scenario
  const { deadlock, horizon, radius } = settings
  const n = starts.length
  const queues = starts.map((_, id) => jobs.map((j,i) => ({ ...j, i })).filter(j => j.agent === id))
  const rewards = starts.map(() => 0)
  const origins = starts.slice()
  const lengths = starts.map(() => 0)
  const m = { tasks: jobs.length, completed: 0, waits: 0, voluntary: 0, conflicts: 0,
    impacts: 0, deadlocks: 0, deadlock_ticks: 0, recoveries: 0, moves: 0, shortest: 0, traveled: 0 }
  assert.deepEqual(records[0].frame.robots.map(r => r.position), starts)
  assert.ok(records.length > 1 && records.length <= horizon + 1)
  for (const [t, row] of records.entries()) {
    try {
      const { frame: f, actions, views } = row
      const prev = records[t-1]?.frame
      assert.equal(f.tick, t)
      assert.equal(f.robots.length, n)
      assert.equal(new Set(f.robots.map(r => key(r.position))).size, n)
      const gates = closures.filter(c => c.start <= t && t < c.until).map(c => key(c.cell))
      assert.deepEqual(f.closed.map(key).sort(), [...new Set(gates)].sort())
      assert.equal(actions.length, t ? n : 0)
      assert.equal(views.length, n)
      assert.equal(row.rewards.length, actions.length)
      const expected = t && motion(scenario, prev, actions)
      for (const [id, r] of f.robots.entries()) {
        const before = prev?.robots[id]
        const pos = r.position
        const reached = before?.target && !distance(pos, before.target)
        const delivered = reached && before.carrying
        if (t) {
          const outcome = expected.status[id]
          coverage.add(outcome)
          const moved = outcome === 'Moved'
          const refused = !moved && outcome !== 'Waited'
          assert.equal(r.last, outcome)
          assert.deepEqual(pos, moved ? expected.to[id] : before.position)
          m.moves += Number(moved)
          if (refused) m[outcome.endsWith('Hit') ? 'impacts' : 'conflicts']++
          const stalled = before.target && !moved
          assert.equal(r.stall, stalled ? before.stall + 1 : 0)
          if (stalled) m.waits++
          if (stalled && !refused) m.voluntary++
          if (r.stall === deadlock) m.deadlocks++
          if (!r.stall && before.stall >= deadlock) m.recoveries++
          const progress = before.target && distance(before.position, before.target) - distance(pos, before.target)
          const cost = before.target ? 5 - 10 * progress : Number(moved)
          const bonus = delivered ? 1000 : reached ? 200 : 0
          const reward = (bonus - cost - 50 * Number(refused)) / 100
          assert.equal(row.rewards[id], reward)
          rewards[id] += reward
          if (moved && before.target) lengths[id]++
          if (delivered) {
            const j = jobs[before.job]
            m.shortest += path(rows, origins[id], j.pickup) + path(rows, j.pickup, j.dropoff)
            m.traveled += lengths[id]
            lengths[id] = 0
            m.completed++
          }
        }
        assert.equal(r.deliveries, (before?.deliveries ?? 0) + (delivered ? 1 : 0))
        const next = queues[id][r.deliveries]
        const active = next?.release <= t ? next : undefined
        assert.equal(r.job, active?.i)
        if (active && before?.job !== r.job) origins[id] = pos
        const loaded = !!active && ((before?.job === r.job && before.carrying) || !distance(active.pickup, pos))
        assert.equal(r.carrying, loaded)
        assert.deepEqual(r.target, loaded ? active.dropoff : active?.pickup)
        assert.equal(views[id].tiles.length, (radius * 2 + 1) ** 2)
        assert.equal(views[id].tiles[radius * (radius * 2 + 2)], '@')
        inbox(records, t, id, settings)
        packets += views[id].messages.length
      }
      if (f.robots.some(r => r.stall >= deadlock)) m.deadlock_ticks++
      assert.deepEqual(f.metrics, { ...m, steps: t, attempts: m.conflicts + m.impacts,
        completion: m.completed / jobs.length, mean_wait: m.waits / n,
        throughput: t ? 100 * m.completed / t : 0, deadlock_rate: Number(m.deadlocks > 0),
        efficiency: m.traveled ? m.shortest / m.traveled : 0 })
      const done = m.completed === jobs.length
      assert.equal(f.end, done ? 'Completed' : t === horizon ? 'Truncated' : 'Running')
      assert.equal(f.end === 'Running', t < records.length - 1)
    } catch (error) { throw new Error('tick ' + t, { cause: error }) }
  }
  assert.deepEqual(returns, rewards)
  terminals.add(records.at(-1).frame.end)
  episodes++
  ticks += records.length - 1
  decisions += n * (records.length - 1)
}

for (let seed = 0; seed < 60; seed++) {
  const layout = ['open','aisles','crossdock','sortation'][seed % 4]
  const config = { ...defaults, layout, agents: 2 + seed % 15, waves: 1 + seed % 3,
    interval: 14, faults: seed % 5, settings: { ...defaults.settings, horizon: 84,
      deadlock: 2 + seed % 7, radius: seed % 6, noise: seed % 13, loss: seed % 17,
      occlusion: seed % 3 !== 1, delay: seed % 5, radio: seed % 14, dropout: [0,25,100][seed % 3] } }
  let paired
  for (const algorithm of ['independent','coordinated']) {
    try {
      const trace = run({ op: 'run', seed, config, algorithm })
      assert.equal(trace.seed, seed)
      assert.equal(trace.algorithm, algorithm)
      assert.deepEqual(trace.scenario.settings, config.settings)
      assert.equal(trace.scenario.starts.length, config.agents)
      assert.equal(trace.scenario.jobs.length, config.agents * config.waves)
      paired ??= trace.scenario
      assert.deepEqual(trace.scenario, paired)
      check(trace)
    } catch (error) { throw new Error([layout, seed, algorithm].join(' '), { cause: error }) }
  }
}
assert.deepEqual(coverage, new Set(['Moved','Waited','Blocked','Swap','Vertex','WallHit','GateHit']))
assert.deepEqual(terminals, new Set(['Completed','Truncated']))
assert.ok(priorityDecisions > 0)
assert.ok(packets > 0)
console.log('Oracle passed:', { episodes, ticks, decisions, packets, priorityDecisions })
