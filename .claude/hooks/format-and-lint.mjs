// Claude Code PostToolUse hook: format the edited file, then lint it.
// Exit code 2 sends the lint errors back to the agent so it fixes them.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { extname, relative, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const file = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path
if (!file || relative(root, file).startsWith('..')) process.exit(0)

const extension = extname(file)
const run = (tool, args) =>
    spawnSync(process.execPath, [resolve(root, 'node_modules', tool), ...args], {
        cwd: root,
        encoding: 'utf8',
    })

function stopOnFailure({ status, stdout, stderr }) {
    if (status === 0) return
    console.error(stdout + stderr)
    process.exit(2)
}

if (['.js', '.mjs', '.ts', '.json', '.yaml', '.yml', '.md'].includes(extension)) {
    stopOnFailure(run('prettier/bin/prettier.cjs', ['--write', '--ignore-unknown', file]))
}
if (['.js', '.mjs', '.ts'].includes(extension)) {
    stopOnFailure(run('eslint/bin/eslint.js', ['--max-warnings=0', '--no-warn-ignored', file]))
}
