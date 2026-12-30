// Web Worker entrypoint: all simulation, training, scoring, verification,
// and neural forward passes execute inside the compiled MoonBit JS kernel.
import { dispatch } from 'swarm-engine'
import { createCore } from './protocol.js'

const core = createCore(dispatch)

self.onmessage = ({ data }) => {
  const { id, request } = data
  try {
    const response = core(request)
    self.postMessage({ id, ...response })
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) })
  }
}
