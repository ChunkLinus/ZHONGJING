// Optional Windows process smoke check. This does not assert a playable frame or a successful game.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const seconds = Number(process.argv[2] || 12)
if (!Number.isFinite(seconds) || seconds < 3 || seconds > 180) throw new Error('Duration must be 3–180 seconds')
const report = { timestamp: new Date().toISOString(), passed: false, durationSeconds: seconds,
    scope: 'Process liveness and console errors only; inspect the game window separately.', errors: [] }
const child = spawn(path.join(root, 'neosphere.exe'), ['game.sgm'],
    { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
let output = ''
let exited = false
child.stdout.on('data', data => { output += data.toString() })
child.stderr.on('data', data => { output += data.toString() })
child.on('error', error => report.errors.push(error.message))
child.on('exit', (code, signal) => {
    exited = true
    report.exitCode = code
    report.exitSignal = signal
})
setTimeout(() => {
    if (exited) report.errors.push('Engine exited before the observation period ended')
    const errors = output.match(/SyntaxError|ReferenceError|TypeError|Unhandled promise rejection|Uncaught Exception|Failed to load module/g)
    if (errors) report.errors.push(...errors)
    report.output = output
    report.passed = !exited && report.errors.length === 0
    if (!exited) child.kill()
    fs.mkdirSync(path.join(root, 'test_reports'), { recursive: true })
    fs.writeFileSync(path.join(root, 'test_reports/engine_smoke_audit.json'), JSON.stringify(report, null, 2))
    console.log(report.passed ? 'Process smoke check passed; visual/gameplay verification still required.' : report.errors.join('\n'))
    process.exitCode = report.passed ? 0 : 1
}, seconds * 1000)
