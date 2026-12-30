// Starts the real server and seed script as separate processes and talks to them over HTTP
import { execFile, type ChildProcess } from 'node:child_process'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { testDatabaseUri } from '../helpers/database.ts'
import { cwd, startServer } from '../helpers/server.ts'

let env: NodeJS.ProcessEnv
let server: ChildProcess
let baseUrl: string
// Set after registering or logging in, and sent with every call
let token: string | undefined

// The parts of the API's responses that these tests read
interface ApiBody {
    data: { _id: string; amount: number; token: string }
    pagination: { totalDocs: number }
}

async function call(method: string, path: string, body?: object) {
    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            ...(body && { 'Content-Type': 'application/json' }),
            ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: body ? JSON.stringify(body) : undefined,
    })
    return { status: res.status, body: (await res.json()) as ApiBody }
}

beforeAll(async () => {
    // MONGODB_URI is set here, and dotenv does not replace a variable that is already set
    env = { ...process.env, MONGODB_URI: testDatabaseUri(), PORT: '0', NODE_ENV: 'test' }
    ;({ child: server, url: baseUrl } = await startServer(env))
})

afterAll(() => {
    server?.kill()
})

describe('running server', () => {
    it('asks a visitor to log in, then lets them register', async () => {
        expect((await call('GET', '/api/transcations')).status).toBe(401)

        const registered = await call('POST', '/api/auth/register', {
            username: 'jane_doe',
            email: 'jane@example.com',
            password: 'password123',
            firstName: 'Jane',
            lastName: 'Doe',
        })
        expect(registered.status).toBe(201)
        token = registered.body.data.token

        expect((await call('GET', '/api/auth/me')).status).toBe(200)
        expect((await call('GET', '/api/users')).status).toBe(403)
    })

    it('keeps a visitor logged in with the refresh cookie until logout', async () => {
        const post = (path: string, cookie: string, body?: object) =>
            fetch(`${baseUrl}/api/auth/${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Cookie: cookie },
                body: JSON.stringify(body),
            })
        const cookieOf = (res: Response) => res.headers.getSetCookie()[0].split(';')[0]

        const login = await post('login', '', { email: 'jane@example.com', password: 'password123' })
        expect(login.status).toBe(200)
        expect(login.headers.getSetCookie()[0]).toContain('HttpOnly')

        const refreshed = await post('refresh', cookieOf(login))
        expect(refreshed.status).toBe(200)
        token = ((await refreshed.json()) as ApiBody).data.token
        expect((await call('GET', '/api/auth/me')).status).toBe(200)

        expect((await post('logout', cookieOf(refreshed))).status).toBe(200)
        expect((await post('refresh', cookieOf(refreshed))).status).toBe(401)
    })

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

    it('refuses a query operator sent as a login', async () => {
        const res = await call('POST', '/api/auth/login', { email: { $ne: null }, password: { $ne: null } })
        expect(res.status).toBe(400)
        expect(res.body).not.toHaveProperty('data')
    })

    it('serves what the seed script writes', async () => {
        const { stdout } = await promisify(execFile)(
            process.execPath,
            ['src/fixtures/seed.ts', '--reset', '--users=2', '--transactions=5', '--admin'],
            { cwd, env },
        )
        expect(stdout).toContain('2 users, 5 transactions')

        // The API cannot make an admin, so the seed script does
        const email = stdout.match(/(\S+@example\.com) {2}\d+ transactions {2}\(admin\)/)?.[1]

        const session = await call('POST', '/api/auth/login', {
            email,
            password: 'password123',
        })
        expect(session.status).toBe(200)
        token = session.body.data.token

        const users = await call('GET', '/api/users')
        const transactions = await call('GET', '/api/transcations')
        expect(users.body.pagination.totalDocs).toBe(2)
        expect(transactions.body.pagination.totalDocs).toBe(5)
        expect(stdout.match(/@example\.com {2}[23] transactions/g)).toHaveLength(2)
    })
})
