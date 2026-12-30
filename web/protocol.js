// Engine requests the page sends, and the worker-side core that resolves them.
// The core owns the only copy of the current trace text, so `think` calls
// reference it instead of shipping 200+ KB from the main thread per call.

export const TRACE_REF = 'current'
export const POLICIES = ['independent', 'coordinated', 'q', 'mlp']

export const requests = {
  defaults: () => ({ op: 'defaults' }),
  train: (recipe, episodes, algorithm) => ({ op: 'train', config: recipe, episodes, algorithm }),
  run(recipe, seed, algorithm, training) {
    const request = { op: 'run', config: recipe, seed, algorithm }
    if (algorithm === 'q') request.model = training.q.model
    if (algorithm === 'mlp') request.net = training.mlp.net
    return request
  },
  think(tick, agent, net) {
    const request = { op: 'think', traceRef: TRACE_REF, tick, agent }
    if (net) request.net = net
    return request
  },
  verify: trace => ({ op: 'verify', trace }),
  batch(config, seeds, algorithms, training, format = 'both') {
    const request = { op: 'batch', config, seeds, algorithms, format }
    if (algorithms.includes('q') && training?.q?.model) request.model = training.q.model
    if (algorithms.includes('mlp') && training?.mlp?.net) request.net = training.mlp.net
    return request
  },
}

const OK = '{"ok":true,"value":'

export function createCore(dispatch) {
  let current = null
  return function call(request) {
    let text
    if ('traceRef' in request) {
      if (request.traceRef !== TRACE_REF || current === null) {
        return { ok: false, error: '没有可供分析的轨迹，请先运行仿真' }
      }
      const { traceRef, ...rest } = request
      text = JSON.stringify(rest).slice(0, -1) + ',"trace":' + current + '}'
    } else {
      text = JSON.stringify(request)
    }
    const output = dispatch(text)
    const response = JSON.parse(output)
    if (response.ok && request.op === 'run') {
      current = output.startsWith(OK) ? output.slice(OK.length, -1) : JSON.stringify(response.value)
    }
    if (response.ok && (request.op === 'verify' || request.op === 'audit')) current = JSON.stringify(request.trace)
    return response
  }
}
