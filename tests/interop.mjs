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
  const args = ['batch', '--config', config('crossdock'), '--seeds', '3,4,5',
    '--algorithms', 'independent,coordinated,q', '--model', modelPath]
  const { report, csv } = js({ op: 'batch', config: read(config('crossdock')), seeds: [3,4,5],
    algorithms: ['independent','coordinated','q'], model: trained, format: 'both' })
  assert.deepEqual(json(...args), report)
  assert.equal(cli(...args, '--format', 'csv').replaceAll('\r\n','\n'), csv)
  const [head, ...lines] = csv.trim().split('\n')
  assert.equal(lines.length, 9)
  const keys = head.split(',')
  lines.forEach((line, i) => {
    const vals = line.split(',')
    assert.equal(vals.length, keys.length)
    const { metrics, ...run } = report.trials[i]
    const flat = { ...run, ...metrics }
    keys.forEach((k, j) => assert.equal(typeof flat[k] === 'number' ? Number(vals[j]) : vals[j], flat[k]))
  })
  console.log('Native and JS match for training, 9 paired trials and every CSV column')
  rejected(['batch', '--seeds', '1,1'], /unique/)
  rejected(['generate', '--seed', '4', '--seed', '5'], /duplicate/)
  rejected(['run', '--algorithm', 'q'], /requires/)
  rejected(['run', '--nonsense', 'true'], /unknown/)
  rejected(['run', '--seed', '0.5'], /seed/)
  writeFileSync(file('malformed.json'), '{"rows":[],"rows":[]}')
  rejected(['run', '--config', file('malformed.json')], /JSON/)
  console.log('Invalid data, tampered rewards and accidental overwrite rejected')
} finally {
  for (const name of ['aisles','crossdock','passing-bay','train','模型','malformed']) {
    const path = file(name + '.json')
    if (existsSync(path)) unlinkSync(path)
  }
  rmdirSync(dir)
}
