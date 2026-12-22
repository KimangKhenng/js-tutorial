// Claude Code Stop hook: the agent may not finish while "pnpm check" fails.
// Skipped when no code or config changed since the last passing check.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { globSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const stamp = join(root, 'node_modules/.cache/last-passing-check')
const { stop_hook_active: alreadyBlocked } = JSON.parse(readFileSync(0, 'utf8'))

const hash = createHash('sha256')
const files = globSync(['src/**/*', 'tests/**/*', '*.js', '*.ts', '*.json', '.prettierrc.json'], {
    cwd: root,
})
for (const file of files.sort()) {
    const path = join(root, file)
    if (statSync(path).isFile()) hash.update(file).update(readFileSync(path))
}
const current = hash.digest('hex')

let last
try {
    last = readFileSync(stamp, 'utf8')
} catch {
    // No check has passed yet
}
if (current === last) process.exit(0)

const check = spawnSync('pnpm', ['check'], { cwd: root, encoding: 'utf8' })
if (check.status === 0) {
    mkdirSync(join(root, 'node_modules/.cache'), { recursive: true })
    writeFileSync(stamp, current)
    process.exit(0)
}

// Block once. A second block in a row could loop forever, so tell the user instead.
if (alreadyBlocked) {
    console.log(JSON.stringify({ systemMessage: '"pnpm check" is still failing.' }))
    process.exit(0)
}
const output = `${check.stdout}${check.stderr}${check.error?.message ?? ''}`
console.error(`"pnpm check" failed. Fix it before finishing:\n${output.slice(-6000)}`)
process.exit(2)
