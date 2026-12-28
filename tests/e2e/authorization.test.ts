// Attacks on the real running server. A test here passes when the attack fails.
import type { ChildProcess } from 'node:child_process'
import mongoose from 'mongoose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { testDatabaseUri } from '../helpers/database.ts'
import { startServer } from '../helpers/server.ts'

let server: ChildProcess
let baseUrl: string
let database: mongoose.Connection

// The parts of the API's responses that these tests read
interface Item {
    _id: string
    userId?: string
    name?: string
    amount?: number
    categoryId?: string
    firstName?: string
    role?: string
}
interface Account {
    id: string
    token: string
}

async function call(as: Account | undefined, method: string, path: string, body?: object) {
    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            ...(body && { 'Content-Type': 'application/json' }),
            ...(as && { Authorization: `Bearer ${as.token}` }),
        },
        body: body ? JSON.stringify(body) : undefined,
    })
    const json = (await res.json()) as { data: unknown; pagination?: { totalDocs: number } }
    return { status: res.status, data: json.data as Item, list: json.data as Item[], body: json }
}

async function register(username: string, extra?: object): Promise<Account> {
    const res = await call(undefined, 'POST', '/api/auth/register', {
        username,
        email: `${username}@example.com`,
        password: 'password123',
        firstName: username,
        lastName: 'Tester',
        ...extra,
    })
    const { token, user } = res.body.data as { token: string; user: { _id: string } }
    return { id: user._id, token }
}

// The API cannot set a role, so it is set in the database. An unknown name gets an id with no role.
async function setRole(account: Account, name: string) {
    const role = await database.collection('roles').findOne({ name })
    await database
        .collection('users')
        .updateOne(
            { _id: new mongoose.Types.ObjectId(account.id) },
            { $set: { role: role?._id ?? new mongoose.Types.ObjectId() } },
        )
}

const spend = (categoryId: string, extra?: object) => ({
    description: 'Lunch',
    amount: 12,
    type: 'expense',
    categoryId,
    ...extra,
})

let alice: Account
let mallory: Account
let admin: Account
let shared: string
let aliceCategory: string
let aliceTransaction: string
let malloryCategory: string
let malloryTransaction: string

beforeAll(async () => {
    const uri = testDatabaseUri()
    const started = await startServer({ ...process.env, MONGODB_URI: uri, PORT: '0', NODE_ENV: 'test' })
    server = started.child
    baseUrl = started.url
    database = await mongoose.createConnection(uri).asPromise()

    admin = await register('admin')
    await setRole(admin, 'admin')
    alice = await register('alice')
    mallory = await register('mallory', { role: 'admin' })

    const category = async (as: Account, name: string) =>
        (await call(as, 'POST', '/api/categories', { name })).data._id
    shared = await category(admin, 'Food')
    aliceCategory = await category(alice, 'Alice secret')
    malloryCategory = await category(mallory, 'Mallory')

    const transaction = async (as: Account, categoryId: string) =>
        (await call(as, 'POST', '/api/transcations', spend(categoryId))).data._id
    aliceTransaction = await transaction(alice, aliceCategory)
    malloryTransaction = await transaction(mallory, shared)
})

afterAll(async () => {
    server?.kill()
    await database?.close()
})

describe('a user attacking another user', () => {
    it.each([
        ['no token', undefined],
        ['a forged token', { id: '', token: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.' }],
    ])('is refused with %s', async (_name, as) => {
        for (const path of ['/api/transcations', '/api/categories', '/api/users']) {
            expect((await call(as, 'GET', path)).status).toBe(401)
        }
    })

    it('cannot see their data in a list, or in its totals', async () => {
        const transactions = await call(mallory, 'GET', '/api/transcations')
        expect(transactions.list.map((t) => t._id)).toEqual([malloryTransaction])
        expect(transactions.body.pagination?.totalDocs).toBe(1)

        const categories = await call(mallory, 'GET', '/api/categories')
        expect(categories.list.map((c) => c._id).toSorted()).toEqual([shared, malloryCategory].toSorted())
        expect(categories.body.pagination?.totalDocs).toBe(2)
    })

    it('cannot find their data by filtering', async () => {
        const res = await call(
            mallory,
            'GET',
            `/api/transcations?categoryId=${aliceCategory}&userId=${alice.id}`,
        )
        expect(res.list).toEqual([])
    })

    it.each(['GET', 'PATCH', 'DELETE'])('cannot %s their transaction or category', async (method) => {
        const body = method === 'PATCH' ? { amount: 999, name: 'Taken' } : undefined
        const transaction = await call(mallory, method, `/api/transcations/${aliceTransaction}`, body)
        const category = await call(mallory, method, `/api/categories/${aliceCategory}`, body)

        expect([transaction.status, category.status]).toEqual([404, 404])
    })

    it('cannot put a transaction in their category', async () => {
        const created = await call(mallory, 'POST', '/api/transcations', spend(aliceCategory))
        const moved = await call(mallory, 'PATCH', `/api/transcations/${malloryTransaction}`, {
            categoryId: aliceCategory,
        })

        expect([created.status, moved.status]).toEqual([400, 400])
    })

    it('cannot write data in their name', async () => {
        const forged = { userId: alice.id }
        const created = await call(mallory, 'POST', '/api/transcations', spend(shared, forged))
        const updated = await call(mallory, 'PATCH', `/api/transcations/${malloryTransaction}`, forged)
        const category = await call(mallory, 'POST', '/api/categories', { name: 'Planted', ...forged })

        expect([created.data.userId, updated.data.userId, category.data.userId]).toEqual([
            mallory.id,
            mallory.id,
            mallory.id,
        ])
    })

    it.each(['PATCH', 'DELETE'])('cannot %s a shared category', async (method) => {
        const res = await call(mallory, method, `/api/categories/${shared}`, { name: 'Taken' })
        expect(res.status).toBe(403)
    })

    it.each(['GET', 'PATCH', 'DELETE'])('cannot %s their account', async (method) => {
        const body = method === 'PATCH' ? { password: 'taken-over-1' } : undefined
        expect((await call(mallory, method, `/api/users/${alice.id}`, body)).status).toBe(403)
    })

    it('cannot list or create users', async () => {
        expect((await call(mallory, 'GET', '/api/users')).status).toBe(403)
        expect((await call(mallory, 'POST', '/api/users', {})).status).toBe(403)
    })

    it('cannot make herself an admin', async () => {
        // She asked for the role when she registered, too
        const res = await call(mallory, 'PATCH', `/api/users/${mallory.id}`, { role: 'admin' })
        expect(res.data.role).toBe('user')
    })

    it('leaves their data as it was', async () => {
        const transaction = await call(alice, 'GET', `/api/transcations/${aliceTransaction}`)
        const category = await call(alice, 'GET', `/api/categories/${aliceCategory}`)
        const account = await call(alice, 'GET', `/api/users/${alice.id}`)

        expect(transaction.data).toMatchObject({ amount: 12, userId: alice.id })
        expect(category.data).toMatchObject({ name: 'Alice secret', userId: alice.id })
        expect(account.data.firstName).toBe('alice')
        expect((await call(alice, 'GET', '/api/transcations')).list).toHaveLength(1)
    })
})

describe('what is allowed', () => {
    it('lets a user change their own data', async () => {
        const url = `/api/transcations/${aliceTransaction}`
        expect((await call(alice, 'PATCH', url, { amount: 13 })).data.amount).toBe(13)
    })

    it('lets a user change their own password', async () => {
        const carol = await register('carol')
        const password = 'new-password-1'

        const url = `/api/users/${carol.id}`

        expect((await call(carol, 'PATCH', url, { password })).status).toBe(400)
        const change = { password, currentPassword: 'password123' }
        expect((await call(carol, 'PATCH', url, change)).status).toBe(200)
        const login = await call(undefined, 'POST', '/api/auth/login', {
            email: 'carol@example.com',
            password,
        })
        expect(login.status).toBe(200)
    })

    it('lets an admin reach everything', async () => {
        const list = await call(admin, 'GET', '/api/transcations')
        expect(list.list.map((t) => t._id)).toContain(aliceTransaction)

        for (const path of [
            `/api/transcations/${aliceTransaction}`,
            `/api/categories/${aliceCategory}`,
            `/api/users/${alice.id}`,
        ]) {
            expect((await call(admin, 'GET', path)).status).toBe(200)
        }
        expect((await call(admin, 'PATCH', `/api/categories/${shared}`, { name: 'Meals' })).status).toBe(200)
    })
})

describe('roles kept in the database', () => {
    it('apply at once, without restarting the server', async () => {
        const auditor = await register('auditor')
        const roles = database.collection('roles')
        const read = await database.collection('permissions').findOne({ name: 'transaction:read' })
        await roles.insertOne({ name: 'auditor', permissions: [{ permission: read?._id, scope: 'any' }] })
        await setRole(auditor, 'auditor')
        const url = `/api/transcations/${aliceTransaction}`

        expect((await call(auditor, 'GET', url)).status).toBe(200)
        expect((await call(auditor, 'DELETE', url)).status).toBe(403)

        await roles.updateOne({ name: 'auditor' }, { $set: { permissions: [] } })
        expect((await call(auditor, 'GET', url)).status).toBe(403)
    })

    it('never let another role set someone’s password', async () => {
        const helper = await register('helper')
        const update = await database.collection('permissions').findOne({ name: 'user:update' })
        await database
            .collection('roles')
            .insertOne({ name: 'helper', permissions: [{ permission: update?._id, scope: 'any' }] })
        await setRole(helper, 'helper')
        const url = `/api/users/${alice.id}`

        expect((await call(helper, 'PATCH', url, { password: 'taken-over-1' })).status).toBe(403)
        expect((await call(helper, 'PATCH', url, { firstName: 'alice' })).status).toBe(200)
    })

    it('never let another role touch an admin, or anyone remove the last one', async () => {
        const support = await register('support')
        await database.collection('roles').insertOne({
            name: 'support',
            permissions: await database
                .collection('permissions')
                .find({ name: { $in: ['user:update', 'user:delete'] } })
                .map((permission) => ({ permission: permission._id, scope: 'any' }))
                .toArray(),
        })
        await setRole(support, 'support')
        const url = `/api/users/${admin.id}`

        expect((await call(support, 'PATCH', url, { password: 'taken-over-1' })).status).toBe(403)
        expect((await call(support, 'DELETE', url)).status).toBe(403)
        expect((await call(admin, 'DELETE', url)).status).toBe(400)
        expect((await call(admin, 'GET', url)).status).toBe(200)
    })

    it('refuse everything to a role that does not exist', async () => {
        const ghost = await register('ghost')
        await setRole(ghost, 'no_such_role')

        expect((await call(ghost, 'GET', '/api/transcations')).status).toBe(403)
    })
})
