import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, unlinkSync, rmdirSync } from 'node:fs'
import { build, engine, invoke, root } from '../tools/moon.mjs'

const native = build('native', 'src/cmd/swarm')
const js = await engine()
const cli = (...args) => invoke(native, args)
const json = (...args) => JSON.parse(cli(...args))
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const config = name => join(root, 'examples/config/' + name + '.json')
const dir = mkdtempSync(join(root, '_build', 'interop-'))
const file = name => join(dir, name)
function rejected(args, expected) {
  const result = spawnSync(native, args, { cwd: root, encoding: 'utf8', windowsHide: true })
  assert.equal(result.status, 2, args.join(' ') + ' -> ' + result.stderr)
  assert.match(result.stderr, expected)
}

try {
  assert.match(cli('--help'), /swarm verify/)
  assert.match(cli('--help'), /swarm think/)
  assert.deepEqual(json('defaults'), js({ op: 'defaults' }))
  assert.deepEqual(json('defaults'), read(config('aisles')))
  for (const [name, seed, algorithm] of [
    ['aisles', 42, 'coordinated'], ['crossdock', 7, 'independent'],
    ['passing-bay', 0, 'coordinated'], ['train', 2147483647, 'independent'],
  ]) {
    const path = config(name)
    const request = { op: 'run', seed, algorithm, config: read(path) }
    const expected = js(request)
    const output = file(name + '.json')
    cli('run', '--config', path, '--seed', String(seed), '--algorithm', algorithm, '--out', output)
    const actual = read(output)
    assert.deepEqual(actual, expected, name + ' native and JS traces')
    assert.deepEqual(json('verify', '--trace', output), js({ op: 'verify', trace: actual }))
    assert.deepEqual(json('audit', '--trace', output), js({ op: 'audit', trace: actual }))
    assert.deepEqual(expected.scenario, json('generate', '--config', path, '--seed', String(seed)))
    assert.equal(actual.records.length, actual.records.at(-1).frame.metrics.steps + 1)
    for (const { frame } of actual.records) {
      const positions = frame.robots.map(r => r.position.x + ',' + r.position.y)
      assert.equal(new Set(positions).size, positions.length)
      assert.equal(frame.metrics.conflicts + frame.metrics.impacts, frame.metrics.attempts)
    }
    rejected(['defaults', '--out', output], /swarm:/)
    assert.deepEqual(read(output), expected)
    actual.records[1].rewards[0] = 999
    writeFileSync(output, JSON.stringify(actual))
    rejected(['verify', '--trace', output], /tick 1 in rewards/)
    console.log('Trace parity:', name, expected.records.length - 1, 'steps')
  }

  const modelPath = file('模型.json')
  cli('train', '--episodes', '30', '--config', config('train'), '--out', modelPath)
  const trained = read(modelPath)
  assert.deepEqual(trained, js({ op: 'train', config: read(config('train')), episodes: 30 }))
  const learned = json('run', '--algorithm', 'q', '--model', modelPath, '--seed', '20')
  assert.deepEqual(learned.model, trained.model)
  assert.deepEqual(js({ op: 'audit', trace: learned }), learned.records.at(-1).frame.metrics)

  const netPath = file('mlp.json')
  cli('train', '--algorithm', 'mlp', '--episodes', '25', '--config', config('train'), '--out', netPath)
  const trainedNet = read(netPath)
  assert.deepEqual(trainedNet, js({ op: 'train', algorithm: 'mlp', config: read(config('train')), episodes: 25 }))
  const mlpTracePath = file('mlp-trace.json')
  cli('run', '--algorithm', 'mlp', '--net', netPath, '--seed', '20', '--out', mlpTracePath)
  const mlpTrace = read(mlpTracePath)
  assert.deepEqual(mlpTrace, js({ op: 'run', algorithm: 'mlp', net: trainedNet, seed: 20 }))
  assert.deepEqual(mlpTrace.net, trainedNet.net)
  assert.deepEqual(json('audit', '--trace', mlpTracePath), js({ op: 'audit', trace: mlpTrace }))
  assert.deepEqual(js({ op: 'audit', trace: mlpTrace }), mlpTrace.records.at(-1).frame.metrics)

  const thoughtMlp = json('think', '--trace', mlpTracePath, '--tick', '2', '--agent', '0')
  assert.deepEqual(thoughtMlp, js({ op: 'think', trace: mlpTrace, tick: 2, agent: 0 }))
  assert.equal(thoughtMlp.chosen, thoughtMlp.recorded)

  const coordTracePath = file('aisles-coord.json')
  cli('run', '--config', config('aisles'), '--seed', '42', '--algorithm', 'coordinated', '--out', coordTracePath)
  const coordTrace = read(coordTracePath)
  const thoughtCoord = json('think', '--trace', coordTracePath, '--tick', '2', '--agent', '0', '--net', netPath)
  assert.deepEqual(thoughtCoord, js({ op: 'think', trace: coordTrace, tick: 2, agent: 0, net: trainedNet }))
  assert.equal(thoughtCoord.algorithm, 'coordinated')

  const args = ['batch', '--config', config('crossdock'), '--seeds', '3,4,5',
    '--algorithms', 'independent,coordinated,q,mlp', '--model', modelPath, '--net', netPath]
  const { report, csv } = js({ op: 'batch', config: read(config('crossdock')), seeds: [3,4,5],
    algorithms: ['independent','coordinated','q','mlp'], model: trained, net: trainedNet, format: 'both' })
  assert.deepEqual(json(...args), report)
  assert.equal(cli(...args, '--format', 'csv').replaceAll('\r\n','\n'), csv)
  const [head, ...lines] = csv.trim().split('\n')
  assert.equal(lines.length, 12)
  const keys = head.split(',')
  lines.forEach((line, i) => {
    const vals = line.split(',')
    assert.equal(vals.length, keys.length)
    const { metrics, ...run } = report.trials[i]
    const flat = { ...run, ...metrics }
    keys.forEach((k, j) => assert.equal(typeof flat[k] === 'number' ? Number(vals[j]) : vals[j], flat[k]))
  })
  console.log('Native and JS match for Q + MLP training, think introspection, 12 paired trials and every CSV column')
  rejected(['batch', '--seeds', '1,1'], /unique/)
  const plan = json('stress-defaults')
  assert.deepEqual(plan, js({ op: 'stress-defaults' }))
  const stressArgs = ['stress', ...args.slice(1), '--levels', '0,50,100']
  const sweep = json(...stressArgs)
  const output = file('sweep.json')
  writeFileSync(output, JSON.stringify(sweep))
  const response = js({ op: 'stress', config: read(config('crossdock')), seeds: [3,4,5],
    algorithms: ['independent','coordinated','q','mlp'], model: trained, net: trainedNet,
    levels: [0,50,100], format: 'both' })
  assert.deepEqual(sweep, response.report)
  assert.equal(cli(...stressArgs, '--format', 'csv').replaceAll('\r\n','\n'), response.csv)
  assert.equal(response.csv.trim().split('\n').length, 37)
  for (const point of sweep.points) {
    for (const group of point.aggregates) {
      assert.equal(group.improved + group.unchanged + group.degraded, group.n)
      assert.equal(group.unresolved, group.deadlocks - group.recoveries)
      const selected = js({op:'replay', report:sweep, level:point.level, seed:4, algorithm:group.algorithm})
      assert.deepEqual(selected.scenario.jobs, sweep.sources[1].scenario.jobs)
      assert.deepEqual(selected.scenario.starts, sweep.sources[1].scenario.starts)
      assert.deepEqual(js({op:'audit', trace:selected}), selected.records.at(-1).frame.metrics)
    }
  }
  const replay = json('replay', '--report', output, '--seed', '3', '--algorithm', 'mlp', '--level', '100')
  assert.deepEqual(replay, js({op:'replay', report:sweep, seed:3, algorithm:'mlp', level:100}))
  sweep.points[2].trials[3].reward += 1
  assert.throws(() => js({op:'replay', report:sweep, seed:3, algorithm:'mlp', level:100}), /does not match/)
  rejected(['stress', '--axes', 'loss,loss'], /repeated/)
  rejected(['stress', '--seeds', '1,1'], /unique/)
  console.log('Native/JS stress parity: 36 trials, 12 audited selections and tamper rejection')
  rejected(['generate', '--seed', '4', '--seed', '5'], /duplicate/)
  rejected(['run', '--algorithm', 'q'], /requires/)
  rejected(['run', '--algorithm', 'mlp'], /requires/)
  rejected(['think', '--trace', coordTracePath], /neural net/)
  rejected(['run', '--nonsense', 'true'], /unknown/)
  rejected(['run', '--seed', '0.5'], /seed/)
  writeFileSync(file('malformed.json'), '{"rows":[],"rows":[]}')
  rejected(['run', '--config', file('malformed.json')], /JSON/)
  console.log('Invalid data, tampered rewards and accidental overwrite rejected')
} finally {
  for (const name of ['aisles','crossdock','passing-bay','train','模型','mlp','mlp-trace','aisles-coord','sweep','malformed']) {
    const path = file(name + '.json')
    if (existsSync(path)) unlinkSync(path)
  }
  rmdirSync(dir)
}
