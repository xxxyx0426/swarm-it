// Standalone browser entrypoint bundled into dist/Swarm-it.html.
import workerSource from 'virtual:worker-source'
import { createApp } from './app.js'

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => createApp(workerSource), { once: true })
} else {
  createApp(workerSource)
}
