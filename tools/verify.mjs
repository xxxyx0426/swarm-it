import { moon, invoke } from './moon.mjs'

console.log(moon('version','--all').trim())
moon('fmt','--check')
for (const target of ['wasm-gc','js','wasm','native']) {
  const flags = ['--target',target,'--deny-warn']
  moon('check',...flags)
  moon('build','--release',...flags)
  const result = moon('test',...flags)
  const line = result.split(/[\r\n]/).find(s => s.includes('Total tests:'))
  if (!line || line.includes('Total tests: 0,')) throw new Error('No tests on ' + target)
  console.log(target, line)
}
console.log(invoke(process.execPath, ['tests/interop.mjs']).trim())
console.log(invoke(process.execPath, ['tests/oracle.mjs']).trim())
console.log(invoke(process.execPath, ['tests/web.mjs']).trim())
