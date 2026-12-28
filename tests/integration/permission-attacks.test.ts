// Attempts to get round the roles and ownership. A test passes when the attempt fails.
import jwt from 'jsonwebtoken'
import mongoose from 'mongoose'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'

import app from '../../src/app.ts'
import { sessionModel } from '../../src/modules/auth/models/session.model.ts'
import { categoryModel } from '../../src/modules/categories/models/category.model.ts'
import { transcationModel } from '../../src/modules/transcations/models/transcation.model.ts'
import { userModel } from '../../src/modules/users/models/user.model.ts'
import { ensureDefaultAccess } from '../../src/shared/authorization/access.ts'
import { permissionModel } from '../../src/shared/authorization/permission.model.ts'
import { roleModel } from '../../src/shared/authorization/role.model.ts'
import { hashPassword } from '../../src/shared/utils/password.ts'
import { ACCESS_AUDIENCE, signRefreshToken } from '../../src/shared/utils/token.ts'
import { createAccount } from '../helpers/auth.ts'
import { useTestDatabase } from '../helpers/database.ts'
import { accountWith, buildWorld, call, grant, snapshot } from '../helpers/world.ts'

useTestDatabase()

// Written straight to the database, as another project could, without this server's checks
const raw = (collection: string, id: mongoose.Types.ObjectId, set: object) =>
    mongoose.connection.collection(collection).updateOne({ _id: id }, { $set: set })
const roleNamed = async (name: string) => (await roleModel.findOne({ name }).orFail())._id

const statusOf = async (...args: Parameters<typeof call>) => (await call(...args)).status

describe('a role that changes while its user is logged in', () => {
    it('takes admin rights away from a token already issued', async () => {
        const { admin, bob } = await buildWorld()
        const url = `/api/transcations/${bob.tx}`
        expect(await statusOf(admin, 'get', url)).toBe(200)

        await userModel.updateOne({ _id: admin.user._id }, { role: await roleNamed('user') })
        expect(await statusOf(admin, 'get', url)).toBe(404)
        expect(await statusOf(admin, 'get', '/api/users')).toBe(403)
    })

    it('ignores a role claimed inside a token', async () => {
        const { alice } = await buildWorld()
        const boast = jwt.sign({ role: 'admin', scope: 'any' }, process.env.JWT_SECRET as string, {
            subject: alice.user.id,
            audience: ACCESS_AUDIENCE,
        })
        expect(await statusOf({ auth: `Bearer ${boast}` }, 'get', '/api/users')).toBe(403)
    })

    it('does not come back when a deleted role is made again under the same name', async () => {
        const { alice } = await buildWorld()
        const old = await roleModel.findOneAndDelete({ name: 'user' }).lean().orFail()
        await roleModel.create({ name: 'user', permissions: old.permissions })

        expect(await statusOf(alice, 'get', '/api/transcations')).toBe(403)
        const me = await call(alice, 'get', '/api/auth/me').expect(200)
        expect(me.body.data.role).toBeNull()
    })

    it('refuses a deactivated or deleted admin', async () => {
        const { admin } = await buildWorld()
        await userModel.updateOne({ _id: admin.user._id }, { isActive: false })
        expect(await statusOf(admin, 'get', '/api/users')).toBe(401)
        await userModel.deleteOne({ _id: admin.user._id })
        expect(await statusOf(admin, 'get', '/api/users')).toBe(401)
    })
})

// The management project writes to the database itself, so bad records can arrive there
describe('broken role data', () => {
    const paths = ['/api/transcations', '/api/categories', '/api/users']
    const answers = (as: { auth: string }) =>
        Promise.all(
            paths.map(async (path) => {
                const res = await call(as, 'get', path)
                return [res.status, res.body.error]
            }),
        )
    const refused = paths.map(() => [403, 'Not allowed'])

    it.each([
        ['no permissions field', () => ({ permissions: null })],
        ['permissions that are not a list', () => ({ permissions: 'transaction:read' })],
        ['an empty entry', () => ({ permissions: [null] })],
        [
            'a permission saved as its name',
            () => ({ permissions: [{ permission: 'transaction:read', scope: 'any' }] }),
        ],
        [
            'an id that no permission has',
            () => ({ permissions: [{ permission: new mongoose.Types.ObjectId(), scope: 'any' }] }),
        ],
        ['an entry without a permission', () => ({ permissions: [{ scope: 'any' }] })],
    ])('gives nothing to a role with %s', async (_name, broken) => {
        const { alice } = await buildWorld()
        await raw('roles', await roleNamed('user'), broken())
        expect(await answers(alice)).toEqual(refused)
    })

    it.each(['ANY', 'all', '*', '', null])('gives nothing for the scope %j', async (scope) => {
        const { alice } = await buildWorld()
        const { permission } = await grant('transaction:read', 'own')
        await raw('roles', await roleNamed('user'), { permissions: [{ permission, scope }] })

        expect(await statusOf(alice, 'get', '/api/transcations')).toBe(403)
    })

    it('keeps the good entries of a role that also has a bad one', async () => {
        const { alice } = await buildWorld()
        await raw('roles', await roleNamed('user'), {
            permissions: [
                { permission: 'category:read', scope: 'any' },
                await grant('transaction:read', 'own'),
                null,
            ],
        })
        expect(await statusOf(alice, 'get', '/api/transcations')).toBe(200)
        expect(await statusOf(alice, 'get', '/api/categories')).toBe(403)
    })

    it.each([
        ['its role saved as a name', 'admin'],
        ['a role that is not an id', 'not-an-id'],
        ['no role', null],
        ['a list of roles', ['admin']],
    ])('refuses a user with %s', async (_name, role) => {
        const { alice } = await buildWorld()
        await raw('users', alice.user._id, { role })
        expect(await answers(alice)).toEqual(refused)
    })

    it.each([
        ['own', 'any'],
        ['any', 'own'],
    ] as const)('takes the wider scope when an action is listed as %s and then %s', async (a, b) => {
        const { bob } = await buildWorld()
        const caller = await accountWith('twice')
        await roleModel.updateOne(
            { name: 'twice' },
            { permissions: [await grant('transaction:read', a), await grant('transaction:read', b)] },
        )
        expect(await statusOf(caller, 'get', `/api/transcations/${bob.tx}`)).toBe(200)
    })

    it('refuses to register anyone while the "user" role is missing', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        await roleModel.deleteOne({ name: 'user' })
        const res = await request(app).post('/api/auth/register').send({
            username: 'late',
            email: 'late@example.com',
            password: 'password123',
            firstName: 'L',
            lastName: 'C',
        })

        expect([res.status, res.body.error]).toEqual([500, 'Something went wrong'])
        expect(await userModel.countDocuments()).toBe(0)
        log.mockRestore()
    })

    it('makes each default once when two servers start together', async () => {
        await Promise.all([roleModel.deleteMany({}), permissionModel.deleteMany({})])
        await Promise.all([ensureDefaultAccess(), ensureDefaultAccess(), ensureDefaultAccess()])

        expect(await roleModel.countDocuments()).toBe(2)
        expect(await permissionModel.countDocuments()).toBe(13)
    })
})

describe('writing fields that are not yours to write', () => {
    const extra = async (owner: mongoose.Types.ObjectId) => {
        const admin = await roleNamed('admin')
        return {
            userId: String(owner),
            _id: '665f1c2e8a1b2c3d4e5f6a7b',
            role: String(admin),
            roleId: String(admin),
            permissions: [{ permission: 'user:list', scope: 'any' }],
            $set: { role: String(admin), userId: String(owner) },
            ['__proto__']: { role: 'admin' },
            createdAt: '2000-01-01',
        }
    }

    it('cannot give away or take over a transaction or category', async () => {
        const { alice, bob, shared } = await buildWorld()
        const forged = await extra(bob.user._id)
        const tx = { description: 'x', amount: 1, type: 'expense', categoryId: shared.category }
        const answers = [
            await call(alice, 'post', '/api/transcations', { ...tx, ...forged }).expect(201),
            await call(alice, 'patch', `/api/transcations/${alice.tx}`, forged).expect(200),
            await call(alice, 'post', '/api/categories', { name: 'x', ...forged }).expect(201),
            await call(alice, 'patch', `/api/categories/${alice.category}`, forged).expect(200),
        ]
        for (const { body } of answers) {
            expect(body.data.userId).toBe(alice.user.id)
            expect(body.data._id).not.toBe(forged._id)
            expect(body.data.createdAt).not.toContain('2000')
        }
    })

    it('cannot make her own category shared', async () => {
        const { alice } = await buildWorld()
        await call(alice, 'patch', `/api/categories/${alice.category}`, { userId: null }).expect(200)
        expect(await categoryModel.exists({ _id: alice.category, userId: alice.user._id })).toBeTruthy()
    })

    it('cannot change her role, through any field', async () => {
        const { alice } = await buildWorld()
        const url = `/api/users/${alice.user.id}`
        const res = await call(alice, 'patch', url, await extra(alice.user._id)).expect(200)

        expect(res.body.data.role).toBe('user')
        expect(await statusOf(alice, 'get', '/api/users')).toBe(403)
    })

    it('does not let someone who may create users make an admin', async () => {
        const creator = await accountWith('creator', ['user:create'], 'any')
        const res = await call(creator, 'post', '/api/users', {
            username: 'puppet',
            email: 'puppet@example.com',
            password: 'password123',
            firstName: 'P',
            lastName: 'P',
            role: String(await roleNamed('admin')),
        }).expect(201)
        expect(res.body.data.role).toBe('user')
    })
})

describe('smuggling another user’s ids', () => {
    it.each([
        ['as it is', (_mine: string, theirs: string) => theirs],
        ['in a list', (mine: string, theirs: string) => [mine, theirs]],
        ['alone in a list', (_mine: string, theirs: string) => [theirs]],
        ['as a query', (_mine: string, theirs: string) => ({ $eq: theirs })],
        ['as "anything but"', () => ({ $ne: null })],
        ['with spaces', (_mine: string, theirs: string) => ` ${theirs} `],
        ['in capitals', (_mine: string, theirs: string) => theirs.toUpperCase()],
    ])('refuses their category %s', async (_name, value) => {
        const { alice, bob, shared } = await buildWorld()
        const categoryId = value(shared.category, bob.category)
        const before = await snapshot()

        const created = await call(alice, 'post', '/api/transcations', {
            description: 'x',
            amount: 1,
            type: 'expense',
            categoryId,
        })
        const moved = await call(alice, 'patch', `/api/transcations/${alice.tx}`, { categoryId })

        expect([created.status, moved.status]).toEqual([400, 400])
        expect(await snapshot()).toBe(before)
    })

    it.each([
        (id: string) => `userId=${id}`,
        (id: string) => `userId[$ne]=${id}`,
        (id: string) => `userId=${id}&userId=${id}`,
        () => 'userId[$exists]=true',
        () => 'filter[userId][$ne]=null',
        () => 'categoryId[$ne]=000000000000000000000000',
        () => 'type[$ne]=income',
        () => 'limit=100&page=1&sort=-createdAt&scope=any',
    ])('never lists their data for the query %s', async (query) => {
        const { alice, bob } = await buildWorld()
        const res = await call(alice, 'get', `/api/transcations?${query(bob.user.id)}`).expect(200)

        expect(res.body.data.map((t: { _id: string }) => t._id)).toEqual([alice.tx])
        expect(res.body.pagination.totalDocs).toBe(1)
    })
})

describe('asking in an unusual way', () => {
    it.each([
        (id: string) => `/API/Transcations/${id}`,
        (id: string) => `/api/transcations/${id}/`,
        (id: string) => `/api/transcations/${id.toUpperCase()}`,
        (id: string) => `/api/transcations/${id}?userId=anything&scope=any`,
    ])('does not open their transaction at %s', async (url) => {
        const { alice, bob } = await buildWorld()
        for (const method of ['get', 'delete'] as const) {
            expect(await statusOf(alice, method, url(bob.tx))).toBe(404)
        }
        expect(await transcationModel.exists({ _id: bob.tx })).toBeTruthy()
    })

    it('checks a HEAD request like a GET', async () => {
        const { alice, bob } = await buildWorld()
        expect(await statusOf(alice, 'head', `/api/transcations/${bob.tx}`)).toBe(404)
        expect(await statusOf(alice, 'head', '/api/users')).toBe(403)
        expect(await statusOf(undefined, 'head', `/api/transcations/${bob.tx}`)).toBe(401)
    })

    it('ignores a method override header', async () => {
        const { alice, bob } = await buildWorld()
        await request(app)
            .post(`/api/transcations/${bob.tx}`)
            .set('Authorization', alice.auth)
            .set('X-HTTP-Method-Override', 'DELETE')
            .expect(404)
        expect(await transcationModel.exists({ _id: bob.tx })).toBeTruthy()
    })

    it('takes an access token only from the Authorization header', async () => {
        const { alice } = await buildWorld()
        const token = alice.auth.split(' ')[1]
        const refresh = signRefreshToken(alice.user.id, '665f1c2e8a1b2c3d4e5f6a7b', 'once')

        await request(app).get(`/api/transcations?access_token=${token}&token=${token}`).expect(401)
        await request(app).get('/api/transcations').set('Cookie', `refreshToken=${refresh}`).expect(401)
        expect(await statusOf({ auth: `Bearer ${refresh}` }, 'get', '/api/transcations')).toBe(401)
        expect(await statusOf({ auth: token }, 'get', '/api/transcations')).toBe(401)
    })
})

// A refusal must come before anything that would tell the caller about the object or the rules
describe('what a refusal gives away', () => {
    it('answers another user’s object like a missing one, even with a bad body', async () => {
        const { alice, bob } = await buildWorld()
        const theirs = await call(alice, 'patch', `/api/transcations/${bob.tx}`, { amount: -1 })
        const none = await call(alice, 'patch', '/api/transcations/665f1c2e8a1b2c3d4e5f6a7b', { amount: -1 })

        expect([theirs.status, theirs.body]).toEqual([404, none.body])
        expect(none.status).toBe(404)
    })

    it('says 403 before it checks the id or the body', async () => {
        const nobody = await accountWith('nobody')
        expect(await statusOf(nobody, 'post', '/api/transcations', {})).toBe(403)
        expect(await statusOf(nobody, 'get', '/api/transcations?page=0')).toBe(403)
        expect(await statusOf(nobody, 'patch', '/api/categories/abc', {})).toBe(403)
    })

    it('answers the same for another account and a missing one', async () => {
        const { alice, bob } = await buildWorld()
        const theirs = await call(alice, 'get', `/api/users/${bob.user.id}`)
        const none = await call(alice, 'get', '/api/users/665f1c2e8a1b2c3d4e5f6a7b')
        expect([theirs.status, theirs.body]).toEqual([none.status, none.body])
    })
})

describe('admin accounts', () => {
    const changes = [
        ['patch', { password: 'taken-over-1' }],
        ['patch', { email: 'mine@example.com' }],
        ['patch', { isActive: false }],
        ['delete', undefined],
    ] as const

    it.each(changes)('cannot be reached with %s %j by a role that is not admin', async (method, body) => {
        const { admin } = await buildWorld()
        // A second admin, so that "last admin" is not what stops it
        await createAccount('deputy', 'admin')
        const support = await accountWith('support', ['user:read', 'user:update', 'user:delete'], 'any')
        const before = await snapshot()

        const res = await call(support, method, `/api/users/${admin.user.id}`, body)

        expect([res.status, res.body.error]).toEqual([403, 'Not allowed'])
        expect(await snapshot()).toBe(before)
    })

    it('can still be read by that role, which may change other accounts', async () => {
        const { admin, bob } = await buildWorld()
        const support = await accountWith('support', ['user:read', 'user:update'], 'any')

        expect(await statusOf(support, 'get', `/api/users/${admin.user.id}`)).toBe(200)
        expect(await statusOf(support, 'patch', `/api/users/${bob.user.id}`, { firstName: 'Bo' })).toBe(200)
    })

    it.each(changes)('can be changed with %s %j by another admin', async (method, body) => {
        const { admin } = await buildWorld()
        const deputy = await createAccount('deputy', 'admin')

        expect(await statusOf(admin, method, `/api/users/${deputy.user.id}`, body)).toBe(200)
    })

    it.each([
        ['delete itself', 'delete', undefined],
        ['deactivate itself', 'patch', { isActive: false, firstName: 'Gone' }],
    ] as const)('will not let the last active admin %s', async (_name, method, body) => {
        const { admin } = await buildWorld()
        // An admin who cannot log in does not count
        const retired = await createAccount('retired', 'admin')
        await userModel.updateOne({ _id: retired.user._id }, { isActive: false })
        const before = await snapshot()

        const res = await call(admin, method, `/api/users/${admin.user.id}`, body)

        expect([res.status, res.body.error]).toEqual([400, 'Cannot remove the last active admin'])
        expect(await snapshot()).toBe(before)
        expect(await statusOf(admin, 'get', '/api/users')).toBe(200)
    })

    it.each([
        ['delete itself', 'delete', undefined],
        ['deactivate itself', 'patch', { isActive: false }],
    ] as const)('lets an admin %s while another stays', async (_name, method, body) => {
        const { admin } = await buildWorld()
        await createAccount('deputy', 'admin')

        expect(await statusOf(admin, method, `/api/users/${admin.user.id}`, body)).toBe(200)
        expect(await statusOf(admin, 'get', '/api/users')).toBe(401)
    })

    it('stays active when the change that would deactivate it fails', async () => {
        const { admin, bob } = await buildWorld()
        await createAccount('deputy', 'admin')
        const body = { isActive: false, email: bob.user.email }

        expect(await statusOf(admin, 'patch', `/api/users/${admin.user.id}`, body)).toBe(409)
        expect(await statusOf(admin, 'get', '/api/users')).toBe(200)
    })

    it.each([
        ['delete', undefined],
        ['patch', { isActive: false }],
    ] as const)('keeps one when two admins %s each other at the same moment', async (method, body) => {
        const { admin } = await buildWorld()
        const deputy = await createAccount('deputy', 'admin')

        await Promise.all([
            call(admin, method, `/api/users/${deputy.user.id}`, body),
            call(deputy, method, `/api/users/${admin.user.id}`, body),
        ])

        const role = await roleNamed('admin')
        expect(await userModel.countDocuments({ role, isActive: true })).toBeGreaterThan(0)
    })
})

describe('passwords', () => {
    const register = async () => {
        const res = await request(app)
            .post('/api/auth/register')
            .send({
                username: 'carol',
                email: 'carol@example.com',
                password: 'password123',
                firstName: 'Carol',
                lastName: 'C',
            })
            .expect(201)
        return { id: res.body.data.user._id as string, auth: `Bearer ${res.body.data.token}` }
    }
    const logIn = async (password: string) =>
        (await request(app).post('/api/auth/login').send({ email: 'carol@example.com', password })).status

    const change = { currentPassword: 'password123', password: 'my-new-password' }

    it('can be changed by the owner who gives the current one, which logs out every session', async () => {
        const carol = await register()

        expect(await statusOf(carol, 'patch', `/api/users/${carol.id}`, change)).toBe(200)
        expect(await sessionModel.countDocuments({ userId: carol.id })).toBe(0)
        expect([await logIn('password123'), await logIn('my-new-password')]).toEqual([401, 200])
        expect(await userModel.collection.findOne({ currentPassword: { $exists: true } })).toBeNull()
    })

    it.each([
        ['nothing', undefined, 'Must provide currentPassword'],
        ['null', null, 'Must provide currentPassword'],
        ['a number', 12345678, 'Must provide currentPassword'],
        ['an object', { $ne: null }, 'Must provide currentPassword'],
        ['the right one in a list', ['password123'], 'Must provide currentPassword'],
        ['an empty one', '', 'Current password is incorrect'],
        ['a wrong one', 'password124', 'Current password is incorrect'],
        ['the new one', 'my-new-password', 'Current password is incorrect'],
        ['a huge one', 'x'.repeat(100_000), 'Must provide currentPassword'],
    ])('is not changed when the current password is %s', async (_name, currentPassword, error) => {
        const carol = await register()
        const before = await snapshot()

        const res = await call(carol, 'patch', `/api/users/${carol.id.toUpperCase()}`, {
            firstName: 'Changed',
            password: 'my-new-password',
            currentPassword,
        })

        expect([res.status, res.body.error]).toEqual([400, error])
        expect(await snapshot()).toBe(before)
        expect(await logIn('password123')).toBe(200)
    })

    it.each([
        ['a list', ['my-new-password']],
        ['an object', { value: 'my-new-password' }],
    ])('refuses a new password that is %s', async (_name, password) => {
        const carol = await register()
        const res = await call(carol, 'patch', `/api/users/${carol.id}`, { ...change, password })

        expect([res.status, res.body.error]).toEqual([400, 'Password must be 8 to 128 characters'])
        expect(await logIn('password123')).toBe(200)
    })

    it('is not asked of an admin changing someone else’s, but is for their own', async () => {
        const carol = await register()
        const boss = await createAccount('boss', 'admin')
        const password = 'set-by-admin'

        expect(await statusOf(boss, 'patch', `/api/users/${carol.id}`, { password })).toBe(200)
        expect(await statusOf(boss, 'patch', `/api/users/${boss.user.id}`, { password })).toBe(400)
    })

    it('is not asked for an update that sends nothing', async () => {
        const carol = await register()
        expect(await statusOf(carol, 'patch', `/api/users/${carol.id}`)).toBe(200)
    })

    it('does not open someone else’s password to a role that knows it', async () => {
        const carol = await register()
        const support = await accountWith('support', ['user:update'], 'any')

        expect(await statusOf(support, 'patch', `/api/users/${carol.id}`, change)).toBe(403)
        expect(await logIn('password123')).toBe(200)
    })

    it.each([
        ['a new password', { password: 'taken-over-1' }],
        ['one with another field', { firstName: 'Changed', password: 'taken-over-1' }],
        ['one that is too short', { password: 'x' }],
        ['an empty one', { password: '' }],
        ['null', { password: null }],
    ])('cannot be changed by a role that may update any account, sending %s', async (_name, sent) => {
        const carol = await register()
        const support = await accountWith('support', ['user:update'], 'any')
        const before = await snapshot()

        const res = await call(support, 'patch', `/api/users/${carol.id}`, sent)

        expect([res.status, res.body.error]).toEqual([403, 'Not allowed'])
        expect(await snapshot()).toBe(before)
        expect(await logIn('password123')).toBe(200)
    })

    it('can be changed by that role on its own account, with its current password', async () => {
        const support = await accountWith('support', ['user:update'], 'any')
        await userModel.updateOne(
            { _id: support.user._id },
            { passwordHash: await hashPassword(change.currentPassword) },
        )

        expect(await statusOf(support, 'patch', `/api/users/${support.user.id}`, change)).toBe(200)
    })

    it('leaves the rest of the account for that role to change', async () => {
        const carol = await register()
        const support = await accountWith('support', ['user:update'], 'any')
        expect(await statusOf(support, 'patch', `/api/users/${carol.id}`, { firstName: 'Caz' })).toBe(200)
    })
})
