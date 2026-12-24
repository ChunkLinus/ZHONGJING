import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const results = []
function run(name, args) {
    const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', windowsHide: true })
    const passed = !result.error && result.status === 0
    results.push({ name, passed, ...(passed ? {} : { error: result.error?.message || result.stderr || result.stdout }) })
    if (result.stdout) process.stdout.write(result.stdout)
    if (!passed) console.error(result.stderr || result.error)
}
function scripts(directory) {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
        const name = path.join(directory, entry.name)
        return entry.isDirectory() ? scripts(name) : name.endsWith('.js') ? [name] : []
    })
}
const files = scripts(path.join(root, 'scripts'))
for (const file of files) run('Syntax: ' + path.relative(root, file), ['--check', file])
console.log(`Syntax checked: ${files.length} source files`)
run('Import paths', ['tests/scan_imports.js'])
run('Production logic regression', ['tests/runtime_regression.mjs'])
const report = { timestamp: new Date().toISOString(), passed: results.every(result => result.passed),
    checks: results, nativeEngine: 'NOT_RUN: separate interactive verification required' }
fs.mkdirSync(path.join(root, 'test_reports'), { recursive: true })
fs.writeFileSync(path.join(root, 'test_reports/final_regression_summary.json'), JSON.stringify(report, null, 2))
console.log(report.passed ? 'All automated checks passed. Native gameplay was not tested by this command.' : 'Checks failed.')
if (!report.passed) process.exitCode = 1
