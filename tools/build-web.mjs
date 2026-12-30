import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'
import { build, root } from './moon.mjs'

export async function buildWeb() {
  const bridgeArtifact = resolve(root, build('js', 'src/bridge'))
  const bridgeCode = readFileSync(bridgeArtifact, 'utf8')

  const swarmEnginePlugin = {
    name: 'swarm-engine-bridge',
    setup(b) {
      b.onResolve({ filter: /^swarm-engine$/ }, () => ({
        path: bridgeArtifact,
        namespace: 'swarm-engine-ns',
      }))
      b.onLoad({ filter: /.*/, namespace: 'swarm-engine-ns' }, () => ({
        contents: bridgeCode,
        loader: 'js',
        resolveDir: root,
      }))
    },
  }

  const workerResult = await esbuild.build({
    entryPoints: [join(root, 'web', 'worker.js')],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    minify: true,
    plugins: [swarmEnginePlugin],
  })
  const workerSource = workerResult.outputFiles[0].text

  const virtualWorkerPlugin = {
    name: 'virtual-worker-source',
    setup(b) {
      b.onResolve({ filter: /^virtual:worker-source$/ }, () => ({
        path: 'virtual:worker-source',
        namespace: 'virtual-worker-ns',
      }))
      b.onLoad({ filter: /.*/, namespace: 'virtual-worker-ns' }, () => ({
        contents: `export default ${JSON.stringify(workerSource)};`,
        loader: 'js',
      }))
    },
  }

  const appResult = await esbuild.build({
    entryPoints: [join(root, 'web', 'main.js')],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    minify: true,
    plugins: [virtualWorkerPlugin],
  })
  const appCode = appResult.outputFiles[0].text

  const template = readFileSync(join(root, 'web', 'index.html'), 'utf8')
  const css = readFileSync(join(root, 'web', 'lab.css'), 'utf8')

  const notices = ['NOTICE', 'LICENSE', 'third_party/THREE-LICENSE.txt']
    .map(file => readFileSync(join(root, file), 'utf8')).join('\n\n')
  const html = template
    .replace('</head>', () => '<script type="text/plain" id="licenses">' + notices + '</script>\n</head>')
    .replace('/* STYLE */', () => css)
    .replace('/* APP */', () => appCode.replaceAll('</script', '<\\/script'))

  const outDir = join(root, 'dist')
  const outPath = join(outDir, 'Swarm-it.html')
  mkdirSync(outDir, { recursive: true })
  writeFileSync(outPath, html, 'utf8')

  const bytes = Buffer.byteLength(html, 'utf8')
  return { outPath, bytes, workerSource }
}

const isMain =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))

if (isMain) {
  const { outPath, bytes } = await buildWeb()
  console.log(`Standalone offline 3D lab: ${outPath} (${(bytes / 1024).toFixed(1)} KiB, ${bytes} bytes)`)
}
