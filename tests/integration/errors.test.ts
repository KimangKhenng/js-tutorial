// Every endpoint that uses the database passes a failure on to the error handler
import mongoose from 'mongoose'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'

import app from '../../src/app.ts'
import { sessionModel } from '../../src/modules/auth/models/session.model.ts'
import { categoryModel } from '../../src/modules/categories/models/category.model.ts'
import { transcationModel } from '../../src/modules/transcations/models/transcation.model.ts'
import { userModel } from '../../src/modules/users/models/user.model.ts'
import { permissionModel } from '../../src/shared/authorization/permission.model.ts'
import { DEFAULT_ROLES } from '../../src/shared/authorization/permissions.ts'
import { roleModel } from '../../src/shared/authorization/role.model.ts'
import { hashPassword } from '../../src/shared/utils/password.ts'
import { signAccessToken, signRefreshToken } from '../../src/shared/utils/token.ts'

// The database call that fails is mocked, so no database is needed
const id = '665f1c2e8a1b2c3d4e5f6a7b'
const user = {
    username: 'jane_doe',
    email: 'jane@example.com',
    password: 'password123',
    firstName: 'Jane',
    lastName: 'Doe',
}
const transaction = { description: 'Lunch', amount: 12, type: 'expense', categoryId: id }

// The logged in user. requireAuth finds it with findOne, which is mocked too.
const admin = new userModel({ _id: id, role: new mongoose.Types.ObjectId() })
const authorization = () => `Bearer ${signAccessToken(id)}`

// requirePermission reads the role, so that is mocked too
// Each permission's name stands in for its id
const adminRole = {
    permissions: DEFAULT_ROLES.find((role) => role.name === 'admin')!.permissions,
}
const lookup = (result: () => Promise<unknown>) => ({ lean: result }) as never
const mockRole = () => {
    vi.spyOn(roleModel, 'findById').mockReturnValue(lookup(() => Promise.resolve(adminRole)))
    vi.spyOn(permissionModel, 'findOne').mockImplementation(((filter: { name: string }) =>
        lookup(() => Promise.resolve({ _id: filter.name }))) as never)
}
// A new account looks up the "user" role
const mockNewUserRole = () =>
    vi.spyOn(roleModel, 'findOne').mockReturnValue({
        orFail: () => Promise.resolve({ _id: new mongoose.Types.ObjectId() }),
    } as never)

type Endpoint = ['get' | 'post' | 'patch' | 'delete', string, object, object, string]

const endpoints: Endpoint[] = [
    ['get', '/api/categories', {}, categoryModel, 'paginate'],
    ['get', `/api/categories/${id}`, {}, categoryModel, 'findById'],
    ['post', '/api/categories', { name: 'Food' }, categoryModel, 'create'],
    ['patch', `/api/categories/${id}`, { name: 'Meals' }, categoryModel, 'findById'],
    ['delete', `/api/categories/${id}`, {}, categoryModel, 'findById'],
    ['get', '/api/transcations', {}, transcationModel, 'paginate'],
    ['get', `/api/transcations/${id}`, {}, transcationModel, 'findById'],
    ['post', '/api/transcations', transaction, categoryModel, 'exists'],
    ['patch', `/api/transcations/${id}`, { amount: 5 }, transcationModel, 'findById'],
    ['delete', `/api/transcations/${id}`, {}, transcationModel, 'findById'],
    ['get', '/api/users', {}, userModel, 'paginate'],
    ['get', `/api/users/${id}`, {}, userModel, 'findById'],
    ['post', '/api/users', user, userModel, 'create'],
    ['patch', `/api/users/${id}`, { firstName: 'Janet' }, userModel, 'findById'],
    ['delete', `/api/users/${id}`, {}, userModel, 'findById'],
]

describe('a failing database', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it.each(endpoints)('gives a generic 500 on %s %s', async (method, url, body, model, call) => {
        const failure = new Error('secret database detail')
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.spyOn(userModel, 'findOne').mockResolvedValue(admin)
        mockRole()
        mockNewUserRole()
        vi.spyOn(model as Record<string, () => unknown>, call).mockRejectedValue(failure)

        const res = await request(app)
            [method](url)
            .set('Authorization', authorization())
            .send(body)
            .expect(500)

        expect(res.body).toEqual({ success: false, error: 'Something went wrong' })
        expect(log).toHaveBeenCalledWith(failure)
    })

    it('gives a generic 500 when the role cannot be read', async () => {
        const failure = new Error('secret database detail')
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.spyOn(userModel, 'findOne').mockResolvedValue(admin)
        mockRole()
        vi.spyOn(roleModel, 'findById').mockReturnValue(lookup(() => Promise.reject(failure)))

        const res = await request(app)
            .get('/api/transcations')
            .set('Authorization', authorization())
            .expect(500)

        expect(res.body).toEqual({ success: false, error: 'Something went wrong' })
        expect(log).toHaveBeenCalledWith(failure)
    })

    it.each([
        ['post', '/api/auth/register', user, 'findOne'],
        ['post', '/api/auth/register', user, 'create'],
        ['post', '/api/auth/login', user, 'findOne'],
        ['get', '/api/auth/me', {}, 'findOne'],
    ] as const)('gives a generic 500 on %s %s', async (method, url, body, call) => {
        const failure = new Error('secret database detail')
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        mockNewUserRole()
        // Nobody is registered yet, so register gets as far as the call under test
        vi.spyOn(userModel, 'findOne').mockResolvedValue(null)
        vi.spyOn(userModel as unknown as Record<string, () => unknown>, call).mockImplementation(() => {
            throw failure
        })

        const res = await request(app)
            [method](url)
            .set('Authorization', authorization())
            .send(body)
            .expect(500)

        expect(res.body).toEqual({ success: false, error: 'Something went wrong' })
        expect(log).toHaveBeenCalledWith(failure)
    })

    it.each(['refresh', 'logout'])('gives a generic 500 when %s cannot find the account', async (route) => {
        const failure = new Error('secret database detail')
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.spyOn(userModel, 'findOne').mockRejectedValue(failure)

        const res = await request(app)
            .post(`/api/auth/${route}`)
            .set('Cookie', `refreshToken=${signRefreshToken(id, id, 'once')}`)
            .expect(500)

        expect(res.body).toEqual({ success: false, error: 'Something went wrong' })
        expect(log).toHaveBeenCalledWith(failure)
    })

    // The calls that save, exchange and end a session
    it.each([
        ['register', 'create'],
        ['login', 'create'],
        ['refresh', 'findOneAndUpdate'],
        ['logout', 'deleteOne'],
    ] as const)('gives a generic 500 when %s cannot %s a session', async (route, call) => {
        const failure = new Error('secret database detail')
        const log = vi.spyOn(console, 'error').mockImplementation(() => {})
        const account = new userModel({
            _id: id,
            email: user.email,
            passwordHash: await hashPassword(user.password),
        })
        mockNewUserRole()
        // register looks for a taken name first, the others look for the account
        const found = route === 'register' ? null : account
        vi.spyOn(userModel, 'findOne').mockReturnValue(
            Object.assign(Promise.resolve(found), { select: () => Promise.resolve(found) }) as never,
        )
        vi.spyOn(userModel, 'create').mockResolvedValue(account as never)
        vi.spyOn(sessionModel, call).mockRejectedValue(failure)

        const res = await request(app)
            .post(`/api/auth/${route}`)
            .set('Cookie', `refreshToken=${signRefreshToken(id, id, 'once')}`)
            .send(user)
            .expect(500)

        expect(res.body).toEqual({ success: false, error: 'Something went wrong' })
        expect(res.headers).not.toHaveProperty('set-cookie')
        expect(log).toHaveBeenCalledWith(failure)
    })
})
