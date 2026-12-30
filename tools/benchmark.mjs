import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { engine, root } from './moon.mjs'

const call = await engine()
const check = process.argv.includes('--check')
const output = join(root, 'bench', 'results')
const config = name => JSON.parse(readFileSync(join(root, 'examples/config', name + '.json'), 'utf8'))
const algorithms = ['independent', 'coordinated', 'q', 'mlp']
const seeds = Array.from({ length: 12 }, (_, i) => 40 + i)
const defaults = call({ op: 'stress-defaults' })
const recipe = config('aisles')
const episodes = 80
const q = call({ op: 'train', config: recipe, episodes, algorithm: 'q' })
const mlp = call({ op: 'train', config: recipe, episodes, algorithm: 'mlp' })
assert([...q.curve,...mlp.curve].every(x => x.seed < 0))
const save = (file, data) => {
  const path = join(output, file)
  if (check) {
    if (readFileSync(path, 'utf8').replaceAll('\r\n','\n') !== data) throw new Error(`Reproduction mismatch: ${file}`)
  } else {
    writeFileSync(path, data)
  }
}
mkdirSync(output, { recursive: true })
const summary = ['layout,profile,level,algorithm,n,completion,throughput,attempts,mean_wait,deadlock_rate,deadlocks,recoveries,recovery_rate,efficiency,truncated,completion_change,improved,unchanged,degraded']
const baselines = new Map()
let n = 0
for (const [layout, profile] of [...defaults.axes, 'combined'].map(a => ['aisles', a]).concat([['crossdock','combined']])) {
  const plan = { ...defaults, axes: profile === 'combined' ? defaults.axes : [profile] }
  const { report, csv } = call({
    op: 'stress', config: config(layout), plan, seeds, algorithms,
    model: q.model, net: mlp.net, format: 'both',
  })
  const control = report.points[0].trials
  if (baselines.has(layout)) assert.deepEqual(control, baselines.get(layout))
  baselines.set(layout, control)
  for (const point of report.points) {
    n += point.trials.length
    for (const a of point.aggregates) {
      const m = a.mean
      summary.push([layout, profile, point.level, a.algorithm, a.n, m.completion, m.throughput,
        m.attempts, m.mean_wait, m.deadlock_rate, a.deadlocks, a.recoveries, a.recovery_rate ?? '',
        m.efficiency, a.truncated, a.delta.completion, a.improved, a.unchanged, a.degraded].join(','))
      assert.equal(a.improved + a.unchanged + a.degraded, a.n)
    }
  }
  save(`${layout}-${profile}.json`, JSON.stringify(report) + '\n')
  save(`${layout}-${profile}.csv`, csv)
  console.log(layout, profile, report.points.at(-1).aggregates.map(a => a.mean.completion.toFixed(4)).join(' '))
}
save('summary.csv', summary.join('\n') + '\n')
console.log(`${check ? 'Reproduced' : 'Computed'} ${n} trials including repeated zero controls; ${episodes} training episodes per model.`)
