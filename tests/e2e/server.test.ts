// Starts the real server and seed script as separate processes and talks to them over HTTP
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { testDatabaseUri } from '../helpers/database.ts'

const cwd = fileURLToPath(new URL('../..', import.meta.url))
let env: NodeJS.ProcessEnv
let server: ChildProcess
let baseUrl: string

// The parts of the API's responses that these tests read
interface ApiBody {
    data: { _id: string; amount: number }
    pagination: { totalDocs: number }
}

// PORT=0 picks a free port, so a dev server on 3000 is left alone
function startServer() {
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

async function call(method: string, path: string, body?: object) {
    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    })
    return { status: res.status, body: (await res.json()) as ApiBody }
}

beforeAll(async () => {
    // MONGODB_URI is set here, and dotenv does not replace a variable that is already set
    env = { ...process.env, MONGODB_URI: testDatabaseUri(), PORT: '0', NODE_ENV: 'test' }
    ;({ child: server, url: baseUrl } = await startServer())
})

afterAll(() => {
    server?.kill()
})

describe('running server', () => {
    it('records and removes an expense from start to finish', async () => {
        const category = await call('POST', '/api/categories', { name: 'Travel' })
        expect(category.status).toBe(201)
        const categoryId = category.body.data._id

        const created = await call('POST', '/api/transcations', {
            description: 'Bus ticket',
            amount: 3,
            type: 'expense',
            categoryId,
        })
        expect(created.status).toBe(201)
        const transaction = `/api/transcations/${created.body.data._id}`

        const updated = await call('PATCH', transaction, { amount: 4 })
        expect(updated.body.data.amount).toBe(4)

        const list = await call('GET', `/api/transcations?categoryId=${categoryId}`)
        expect(list.body.data).toHaveLength(1)

        expect((await call('DELETE', `/api/categories/${categoryId}`)).status).toBe(400)
        expect((await call('DELETE', transaction)).status).toBe(200)
        expect((await call('DELETE', `/api/categories/${categoryId}`)).status).toBe(200)
    })

    it('refuses a malformed query or id', async () => {
        expect((await call('GET', '/api/transcations?page=0')).status).toBe(400)
        expect((await call('GET', '/api/users/abc')).status).toBe(400)
        expect((await call('DELETE', '/api/categories/abc')).status).toBe(400)
    })

    it('serves what the seed script writes', async () => {
        const { stdout } = await promisify(execFile)(
            process.execPath,
            ['src/fixtures/seed.ts', '--reset', '--users=2', '--transactions=5'],
            { cwd, env },
        )
        expect(stdout).toContain('2 users, 5 transactions')

        const users = await call('GET', '/api/users')
        const transactions = await call('GET', '/api/transcations')
        expect(users.body.pagination.totalDocs).toBe(2)
        expect(transactions.body.pagination.totalDocs).toBe(5)
    })
})
