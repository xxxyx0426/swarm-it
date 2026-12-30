// Pure domain registries, boundary validators, trace derivation, and neural attribution.
// Zero DOM or Three.js dependencies so tests/web.mjs exercises this directly in Node.

export const MODE_ORDER = ['warehouse', 'paths', 'vision', 'neural']

export const MODES = {
  warehouse: {
    id: 'warehouse',
    key: '1',
    label: '仓储全景',
    title: '仓储全景',
    desc: '3D 立体货架、托盘货箱、取送货工位、动态封路与 AGV 机器人实体',
    layers: {
      racks: 'solid',
      crates: true,
      robots: 'full',
      jobs: true,
      closures: true,
      trails: false,
      targets: false,
      actions: false,
      outcomes: false,
      vision: false,
      radio: false,
      compass: false,
    },
    panel: 'inspector',
    legend: [
      { color: '#ffbf36', label: '取货工位' },
      { color: '#14b8a6', label: '送达工位' },
      { color: '#f43f5e', label: '动态封路' },
      { color: '#38bdf8', label: '载货 AGV' },
    ],
  },
  paths: {
    id: 'paths',
    key: '2',
    label: '路径动作',
    title: '智能体路径与动作',
    desc: '半透明货架下独立检视全队运动轨迹、目标导航线、下一步动作与意图箭头及冲突阻塞点',
    layers: {
      racks: 'ghost',
      crates: false,
      robots: 'full',
      jobs: true,
      closures: true,
      trails: true,
      targets: true,
      actions: true,
      outcomes: true,
      vision: false,
      radio: false,
      compass: false,
    },
    panel: 'inspector',
    legend: [
      { color: '#ffbf36', label: '下一步动作' },
      { color: '#38bdf8', label: '广播意图' },
      { color: '#a78bfa', label: '目标导航线' },
      { color: '#f43f5e', label: '冲突/受阻' },
    ],
  },
  vision: {
    id: 'vision',
    key: '3',
    label: '机器人视野',
    title: '智能体局部视野',
    desc: '聚焦所选机器人的 3D 局部感知网格、遮挡盲区、传感器噪声差异格与无线电通信弧线',
    layers: {
      racks: 'dim',
      crates: false,
      robots: 'focus',
      jobs: false,
      closures: true,
      trails: false,
      targets: true,
      actions: true,
      outcomes: false,
      vision: true,
      radio: true,
      compass: false,
    },
    panel: 'inspector',
    legend: [
      { color: '#2dd4bf', label: '可见网格' },
      { color: '#334155', label: '遮挡/丢包 (?)' },
      { color: '#fb7185', label: '传感器噪声格' },
      { color: '#38bdf8', label: '无线电通信弧' },
    ],
  },
  neural: {
    id: 'neural',
    key: '4',
    label: '神经思考',
    title: '模型决策分析',
    desc: '罗盘角标为 MLP 价值的展示权重 · 实际选择见下方记录',
    layers: {
      racks: 'ghost',
      crates: false,
      robots: 'focus',
      jobs: true,
      closures: true,
      trails: true,
      targets: true,
      actions: true,
      outcomes: true,
      vision: false,
      radio: false,
      compass: true,
    },
    panel: 'neural',
    legend: [
      { color: '#ffbf36', label: '网络首选动作' },
      { color: '#2dd4bf', label: '正向信号 (+)' },
      { color: '#fb7185', label: '负向信号 (−)' },
      { color: '#38bdf8', label: '实际记录动作' },
    ],
  },
}

export const POLICY_LABELS = {
  independent: '独立寻路',
  coordinated: '意图协调',
  q: 'Q 表学习',
  mlp: '神经网络',
}

export const LAYOUT_LABELS = {
  aisles: '货架通道',
  crossdock: '单口中转区',
  sortation: '密集分拣区',
  open: '开放网格',
}

export const CAMERA_PRESETS = [
  { id: 'orbit', label: '自由视角' },
  { id: 'top', label: '俯视' },
  { id: 'follow', label: '跟随机器人' },
  { id: 'robot-eye', label: '第一视角' },
]

export const END_LABELS = {
  Running: '运行中',
  Completed: '全部送达',
  Truncated: '超时截断',
}

export const ACTION_ORDER = ['North', 'East', 'South', 'West', 'Wait']

export const ACTION_LABELS = {
  North: '向北',
  East: '向东',
  South: '向南',
  West: '向西',
  Wait: '原地等待',
}

export const ACTION_SHORT_LABELS = {
  North: '北 ↑',
  East: '东 →',
  South: '南 ↓',
  West: '西 ←',
  Wait: '等待 ·',
}

export const ACTION_VECTORS = {
  North: { dx: 0, dy: -1 },
  East: { dx: 1, dy: 0 },
  South: { dx: 0, dy: 1 },
  West: { dx: -1, dy: 0 },
  Wait: { dx: 0, dy: 0 },
}

export const OUTCOME_LABELS = {
  Moved: '正常移动',
  Waited: '主动等待',
  Blocked: '跟车受阻',
  Vertex: '同格冲突',
  Swap: '对向交换冲突',
  WallHit: '撞墙受阻',
  GateHit: '封路受阻',
}

export const REJECTED_OUTCOMES = new Set(['Blocked', 'Vertex', 'Swap', 'WallHit', 'GateHit'])

export const FEATURE_ORDER = [
  'goal_north', 'goal_east', 'goal_south', 'goal_west',
  'wall_north', 'wall_east', 'wall_south', 'wall_west',
  'peer_north', 'peer_east', 'peer_south', 'peer_west',
  'carrying', 'stalled',
]

export const FEATURE_LABELS = {
  goal_north: '目标偏北',
  goal_east: '目标偏东',
  goal_south: '目标偏南',
  goal_west: '目标偏西',
  wall_north: '北侧墙/封路',
  wall_east: '东侧墙/封路',
  wall_south: '南侧墙/封路',
  wall_west: '西侧墙/封路',
  peer_north: '北侧邻车/预约',
  peer_east: '东侧邻车/预约',
  peer_south: '南侧邻车/预约',
  peer_west: '西侧邻车/预约',
  carrying: '持有货物',
  stalled: '受阻/停滞',
}

export const TILE_LABELS = {
  '@': '自身位置 (@)',
  '.': '通畅地面 (.)',
  '#': '立体货架 (#)',
  '!': '动态封路 (!)',
  'o': '邻近机器人 (o)',
  '?': '遮挡/丢失 (?)',
}

export const ROBOT_PALETTE = [
  '#38bdf8', '#fbbf24', '#34d399', '#f472b6',
  '#a78bfa', '#fb923c', '#2dd4bf', '#f87171',
  '#60a5fa', '#facc15', '#4ade80', '#e879f9',
  '#818cf8', '#fdba74', '#22d3ee', '#fb7185',
]

export function robotColor(id) {
  return ROBOT_PALETTE[((id % ROBOT_PALETTE.length) + ROBOT_PALETTE.length) % ROBOT_PALETTE.length]
}

export function parseIntRange(raw, min, max, label) {
  const str = String(raw ?? '').trim()
  if (!/^\d+$/.test(str)) {
    return { ok: false, error: `${label}必须为 ${min}–${max} 的整数` }
  }
  const num = Number(str)
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    return { ok: false, error: `${label}超出范围 (${min}–${max})` }
  }
  return { ok: true, value: num }
}

export function validateSeed(raw) {
  return parseIntRange(raw, 0, 2147483647, '随机种子')
}

export function validateAgents(raw) {
  return parseIntRange(raw, 1, 32, '机器人数量')
}

export function validateEpisodes(raw) {
  return parseIntRange(raw, 1, 500, '训练回合')
}

const SETTING_BOUNDS = [
  ['radius', 0, 8, '视野半径'],
  ['noise', 0, 100, '传感器噪声'],
  ['loss', 0, 100, '感知丢包率'],
  ['delay', 0, 32, '通信延迟'],
  ['radio', 0, 128, '电台范围'],
  ['dropout', 0, 100, '无线电丢包率'],
  ['deadlock', 2, 4096, '死锁阈值'],
  ['horizon', 1, 4096, '步数上限'],
]

export function validateSettingsInput(draft) {
  const settings = { occlusion: Boolean(draft.occlusion) }
  for (const [key, min, max, label] of SETTING_BOUNDS) {
    const parsed = parseIntRange(draft[key], min, max, label)
    if (!parsed.ok) return { ok: false, field: key, error: parsed.error }
    settings[key] = parsed.value
  }
  return { ok: true, value: settings }
}

export function normalizeRecipe(base, overrides = {}) {
  const settings = { ...base.settings, ...(overrides.settings || {}) }
  let waves = overrides.waves ?? base.waves ?? 2
  let interval = overrides.interval ?? base.interval ?? 28
  if ((waves - 1) * interval >= settings.horizon) {
    if (settings.horizon <= 1) {
      waves = 1
      interval = 0
    } else {
      interval = Math.max(0, Math.floor((settings.horizon - 1) / Math.max(1, waves - 1)))
      if ((waves - 1) * interval >= settings.horizon) waves = 1
    }
  }
  return {
    layout: overrides.layout ?? base.layout ?? 'aisles',
    agents: overrides.agents ?? base.agents ?? 8,
    waves,
    interval,
    faults: overrides.faults ?? base.faults ?? 2,
    settings,
  }
}

export function recipeKey(recipe) {
  return JSON.stringify(recipe)
}

// Reconstructs exact ground-truth tile at (x, y) before sensor occlusion/loss/noise,
// matching src/warehouse/sensor.mbt lines 56-77.
export function groundTruthTile(trace, tick, x, y, selfId) {
  const rows = trace.scenario.rows
  const height = rows.length
  const width = rows[0].length
  const record = trace.records[tick]
  if (!record) return '#'
  const selfPos = record.frame.robots[selfId]?.position
  if (selfPos && selfPos.x === x && selfPos.y === y) return '@'
  if (x < 0 || y < 0 || x >= width || y >= height) return '#'
  let tile = rows[y][x] === '.' ? '.' : '#'
  const robots = record.frame.robots
  for (let i = 0; i < robots.length; i++) {
    const p = robots[i].position
    if (p.x === x && p.y === y) tile = 'o'
  }
  const closed = record.frame.closed
  for (let i = 0; i < closed.length; i++) {
    const c = closed[i]
    if (c.x === x && c.y === y) tile = '!'
  }
  return tile
}

export function analyzeVision(trace, tick, agent) {
  const record = trace.records[tick]
  const radius = trace.scenario.settings.radius
  const side = radius * 2 + 1
  const rows = trace.scenario.rows
  const height = rows.length
  const width = rows[0].length
  const robot = record?.frame?.robots?.[agent]
  const view = record?.views?.[agent]
  if (!robot || !view) {
    return {
      radius,
      side,
      center: { x: 0, y: 0 },
      cells: [],
      visibleCount: 0,
      unknownCount: 0,
      noisyCount: 0,
      messages: [],
    }
  }
  const cells = []
  let visibleCount = 0
  let unknownCount = 0
  let noisyCount = 0
  for (let row = 0; row < side; row++) {
    for (let col = 0; col < side; col++) {
      const dx = col - radius
      const dy = row - radius
      const x = robot.position.x + dx
      const y = robot.position.y + dy
      const perceived = view.tiles[row * side + col] || '?'
      const truth = groundTruthTile(trace, tick, x, y, agent)
      const inside = x >= 0 && y >= 0 && x < width && y < height
      const unknown = perceived === '?'
      const noisy = !unknown && perceived !== truth
      if (unknown) unknownCount++
      else visibleCount++
      if (noisy) noisyCount++
      cells.push({ row, col, dx, dy, x, y, inside, perceived, truth, unknown, noisy })
    }
  }
  return {
    radius,
    side,
    center: robot.position,
    cells,
    visibleCount,
    unknownCount,
    noisyCount,
    messages: view.messages || [],
  }
}

export function deriveTrace(trace) {
  const { scenario, records } = trace
  const rows = scenario.rows
  const height = rows.length
  const width = rows[0].length
  const agentCount = scenario.starts.length
  const totalSteps = Math.max(0, records.length - 1)
  const deadlockLimit = scenario.settings.deadlock

  const walls = []
  const floors = []
  for (let y = 0; y < height; y++) {
    const row = rows[y]
    for (let x = 0; x < width; x++) {
      if (row[x] === '#') {
        const hash = ((x * 73856093) ^ (y * 19349663) ^ ((x + y) * 83492791)) >>> 0
        walls.push({ x, y, hash })
      } else {
        floors.push({ x, y })
      }
    }
  }

  const trails = Array.from({ length: agentCount }, () => [])
  const cumulative = []
  const padsByTick = []
  const events = []

  const closureIntervals = (scenario.closures || [])
    .map(c => ({ start: c.start, until: c.until, cell: c.cell }))
    .sort((a, b) => a.start - b.start || a.until - b.until)

  const closureSpans = []
  for (const item of closureIntervals) {
    const last = closureSpans[closureSpans.length - 1]
    if (last && item.start <= last.until) {
      last.until = Math.max(last.until, item.until)
    } else {
      closureSpans.push({ start: item.start, until: item.until })
    }
  }

  const prevClosedSet = new Set()
  for (let t = 0; t < records.length; t++) {
    const rec = records[t]
    cumulative.push(rec.frame.robots.map((_, id) => (cumulative[t - 1]?.[id] ?? 0) + (rec.rewards[id] ?? 0)))
    const prevRec = t > 0 ? records[t - 1] : null
    const pickups = []
    const dropoffs = []

    const curClosedSet = new Set()
    for (const c of rec.frame.closed) {
      const key = `${c.x},${c.y}`
      curClosedSet.add(key)
      if (!prevClosedSet.has(key)) {
        events.push({
          tick: t,
          type: 'closure',
          color: '#f43f5e',
          text: `通道 (${c.x}, ${c.y}) 临时封路生效`,
        })
      }
    }
    prevClosedSet.clear()
    for (const key of curClosedSet) prevClosedSet.add(key)

    for (let id = 0; id < agentCount; id++) {
      const r = rec.frame.robots[id]
      trails[id].push(r.position)

      if (r.job != null && scenario.jobs[r.job]) {
        const job = scenario.jobs[r.job]
        if (!r.carrying) {
          pickups.push({ x: job.pickup.x, y: job.pickup.y, agent: id, job: r.job })
          dropoffs.push({ x: job.dropoff.x, y: job.dropoff.y, agent: id, job: r.job, pending: true })
        } else {
          dropoffs.push({ x: job.dropoff.x, y: job.dropoff.y, agent: id, job: r.job, pending: false })
        }
      }

      if (prevRec) {
        const pr = prevRec.frame.robots[id]
        if (r.deliveries > pr.deliveries) {
          events.push({
            tick: t,
            agent: id,
            type: 'delivery',
            color: '#14b8a6',
            text: `AGV #${id} 在 (${r.position.x}, ${r.position.y}) 完成第 ${r.deliveries} 单送达`,
          })
        } else if (!pr.carrying && r.carrying) {
          events.push({
            tick: t,
            agent: id,
            type: 'pickup',
            color: '#ffbf36',
            text: `AGV #${id} 在 (${r.position.x}, ${r.position.y}) 完成装货`,
          })
        }
        if (r.stall === deadlockLimit && pr.stall < deadlockLimit) {
          events.push({
            tick: t,
            agent: id,
            type: 'deadlock',
            color: '#f43f5e',
            text: `AGV #${id} 连续停滞 ${r.stall} 步，达到死锁阈值`,
          })
        } else if (pr.stall >= deadlockLimit && r.last === 'Moved') {
          events.push({
            tick: t,
            agent: id,
            type: 'recovery',
            color: '#38bdf8',
            text: `AGV #${id} 在持续停滞后恢复移动`,
          })
        } else if (REJECTED_OUTCOMES.has(r.last)) {
          events.push({
            tick: t,
            agent: id,
            type: 'conflict',
            color: '#fb923c',
            text: `AGV #${id} 在 (${r.position.x}, ${r.position.y}) 发生${OUTCOME_LABELS[r.last] || r.last}`,
          })
        }
      }
    }

    padsByTick.push({ pickups, dropoffs })
  }

  const finalFrame = records[records.length - 1]?.frame
  if (finalFrame) {
    if (finalFrame.end === 'Completed') {
      events.push({
        tick: finalFrame.tick,
        type: 'end',
        color: '#14b8a6',
        text: `全部 ${finalFrame.metrics.tasks} 项仓储任务已在 ${finalFrame.tick} 步内送达`,
      })
    } else if (finalFrame.end === 'Truncated') {
      events.push({
        tick: finalFrame.tick,
        type: 'end',
        color: '#fb923c',
        text: `达到步数上限 ${finalFrame.tick} 步，完成 ${finalFrame.metrics.completed}/${finalFrame.metrics.tasks} 项任务`,
      })
    }
  }

  return {
    width,
    height,
    agentCount,
    totalSteps,
    horizon: scenario.settings.horizon,
    walls,
    floors,
    trails,
    cumulative,
    padsByTick,
    closureSpans,
    events,
  }
}

export function softsign(z) {
  return z / (1 + Math.abs(z))
}

export function softsignGrad(z) {
  const d = 1 + Math.abs(z)
  return 1 / (d * d)
}

// Exact analytical gradient × input attribution of Q_a wrt the 14 sensory features,
// plus synaptic signal strengths w1[j][k]*x[k] and w2[a][j]*hidden[j] for 3D rendering.
export function attributeThought(thought, net, actionName = thought?.chosen) {
  if (!thought || !net) return null
  const actionIndex = Math.max(0, ACTION_ORDER.indexOf(actionName))
  const hiddenCount = net.w1.length
  const inputCount = thought.inputs.length

  const hiddenGrad = new Array(hiddenCount)
  for (let j = 0; j < hiddenCount; j++) {
    hiddenGrad[j] = softsignGrad(thought.pre_hidden[j])
  }

  const gradients = new Array(inputCount).fill(0)
  const contributions = new Array(inputCount).fill(0)
  const items = []

  for (let k = 0; k < inputCount; k++) {
    let grad = 0
    for (let j = 0; j < hiddenCount; j++) {
      grad += net.w2[actionIndex][j] * hiddenGrad[j] * net.w1[j][k]
    }
    const input = thought.inputs[k]
    const contribution = input * grad
    gradients[k] = grad
    contributions[k] = contribution
    const key = thought.features[k] || FEATURE_ORDER[k] || `f_${k}`
    items.push({
      index: k,
      key,
      label: FEATURE_LABELS[key] || key,
      input,
      gradient: grad,
      contribution,
    })
  }

  const ranked = items
    .slice()
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution) || Math.abs(b.gradient) - Math.abs(a.gradient))

  const edges1 = Array.from({ length: hiddenCount }, (_, j) =>
    Array.from({ length: inputCount }, (_, k) => net.w1[j][k] * thought.inputs[k]),
  )
  const edges2 = Array.from({ length: ACTION_ORDER.length }, (_, a) =>
    Array.from({ length: hiddenCount }, (_, j) => net.w2[a][j] * thought.hidden[j]),
  )

  return {
    action: ACTION_ORDER[actionIndex],
    actionIndex,
    gradients,
    contributions,
    items,
    ranked,
    topDrivers: ranked.filter(d => Math.abs(d.contribution) > 1e-10).slice(0, 3),
    edges1,
    edges2,
  }
}
