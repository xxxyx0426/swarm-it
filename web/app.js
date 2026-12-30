// Main UI controller connecting the 4 distinct visualization modes,
// MoonBit Worker RPC engine, 3D Warehouse stage, and 3D Neural Network inspector.
import { POLICIES } from './protocol.js'
import {
  MODE_ORDER,
  MODES,
  POLICY_LABELS,
  END_LABELS,
  ACTION_ORDER,
  ACTION_LABELS,
  ACTION_SHORT_LABELS,
  OUTCOME_LABELS,
  REJECTED_OUTCOMES,
  robotColor,
  validateSeed,
  validateAgents,
  validateEpisodes,
  validateSettingsInput,
  parseIntRange,
  normalizeRecipe,
  recipeKey,
  analyzeVision,
  deriveTrace,
  attributeThought,
} from './model.js'
import { createEngineClient } from './engine.js'
import { createWarehouse3D } from './warehouse3d.js'
import { createNeural3D } from './neural3d.js'
import { icon, paintIcons } from './icons.js'

import { setupStress } from './stress.js'
import { esc, renderDecision } from './decision.js'

function downloadBlob(filename, content, mime = 'application/json;charset=utf-8') {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function createApp(workerSource) {
  paintIcons(document)

  const engine = createEngineClient(workerSource)
  const $ = id => document.getElementById(id)

  const dom = {
    modeTabs: $('modeTabs'),
    batchBtn: $('batchBtn'),
    importBtn: $('importBtn'),
    exportBtn: $('exportBtn'),
    importFileInput: $('importFileInput'),

    layoutSelect: $('layoutSelect'),
    seedField: $('seedField'),
    seedInput: $('seedInput'),
    rollSeedBtn: $('rollSeedBtn'),
    agentsField: $('agentsField'),
    agentsInput: $('agentsInput'),
    settingsBtn: $('settingsBtn'),
    settingsPopover: $('settingsPopover'),
    closeSettingsBtn: $('closeSettingsBtn'),
    resetSettingsBtn: $('resetSettingsBtn'),
    applySettingsBtn: $('applySettingsBtn'),
    settingsError: $('settingsError'),
    cfgRadius: $('cfgRadius'),
    cfgOcclusion: $('cfgOcclusion'),
    cfgNoise: $('cfgNoise'),
    cfgLoss: $('cfgLoss'),
    cfgRadio: $('cfgRadio'),
    cfgDelay: $('cfgDelay'),
    cfgDropout: $('cfgDropout'),
    cfgDeadlock: $('cfgDeadlock'),
    cfgHorizon: $('cfgHorizon'),

    policySwitch: $('policySwitch'),
    episodesField: $('episodesField'),
    episodesInput: $('episodesInput'),
    retrainBtn: $('retrainBtn'),
    validationBanner: $('validationBanner'),

    workspace: $('workspace'),
    stageCard: $('stageCard'),
    runStatusPill: $('runStatusPill'),
    modeTitleHud: $('modeTitleHud'),
    mapMetaHud: $('mapMetaHud'),
    cameraSwitch: $('cameraSwitch'),
    undoBlockBtn: $('undoBlockBtn'),
    addBlockBtn: $('addBlockBtn'),
    expandStageBtn: $('expandStageBtn'),
    warehouseMount: $('warehouseMount'),
    stageTooltip: $('stageTooltip'),
    blockHint: $('blockHint'),
    modeDescHud: $('modeDescHud'),
    mapLegend: $('mapLegend'),

    resetTickBtn: $('resetTickBtn'),
    prevTickBtn: $('prevTickBtn'),
    playBtn: $('playBtn'),
    nextTickBtn: $('nextTickBtn'),
    tickValue: $('tickValue'),
    tickMax: $('tickMax'),
    faultMarkers: $('faultMarkers'),
    timelineRange: $('timelineRange'),
    speedSelect: $('speedSelect'),
    endBadge: $('endBadge'),

    robotSelect: $('robotSelect'),
    robotChips: $('robotChips'),
    inspectorPanel: $('inspectorPanel'),
    activePolicyPill: $('activePolicyPill'),
    kpiGrid: $('kpiGrid'),
    paneWarehouse: $('paneWarehouse'),
    warehouseDutyTag: $('warehouseDutyTag'),
    warehouseDetails: $('warehouseDetails'),
    panePaths: $('panePaths'),
    fleetPathsBody: $('fleetPathsBody'),
    paneVision: $('paneVision'),
    visionRadiusTag: $('visionRadiusTag'),
    visionStats: $('visionStats'),
    vision2dCanvas: $('vision2dCanvas'),
    radioSummary: $('radioSummary'),
    radioList: $('radioList'),
    eventCountNote: $('eventCountNote'),
    eventList: $('eventList'),

    neuralPanel: $('neuralPanel'),
    neuralModeBadge: $('neuralModeBadge'),
    resetNeuralCamBtn: $('resetNeuralCamBtn'),
    neuralMount: $('neuralMount'),
    neuralTooltip: $('neuralTooltip'),
    decisionStrip: $('decisionStrip'),
    attribList: $('attribList'),
    tabularStateNote: $('tabularStateNote'),
    actionBars: $('actionBars'),
    trainStatsNote: $('trainStatsNote'),
    trainingCurveWrap: $('trainingCurveWrap'),

    engineStatusText: $('engineStatusText'),
    batchDialog: $('batchDialog'),
    closeBatchBtn: $('closeBatchBtn'),
    batchForm: $('batchForm'),
    batchSeedStart: $('batchSeedStart'),
    batchCount: $('batchCount'),
    runBatchSubmit: $('runBatchSubmit'),
    batchExportBtns: $('batchExportBtns'),
    exportBatchCsvBtn: $('exportBatchCsvBtn'),
    exportBatchJsonBtn: $('exportBatchJsonBtn'),
    batchResultArea: $('batchResultArea'),

    toastNotice: $('toastNotice'),
    busyBanner: $('busyBanner'),
    busyText: $('busyText'),
  }

  const session = {
    defaultRecipe: null,
    recipe: null,
    seed: 42,
    policy: 'coordinated',
    episodes: 80,
    training: { recipeKey: '', episodes: 80, q: null, mlp: null },

    trace: null,
    derived: null,
    baseScenario: null,
    addedClosures: [],

    mode: 'warehouse',
    cameraPreset: 'orbit',
    selected: 0,
    tick: 0,
    phase: 0,
    playing: false,
    speed: 1,
    blockMode: false,

    thought: null,
    attrib: null,
    review: null,
    lastBatch: null,
    opSeq: 0,
    thinkSeq: 0,
  }

  let toastTimer = 0
  function showToast(message, isError = false) {
    clearTimeout(toastTimer)
    dom.toastNotice.textContent = message
    dom.toastNotice.classList.toggle('error', isError)
    dom.toastNotice.hidden = false
    toastTimer = setTimeout(() => {
      dom.toastNotice.hidden = true
    }, 3600)
  }

  function setBusy(active, label = '正在运行 MoonBit 引擎…') {
    dom.busyBanner.hidden = !active
    dom.busyText.textContent = label
    dom.runStatusPill.dataset.state = active ? 'busy' : 'ready'
    session.busy = active
    const inspecting = Boolean(session.review)
    for (const el of document.querySelectorAll('.toolbar input, .toolbar button, .toolbar select')) {
      el.disabled = active || (inspecting && !el.dataset.policy)
    }
    dom.addBlockBtn.disabled = active || !POLICIES.includes(session.policy)
    dom.undoBlockBtn.disabled = active
    $('stressBtn').disabled = inspecting || active
    dom.batchBtn.disabled = inspecting || active
    dom.importBtn.disabled = inspecting || active
    $('returnFromReview').disabled = active
  }

  function showValidationError(fieldEl, message) {
    if (fieldEl) fieldEl.classList.add('invalid')
    dom.validationBanner.textContent = message
    dom.validationBanner.hidden = false
  }

  function clearValidationError(fieldEl) {
    if (fieldEl) fieldEl.classList.remove('invalid')
    if (
      !dom.seedField.classList.contains('invalid') &&
      !dom.agentsField.classList.contains('invalid') &&
      !dom.episodesField.classList.contains('invalid')
    ) {
      dom.validationBanner.hidden = true
    }
  }

  function positionTooltip(tipEl, containerEl, info) {
    if (!info) {
      tipEl.hidden = true
      return
    }
    tipEl.innerHTML = `<b>${esc(info.title)}</b><span>${esc(info.detail)}</span>`
    tipEl.hidden = false
    const maxX = Math.max(16, containerEl.clientWidth - 280)
    const maxY = Math.max(16, containerEl.clientHeight - 76)
    const x = Math.max(12, Math.min(maxX, info.x + 14))
    const y = Math.max(12, Math.min(maxY, info.y + 14))
    tipEl.style.left = `${x}px`
    tipEl.style.top = `${y}px`
  }

  const warehouse3d = createWarehouse3D(dom.warehouseMount, {
    onSelectRobot(id) {
      selectRobot(id)
    },
    onInjectClosure(x, y) {
      injectTemporaryClosure(x, y)
    },
    onHover(info) {
      positionTooltip(dom.stageTooltip, dom.warehouseMount, info)
    },
  })

  const neural3d = createNeural3D(dom.neuralMount, {
    onHoverNeuron(info) {
      positionTooltip(dom.neuralTooltip, dom.neuralMount, info)
    },
  })

  function activeNeuralNet() {
    return session.trace?.net ?? session.review?.training?.mlp?.net ?? session.training.mlp?.net ?? null
  }

  function syncSettingsInputs(recipe) {
    dom.layoutSelect.value = recipe.layout
    dom.agentsInput.value = String(recipe.agents)
    $('cfgFaults').value = String(recipe.faults)
    $('cfgWaves').value = String(recipe.waves)
    $('cfgInterval').value = String(recipe.interval)
    const s = recipe.settings
    dom.cfgRadius.value = String(s.radius)
    dom.cfgOcclusion.checked = Boolean(s.occlusion)
    dom.cfgNoise.value = String(s.noise)
    dom.cfgLoss.value = String(s.loss)
    dom.cfgRadio.value = String(s.radio)
    dom.cfgDelay.value = String(s.delay)
    dom.cfgDropout.value = String(s.dropout)
    dom.cfgDeadlock.value = String(s.deadlock)
    dom.cfgHorizon.value = String(s.horizon)
  }

  function rebuildAgentSelectors() {
    if (!session.derived) return
    const count = session.derived.agentCount
    if (session.selected >= count) session.selected = 0

    dom.robotSelect.innerHTML = Array.from(
      { length: count },
      (_, id) => `<option value="${id}"${id === session.selected ? ' selected' : ''}>AGV #${id}</option>`,
    ).join('')

    dom.robotChips.innerHTML = Array.from(
      { length: count },
      (_, id) =>
        `<button type="button" class="robot-chip" data-robot="${id}" aria-pressed="${id === session.selected}">` +
        `<i style="--c:${robotColor(id)}"></i>#${id}</button>`,
    ).join('')
  }

  function renderFaultTimeline() {
    if (!session.derived) return
    const maxStep = Math.max(1, session.derived.totalSteps)
    dom.timelineRange.max = String(session.derived.totalSteps)
    dom.faultMarkers.innerHTML = session.derived.closureSpans.filter(s => s.start < maxStep)
      .map(span => {
        const left = Math.max(0, Math.min(100, (span.start / maxStep) * 100))
        const width = Math.max(1.2, Math.min(100 - left, ((span.until - span.start) / maxStep) * 100))
        return `<b style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></b>`
      })
      .join('')
  }

  function renderModeChrome() {
    const modeCfg = MODES[session.mode] || MODES.warehouse
    for (const btn of dom.modeTabs.querySelectorAll('[data-mode]')) {
      btn.setAttribute('aria-selected', String(btn.dataset.mode === session.mode))
    }
    dom.workspace.dataset.panel = modeCfg.panel
    dom.inspectorPanel.hidden = modeCfg.panel !== 'inspector'
    dom.neuralPanel.hidden = modeCfg.panel !== 'neural'

    dom.paneWarehouse.hidden = session.mode !== 'warehouse'
    dom.panePaths.hidden = session.mode !== 'paths'
    dom.paneVision.hidden = session.mode !== 'vision'

    dom.modeTitleHud.textContent = modeCfg.title
    dom.modeDescHud.textContent = modeCfg.desc
    dom.mapLegend.innerHTML = modeCfg.legend
      .map(item => `<span><i style="--c:${item.color}"></i>${esc(item.label)}</span>`)
      .join('')

    neural3d.setActive(session.mode === 'neural')
    warehouse3d.resize()
    if (session.mode === 'neural') {
      neural3d.resize()
      renderTrainingCurve()
    }
  }

  function renderTransportBar() {
    if (!session.trace || !session.derived) return
    const total = session.derived.totalSteps
    const tick = Math.max(0, Math.min(session.tick, total))
    const frame = session.trace.records[tick].frame
    dom.tickValue.textContent = String(tick)
    dom.tickMax.textContent = `/ ${total} 步`
    dom.timelineRange.value = String(tick)
    const pct = total > 0 ? (tick / total) * 100 : 0
    dom.timelineRange.style.setProperty('--pct', `${pct.toFixed(2)}%`)

    const endKey = frame.end || 'Running'
    dom.endBadge.dataset.end = endKey
    dom.endBadge.textContent = END_LABELS[endKey] || endKey

    dom.mapMetaHud.textContent = `${session.derived.width}×${session.derived.height} · ${session.derived.agentCount} 台 AGV · 种子 ${session.trace.seed}`
    dom.undoBlockBtn.hidden = session.addedClosures.length === 0
    if (session.addedClosures.length > 0) {
      dom.undoBlockBtn.querySelector('span').textContent = `撤销封路 (${session.addedClosures.length})`
    }
  }

  function renderInspectorPanels() {
    if (!session.trace || !session.derived) return
    const tick = Math.max(0, Math.min(session.tick, session.derived.totalSteps))
    const rec = session.trace.records[tick]
    const nextRec = tick + 1 < session.trace.records.length ? session.trace.records[tick + 1] : null
    const m = rec.frame.metrics
    const sel = session.selected
    const robot = rec.frame.robots[sel]

    $('decisionDetail').innerHTML = renderDecision(session)
    dom.activePolicyPill.textContent = POLICY_LABELS[session.trace.algorithm] || session.trace.algorithm

    const completionPct = (m.completion * 100).toFixed(0)
    const effPct = m.traveled > 0 ? `${(m.efficiency * 100).toFixed(0)}%` : '—'
    dom.kpiGrid.innerHTML = [
      `<div class="kpi-item"><span>任务完成进度</span><strong>${completionPct}%</strong><small>${m.completed}/${m.tasks} 单</small></div>`,
      `<div class="kpi-item"><span>百步吞吐率</span><strong>${m.throughput.toFixed(1)}</strong><small>单/百步</small></div>`,
      `<div class="kpi-item"><span>冲突与撞击</span><strong>${m.attempts}</strong><small>冲突 ${m.conflicts} · 受阻 ${m.impacts}</small></div>`,
      `<div class="kpi-item"><span>已交付路径效率</span><strong>${effPct}</strong><small>等待 ${m.mean_wait.toFixed(1)} 步</small></div>`,
    ].join('')

    // Mode 1: Warehouse single-robot & facility status
    if (session.mode === 'warehouse' && robot) {
      const job = robot.job != null ? session.trace.scenario.jobs[robot.job] : null
      const dutyText = robot.carrying ? '载货送达中' : robot.target ? '空载前往取货' : '空闲待命'
      dom.warehouseDutyTag.textContent = `AGV #${sel} · ${dutyText}`
      const returnVal = session.derived.cumulative[tick][sel].toFixed(2)
      const stepReward = tick > 0 ? (rec.rewards?.[sel] ?? 0).toFixed(2) : '0.00'
      dom.warehouseDetails.innerHTML = [
        ['当前网格坐标', `(${robot.position.x}, ${robot.position.y})`],
        ['当前导航目标', robot.target ? `(${robot.target.x}, ${robot.target.y})` : '无待办目标'],
        ['关联工单编号', job ? `#${robot.job} (${job.pickup.x},${job.pickup.y}) → (${job.dropoff.x},${job.dropoff.y})` : '—'],
        ['上一步执行结果', tick ? OUTCOME_LABELS[robot.last] || robot.last : '初始状态'],
        ['已完成配送单数', `${robot.deliveries} 单 (停滞 ${robot.stall} 步)`],
        ['单步奖励 / 累计回报', `${stepReward} / ${returnVal}`],
        ['当前生效封路格', rec.frame.closed.length > 0 ? rec.frame.closed.map(c => `(${c.x},${c.y})`).join(' ') : '无封路'],
      ]
        .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`)
        .join('')
    }

    // Mode 2: Fleet paths, actions & broadcast intents table
    if (session.mode === 'paths') {
      dom.fleetPathsBody.innerHTML = rec.frame.robots
        .map((r, id) => {
          const act = nextRec?.actions?.[id]
          const dirLabel = act ? ACTION_SHORT_LABELS[act.direction] || act.direction : '终态'
          const intentLabel = act?.intent ? ACTION_SHORT_LABELS[act.intent] || act.intent : '—'
          const result = nextRec?.frame.robots[id].last
          const rejected = REJECTED_OUTCOMES.has(result)
          const pillCls = rejected ? 'warn' : result === 'Waited' ? 'wait' : ''
          const goalStr = r.target ? `→(${r.target.x},${r.target.y})` : '→待命'
          return (
            `<tr data-pick-robot="${id}" class="${id === sel ? 'is-selected' : ''}">` +
            `<td><span style="color:${robotColor(id)};font-weight:800">●</span> #${id}</td>` +
            `<td>(${r.position.x},${r.position.y})${goalStr}</td>` +
            `<td>${esc(dirLabel)}</td>` +
            `<td>${esc(intentLabel)}</td>` +
            `<td><span class="outcome-pill ${pillCls}">${esc(OUTCOME_LABELS[result] || '—')}</span></td>` +
            `</tr>`
          )
        })
        .join('')
    }

    // Mode 3: 2D local sensory matrix + noise discrepancy count + radio inbox
    if (session.mode === 'vision') {
      const vis = analyzeVision(session.trace, tick, sel)
      dom.visionRadiusTag.textContent = `AGV #${sel} · ${vis.side}×${vis.side} 视野 (R=${vis.radius})`
      dom.visionStats.innerHTML = [
        `<div class="stat-chip">可见网格<b>${vis.visibleCount}</b></div>`,
        `<div class="stat-chip">遮挡/丢失 (?)<b>${vis.unknownCount}</b></div>`,
        `<div class="stat-chip ${vis.noisyCount > 0 ? 'alert' : ''}">噪声失真格<b>${vis.noisyCount}</b></div>`,
      ].join('')
      drawVision2DCanvas(dom.vision2dCanvas, vis, robotColor(sel))

      const msgs = vis.messages
      dom.radioSummary.textContent = `无线电收件箱 (${msgs.length} 条广播 · 半径 ${session.trace.scenario.settings.radio})`
      if (msgs.length === 0) {
        dom.radioList.innerHTML = '<li class="muted-note">当前时间步未收到邻近机器人广播意图</li>'
      } else {
        dom.radioList.innerHTML = msgs
          .map(msg => {
            const age = tick - msg.sent
            return `<li><b>AGV #${msg.sender}</b> 发送于 (${msg.position.x},${msg.position.y}) → 预约 (${msg.target.x},${msg.target.y}) <span class="muted-note">[消息年龄 ${age} 步]</span></li>`
          })
          .join('')
      }
    }

    const pastEvents = session.derived.events.filter(ev => ev.tick <= tick)
    const nearbyEvents = pastEvents.slice(-24).reverse()
    dom.eventCountNote.textContent = `截至 T${tick} 共 ${pastEvents.length} 条`
    if (nearbyEvents.length === 0) {
      dom.eventList.innerHTML = '<li class="muted-note">当前尚无冲突、封路或送达事件</li>'
    } else {
      dom.eventList.innerHTML = nearbyEvents
        .map(
          ev =>
            `<li data-jump-tick="${ev.tick}"${ev.agent != null ? ` data-jump-agent="${ev.agent}"` : ''}>` +
            `<time>T=${ev.tick}</time><span class="event-dot" style="--c:${ev.color}"></span>` +
            `<span>${esc(ev.text)}</span></li>`,
        )
        .join('')
    }
  }

  function drawVision2DCanvas(canvas, vis, selfHex) {
    const ctx = canvas.getContext('2d')
    const W = canvas.width
    const H = canvas.height
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = '#0c1721'
    ctx.fillRect(0, 0, W, H)

    const side = Math.max(1, vis.side)
    const pad = 8
    const cellPx = (W - pad * 2) / side

    for (const cell of vis.cells) {
      const x = pad + cell.col * cellPx
      const y = pad + cell.row * cellPx
      const s = cellPx - 2

      let fill = '#162938'
      let glyphColor = '#94a3b8'
      if (cell.perceived === '@') {
        fill = selfHex
        glyphColor = '#0f172a'
      } else if (cell.perceived === '.') {
        fill = 'rgba(45, 212, 191, 0.22)'
        glyphColor = '#5eead4'
      } else if (cell.perceived === '#') {
        fill = 'rgba(59, 130, 246, 0.36)'
        glyphColor = '#bfdbfe'
      } else if (cell.perceived === '!') {
        fill = 'rgba(244, 63, 94, 0.42)'
        glyphColor = '#fecdd3'
      } else if (cell.perceived === 'o') {
        fill = 'rgba(56, 189, 248, 0.38)'
        glyphColor = '#e0f2fe'
      } else if (cell.perceived === '?') {
        fill = '#0f172a'
        glyphColor = '#475569'
      }

      ctx.fillStyle = fill
      ctx.fillRect(x + 1, y + 1, s, s)

      if (cell.noisy) {
        ctx.strokeStyle = '#fb7185'
        ctx.lineWidth = 2.2
        ctx.strokeRect(x + 2, y + 2, s - 2, s - 2)
      }

      if (side <= 11) {
        ctx.fillStyle = glyphColor
        ctx.font = `bold ${Math.max(10, Math.floor(cellPx * 0.42))}px Consolas, monospace`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(cell.perceived, x + cellPx / 2, y + cellPx / 2 + 0.5)
      }
    }
  }

  function renderNeuralInspector(error = '') {
    const { thought, attrib, trace, tick, selected } = session
    const after = trace.records[tick + 1]
    const idle = !trace.records[tick].frame.robots[selected].target
    const isLiveMlp = trace.algorithm === 'mlp'
    const policy = POLICY_LABELS[trace.algorithm] || trace.algorithm
    const note = !after ? '已到终态 · 没有下一次决策'
      : idle ? '当前没有任务 · 按规则等待，无模型决策'
      : error || '正在读取本步模型输出…'
    $('neuralMount').classList.toggle('is-empty', !thought)
    $('neuralMount').dataset.note = !thought ? note : ''
    dom.neuralModeBadge.textContent = isLiveMlp ? '轨迹内置 MLP · 前向重算' : `${policy}轨迹 · MLP 仅作参考`
    dom.neuralModeBadge.classList.toggle('probe', !isLiveMlp)
    const actual = after?.actions[selected]
    const outcome = after?.frame.robots[selected].last
    const action = actual ? ACTION_LABELS[actual.direction] : '—'
    const result = after ? OUTCOME_LABELS[outcome] : '—'
    const explanation = isLiveMlp
      ? '记录策略取最大 Q 值。'
      : trace.algorithm === 'q' ? '实际选择依据表 Q。MLP 仅用相同观测做对照。'
        : '记录策略没有输出 Q 值。MLP 仅用相同观测做对照。'
    $('explainMethod').textContent = explanation + '罗盘与百分比展示 MLP 的缩放 Softmax 权重，不代表采样概率或置信度。梯度 × 输入反映局部敏感度，不能推断因果。'
    const modelBox = thought
      ? `<span>${isLiveMlp ? 'MLP 选择' : '参考 MLP 首选'}</span><strong>${esc(ACTION_LABELS[thought.chosen])}</strong><small>Q ${thought.q_values[ACTION_ORDER.indexOf(thought.chosen)].toFixed(3)}</small>`
      : `<span>模型状态</span><strong>${esc(!after ? '终态' : idle ? '未调用' : error ? '不可用' : '计算中')}</strong>`
    dom.decisionStrip.innerHTML = [
      `<div class="decision-box">${modelBox}</div>`,
      `<div class="decision-box"><span>AGV #${selected} · T${tick} 实际动作</span><strong>${esc(action)}</strong></div>`,
      `<div class="decision-box"><span>${after ? 'T' + (tick + 1) + ' 执行结果' : '回合结束'}</span><strong>${esc(result)}</strong></div>`,
    ].join('')
    if (!thought || !attrib) {
      dom.attribList.textContent = '—'
      dom.actionBars.textContent = note
      dom.tabularStateNote.textContent = ''
      return
    }

    // Top-3 Gradient × Input Attributions
    const maxAbs = Math.max(0.05, ...attrib.topDrivers.map(d => Math.abs(d.contribution)))
    dom.attribList.innerHTML = attrib.topDrivers
      .map(item => {
        const pct = Math.min(100, (Math.abs(item.contribution) / maxAbs) * 100)
        const pos = item.contribution >= 0
        const sign = pos ? '+' : ''
        const barColor = pos ? '#0d9488' : '#e11d48'
        return (
          `<div class="attrib-row">` +
          `<div class="attrib-top"><span>${esc(item.label)} <small class="muted-note">(x=${item.input.toFixed(2)})</small></span>` +
          `<span class="attrib-num ${pos ? 'pos' : 'neg'}">${sign}${item.contribution.toFixed(3)}</span></div>` +
          `<div class="attrib-bar-track"><div class="attrib-bar-fill" style="width:${pct.toFixed(1)}%;background:${barColor}"></div></div>` +
          `</div>`
        )
      })
      .join('')

    if (!attrib.topDrivers.length) dom.attribList.textContent = '各项均为零'
    const hasTabular = trace.algorithm === 'q' && Array.isArray(thought.tabular_q)
    dom.tabularStateNote.textContent = hasTabular
      ? `实际表 Q · 状态 #${thought.tabular_state}`
      : isLiveMlp ? 'MLP 输出' : 'MLP 参考值'

    dom.actionBars.innerHTML = ACTION_ORDER.map((act, idx) => {
      const prob = (thought.probs[idx] || 0) * 100
      const qVal = thought.q_values[idx] || 0
      const isChosen = thought.chosen === act
      const isRecorded = thought.recorded === act
      const tabText = hasTabular ? ` · 表Q ${thought.tabular_q[idx].toFixed(2)}` : ''
      const badge = (isChosen ? ' ★' : '') + (isRecorded ? ' 实' : '')
      return (
        `<div class="action-row${isChosen ? ' is-chosen' : ''}${isRecorded ? ' is-recorded' : ''}">` +
        `<span class="action-name">${esc(ACTION_LABELS[act])}${badge}</span>` +
        `<div class="prob-track"><div class="prob-fill" style="width:${prob.toFixed(2)}%"></div></div>` +
        `<span class="action-metrics">${prob.toFixed(1)}% · MLP ${qVal >= 0 ? '+' : ''}${qVal.toFixed(2)}${tabText}</span>` +
        `</div>`
      )
    }).join('')
  }

  function renderTrainingCurve() {
    if (session.review) {
      dom.trainStatsNote.textContent = '回放模式'
      dom.trainingCurveWrap.textContent = '轨迹未包含训练曲线'
      return
    }
    const mlpCurve = session.training.mlp?.curve || []
    const qCurve = session.training.q?.curve || []
    if (mlpCurve.length === 0) {
      dom.trainingCurveWrap.innerHTML = '<span class="muted-note">暂无训练曲线数据</span>'
      return
    }
    const lastPt = mlpCurve[mlpCurve.length - 1]
    const updates = session.training.mlp?.net?.updates ?? 0
    dom.trainStatsNote.textContent = `绿 MLP · 灰 Q 表 · ${mlpCurve.length} 回合 · ${updates} 次梯度更新 · 末轮完成率 ${(lastPt.completion * 100).toFixed(0)}%`

    const W = 380
    const H = 58
    const toPath = (pts, getter, minV, maxV) => {
      if (pts.length === 0) return ''
      const span = Math.max(1e-6, maxV - minV)
      return pts
        .map((p, i) => {
          const x = (i / Math.max(1, pts.length - 1)) * W
          const y = H - ((getter(p) - minV) / span) * (H - 8) - 4
          return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
        })
        .join(' ')
    }

    const mlpPath = toPath(mlpCurve, p => p.completion, 0, 1)
    const qPath = toPath(qCurve, p => p.completion, 0, 1)

    dom.trainingCurveWrap.innerHTML =
      `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-label="MLP 与 Q 表各训练回合完成率">` +
      `<line x1="0" y1="${H - 4}" x2="${W}" y2="${H - 4}" stroke="#d8e2e5" stroke-width="1"/>` +
      `<line x1="0" y1="4" x2="${W}" y2="4" stroke="#e6eef0" stroke-dasharray="3 3" stroke-width="1"/>` +
      (qPath ? `<path d="${qPath}" fill="none" stroke="#94a3b8" stroke-width="1.6" opacity="0.75"/>` : '') +
      `<path d="${mlpPath}" fill="none" stroke="#0d9488" stroke-width="2.3"/>` +
      `</svg>`
  }

  async function syncNeuralThought() {
    const seq = ++session.thinkSeq
    const { trace, tick, selected: agent, mode } = session
    const net = activeNeuralNet()
    session.thought = null
    session.attrib = null
    if (!trace || mode !== 'neural') return
    if (!trace.records[tick + 1] || !trace.records[tick].frame.robots[agent].target || !net) {
      renderNeuralInspector(net ? '' : '没有可供分析的模型')
      return
    }
    try {
      const cached = engine.peekThought(tick, agent, net)
      if (!cached) renderNeuralInspector()
      const thought = cached ?? await engine.think(tick, agent, net)
      if (seq !== session.thinkSeq || trace !== session.trace) return
      if (thought.tick !== tick || thought.agent !== agent) throw new Error('轨迹时间步或智能体不匹配')
      session.thought = thought
      session.attrib = attributeThought(thought, net)
      warehouse3d.setState({ thought })
      neural3d.update(thought, session.attrib, net)
      renderNeuralInspector()
      if (session.playing) engine.prefetchThoughts(tick, session.derived.totalSteps - 1, agent, net, 2)
    } catch (err) {
      if (seq === session.thinkSeq) renderNeuralInspector(`无法计算前向输出 · ${err.message}`)
    }
  }

  function refreshAllViews() {
    renderTransportBar()
    renderInspectorPanels()
    warehouse3d.setState({
      mode: session.mode,
      tick: session.tick,
      phase: session.phase,
      selected: session.selected,
      thought: null,
    })
    syncNeuralThought()
  }

  function setMode(modeId) {
    if (!MODES[modeId]) return
    session.mode = modeId
    renderModeChrome()
    refreshAllViews()
  }

  function setPlaying(flag) {
    session.playing = Boolean(flag)
    if (!session.playing) session.phase = 0
    dom.playBtn.innerHTML = icon(session.playing ? 'pause' : 'play', 18)
    dom.playBtn.setAttribute('aria-label', session.playing ? '暂停' : '播放')
    warehouse3d.setState({ phase: session.phase })
  }

  function seekTick(nextTick) {
    if (!session.derived) return
    const clamped = Math.max(0, Math.min(nextTick, session.derived.totalSteps))
    session.tick = clamped
    session.phase = 0
    refreshAllViews()
  }

  function selectRobot(id) {
    if (!session.derived) return
    const clamped = Math.max(0, Math.min(id, session.derived.agentCount - 1))
    session.selected = clamped
    dom.robotSelect.value = String(clamped)
    for (const chip of dom.robotChips.querySelectorAll('[data-robot]')) {
      chip.setAttribute('aria-pressed', String(Number(chip.dataset.robot) === clamped))
    }
    refreshAllViews()
  }

  async function ensureTrained(recipe, episodes, force = false) {
    const key = recipeKey(recipe)
    if (
      !force &&
      session.training.recipeKey === key &&
      session.training.episodes === episodes &&
      session.training.q &&
      session.training.mlp
    ) {
      return
    }
    setBusy(true, `MoonBit 正在训练 Q 表与 MLP 神经网络 (${episodes} 回合)…`)
    const t0 = performance.now()
    const [q, mlp] = await Promise.all([
      engine.train(recipe, episodes, 'q'),
      engine.train(recipe, episodes, 'mlp'),
    ])
    const dt = (performance.now() - t0).toFixed(0)
    session.training = { recipeKey: key, episodes, q, mlp }
    dom.engineStatusText.textContent = `训练完成 (${episodes} 回合 · ${dt} ms · ${engine.getTransportMode() === 'worker' ? 'Web Worker' : '主线程'})`
    renderTrainingCurve()
  }

  function presentTrace(trace, resetCamera, tick = 0) {
    session.trace = trace
    session.policy = trace.algorithm
    session.seed = trace.seed
    session.derived = deriveTrace(trace)
    session.tick = Math.min(tick, session.derived.totalSteps)
    session.phase = 0
    session.thought = null
    for (const b of dom.policySwitch.querySelectorAll('[data-policy]')) {
      b.setAttribute('aria-pressed', String(b.dataset.policy === trace.algorithm))
    }
    dom.seedInput.value = String(trace.seed)
    dom.agentsInput.value = String(trace.scenario.starts.length)
    rebuildAgentSelectors()
    renderFaultTimeline()
    warehouse3d.setTrace(trace, session.derived, resetCamera)
    renderModeChrome()
    refreshAllViews()
  }

  async function executeSimulation({ retrain = false, keepClosures = false, keepTick = false } = {}) {
    const seq = ++session.opSeq
    setPlaying(false)
    try {
      if (!session.review) await ensureTrained(session.recipe, session.episodes, retrain)
      if (seq !== session.opSeq) return
      setBusy(true, `MoonBit 正在运行 ${POLICY_LABELS[session.policy]} 仿真…`)
      const useBase = session.review || (keepClosures && session.baseScenario)
      const additions = keepClosures ? session.addedClosures : []
      const config = useBase ? {
        ...session.baseScenario,
        closures: [...session.baseScenario.closures, ...additions],
      } : session.recipe
      const t0 = performance.now()
      const trace = await engine.run(config, session.seed, session.policy, session.review?.training ?? session.training)
      if (seq !== session.opSeq) return
      const dt = (performance.now() - t0).toFixed(1)
      if (!useBase) session.baseScenario = trace.scenario
      session.addedClosures = additions
      presentTrace(trace, !keepClosures, keepTick ? session.tick : 0)
      dom.engineStatusText.textContent = `${POLICY_LABELS[trace.algorithm]} · ${session.derived.totalSteps} 步仿真完成 (${dt} ms)`
      if (session.review) $('reviewTitle').textContent = '复盘场景 · 当前为重新运行的分支'
      return true
    } catch (err) {
      if (session.trace) {
        session.policy = session.trace.algorithm
        session.seed = session.trace.seed
        dom.seedInput.value = String(session.seed)
        for (const b of dom.policySwitch.querySelectorAll('[data-policy]')) {
          b.setAttribute('aria-pressed', String(b.dataset.policy === session.policy))
        }
      }
      showToast(`仿真失败 · ${err.message}`, true)
      return false
    } finally {
      if (seq === session.opSeq) setBusy(false)
    }
  }

  async function enterReview(trace, { title, tick = 0, agent = 0, mode, training, onReturn } = {}) {
    const builtIn = POLICIES.includes(trace.algorithm)
    await engine.verify(trace, builtIn)
    session.review = {
      original: {
        trace: session.trace, tick: session.tick, selected: session.selected,
        mode: session.mode, baseScenario: session.baseScenario, addedClosures: session.addedClosures,
      },
      training: training ?? {
        q: trace.model ? { model: trace.model } : session.training.q,
        mlp: trace.net ? { net: trace.net } : session.training.mlp,
      },
      onReturn,
    }
    session.selected = agent
    session.mode = mode || session.mode
    session.addedClosures = []
    session.baseScenario = trace.scenario
    session.blockMode = false
    dom.addBlockBtn.setAttribute('aria-pressed', 'false')
    dom.blockHint.hidden = true
    warehouse3d.setBlockMode(false)
    dom.settingsPopover.hidden = true
    dom.settingsBtn.setAttribute('aria-expanded', 'false')
    const s = trace.scenario.settings
    const n = trace.scenario.jobs.length
    dom.layoutSelect.add(new Option('复盘场景', 'review'))
    dom.layoutSelect.value = 'review'
    $('reviewTitle').textContent = title || (builtIn ? '导入复盘 · 策略与轨迹校验通过' : '自定义轨迹 · 仅校验动作与环境演化')
    $('reviewHint').textContent = `${n} 单 · 噪声 ${s.noise}% · 丢失 ${s.loss}% · 附加延迟 ${s.delay} 步 · 丢包 ${s.dropout}% · 封路 ${trace.scenario.closures.length} 次。${training ? '沿用评测权重。' : '未随轨迹提供的模型使用当前本地权重。'}`
    $('reviewBanner').hidden = false
    presentTrace(trace, true, tick)
    dom.engineStatusText.textContent = `已校验 ${session.derived.totalSteps} 步轨迹`
  }

  $('returnFromReview').addEventListener('click', async () => {
    if (!session.review) return
    setPlaying(false)
    const { original, onReturn } = session.review
    setBusy(true, '正在还原原始实验…')
    try {
      await engine.verify(original.trace, true)
      session.review = null
      Object.assign(session, original)
      dom.layoutSelect.querySelector('option[value="review"]')?.remove()
      syncSettingsInputs(session.recipe)
      $('reviewBanner').hidden = true
      presentTrace(original.trace, true, original.tick)
      dom.engineStatusText.textContent = '已恢复原实验'
      onReturn?.()
    } catch (err) {
      showToast(err.message, true)
    } finally {
      setBusy(false)
    }
  })

  async function injectTemporaryClosure(x, y) {
    if (session.busy || !session.trace || !session.derived || !POLICIES.includes(session.policy)) return
    const base = session.baseScenario || session.trace.scenario
    const horizon = base.settings.horizon
    const start = Math.max(0, Math.min(session.tick, horizon - 1))
    const until = Math.min(horizon, start + 10)
    session.baseScenario = base
    session.addedClosures.push({ cell: { x, y }, start, until })
    session.blockMode = false
    dom.addBlockBtn.setAttribute('aria-pressed', 'false')
    dom.blockHint.hidden = true
    warehouse3d.setBlockMode(false)
    if (await executeSimulation({ keepClosures: true, keepTick: true })) {
      showToast(`已在 (${x}, ${y}) 注入 T${start} 至 T${until - 1} 封路`)
    } else {
      session.addedClosures.pop()
    }
  }

  // Event bindings
  dom.modeTabs.addEventListener('click', e => {
    const btn = e.target.closest('[data-mode]')
    if (btn) setMode(btn.dataset.mode)
  })

  dom.cameraSwitch.addEventListener('click', e => {
    const btn = e.target.closest('[data-cam]')
    if (!btn) return
    session.cameraPreset = btn.dataset.cam
    for (const b of dom.cameraSwitch.querySelectorAll('[data-cam]')) {
      b.setAttribute('aria-pressed', String(b === btn))
    }
    warehouse3d.setCameraPreset(session.cameraPreset)
  })

  dom.layoutSelect.addEventListener('change', () => {
    session.recipe = normalizeRecipe(session.recipe, { layout: dom.layoutSelect.value })
    executeSimulation()
  })

  dom.seedInput.addEventListener('change', () => {
    const res = validateSeed(dom.seedInput.value)
    if (!res.ok) {
      showValidationError(dom.seedField, res.error)
      return
    }
    clearValidationError(dom.seedField)
    session.seed = res.value
    executeSimulation()
  })

  dom.rollSeedBtn.addEventListener('click', () => {
    const nextSeed = Math.floor(Math.random() * 900000) + 1
    dom.seedInput.value = String(nextSeed)
    clearValidationError(dom.seedField)
    session.seed = nextSeed
    executeSimulation()
  })

  dom.agentsInput.addEventListener('change', () => {
    const res = validateAgents(dom.agentsInput.value)
    if (!res.ok) {
      showValidationError(dom.agentsField, res.error)
      return
    }
    clearValidationError(dom.agentsField)
    session.recipe = normalizeRecipe(session.recipe, { agents: res.value })
    executeSimulation()
  })

  dom.episodesInput.addEventListener('change', () => {
    const res = validateEpisodes(dom.episodesInput.value)
    if (!res.ok) {
      showValidationError(dom.episodesField, res.error)
      return
    }
    clearValidationError(dom.episodesField)
    session.episodes = res.value
  })

  dom.retrainBtn.addEventListener('click', () => {
    const res = validateEpisodes(dom.episodesInput.value)
    if (!res.ok) {
      showValidationError(dom.episodesField, res.error)
      return
    }
    clearValidationError(dom.episodesField)
    session.episodes = res.value
    executeSimulation({ retrain: true })
  })

  dom.policySwitch.addEventListener('click', e => {
    const btn = e.target.closest('[data-policy]')
    if (!btn) return
    const nextPolicy = btn.dataset.policy
    if (!POLICIES.includes(nextPolicy) || nextPolicy === session.policy) return
    session.policy = nextPolicy
    for (const b of dom.policySwitch.querySelectorAll('[data-policy]')) {
      b.setAttribute('aria-pressed', String(b.dataset.policy === nextPolicy))
    }
    executeSimulation({ keepClosures: session.addedClosures.length > 0 })
  })

  // Settings popover
  dom.settingsBtn.addEventListener('click', () => {
    const open = dom.settingsPopover.hidden
    dom.settingsPopover.hidden = !open
    dom.settingsBtn.setAttribute('aria-expanded', String(open))
  })
  dom.closeSettingsBtn.addEventListener('click', () => {
    dom.settingsPopover.hidden = true
    dom.settingsBtn.setAttribute('aria-expanded', 'false')
  })
  dom.resetSettingsBtn.addEventListener('click', () => {
    if (!session.defaultRecipe) return
    session.recipe = normalizeRecipe(session.defaultRecipe, {
      layout: session.recipe.layout,
      agents: session.recipe.agents,
    })
    syncSettingsInputs(session.recipe)
    dom.settingsError.hidden = true
    dom.settingsPopover.hidden = true
    dom.settingsBtn.setAttribute('aria-expanded', 'false')
    executeSimulation()
  })
  dom.applySettingsBtn.addEventListener('click', () => {
    const parsed = validateSettingsInput({
      radius: dom.cfgRadius.value,
      occlusion: dom.cfgOcclusion.checked,
      noise: dom.cfgNoise.value,
      loss: dom.cfgLoss.value,
      radio: dom.cfgRadio.value,
      delay: dom.cfgDelay.value,
      dropout: dom.cfgDropout.value,
      deadlock: dom.cfgDeadlock.value,
      horizon: dom.cfgHorizon.value,
    })
    if (!parsed.ok) {
      dom.settingsError.textContent = parsed.error
      dom.settingsError.hidden = false
      return
    }
    const workload = {}
    for (const [key, id, min, max, label] of [
      ['waves', 'cfgWaves', 1, 16, '波次'], ['interval', 'cfgInterval', 0, 4096, '间隔'],
      ['faults', 'cfgFaults', 0, 12, '封路数'],
    ]) {
      const value = parseIntRange($(id).value, min, max, label)
      if (!value.ok) {
        dom.settingsError.textContent = value.error
        dom.settingsError.hidden = false
        return
      }
      workload[key] = value.value
    }
    if ((workload.waves - 1) * workload.interval >= parsed.value.horizon) {
      dom.settingsError.textContent = '最后一波任务必须在步数上限之前释放，请调整波次或间隔'
      dom.settingsError.hidden = false
      return
    }
    dom.settingsError.hidden = true
    session.recipe = normalizeRecipe(session.recipe, { settings: parsed.value, ...workload })
    dom.settingsPopover.hidden = true
    dom.settingsBtn.setAttribute('aria-expanded', 'false')
    executeSimulation()
  })

  // Stage actions
  dom.addBlockBtn.addEventListener('click', () => {
    session.blockMode = !session.blockMode
    dom.addBlockBtn.setAttribute('aria-pressed', String(session.blockMode))
    dom.blockHint.hidden = !session.blockMode
    warehouse3d.setBlockMode(session.blockMode)
  })
  dom.undoBlockBtn.addEventListener('click', async () => {
    if (session.addedClosures.length === 0) return
    const undone = session.addedClosures.pop()
    if (!await executeSimulation({ keepClosures: true, keepTick: true })) session.addedClosures.push(undone)
  })
  dom.expandStageBtn.addEventListener('click', () => {
    const full = dom.stageCard.classList.toggle('fullscreen')
    dom.expandStageBtn.innerHTML = icon(full ? 'collapse' : 'expand', 16)
    setTimeout(() => warehouse3d.resize(), 30)
  })

  // Transport controls
  dom.resetTickBtn.addEventListener('click', () => {
    setPlaying(false)
    seekTick(0)
  })
  dom.prevTickBtn.addEventListener('click', () => {
    setPlaying(false)
    seekTick(session.tick - 1)
  })
  dom.nextTickBtn.addEventListener('click', () => {
    setPlaying(false)
    seekTick(session.tick + 1)
  })
  dom.playBtn.addEventListener('click', () => {
    if (!session.derived) return
    if (!session.playing && session.tick >= session.derived.totalSteps) {
      seekTick(0)
    }
    setPlaying(!session.playing)
  })
  dom.timelineRange.addEventListener('input', () => {
    setPlaying(false)
    seekTick(Number(dom.timelineRange.value))
  })
  dom.speedSelect.addEventListener('change', () => {
    session.speed = Number(dom.speedSelect.value) || 1
  })

  // Agent selection & inspector interactions
  dom.robotSelect.addEventListener('change', () => {
    selectRobot(Number(dom.robotSelect.value))
  })
  dom.robotChips.addEventListener('click', e => {
    const chip = e.target.closest('[data-robot]')
    if (chip) selectRobot(Number(chip.dataset.robot))
  })
  dom.fleetPathsBody.addEventListener('click', e => {
    const row = e.target.closest('[data-pick-robot]')
    if (row) selectRobot(Number(row.dataset.pickRobot))
  })
  dom.eventList.addEventListener('click', e => {
    const item = e.target.closest('[data-jump-tick]')
    if (!item) return
    setPlaying(false)
    if (item.dataset.jumpAgent != null) {
      session.selected = Number(item.dataset.jumpAgent)
      rebuildAgentSelectors()
    }
    seekTick(Number(item.dataset.jumpTick))
  })
  dom.resetNeuralCamBtn.addEventListener('click', () => {
    neural3d.resetView()
  })

  // Import & Export verified traces
  dom.exportBtn.addEventListener('click', () => {
    if (!session.trace) return
    const filename = `swarm-it-trace-${session.trace.algorithm}-seed${session.trace.seed}.json`
    downloadBlob(filename, JSON.stringify(session.trace, null, 2))
    showToast(`已导出轨迹 ${filename}`)
  })

  dom.importBtn.addEventListener('click', () => {
    dom.importFileInput.value = ''
    dom.importFileInput.click()
  })

  dom.importFileInput.addEventListener('change', async () => {
    const file = dom.importFileInput.files?.[0]
    if (!file) return
    setPlaying(false)
    setBusy(true, 'MoonBit 正在确定性重放并校验导入轨迹…')
    try {
      if (file.size > 128 * 1024 * 1024) throw new Error('文件超过 128 MiB')
      const candidate = JSON.parse(await file.text())
      await enterReview(candidate)
      showToast('轨迹校验通过')
    } catch (err) {
      showToast(`导入轨迹校验失败: ${err.message}`, true)
    } finally {
      setBusy(false)
    }
  })

  // Paired 4-Policy Batch Benchmark Modal
  dom.batchBtn.addEventListener('click', () => {
    dom.batchSeedStart.value = String(session.seed)
    dom.batchDialog.showModal()
  })
  dom.closeBatchBtn.addEventListener('click', () => {
    dom.batchDialog.close()
  })
  dom.batchForm.addEventListener('submit', async e => {
    e.preventDefault()
    const seedRes = validateSeed(dom.batchSeedStart.value)
    const countNum = Number(dom.batchCount.value)
    if (!seedRes.ok || !Number.isInteger(countNum) || countNum < 1 || countNum > 50 || seedRes.value + countNum - 1 > 2147483647) {
      showToast('请输入合法的起始种子与 1–50 的配对组数', true)
      return
    }
    dom.runBatchSubmit.disabled = true
    setBusy(true, `MoonBit 正在执行 ${countNum} 组 × 4 策略配对评测…`)
    try {
      await ensureTrained(session.recipe, session.episodes, false)
      const seeds = Array.from({ length: countNum }, (_, i) => seedRes.value + i)
      const result = await engine.batch(session.recipe, seeds, POLICIES, session.training, 'both')
      session.lastBatch = result
      dom.batchExportBtns.hidden = false
      renderBatchResults(result.report)
    } catch (err) {
      showToast(`配对评测失败: ${err.message}`, true)
    } finally {
      dom.runBatchSubmit.disabled = false
      setBusy(false)
    }
  })

  function renderBatchResults(report) {
    const compMap = new Map()
    for (const c of report.comparisons || []) {
      compMap.set(c.candidate, `${c.wins}胜 / ${c.ties}平 / ${c.losses}负`)
    }
    const rows = (report.aggregates || [])
      .map(agg => {
        const s = agg.mean
        const vs = agg.algorithm === report.aggregates[0]?.algorithm ? '基准策略' : compMap.get(agg.algorithm) || '—'
        return (
          `<tr>` +
          `<td>${esc(POLICY_LABELS[agg.algorithm] || agg.algorithm)}</td>` +
          `<td>${(s.completion * 100).toFixed(1)}%</td>` +
          `<td>${s.throughput.toFixed(2)}</td>` +
          `<td>${s.mean_wait.toFixed(1)}</td>` +
          `<td>${s.attempts.toFixed(1)}</td>` +
          `<td>${(s.efficiency * 100).toFixed(1)}%</td>` +
          `<td>${s.reward.toFixed(2)}</td>` +
          `<td>${agg.truncated}/${agg.n}</td>` +
          `<td>${esc(vs)}</td>` +
          `</tr>`
        )
      })
      .join('')

    dom.batchResultArea.innerHTML =
      `<table class="bench-table">` +
      `<thead><tr><th>策略</th><th>平均完成率</th><th>百步吞吐</th><th>平均等待</th><th>冲突尝试</th><th>路径效率</th><th>平均总回报</th><th>超时截断</th><th>配对胜平负</th></tr></thead>` +
      `<tbody>${rows}</tbody></table>`
  }

  dom.exportBatchCsvBtn.addEventListener('click', () => {
    if (!session.lastBatch?.csv) return
    downloadBlob(`swarm-it-batch-${session.seed}.csv`, session.lastBatch.csv, 'text/csv;charset=utf-8')
  })
  dom.exportBatchJsonBtn.addEventListener('click', () => {
    if (!session.lastBatch?.report) return
    downloadBlob(`swarm-it-batch-${session.seed}.json`, JSON.stringify(session.lastBatch.report, null, 2))
  })

  // Global keyboard shortcuts (1-4 modes, Space play/pause, Left/Right step, Esc cancel)
  window.addEventListener('keydown', e => {
    const tag = document.activeElement?.tagName
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      if (e.key === 'Escape') document.activeElement.blur()
      return
    }
    if (dom.batchDialog.open || session.busy || document.querySelector('dialog[open]')) return

    if (e.key >= '1' && e.key <= '4') {
      e.preventDefault()
      setMode(MODE_ORDER[Number(e.key) - 1])
    } else if (e.key === ' ') {
      e.preventDefault()
      dom.playBtn.click()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      setPlaying(false)
      seekTick(session.tick - 1)
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      setPlaying(false)
      seekTick(session.tick + 1)
    } else if (e.key === 'Escape') {
      if (session.blockMode) {
        session.blockMode = false
        dom.addBlockBtn.setAttribute('aria-pressed', 'false')
        dom.blockHint.hidden = true
        warehouse3d.setBlockMode(false)
      } else if (!dom.settingsPopover.hidden) {
        dom.settingsPopover.hidden = true
      } else if (dom.stageCard.classList.contains('fullscreen')) {
        dom.expandStageBtn.click()
      }
    }
  })

  // Smooth sub-tick playback loop
  let lastFrameMs = performance.now()
  function tickLoop(nowMs) {
    requestAnimationFrame(tickLoop)
    const dt = Math.min(80, Math.max(0, nowMs - lastFrameMs))
    lastFrameMs = nowMs
    if (!session.playing || !session.derived) return

    const stepDurationMs = 260 / session.speed
    session.phase += dt / stepDurationMs

    if (session.phase >= 1) {
      const stepsToAdvance = Math.floor(session.phase)
      session.phase -= stepsToAdvance
      const targetTick = session.tick + stepsToAdvance
      if (targetTick >= session.derived.totalSteps) {
        session.tick = session.derived.totalSteps
        session.phase = 0
        setPlaying(false)
        refreshAllViews()
        return
      }
      session.tick = targetTick
      refreshAllViews()
    } else {
      warehouse3d.setState({ phase: session.phase })
    }
  }
  requestAnimationFrame(tickLoop)

  // Boot initial MoonBit session
  async function boot() {
    setBusy(true, '正在启动本地 MoonBit 3D 仿真引擎…')
    try {
      const defaults = await engine.defaults()
      session.defaultRecipe = defaults
      session.recipe = normalizeRecipe(defaults)
      syncSettingsInputs(session.recipe)
      renderModeChrome()
      await executeSimulation({ retrain: true })
    } catch (err) {
      setBusy(false)
      showToast(`引擎初始化失败: ${err.message}`, true)
    }
  }

  setupStress({ session, engine, workerSource, enterReview, setPlaying, setBusy, downloadBlob })
  boot()
}
