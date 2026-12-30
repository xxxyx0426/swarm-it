// Promise RPC client over the bundled Blob Worker (with zero-network main-thread fallback),
// LRU thought cache, and lookahead tick prefetching for smooth 8x playback.
import { requests } from './protocol.js'

function createTransport(workerSource) {
  let blobUrl = null
  try {
    if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      const blob = new Blob([workerSource], { type: 'text/javascript' })
      blobUrl = URL.createObjectURL(blob)
      const worker = new Worker(blobUrl)
      return {
        mode: 'worker',
        send: msg => worker.postMessage(msg),
        listen: fn => {
          worker.onmessage = e => fn(e.data)
          worker.onerror = err => fn({ id: -1, ok: false, error: err?.message || 'Worker 执行异常' })
        },
        terminate: () => {
          worker.terminate()
          if (blobUrl) URL.revokeObjectURL(blobUrl)
        },
      }
    }
  } catch {
    if (blobUrl) {
      try { URL.revokeObjectURL(blobUrl) } catch {}
    }
  }

  // Fallback: execute the classic worker IIFE inside an isolated scope shim on the main thread.
  let listener = null
  const scope = {
    onmessage: null,
    postMessage(payload) {
      queueMicrotask(() => {
        if (listener) listener(payload)
      })
    },
  }
  const boot = new Function('self', workerSource)
  boot(scope)
  return {
    mode: 'main-thread',
    send(msg) {
      queueMicrotask(() => {
        if (scope.onmessage) scope.onmessage({ data: msg })
      })
    },
    listen(fn) {
      listener = fn
    },
    terminate() {},
  }
}

export function createEngineClient(workerSource) {
  let transport = null
  let nextId = 1
  const pending = new Map()

  let traceVersion = 0
  let netRegistry = new WeakMap()
  let nextNetId = 1
  const thoughtCache = new Map()
  const inflightThoughts = new Map()
  const MAX_CACHE = 768

  function ensureTransport() {
    if (transport) return transport
    transport = createTransport(workerSource)
    transport.listen(msg => {
      if (msg.id === -1) {
        for (const [, entry] of pending) entry.reject(new Error(msg.error || 'Worker 运行失败'))
        pending.clear()
        return
      }
      const entry = pending.get(msg.id)
      if (!entry) return
      pending.delete(msg.id)
      if (msg.ok) entry.resolve(msg.value)
      else entry.reject(new Error(msg.error || 'MoonBit 引擎返回错误'))
    })
    return transport
  }

  function netTag(net) {
    if (!net) return 'embedded'
    let id = netRegistry.get(net)
    if (!id) {
      id = `n${nextNetId++}`
      netRegistry.set(net, id)
    }
    return id
  }

  function cacheSet(key, value) {
    if (thoughtCache.has(key)) thoughtCache.delete(key)
    thoughtCache.set(key, value)
    if (thoughtCache.size > MAX_CACHE) {
      const oldest = thoughtCache.keys().next().value
      thoughtCache.delete(oldest)
    }
  }

  function call(request) {
    const active = ensureTransport()
    const id = nextId++
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      active.send({ id, request })
    })
  }

  async function defaults() {
    return call(requests.defaults())
  }

  async function train(recipe, episodes, algorithm) {
    return call(requests.train(recipe, episodes, algorithm))
  }

  async function run(config, seed, algorithm, training) {
    const trace = await call(requests.run(config, seed, algorithm, training))
    traceVersion++
    thoughtCache.clear()
    inflightThoughts.clear()
    return trace
  }

  async function verify(trace, audit = false) {
    const metrics = await call({ ...requests.verify(trace), op: audit ? 'audit' : 'verify' })
    traceVersion++
    thoughtCache.clear()
    inflightThoughts.clear()
    return metrics
  }

  async function batch(config, seeds, algorithms, training, format = 'both') {
    return call(requests.batch(config, seeds, algorithms, training, format))
  }

  function peekThought(tick, agent, net) {
    const key = `${traceVersion}:${netTag(net)}:${tick}:${agent}`
    return thoughtCache.get(key) || null
  }

  async function think(tick, agent, net) {
    const versionAtCall = traceVersion
    const key = `${versionAtCall}:${netTag(net)}:${tick}:${agent}`
    if (thoughtCache.has(key)) return thoughtCache.get(key)
    if (inflightThoughts.has(key)) return inflightThoughts.get(key)

    const promise = call(requests.think(tick, agent, net))
      .then(thought => {
        inflightThoughts.delete(key)
        if (versionAtCall === traceVersion) cacheSet(key, thought)
        return thought
      })
      .catch(err => {
        inflightThoughts.delete(key)
        throw err
      })

    inflightThoughts.set(key, promise)
    return promise
  }

  function prefetchThoughts(startTick, maxTick, agent, net, lookahead = 3) {
    for (let offset = 1; offset <= lookahead; offset++) {
      const t = startTick + offset
      if (t > maxTick) break
      const key = `${traceVersion}:${netTag(net)}:${t}:${agent}`
      if (!thoughtCache.has(key) && !inflightThoughts.has(key)) {
        think(t, agent, net).catch(() => {})
      }
    }
  }

  function getTransportMode() {
    return ensureTransport().mode
  }

  function resetWorker() {
    if (transport) {
      transport.terminate()
      transport = null
    }
    for (const [, entry] of pending) entry.reject(new Error('操作已取消'))
    pending.clear()
    inflightThoughts.clear()
    thoughtCache.clear()
  }

  return {
    defaults,
    stressDefaults: () => call({ op: 'stress-defaults' }),
    stress: (config, seeds, algorithms, training, plan) =>
      call({ ...requests.batch(config, seeds, algorithms, training), op: 'stress', plan }),
    replay: (report, level, seed, algorithm) =>
      call({ op: 'replay', report, level, seed, algorithm }),
    train,
    run,
    verify,
    batch,
    think,
    peekThought,
    prefetchThoughts,
    getTransportMode,
    resetWorker,
  }
}
