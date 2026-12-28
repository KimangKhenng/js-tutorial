// Starts the real server as a separate process, for the end to end tests
import { spawn, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const cwd = fileURLToPath(new URL('../..', import.meta.url))

// PORT=0 picks a free port, so a dev server on 3000 is left alone
export function startServer(env: NodeJS.ProcessEnv) {
    const child = spawn(process.execPath, ['src/server.ts'], { cwd, env })
    let output = ''
    return new Promise<{ child: ChildProcess; url: string }>((resolve, reject) => {
        const read = (chunk: Buffer) => {
            output += chunk
            const port = output.match(/Server is running on port (\d+)/)?.[1]
            if (port) resolve({ child, url: `http://127.0.0.1:${port}` })
        }
        child.stdout.on('data', read)
        child.stderr.on('data', read)
        child.on('exit', (code) => reject(new Error(`Server exited with ${code}:\n${output}`)))
    })
}
