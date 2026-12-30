import { spawnSync } from 'node:child_process'
import { existsSync, copyFileSync } from 'node:fs'
import { dirname, join, resolve, delimiter } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const local = join(root, '.tools', 'moon')
const bin = join(local, 'bin', process.platform === 'win32' ? 'moon.exe' : 'moon')
const portable = existsSync(bin)

export function invoke(program, args, options = {}) {
  const result = spawnSync(program, args, {
    cwd: root, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024,
    windowsHide: true, ...options,
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error([program, ...args].join(' ') + '\n' + result.stdout + result.stderr)
  }
  return result.stdout
}

export function moon(...args) {
  const env = { ...process.env }
  if (portable) {
    env.MOON_HOME = local
    delete env.MOON_TOOLCHAIN_ROOT
    const pathKey = Object.keys(env).find(key => key.toUpperCase() === 'PATH') ?? 'PATH'
    env[pathKey] = [dirname(bin), dirname(process.execPath), env[pathKey]].join(delimiter)
  }
  return invoke(portable ? bin : 'moon', args, { env })
}

export function build(target, pkg) {
  const output = moon('build', pkg, '--release', '--target', target, '--deny-warn', '--output-json')
  for (const line of output.split(/[\r\n]+/)) {
    if (!line.startsWith('{')) continue
    const entry = JSON.parse(line)
    if (entry.$message_type === 'artifact' && entry.target_backend === target) return entry.path
  }
  throw new Error('No artifact for ' + pkg + ' on ' + target + '\n' + output)
}

export async function engine() {
  const artifact = build('js', 'src/bridge')
  const module = artifact + '.mjs'
  copyFileSync(artifact, module)
  const { dispatch } = await import(pathToFileURL(module).href)
  return request => {
    const response = JSON.parse(dispatch(JSON.stringify(request)))
    if (!response.ok) throw new Error(response.error)
    return response.value
  }
}
