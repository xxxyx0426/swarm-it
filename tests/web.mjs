import assert from 'node:assert/strict'
import { existsSync, readFileSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { performance } from 'node:perf_hooks'
import { build, root } from '../tools/moon.mjs'
import { buildWeb } from '../tools/build-web.mjs'
import { POLICIES, requests, createCore } from '../web/protocol.js'
import { createEngineClient } from '../web/engine.js'
import { decisionAt } from '../web/decision.js'
import {
  MODE_ORDER,
  MODES,
  ACTION_ORDER,
  FEATURE_ORDER,
  validateSeed,
  validateAgents,
  validateEpisodes,
  validateSettingsInput,
  normalizeRecipe,
  groundTruthTile,
  analyzeVision,
  deriveTrace,
  softsign,
  attributeThought,
} from '../web/model.js'

// 1. Build standalone single-file HTML bundle and verify offline & UI invariants
const { outPath, bytes, workerSource } = await buildWeb()
assert.ok(existsSync(outPath), 'dist/Swarm-it.html must be created')
assert.ok(bytes > 200_000, `expected bundled 3D HTML > 200 KB, got ${bytes}`)

const html = readFileSync(outPath, 'utf8')
assert.ok(!html.includes('/* STYLE */'), 'CSS placeholder must be replaced')
assert.ok(!html.includes('/* APP */'), 'JS placeholder must be replaced')
assert.ok(
  !/<(?:script|link)\b[^>]*\b(?:src|href)\s*=\s*["']?https?:\/\//i.test(html),
  'HTML must not contain external http(s) script or stylesheet tags',
)
assert.ok(
  !/\bimport\s*\(\s*["'`]https?:\/\//i.test(html),
  'HTML must not dynamically import external http(s) modules',
)

for (const title of ['仓储全景', '路径动作', '机器人视野', '神经思考']) {
  assert.ok(html.includes(title), `bundled HTML must include Chinese mode title: ${title}`)
}

// Ensure every DOM id referenced via $('...') in web/app.js exists in web/index.html
const appSource = readFileSync(join(root, 'web', 'app.js'), 'utf8')
for (const match of appSource.matchAll(/\$\('([a-zA-Z0-9_-]+)'\)/g)) {
  const id = match[1]
  assert.ok(html.includes(`id="${id}"`), `DOM element #${id} referenced in app.js must exist in HTML`)
}

// Verify declarative mode registry covers all 4 views without missing layer keys
assert.deepEqual(MODE_ORDER, ['warehouse', 'paths', 'vision', 'neural'])
const expectedLayerKeys = [
  'racks', 'crates', 'robots', 'jobs', 'closures',
  'trails', 'targets', 'actions', 'outcomes', 'vision', 'radio', 'compass',
]
for (const id of MODE_ORDER) {
  assert.equal(MODES[id].id, id)
  assert.deepEqual(Object.keys(MODES[id].layers), expectedLayerKeys)
}

// Boundary input validators reject bad user input before hitting the MoonBit engine
assert.equal(validateSeed('42').ok, true)
assert.equal(validateSeed('-1').ok, false)
assert.equal(validateSeed('3.14').ok, false)
assert.equal(validateSeed('9999999999').ok, false)
assert.equal(validateAgents('8').ok, true)
assert.equal(validateAgents('0').ok, false)
assert.equal(validateAgents('33').ok, false)
assert.equal(validateEpisodes('80').ok, true)
assert.equal(validateEpisodes('501').ok, false)
assert.equal(
  validateSettingsInput({
    radius: '3', occlusion: true, noise: '10', loss: '5',
    delay: '0', radio: '5', dropout: '0', deadlock: '6', horizon: '120',
  }).ok,
  true,
)
assert.equal(
  validateSettingsInput({
    radius: '9', occlusion: true, noise: '0', loss: '0',
    delay: '0', radio: '5', dropout: '0', deadlock: '6', horizon: '120',
  }).ok,
  false,
)

// 2. Load compiled MoonBit JS bridge and exercise createCore + requests + domain math
const artifact = resolveArtifact(build('js', 'src/bridge'))
function resolveArtifact(rel) {
  const full = resolve(root, rel)
  const mjs = full + '.mjs'
  copyFileSync(full, mjs)
  return mjs
}
const { dispatch } = await import(pathToFileURL(artifact).href)
const core = createCore(dispatch)

// Calling think before any run/verify must fail cleanly without throwing
const beforeRun = core(requests.think(0, 0))
assert.equal(beforeRun.ok, false)
assert.match(beforeRun.error, /轨迹/)

const defRes = core(requests.defaults())
assert.equal(defRes.ok, true)
const recipe = defRes.value
assert.equal(recipe.layout, 'aisles')
assert.equal(recipe.agents, 8)
assert.equal(recipe.settings.horizon, 120)

// Train Q-table and MLP neural network in MoonBit
const TRAIN_EPISODES = 24
const qTrain = core(requests.train(recipe, TRAIN_EPISODES, 'q'))
assert.equal(qTrain.ok, true, qTrain.error)
assert.equal(qTrain.value.model.q.length, 288)
assert.equal(qTrain.value.curve.length, TRAIN_EPISODES)

const mlpTrain = core(requests.train(recipe, TRAIN_EPISODES, 'mlp'))
assert.equal(mlpTrain.ok, true, mlpTrain.error)
const net = mlpTrain.value.net
assert.equal(net.w1.length, 12)
assert.equal(net.w1[0].length, 14)
assert.equal(net.w2.length, 5)
assert.equal(net.w2[0].length, 12)
assert.equal(mlpTrain.value.curve.length, TRAIN_EPISODES)

const training = { q: qTrain.value, mlp: mlpTrain.value }

// Run all 4 policies and test trace derivation + neural thinking
const traces = {}
for (const policy of POLICIES) {
  const runRes = core(requests.run(recipe, 42, policy, training))
  assert.equal(runRes.ok, true, `run ${policy} failed: ${runRes.error}`)
  traces[policy] = runRes.value
  assert.equal(runRes.value.algorithm, policy)
  assert.ok(runRes.value.records.length > 1)

  const derived = deriveTrace(runRes.value)
  assert.equal(derived.width, 21)
  assert.equal(derived.height, 13)
  assert.equal(derived.agentCount, 8)
  assert.equal(derived.trails.length, 8)
  assert.equal(derived.padsByTick.length, runRes.value.records.length)
  assert.deepEqual(derived.cumulative[0], Array(derived.agentCount).fill(0))
  assert.deepEqual(derived.cumulative.at(-1), runRes.value.returns)
  for (const [tick, record] of runRes.value.records.entries()) {
    const agent = tick % derived.agentCount
    const packet = decisionAt(runRes.value, tick, agent)
    assert.deepEqual(packet.vision.messages, record.views[agent].messages)
    assert.equal(packet.vision.cells.map(c => c.perceived).join(''), record.views[agent].tiles)
    const next = runRes.value.records[tick + 1]
    assert.deepEqual(packet.action, next?.actions[agent] ?? null)
    assert.deepEqual(packet.after, next?.frame.robots[agent] ?? null)
    assert.equal(packet.reward, next?.rewards[agent] ?? null)
  }

  // With zero sensor noise on default recipe, vision analyzer must report 0 noisy cells
  const vis0 = analyzeVision(runRes.value, 1, 0)
  assert.equal(vis0.noisyCount, 0)

  if (policy === 'coordinated') {
    // Non-mlp trace has no embedded net: think without net fails, counterfactual probe with net succeeds
    const missingNet = core(requests.think(1, 0))
    assert.equal(missingNet.ok, false)

    const probe = core(requests.think(1, 0, net))
    assert.equal(probe.ok, true, probe.error)
    assert.equal(probe.value.algorithm, 'coordinated')
    assert.equal(probe.value.recorded, runRes.value.records[2].actions[0].direction)
    const sumProb = probe.value.probs.reduce((a, b) => a + b, 0)
    assert.ok(Math.abs(sumProb - 1) < 1e-9, `probs must sum to 1, got ${sumProb}`)
  }

  if (policy === 'q') {
    const qProbe = core(requests.think(0, 0, net))
    assert.equal(qProbe.ok, true, qProbe.error)
    if (qProbe.value.has_target) {
      assert.equal(qProbe.value.tabular_q?.length, 5)
      assert.equal(typeof qProbe.value.tabular_state, 'number')
    }
  }

  if (policy === 'mlp') {
    // Embedded net allows think without re-sending net, and chosen action equals recorded action
    for (const checkTick of [0, 1, 5, 12]) {
      if (checkTick + 1 >= runRes.value.records.length) continue
      const th = core(requests.think(checkTick, checkTick % 8))
      assert.equal(th.ok, true, th.error)
      assert.equal(th.value.chosen, th.value.recorded)
      assert.deepEqual(th.value.features, FEATURE_ORDER)
    }
  }
}

// 3. Finite-difference gradient check for attributeThought(thought, net)
{
  const thRes = core(requests.think(3, 1))
  assert.equal(thRes.ok, true)
  const thought = thRes.value
  const attrib = attributeThought(thought, net)
  const aIdx = ACTION_ORDER.indexOf(thought.chosen)
  assert.equal(attrib.actionIndex, aIdx)

  function evalQ(xVec, actionIdx) {
    let q = net.b2[actionIdx]
    for (let j = 0; j < 12; j++) {
      let z = net.b1[j]
      for (let k = 0; k < 14; k++) z += net.w1[j][k] * xVec[k]
      q += net.w2[actionIdx][j] * softsign(z)
    }
    return q
  }

  // Exact IEEE-754 forward match against MoonBit
  const jsQ = evalQ(thought.inputs, aIdx)
  assert.ok(
    Math.abs(jsQ - thought.q_values[aIdx]) < 1e-12,
    `JS Q (${jsQ}) must match MoonBit Q (${thought.q_values[aIdx]})`,
  )

  const eps = 1e-6
  for (let k = 0; k < 14; k++) {
    const plus = thought.inputs.slice()
    const minus = thought.inputs.slice()
    plus[k] += eps
    minus[k] -= eps
    const numericGrad = (evalQ(plus, aIdx) - evalQ(minus, aIdx)) / (2 * eps)
    assert.ok(
      Math.abs(attrib.gradients[k] - numericGrad) < 1e-8,
      `gradient mismatch on feature ${k}: analytical=${attrib.gradients[k]} vs numeric=${numericGrad}`,
    )
    assert.ok(
      Math.abs(attrib.contributions[k] - thought.inputs[k] * attrib.gradients[k]) < 1e-12,
    )
  }
}

// 4. Sensor noise discrepancy & occlusion verification on degraded sensors
{
  const noisyRecipe = normalizeRecipe(recipe, {
    settings: { ...recipe.settings, noise: 40, loss: 20, occlusion: true, horizon: 30 },
  })
  const noisyRun = core(requests.run(noisyRecipe, 7, 'coordinated', training))
  assert.equal(noisyRun.ok, true, noisyRun.error)
  let totalUnknown = 0
  let totalNoisy = 0
  for (let t = 0; t < 5; t++) {
    const vis = analyzeVision(noisyRun.value, t, 0)
    totalUnknown += vis.unknownCount
    totalNoisy += vis.noisyCount
    const centerCell = vis.cells.find(c => c.dx === 0 && c.dy === 0)
    assert.equal(centerCell.perceived, '@')
    assert.equal(groundTruthTile(noisyRun.value, t, centerCell.x, centerCell.y, 0), '@')
    assert.equal(centerCell.noisy, false)
  }
  assert.ok(totalUnknown > 0, 'expected occluded/lost (?) cells under occlusion+loss')
  assert.ok(totalNoisy > 0, 'expected sensor noise discrepancy cells under 40% noise')
}

// 5. Replay verify (valid & tampered) + 4-policy paired batch evaluation
{
  const validTrace = traces.mlp
  const verOk = core(requests.verify(validTrace))
  assert.equal(verOk.ok, true, verOk.error)
  assert.equal(verOk.value.steps, validTrace.records.length - 1)

  const tampered = structuredClone(validTrace)
  tampered.records[1].frame.robots[0].position.x += 2
  const verBad = core(requests.verify(tampered))
  assert.equal(verBad.ok, false, 'tampered trace must fail MoonBit verification')

  // Restore valid trace as current in core before latency benchmark
  assert.equal(core(requests.verify(validTrace)).ok, true)

  const batchRes = core(requests.batch(recipe, [42, 43, 44], POLICIES, training, 'both'))
  assert.equal(batchRes.ok, true, batchRes.error)
  assert.equal(batchRes.value.report.aggregates.length, 4)
  assert.equal(batchRes.value.report.comparisons.length, 3)
  assert.ok(batchRes.value.csv.startsWith('seed,algorithm,end,'))

  // End-to-end check on bundled workerSource + createEngineClient RPC & thought cache
  const client = createEngineClient(workerSource)
  const clientDef = await client.defaults()
  assert.equal(clientDef.layout, 'aisles')
  await client.run(normalizeRecipe(clientDef, { settings: { ...clientDef.settings, horizon: 16 } }), 42, 'mlp', training)
  assert.equal(client.peekThought(1, 0), null)
  const rpcThought = await client.think(1, 0)
  assert.equal(rpcThought.tick, 1)
  assert.equal(client.peekThought(1, 0), rpcThought)
  client.resetWorker()
}

// 6. Measure 30 uncached `think` calls via createCore (traceRef: 'current')
const maxTick = traces.mlp.records.length - 1
for (let w = 0; w < 5; w++) {
  assert.equal(core(requests.think(w % maxTick, w % 8)).ok, true)
}
const samples = []
for (let i = 0; i < 30; i++) {
  const tick = (i * 3) % Math.max(1, maxTick)
  const agent = i % 8
  const t0 = performance.now()
  const res = core(requests.think(tick, agent))
  const dt = performance.now() - t0
  assert.equal(res.ok, true)
  samples.push(dt)
}
samples.sort((a, b) => a - b)
const meanMs = samples.reduce((a, b) => a + b, 0) / samples.length
const p50Ms = samples[Math.floor(samples.length / 2)]

console.log(
  `web ok: dist/Swarm-it.html ${(bytes / 1024).toFixed(1)} KiB (${bytes} B), ` +
    `think 30x mean=${meanMs.toFixed(2)}ms (min=${samples[0].toFixed(2)}ms, p50=${p50Ms.toFixed(2)}ms, max=${samples[samples.length - 1].toFixed(2)}ms)`,
)
