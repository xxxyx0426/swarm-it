import { createEngineClient } from './engine.js'
import { POLICIES } from './protocol.js'
import { deriveTrace, POLICY_LABELS, LAYOUT_LABELS } from './model.js'

const colors = ['#af5508', '#087f75', '#1764bb', '#8656c5']
const axes = { noise: '观测噪声 %', loss: '感知丢失 %', delay: '附加延迟步', dropout: '无线丢包 %', closures: '封路事件数' }
const metrics = {
  completion: ['任务完成率', '%', '已交付订单 ÷ 全部订单，含超时回合。'],
  throughput: ['吞吐量', '单/百步', '每回合用实际运行步数折算为每百步送达量，再取均值。'],
  attempts: ['碰撞尝试', '次', '每回合同格、对向交换、跟车受阻、撞墙与闯封路的尝试总数。'],
  mean_wait: ['平均等待时间', '步/车', '有任务但未移动的累计机器人步数 ÷ 机器人数量，含主动等待。'],
  deadlock_rate: ['死锁率', '%', '至少一台车连续停滞达到阈值的回合占比。停滞包含主动等待。'],
  recovery_rate: ['停滞恢复率', '%', '达到停滞阈值后重新移动的次数 ÷ 全组触发次数。无触发时留空，未恢复的截断事件保留在分母。'],
  efficiency: ['路径效率', '%', '已完成任务的静态最短路总长 ÷ 对应移动总步数。无交付记零。'],
}
const $ = id => document.getElementById(id)
const val = id => Number($(id).value)
const value = (a, key) => key === 'recovery_rate' ? a.recovery_rate : a.mean[key]
const scale = key => metrics[key][1] === '%' ? 100 : 1
const format = (n, key) => n == null ? '—' : (n * scale(key)).toFixed(key === 'throughput' ? 2 : 1)
const table = (heads, rows) => `<table class="bench-table"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`
const policy = id => `<span class="curve-series" style="--series:${colors[POLICIES.indexOf(id)]}">${POLICY_LABELS[id]}</span>`

function chart(points, key) {
  const [name, unit, help] = metrics[key]
  const factor = scale(key)
  const values = points.flatMap(p => p.aggregates.map(a => value(a, key))).filter(v => v != null)
  const top = factor === 100 ? 100 : Math.max(1, Math.ceil(Math.max(...values) * 1.05))
  const x = level => 55 + 462 * level / 100
  const y = v => 201 - 172 * v * factor / top
  let svg = `<svg viewBox="0 0 545 240" role="img" aria-label="${name}随故障强度变化">`
  for (let i = 0; i <= 4; i++) {
    const row = 201 - i * 43
    svg += `<path d="M55 ${row} H517" stroke="#dbe6ea" stroke-dasharray="3 3"/>
      <text x="46" y="${row + 4}" text-anchor="end">${Number((i * top / 4).toFixed(2))}</text>`
  }
  svg += `<text x="17" y="14">${unit}</text>`
  points.forEach(p => {
    svg += `<text x="${x(p.level)}" y="219" text-anchor="middle">${p.level}</text>`
  })
  svg += '<text x="283" y="237" text-anchor="middle">相对故障强度 (%)</text>'
  POLICIES.forEach((id, i) => {
    let path = ''
    let dots = ''
    let connected = false
    for (const p of points) {
      const a = p.aggregates.find(a => a.algorithm === id)
      const v = value(a, key)
      if (v == null) { connected = false; continue }
      path += `${connected ? 'L' : 'M'}${x(p.level)},${y(v)} `
      connected = true
      dots += `<circle cx="${x(p.level)}" cy="${y(v)}" r="${5 - i * 0.6}" stroke="white" stroke-width="1" fill="${colors[i]}" data-level="${p.level}"><title>${POLICY_LABELS[id]} · 强度 ${p.level}% · ${format(v,key)} ${unit}</title></circle>`
    }
    svg += `<path d="${path}" stroke="${colors[i]}" stroke-width="2.5" fill="none"/>${dots}`
  })
  $('stressPlot').innerHTML = svg + '</svg>'
  $('curveKey').innerHTML = POLICIES.map(policy).join('')
  $('metricHelp').textContent = help + ' 数值表按策略列出。点击曲线节点或表中档位可定位案例。'
  $('stressSummary').innerHTML = table(['强度', ...POLICIES.map(id => POLICY_LABELS[id])],
    points.map(p => `<tr><td><button type="button" data-level="${p.level}">${p.level}%</button></td>${p.aggregates.map(a =>
      `<td title="${a.recoveries}/${a.deadlocks} 次停滞恢复 · ${a.truncated}/${a.n} 回合超时">${format(value(a, key), key)}</td>`).join('')}</tr>`).join(''))
}

function trials(report) {
  const level = val('trialLevel')
  const filter = $('trialFilter').value
  const point = report.points.find(p => p.level === level)
  const rows = point.trials.map((t, index) => {
    const m = t.metrics
    if (filter === 'truncated' && t.end !== 'Truncated') return ''
    if (filter === 'unresolved' && m.deadlocks === m.recoveries) return ''
    if (filter === 'attempts' && !m.attempts) return ''
    const diff = m.completion - report.points[0].trials[index].metrics.completion
    const delta = (diff > 0 ? '+' : '') + (diff * 100).toFixed(1)
    return `<tr><td>${policy(t.algorithm)}</td><td>${t.seed}</td><td>${m.completed}/${m.tasks}</td><td>${delta}</td>
      <td>${m.attempts}</td><td>${m.mean_wait.toFixed(1)}</td><td>${m.recoveries}/${m.deadlocks}</td>
      <td>${t.end === 'Truncated' ? '超时' : '完成'}</td>
      <td><button class="btn-mini" type="button" data-index="${index}">复盘</button></td></tr>`
  }).join('')
  $('stressTrials').innerHTML = rows
    ? table(['策略', '种子', '交付', '较零档 (百分点)', '尝试', '等待', '恢复/触发', '终止', ''], rows)
    : '<p class="muted-note">该档位无匹配案例。可切换至全部回合。</p>'
}

export function setupStress({ session, engine, workerSource, enterReview, setPlaying, setBusy, downloadBlob }) {
  const dialog = $('stressDialog')
  const runner = createEngineClient(workerSource)
  let last = null
  let running = false
  let request = 0
  let defaults
  const status = text => { $('stressStatus').textContent = text }
  const invalidate = () => {
    $('stressResult').hidden = true
    last = null
    status('勾选任意单项或组合。0 档关闭五类故障，100 档采用所填上限和完整封路计划。')
  }
  $('stressMetric').innerHTML = Object.entries(metrics).map(([id, item]) => `<option value="${id}">${item[0]}</option>`).join('')
  $('stressBtn').onclick = async () => {
    setPlaying(false)
    const r = session.recipe
    defaults ??= await engine.stressDefaults()
    $('stressSeed').value = session.seed
    $('faultAxes').innerHTML = defaults.axes.map(id => {
      const limit = id === 'delay' ? 32 : id === 'closures' ? 12 : 100
      const input = id === 'closures' ? r.faults : r.settings[id] || defaults[id]
      return `<label><span><input type="checkbox" name="axis" value="${id}" ${input ? 'checked' : ''}>${axes[id]}</span>
        <input id="peak${id}" aria-label="${axes[id]}" type="number" min="0" max="${limit}" required value="${input}"></label>`
    }).join('')
    $('stressContext').textContent = `${LAYOUT_LABELS[r.layout]} · ${r.agents} 台车 × ${r.waves} 波 · 上限 ${r.settings.horizon} 步 · 冻结当前 ${session.training.episodes} 回合权重。每个种子共用同一批订单，手动临时封路不参与。`
    invalidate()
    dialog.showModal()
  }
  $('stressForm').oninput = invalidate
  function working(flag) {
    running = flag
    $('stressControls').disabled = flag
    $('stressCancel').hidden = !flag
    $('stressTrials').inert = flag
  }
  function cancel() {
    if (!running) return
    request++
    runner.resetWorker()
    working(false)
    status('已取消本次运行。')
  }
  $('stressClose').onclick = () => dialog.close()
  dialog.onclose = cancel
  $('stressCancel').onclick = cancel
  $('stressForm').onsubmit = async e => {
    e.preventDefault()
    const selected = [...dialog.querySelectorAll('[name=axis]:checked')].map(el => el.value)
    const count = val('stressCount')
    const seeds = Array.from({ length: count }, (_, i) => val('stressSeed') + i)
    if (seeds.at(-1) > 2147483647) return status('末尾种子超过 2147483647')
    if (!selected.length || selected.some(id => val('peak' + id) === 0)) return status('请至少选择一项故障，并为勾选项填写正数上限。')
    const plan = { ...defaults, axes: selected, levels: $('stressLevels').value.split(',').map(Number) }
    for (const id of ['noise', 'loss', 'delay', 'dropout']) plan[id] = val('peak' + id)
    const config = { ...session.recipe, faults: val('peakclosures') }
    const seq = ++request
    invalidate()
    working(true)
    const n = count * plan.levels.length * POLICIES.length
    status(`MoonBit 正在运行 ${n} 个回合…`)
    try {
      const result = await runner.stress(config, seeds, POLICIES, session.training, plan)
      if (seq !== request) return
      last = result
      const points = result.report.points
      $('trialLevel').innerHTML = points.map(p => `<option value="${p.level}">强度 ${p.level}%</option>`).join('')
      $('trialLevel').value = '100'
      $('sweepLabel').textContent = `种子 ${seeds[0]}–${seeds.at(-1)} · ${n} 回合 · 含截断样本`
      $('stressResult').hidden = false
      chart(points, $('stressMetric').value)
      trials(last.report)
      status('同一策略、同一种子均与零档配对。视野半径、遮挡、通信范围与任务负载保持不变。')
    } catch (err) {
      if (seq === request) status(err.message)
    } finally {
      if (seq === request) working(false)
    }
  }
  $('stressMetric').onchange = () => chart(last.report.points, $('stressMetric').value)
  $('trialLevel').onchange = $('trialFilter').onchange = () => trials(last.report)
  $('stressResult').addEventListener('click', async event => {
    const levelButton = event.target.closest('[data-level]')
    if (levelButton && !running) {
      $('trialLevel').value = levelButton.dataset.level
      trials(last.report)
    }
    const btn = event.target.closest('[data-index]')
    if (!btn || running) return
    const level = val('trialLevel')
    const report = last.report
    const trial = report.points.find(p => p.level === level).trials[Number(btn.dataset.index)]
    const seq = ++request
    working(true)
    status('正在重算所选回合并核对终态、回报和指标…')
    try {
      const trace = await runner.replay(report, level, trial.seed, trial.algorithm)
      if (seq !== request) return
      const data = deriveTrace(trace)
      const mark = data.events.find(e => e.type === 'deadlock') ?? data.events.find(e => e.type === 'conflict')
      const tick = Math.max(0, (mark?.tick ?? data.totalSteps) - 1)
      const title = `强度 ${level}% · ${POLICY_LABELS[trial.algorithm]} · 种子 ${trial.seed} · ${mark ? '定位至' + (mark.type === 'deadlock' ? '首次持续停滞' : '首次冲突') + '前一步' : '定位至最后一次动作'}`
      working(false)
      dialog.close()
      setBusy(true, '正在审计回放…')
      await enterReview(trace, {
        tick, agent: mark?.agent ?? 0, mode: 'vision', title, training: session.training,
        onReturn: () => { status('已返回原配对结果。'); dialog.showModal() },
      })
    } catch (err) {
      if (seq === request) {
        status(err.message)
        if (!dialog.open) dialog.showModal()
      }
    } finally {
      if (seq === request) { working(false); setBusy(false) }
    }
  })
  $('stressCSV').onclick = () => downloadBlob('swarm-stress.csv', last.csv, 'text/csv;charset=utf-8')
  $('stressJSON').onclick = () => downloadBlob('swarm-stress.json', JSON.stringify(last.report))
}
