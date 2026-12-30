// Every endpoint has its own limit, inside a limit for its resource and one for the whole API.
// The numbers are written out here, not read from the code, so a changed or missing limit fails.
import request from 'supertest'
import { describe, expect, it } from 'vitest'

import app from '../../src/app.ts'
import { openapiSpec } from '../../src/docs/swagger.ts'
import { createAccount } from '../helpers/auth.ts'
import { useTestDatabase } from '../helpers/database.ts'
import { call, type Method } from '../helpers/world.ts'

useTestDatabase()

const id = '665f1c2e8a1b2c3d4e5f6a7b'

// "resource limit/seconds". A visitor, without a token, is stopped before the endpoint limit of a
// protected route, so sees the resource's. A public route has only its endpoint limit to reach.
const auth = 'auth 100/60'
const users = 'users 120/60'
const categories = 'categories 240/60'
const transcations = 'transcations 360/60'

const ENDPOINTS: [Method, string, visitor: string, loggedIn: string][] = [
    ['get', '/api/health', 'health 120/60', 'health 120/60'],

    ['post', '/api/auth/register', 'auth.register 10/3600', 'auth.register 10/3600'],
    ['post', '/api/auth/login', 'auth.login 5/1800', 'auth.login 5/1800'],
    ['post', '/api/auth/refresh', 'auth.refresh 20/60', 'auth.refresh 20/60'],
    ['post', '/api/auth/logout', 'auth.logout 10/60', 'auth.logout 10/60'],
    ['get', '/api/auth/me', auth, 'auth.me 60/60'],

    ['get', '/api/users', users, 'users.list 30/60'],
    ['get', `/api/users/${id}`, users, 'users.read 60/60'],
    ['post', '/api/users', users, 'users.create 10/60'],
    ['patch', `/api/users/${id}`, users, 'users.update 15/60'],
    ['delete', `/api/users/${id}`, users, 'users.delete 5/60'],

    ['get', '/api/categories', categories, 'categories.list 90/60'],
    ['get', `/api/categories/${id}`, categories, 'categories.read 120/60'],
    ['post', '/api/categories', categories, 'categories.create 20/60'],
    ['patch', `/api/categories/${id}`, categories, 'categories.update 25/60'],
    ['delete', `/api/categories/${id}`, categories, 'categories.delete 10/60'],

    ['get', '/api/transcations', transcations, 'transcations.list 100/60'],
    ['get', `/api/transcations/${id}`, transcations, 'transcations.read 200/60'],
    ['post', '/api/transcations', transcations, 'transcations.create 60/60'],
    ['patch', `/api/transcations/${id}`, transcations, 'transcations.update 45/60'],
    ['delete', `/api/transcations/${id}`, transcations, 'transcations.delete 30/60'],
]

// The headers GitHub's API sends, without their "x-ratelimit-" prefix
const headersOf = (res: request.Response) =>
    Object.fromEntries(
        ['limit', 'remaining', 'used', 'reset', 'resource'].map((name) => [
            name,
            res.headers[`x-ratelimit-${name}`] as string | undefined,
        ]),
    )

const secondsLeft = (res: request.Response) => Number(headersOf(res).reset) - Date.now() / 1000

// The limit shown, with its window rounded from the time left in a new count
const shownOn = (res: request.Response) =>
    `${headersOf(res).resource} ${headersOf(res).limit}/${Math.round(secondsLeft(res) / 10) * 10}`

// Sends the request "times" times and returns the statuses seen, without repeats
async function repeat(times: number, send: () => PromiseLike<{ status: number }>) {
    const statuses = new Set<number>()
    for (let i = 0; i < times; i++) statuses.add((await send()).status)
    return [...statuses]
}

const refused = { success: false, error: 'Too many requests. Try again later.' }

describe('the limits on each endpoint', () => {
    it('lists every documented endpoint, so a new one cannot be left without a limit', () => {
        const documented = Object.values(openapiSpec.paths).flatMap((operations) =>
            Object.keys(operations).filter((key) => key !== 'parameters'),
        )
        expect(ENDPOINTS).toHaveLength(documented.length)
    })

    it('documents that every endpoint can answer 429', () => {
        const missing = Object.entries(openapiSpec.paths).flatMap(([path, operations]) =>
            Object.entries(operations)
                .filter(([key, operation]) => {
                    const { responses } = operation as { responses?: object }
                    return key !== 'parameters' && !(responses && '429' in responses)
                })
                .map(([method]) => `${method} ${path}`),
        )
        expect(missing).toEqual([])
    })

    it.each(ENDPOINTS)('%s %s, for a visitor', async (method, url, visitor) => {
        expect(shownOn(await call(undefined, method, url))).toBe(visitor)
    })

    it.each(ENDPOINTS)('%s %s, logged in', async (method, url, _visitor, loggedIn) => {
        const admin = await createAccount('boss', 'admin')
        expect(shownOn(await call(admin, method, url))).toBe(loggedIn)
    })
})

describe('the headers', () => {
    it('are the ones GitHub sends, counting down with each request', async () => {
        const admin = await createAccount('boss', 'admin')
        const list = () => call(admin, 'get', '/api/users').expect(200)

        const first = await list()
        expect(headersOf(first)).toMatchObject({ limit: '30', remaining: '29', used: '1' })
        expect(headersOf(first).resource).toBe('users.list')
        // When the count starts again, in seconds since 1970
        expect(secondsLeft(first)).toBeGreaterThan(50)
        expect(secondsLeft(first)).toBeLessThanOrEqual(61)
        expect(headersOf(await list())).toMatchObject({ remaining: '28', used: '2' })

        expect(first.headers).not.toHaveProperty('ratelimit')
        expect(first.headers).not.toHaveProperty('ratelimit-policy')
        expect(first.headers).not.toHaveProperty('retry-after')
    })

    it('show the limit that will be reached first', async () => {
        const admin = await createAccount('boss', 'admin')
        await repeat(200, () => call(undefined, 'get', '/api/categories'))

        // 39 left for the categories routes, fewer than the 89 of the list itself
        const res = await call(admin, 'get', '/api/categories').expect(200)
        expect(headersOf(res)).toMatchObject({ resource: 'categories', limit: '240', remaining: '39' })
    })
})

describe('going over a limit', () => {
    it('refuses that endpoint for that user only', async () => {
        const first = await createAccount('first', 'admin')
        const second = await createAccount('second', 'admin')
        const remove = () => call(first, 'delete', `/api/users/${id}`)
        expect(await repeat(5, remove)).toEqual([404])

        const res = await remove().expect(429)
        expect(res.body).toEqual(refused)
        expect(headersOf(res)).toMatchObject({ resource: 'users.delete', remaining: '0', used: '5' })
        expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
        expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60)
        // Another endpoint, and the same endpoint for another user
        await call(first, 'get', '/api/users').expect(200)
        await call(second, 'delete', `/api/users/${id}`).expect(404)
    })

    it('sends the same headers when login is refused', async () => {
        const logIn = () => request(app).post('/api/auth/login')
        expect(await repeat(5, logIn)).toEqual([400])

        const res = await logIn().expect(429)
        expect(headersOf(res)).toMatchObject({ resource: 'auth.login', limit: '5', remaining: '0' })
        expect(Number(res.headers['retry-after'])).toBeGreaterThan(29 * 60)
    })

    it.each([
        ['auth', 100, '/api/auth/me'],
        ['users', 120, '/api/users'],
        ['categories', 240, '/api/categories'],
        ['transcations', 360, '/api/transcations'],
    ])('refuses every %s endpoint to an address after %i requests', async (name, limit, url) => {
        expect(await repeat(limit, () => call(undefined, 'get', url))).toEqual([401])

        for (const [method, path] of ENDPOINTS.filter(([, path]) => path.startsWith(`/api/${name}`))) {
            const res = await call(undefined, method, path).expect(429)
            expect(res.body).toEqual(refused)
            expect(headersOf(res)).toMatchObject({ resource: name, limit: String(limit), remaining: '0' })
        }
    })

    it('refuses the whole API, unknown routes and broken JSON included, but not the health check', async () => {
        expect(await repeat(600, () => request(app).get('/api/nope'))).toEqual([404])

        const res = await request(app).get('/api/nope').expect(429)
        expect(headersOf(res)).toMatchObject({ resource: 'api', limit: '600', remaining: '0' })
        await request(app).get('/api/categories').expect(429)
        await request(app)
            .post('/api/categories')
            .set('Content-Type', 'application/json')
            .send('{')
            .expect(429)
        await request(app).get('/api/health').expect(200)
    })
})
