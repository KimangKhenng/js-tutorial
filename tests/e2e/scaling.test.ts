// What changes when several servers run behind a load balancer (see compose.yaml)
import type { ChildProcess } from 'node:child_process'
import mongoose from 'mongoose'
import { afterEach, describe, expect, inject, it } from 'vitest'

import { permissionModel } from '../../src/shared/authorization/permission.model.ts'
import { ACTIONS, DEFAULT_ROLES } from '../../src/shared/authorization/permissions.ts'
import { roleModel } from '../../src/shared/authorization/role.model.ts'
import { testDatabaseUri } from '../helpers/database.ts'
import { startServer } from '../helpers/server.ts'

const children: ChildProcess[] = []

async function start(changes: NodeJS.ProcessEnv) {
    const env = { ...process.env, PORT: '0', NODE_ENV: 'test', ...changes }
    const { child, url } = await startServer(env)
    children.push(child)
    return url
}

afterEach(() => {
    children.splice(0).forEach((child) => child.kill())
})

// A wrong password, sent the way nginx would pass it on for a client at this address
const failedLogin = async (url: string, address: string) => {
    const res = await fetch(`${url}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': address },
        body: JSON.stringify({ email: 'jane@example.com', password: 'wrong-password' }),
    })
    return res.status
}

describe('several servers', () => {
    it('adds each default permission and role once when they start together', async () => {
        const uri = testDatabaseUri()
        await Promise.all(Array.from({ length: 3 }, () => start({ MONGODB_URI: uri })))

        await mongoose.connect(uri, { autoIndex: false })
        try {
            expect(await permissionModel.countDocuments()).toBe(Object.keys(ACTIONS).length)
            expect(await roleModel.countDocuments()).toBe(DEFAULT_ROLES.length)
        } finally {
            await mongoose.connection.dropDatabase()
            await mongoose.disconnect()
        }
    })
})

describe('login limit behind a proxy', () => {
    const fiveFailures = async (url: string) => {
        for (let i = 0; i < 5; i++) expect(await failedLogin(url, '203.0.113.1')).toBe(401)
    }

    it('counts each client separately when TRUST_PROXY is set', async () => {
        const url = await start({ MONGODB_URI: testDatabaseUri(), TRUST_PROXY: '1' })
        await fiveFailures(url)

        expect(await failedLogin(url, '203.0.113.1')).toBe(429)
        expect(await failedLogin(url, '203.0.113.2')).toBe(401)
    })

    it('shares one count between servers that use the same Redis', async () => {
        const changes = { MONGODB_URI: testDatabaseUri(), REDIS_URL: inject('redisUrl'), TRUST_PROXY: '1' }
        const urls = await Promise.all(Array.from({ length: 3 }, () => start(changes)))
        // Five failures spread over the three, as a load balancer would
        for (let i = 0; i < 5; i++) expect(await failedLogin(urls[i % 3], '203.0.113.9')).toBe(401)

        for (const url of urls) expect(await failedLogin(url, '203.0.113.9')).toBe(429)
    })

    it('shares an endpoint limit between servers too', async () => {
        const changes = { MONGODB_URI: testDatabaseUri(), REDIS_URL: inject('redisUrl') }
        const [first, second] = await Promise.all([start(changes), start(changes)])
        const logout = async (url: string) => {
            const res = await fetch(`${url}/api/auth/logout`, { method: 'POST' })
            return [res.status, res.headers.get('x-ratelimit-remaining')]
        }
        for (let i = 0; i < 10; i++) {
            expect(await logout(i % 2 ? first : second)).toEqual([200, String(9 - i)])
        }

        expect(await logout(first)).toEqual([429, '0'])
        expect(await logout(second)).toEqual([429, '0'])
    })

    it('ignores a forwarded address without it, so a client cannot dodge the limit', async () => {
        const url = await start({ MONGODB_URI: testDatabaseUri(), TRUST_PROXY: '' })
        await fiveFailures(url)

        expect(await failedLogin(url, '203.0.113.2')).toBe(429)
    })
})
