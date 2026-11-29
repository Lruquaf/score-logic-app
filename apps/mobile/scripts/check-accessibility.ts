import { checkContrast } from './lib/contrast.ts'
const results = checkContrast()
if (results.length === 0) { console.error('FAIL: contrast pair list is empty; coverage must not turn off silently.'); process.exit(1) }
for (const result of results) console.log(`${result.ratio >= result.minimum ? 'PASS' : 'FAIL'} ${result.name}: ${result.ratio.toFixed(2)}:1 (minimum ${result.minimum})`)
if (results.some(result => result.ratio < result.minimum)) process.exitCode = 1
console.log('Source color pairs only; native screen-reader, layout and rendered contrast acceptance remain separate.')
