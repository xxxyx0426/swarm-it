import { ACTION_LABELS, OUTCOME_LABELS, REJECTED_OUTCOMES, POLICY_LABELS, TILE_LABELS, analyzeVision } from './model.js'

export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

const colors = { '@': 'self', o: 'peer', '!': 'gate', '#': 'wall', '.': 'free', '?': 'blind' }
const coords = p => p ? `(${p.x},${p.y})` : '无'
const label = (labels, key) => Object.hasOwn(labels, key) ? labels[key] : key

export function decisionAt(trace, tick, agent) {
  const record = trace.records[tick]
  const next = trace.records[tick + 1]
  const after = next?.frame.robots[agent]
  return {
    tick, agent, before: record.frame.robots[agent],
    vision: analyzeVision(trace, tick, agent),
    action: next?.actions[agent] ?? null, after: after ?? null,
    reward: next?.rewards[agent] ?? null,
    rejected: REJECTED_OUTCOMES.has(after?.last),
  }
}

function grid(vision, key, title) {
  const tiles = vision.cells.map(c => {
    const tile = c[key]
    const token = c.inside ? tile : '×'
    const tip = c.inside ? `${coords(c)} · 实况 ${TILE_LABELS[c.truth]} · 输入 ${TILE_LABELS[c.perceived]}` : '地图外 · 按墙处理'
    return `<i class="tile-${colors[tile]}${c.noisy ? ' differs' : ''}" title="${esc(tip)}">${vision.side > 9 ? '' : esc(token)}</i>`
  }).join('')
  return `<figure><figcaption>${title}</figcaption><div class="sight" style="--n:${vision.side}" aria-label="${title}">${tiles}</div></figure>`
}

export function renderDecision(session) {
  const { trace, tick, selected } = session
  const { before, vision, action, after, reward, rejected } = decisionAt(trace, tick, selected)
  const policy = esc(label(POLICY_LABELS, trace.algorithm))
  const messages = vision.messages.map(msg =>
    `<li><b>#${msg.sender}</b> ${coords(msg.position)} → ${coords(msg.target)} <small>T${msg.sent} 发 · ${tick - msg.sent} 步前</small></li>`
  ).join('')
  const next = action
    ? `<b>${esc(label(ACTION_LABELS, action.direction))}</b> · ${action.intent ? '广播 ' + esc(label(ACTION_LABELS, action.intent)) : '未广播'}`
    : '回合结束'
  const outcome = after
    ? `<b class="${rejected ? 'reject' : ''}">${esc(label(OUTCOME_LABELS, after.last))}</b> ${coords(after.position)} · 奖励 ${reward.toFixed(2)}`
    : '没有后续动作或奖励'
  return `<div class="card-head">
    <h2>单步复盘 <span>AGV #${selected} · ${policy}</span></h2>
    <span class="sub-tag">T${tick}${after ? ' → T' + (tick + 1) : ' · 终态'}</span>
  </div>
  <div class="decision-details">
    <div class="sights">
      ${grid(vision, 'truth', '环境实况')}
      ${grid(vision, 'perceived', '实际观测')}
      <small>未知 ? ${vision.unknownCount} 格 · <em>失真 ${vision.noisyCount} 格</em> · × 越界</small>
    </div>
    <div class="decision-inbox">
      <h3>已收消息 <span>${vision.messages.length}</span></h3>
      <ul>${messages || '<li>本步未收到广播</li>'}</ul>
      <small>发送时的位置 → 预约格</small>
    </div>
    <dl class="decision-log">
      <dt>位置与目标 · T${tick}</dt><dd>${coords(before.position)} → ${coords(before.target)}</dd>
      <dt>策略选择</dt><dd>${next}</dd>
      <dt>${after ? '执行结果 · T' + (tick + 1) : '时间轴终点'}</dt><dd>${outcome}</dd>
    </dl>
  </div>`
}
