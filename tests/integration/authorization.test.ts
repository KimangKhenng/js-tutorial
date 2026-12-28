// The rules that come from the roles in the database, and ownership
import mongoose from 'mongoose'
import request from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import app from '../../src/app.ts'
import { categoryModel } from '../../src/modules/categories/models/category.model.ts'
import { userModel } from '../../src/modules/users/models/user.model.ts'
import { transcationModel } from '../../src/modules/transcations/models/transcation.model.ts'
import { ensureDefaultAccess } from '../../src/shared/authorization/access.ts'
import { permissionModel } from '../../src/shared/authorization/permission.model.ts'
import { ACTIONS } from '../../src/shared/authorization/permissions.ts'
import { roleModel } from '../../src/shared/authorization/role.model.ts'
import { createAccount } from '../helpers/auth.ts'
import { useTestDatabase } from '../helpers/database.ts'

useTestDatabase()

type Account = Awaited<ReturnType<typeof createAccount>>
const call = (as: Account, method: 'get' | 'post' | 'patch' | 'delete', url: string) =>
    request(app)[method](url).set('Authorization', as.auth)

// A role's entry for one permission
const grant = async (name: string, scope: 'own' | 'any') => ({
    permission: (await permissionModel.findOne({ name }).orFail())._id,
    scope,
})

let owner: Account
let other: Account
let admin: Account
let personal: string
let shared: string
let transaction: string

beforeEach(async () => {
    owner = await createAccount('owner')
    other = await createAccount('other')
    admin = await createAccount('boss', 'admin')
    personal = (await categoryModel.create({ name: 'Secret', userId: owner.user._id })).id
    shared = (await categoryModel.create({ name: 'Food' })).id
    transaction = (
        await transcationModel.create({
            description: 'Lunch',
            amount: 12,
            type: 'expense',
            categoryId: personal,
            userId: owner.user._id,
        })
    ).id
})

describe('ownership', () => {
    it.each(['get', 'patch', 'delete'] as const)(
        'hides another user’s objects from %s, like missing ones',
        async (method) => {
            const tx = await call(other, method, `/api/transcations/${transaction}`).expect(404)
            expect(tx.body.error).toBe('Transaction not found')
            const category = await call(other, method, `/api/categories/${personal}`).expect(404)
            expect(category.body.error).toBe('Category not found')

            expect(await transcationModel.exists({ _id: transaction, amount: 12 })).toBeTruthy()
            expect(await categoryModel.exists({ _id: personal, name: 'Secret' })).toBeTruthy()
        },
    )

    it('lets everyone read a shared category, and only "any" change it', async () => {
        const url = `/api/categories/${shared}`
        await call(other, 'get', url).expect(200)
        await call(other, 'patch', url).send({ name: 'Mine' }).expect(403)
        await call(other, 'delete', url).expect(403)
        expect(await categoryModel.exists({ _id: shared, name: 'Food' })).toBeTruthy()
        await call(admin, 'patch', url).send({ name: 'Meals' }).expect(200)
    })

    it('makes a category personal or shared by who creates it', async () => {
        const create = async (as: Account) =>
            (await call(as, 'post', '/api/categories').send({ name: 'New' }).expect(201)).body.data

        expect((await create(owner)).userId).toBe(owner.user.id)
        expect(await create(admin)).not.toHaveProperty('userId')
    })

    it('only takes a category the transaction’s owner may use, also from an admin', async () => {
        const theirs = (await categoryModel.create({ name: 'Theirs', userId: other.user._id })).id
        const url = `/api/transcations/${transaction}`

        const res = await call(admin, 'patch', url).send({ categoryId: theirs }).expect(400)
        expect(res.body.error).toBe('Category does not exist')
        const moved = await call(admin, 'patch', url).send({ categoryId: shared }).expect(200)
        expect(moved.body.data.userId).toBe(owner.user.id)
    })

    it('deletes what an account owns with the account', async () => {
        await call(owner, 'delete', `/api/users/${owner.user.id}`).expect(200)

        expect(await transcationModel.countDocuments()).toBe(0)
        expect((await categoryModel.find()).map((category) => category.id)).toEqual([shared])
    })
})

describe('lists', () => {
    it.each([
        ['/api/categories', 2, 1, 2],
        ['/api/transcations', 1, 0, 1],
    ])('%s shows each caller only what they may see', async (url, ...expected) => {
        const totals = []
        for (const as of [owner, other, admin]) {
            totals.push((await call(as, 'get', url).expect(200)).body.pagination.totalDocs)
        }
        expect(totals).toEqual(expected)
    })
})

describe('roles in the database', () => {
    it('refuse everything to an account whose role does not exist', async () => {
        const ghost = await createAccount('ghost')
        await userModel.updateOne({ _id: ghost.user._id }, { role: new mongoose.Types.ObjectId() })
        expect((await call(ghost, 'get', '/api/transcations')).status).toBe(403)
    })

    it('refuse an action as soon as it is taken from the role', async () => {
        await call(owner, 'get', '/api/transcations').expect(200)
        const { permission } = await grant('transaction:read', 'own')
        await roleModel.updateOne({ name: 'user' }, { $pull: { permissions: { permission } } })

        const res = await call(owner, 'get', '/api/transcations').expect(403)
        expect(res.body).toEqual({ success: false, error: 'Not allowed' })
    })

    it('work for a role added later, which the user list can filter by', async () => {
        await roleModel.create({
            name: 'auditor',
            permissions: [await grant('transaction:read', 'any')],
        })
        const auditor = await createAccount('auditor', 'auditor')

        const res = await call(auditor, 'get', `/api/transcations/${transaction}`).expect(200)
        expect(res.body.data.userId).toBe(owner.user.id)
        await call(auditor, 'delete', `/api/transcations/${transaction}`).expect(403)
        const users = await call(admin, 'get', '/api/users?role=auditor').expect(200)
        expect(users.body.pagination.totalDocs).toBe(1)
    })

    it('do not open the user list or user creation to the "own" scope', async () => {
        await roleModel.create({
            name: 'half',
            permissions: [await grant('user:list', 'own'), await grant('user:create', 'own')],
        })
        const half = await createAccount('half', 'half')

        const listed = await call(half, 'get', '/api/users')
        const created = await call(half, 'post', '/api/users').send({})
        expect([listed.status, created.status]).toEqual([403, 403])
    })

    it('refer to permissions by id, so one can be renamed or removed in one place', async () => {
        const role = await roleModel.findOne({ name: 'user' }).lean().orFail()
        const read = await permissionModel.findOne({ name: 'transaction:read' }).orFail()
        expect(role.permissions.map((g) => String(g.permission))).toContain(read.id)

        await read.deleteOne()
        expect((await call(owner, 'get', '/api/transcations')).status).toBe(403)
        expect((await call(admin, 'get', '/api/transcations')).status).toBe(403)
        expect((await call(owner, 'get', '/api/categories')).status).toBe(200)
    })

    it('are referred to by id from users, and named in responses', async () => {
        const stored = await userModel.collection.findOne({ _id: owner.user._id })
        expect(stored?.role).toBeInstanceOf(mongoose.mongo.ObjectId)

        const roleOf = async () =>
            (await call(owner, 'get', `/api/users/${owner.user.id}`).expect(200)).body.data.role
        expect(await roleOf()).toBe('user')

        // A rename reaches every user of the role
        await roleModel.updateOne({ name: 'user' }, { name: 'member' })
        expect(await roleOf()).toBe('member')
        const members = await call(admin, 'get', '/api/users?role=member').expect(200)
        expect(members.body.pagination.totalDocs).toBe(2)
        const none = await call(admin, 'get', '/api/users?role=user').expect(200)
        expect(none.body.pagination.totalDocs).toBe(0)
    })

    it('refuse everything once the role is deleted', async () => {
        await roleModel.deleteOne({ name: 'user' })
        expect((await call(owner, 'get', '/api/transcations')).status).toBe(403)
    })

    it('are added once, and edits are not undone by the next start', async () => {
        await roleModel.updateOne({ name: 'user' }, { permissions: [] })
        await ensureDefaultAccess()

        expect(await roleModel.countDocuments()).toBe(2)
        expect((await roleModel.findOne({ name: 'user' }).orFail()).permissions).toHaveLength(0)
        expect(await permissionModel.countDocuments()).toBe(Object.keys(ACTIONS).length)
    })
})
