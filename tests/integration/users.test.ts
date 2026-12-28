import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import app from '../../src/app.ts'
import { userModel } from '../../src/modules/users/models/user.model.ts'
import { createAccount } from '../helpers/auth.ts'
import { useTestDatabase } from '../helpers/database.ts'

useTestDatabase()

const request = supertest.agent(app)
beforeEach(async () => {
    request.set('Authorization', (await createAccount('admin_account', 'admin')).auth)
})

const input = (changes?: object) => ({
    username: 'jane_doe',
    email: 'jane@example.com',
    password: 'password123',
    firstName: 'Jane',
    lastName: 'Doe',
    ...changes,
})
const createUser = async (changes?: object) =>
    (await request.post('/api/users').send(input(changes)).expect(201)).body.data
const storedHash = async (id: string) =>
    (await userModel.findById(id).select('+passwordHash').orFail()).passwordHash

describe('users API', () => {
    it('never returns the password or its hash', async () => {
        const created = await createUser()
        const one = await request.get(`/api/users/${created._id}`).expect(200)
        const list = await request.get('/api/users').expect(200)

        for (const user of [created, one.body.data, list.body.data[0]]) {
            expect(user).not.toHaveProperty('password')
            expect(user).not.toHaveProperty('passwordHash')
        }
        expect(await storedHash(created._id)).not.toContain('password123')
    })

    it('does not let a client choose its role', async () => {
        const created = await createUser({ role: 'admin' })
        expect(created.role).toBe('user')

        const res = await request.patch(`/api/users/${created._id}`).send({ role: 'admin' }).expect(200)
        expect(res.body.data.role).toBe('user')
    })

    it.each([
        [{ password: 'short' }, 'Password must be 8 to 128 characters'],
        [{ email: 'not-an-email' }, 'Invalid email address'],
        [{ username: 'a b' }, 'Username can only contain'],
        [{ phoneNumber: 'abc' }, 'Invalid phone number'],
        [{ dateOfBirth: '2999-01-01' }, 'Date of birth must be in the past'],
        [{ isActive: 'yes' }, 'isActive must be true or false'],
    ])('rejects %j', async (changes, message) => {
        const res = await request.post('/api/users').send(input(changes)).expect(400)
        expect(res.body.error).toContain(message)
    })

    it('refuses a username that is taken', async () => {
        await createUser()
        const res = await request
            .post('/api/users')
            .send(input({ username: 'JANE_DOE', email: 'other@example.com' }))
            .expect(409)
        expect(res.body.error).toBe('username already exists')
    })

    it('refuses to change an email to one that is taken', async () => {
        await createUser()
        const { _id } = await createUser({ username: 'john', email: 'john@example.com' })

        const res = await request.patch(`/api/users/${_id}`).send({ email: 'jane@example.com' }).expect(409)
        expect(res.body).toEqual({ success: false, error: 'email already exists' })
    })

    it('filters by isActive and role', async () => {
        await createUser()
        await createUser({ username: 'john', email: 'john@example.com', isActive: false })

        const res = await request.get('/api/users?isActive=false&role=user').expect(200)
        expect(res.body.data.map((u: { username: string }) => u.username)).toEqual(['john'])
        await request.get('/api/users?role=not%20a%20role').expect(400)
        await request.get('/api/users?isActive=1').expect(400)
    })

    it.each(['role=user&role=admin', 'isActive=true&isActive=false', 'page=0', 'sort=email'])(
        'rejects the query %s',
        async (query) => {
            await request.get(`/api/users?${query}`).expect(400)
        },
    )

    it.each(['get', 'patch', 'delete'] as const)('checks the id on %s', async (method) => {
        const send = (id: string) => request[method](`/api/users/${id}`).send({ firstName: 'Janet' })

        const bad = await send('abc').expect(400)
        expect(bad.body).toEqual({ success: false, error: 'Invalid id' })
        const missing = await send('665f1c2e8a1b2c3d4e5f6a7b').expect(404)
        expect(missing.body.error).toBe('User not found')
    })

    it('changes the hash only when a new password is sent', async () => {
        const { _id } = await createUser()
        const before = await storedHash(_id)

        await request.patch(`/api/users/${_id}`).send({ firstName: 'Janet' }).expect(200)
        expect(await storedHash(_id)).toBe(before)

        await request.patch(`/api/users/${_id}`).send({ password: 'newpassword1' }).expect(200)
        expect(await storedHash(_id)).not.toBe(before)
    })

    it('deletes a user', async () => {
        const { _id } = await createUser()
        await request.delete(`/api/users/${_id}`).expect(200)
        await request.get(`/api/users/${_id}`).expect(404)
    })
})
