// The rate limits with their counts in Redis. rate-limits.test.ts covers them in memory.
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { useTestDatabase } from '../helpers/database.ts'
import { startRedis } from '../setup/redis.ts'

// Its own server, because a test below stops it. The address is read when the app is imported.
const server = await startRedis()
process.env.REDIS_URL = server.url
const { default: app } = await import('../../src/app.ts')
const { redis } = await import('../../src/db/redis.ts')

useTestDatabase()

beforeEach(async () => {
    await redis?.flushDb()
})

afterAll(() => {
    redis?.destroy()
})

const right = { email: 'jane@example.com', password: 'password123' }
const login = (changes?: object) =>
    request(app)
        .post('/api/auth/login')
        .send({ ...right, ...changes })
const register = () =>
    request(app)
        .post('/api/auth/register')
        .send({ ...right, username: 'jane_doe', firstName: 'Jane', lastName: 'Doe' })
        .expect(201)

describe('login limit in Redis', () => {
    it('keeps the count in Redis and refuses the sixth attempt', async () => {
        await register()
        for (let i = 0; i < 5; i++) await login({ password: 'password124' }).expect(401)
        await login().expect(429)

        const keys = (await redis?.keys('login:*')) ?? []
        expect(keys).toHaveLength(1)
        // Redis removes the count itself when the 30 minutes are over
        expect(await redis?.ttl(keys[0])).toBeGreaterThan(29 * 60)
    })

    it('does not count successful logins', async () => {
        await register()
        for (let i = 0; i < 7; i++) expect((await login()).status).toBe(200)
    })

    it('keeps a count for each limit, by user once logged in', async () => {
        const { body } = await register()
        await request(app)
            .get('/api/categories')
            .set('Authorization', `Bearer ${body.data.token}`)
            .expect(200)

        const keys = (await redis?.keys('limit:*')) ?? []
        expect(keys).toContain(`limit:categories.list:${body.data.user._id}`)
        // The whole API and the resource are counted by address
        for (const name of ['api', 'categories']) {
            expect(keys.some((key) => key.startsWith(`limit:${name}:`) && key.includes(':127.0.0.1'))).toBe(
                true,
            )
        }
    })

    it('stays up while Redis is down, but refuses logins without saying why', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        const { body } = await register()
        await server.stop()
        await vi.waitFor(() => expect(redis?.isReady).toBe(false))

        const open = await request(app)
            .get('/api/categories')
            .set('Authorization', `Bearer ${body.data.token}`)
            .timeout(5000)
            .expect(200)
        // Nothing was counted, so there is nothing to report
        expect(open.headers).not.toHaveProperty('x-ratelimit-limit')
        const health = await request(app).get('/api/health').expect(200)
        expect(health.headers['x-ratelimit-resource']).toBe('health')
        const res = await login().timeout(5000).expect(500)

        expect(res.body).toEqual({ success: false, error: 'Something went wrong' })
        expect(log).toHaveBeenCalled()
        log.mockRestore()
    })
})
