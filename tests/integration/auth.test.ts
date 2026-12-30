import jwt from 'jsonwebtoken'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'

import app from '../../src/app.ts'
import { openapiSpec } from '../../src/docs/swagger.ts'
import { sessionModel } from '../../src/modules/auth/models/session.model.ts'
import { userModel } from '../../src/modules/users/models/user.model.ts'
import { signAccessToken, signRefreshToken } from '../../src/shared/utils/token.ts'
import { createAccount } from '../helpers/auth.ts'
import { useTestDatabase } from '../helpers/database.ts'

useTestDatabase()

afterEach(() => {
    vi.restoreAllMocks()
})

const id = '665f1c2e8a1b2c3d4e5f6a7b'
const input = (changes?: object) => ({
    username: 'jane_doe',
    email: 'jane@example.com',
    password: 'password123',
    firstName: 'Jane',
    lastName: 'Doe',
    ...changes,
})
const register = async (changes?: object) =>
    (await request(app).post('/api/auth/register').send(input(changes)).expect(201)).body.data
const login = (body: object) => request(app).post('/api/auth/login').send(body)
const me = (authorization: string) => request(app).get('/api/auth/me').set('Authorization', authorization)

describe('register', () => {
    it('creates an account and returns a token that works', async () => {
        const { token, user } = await register()

        expect(user).toMatchObject({ username: 'jane_doe', role: 'user' })
        expect(user).not.toHaveProperty('passwordHash')
        expect((await me(`Bearer ${token}`).expect(200)).body.data._id).toBe(user._id)
    })

    it('does not let a client choose its role or id', async () => {
        const { user } = await register({ role: 'admin', _id: id })

        expect(user.role).toBe('user')
        expect(user._id).not.toBe(id)
    })

    it.each([
        [{ password: 'short' }, 'Password must be 8 to 128 characters'],
        [{ email: 'not-an-email' }, 'Invalid email address'],
        [{ username: undefined }, 'Must provide username'],
    ])('rejects %j', async (changes, message) => {
        const res = await request(app).post('/api/auth/register').send(input(changes)).expect(400)
        expect(res.body.error).toContain(message)
    })

    it.each([
        [{ username: 'other' }, 'email already exists'],
        [{ username: 'other', email: 'JANE@Example.com' }, 'email already exists'],
        [{ email: 'other@example.com' }, 'username already exists'],
        [{ email: 'other@example.com', username: ' JANE_DOE ' }, 'username already exists'],
    ])('refuses a second account with %j', async (changes, error) => {
        await register()
        const res = await request(app).post('/api/auth/register').send(input(changes)).expect(409)

        expect(res.body).toEqual({ success: false, error })
        expect(await userModel.countDocuments()).toBe(1)
    })

    it('still refuses a duplicate that appears after the check', async () => {
        await register()
        // As if another sign-up was saved between the check and the insert
        vi.spyOn(userModel, 'findOne').mockResolvedValueOnce(null)

        const res = await request(app).post('/api/auth/register').send(input()).expect(409)

        expect(res.body.error).toMatch(/^(email|username) already exists$/)
        expect(await userModel.countDocuments()).toBe(1)
    })
})

describe('login', () => {
    it('returns a token for the right password, whatever the case of the email', async () => {
        await register()
        const res = await login({ email: ' JANE@example.com ', password: 'password123' }).expect(200)

        expect(res.body.data.user).not.toHaveProperty('passwordHash')
        await me(`Bearer ${res.body.data.token}`).expect(200)
    })

    it('gives the same answer for a wrong password, unknown email or deactivated account', async () => {
        const { user } = await register()
        const refused = { success: false, error: 'Invalid email or password' }
        const right = { email: 'jane@example.com', password: 'password123' }

        expect((await login({ ...right, password: 'password124' }).expect(401)).body).toEqual(refused)
        expect((await login({ ...right, email: 'no@example.com' }).expect(401)).body).toEqual(refused)
        await userModel.updateOne({ _id: user._id }, { isActive: false })
        expect((await login(right).expect(401)).body).toEqual(refused)
    })

    it('refuses more attempts after five failures, even with the right password', async () => {
        await register()
        const right = { email: 'jane@example.com', password: 'password123' }
        for (let i = 0; i < 5; i++) await login({ ...right, password: 'password124' }).expect(401)

        const res = await login(right).expect(429)
        expect(res.body).toEqual({ error: 'Too many attempts.' })
    })

    it('rejects a badly formed email', async () => {
        const res = await login({ email: 'not-an-email', password: 'password123' }).expect(400)
        expect(res.body.error).toBe('Invalid email address')
    })

    it.each([{}, { email: 'jane@example.com' }, { email: { $ne: null }, password: 'password123' }])(
        'rejects %j',
        async (body) => {
            expect((await login(body)).status).toBe(400)
        },
    )
})

describe('token', () => {
    it.each([
        ['nothing', ''],
        ['a made up token', 'Bearer abc'],
        ['another secret', `Bearer ${jwt.sign({}, 'another-secret', { subject: id })}`],
        ['an unsigned token', `Bearer ${jwt.sign({}, null, { algorithm: 'none', subject: id })}`],
    ])('refuses %s', async (_name, authorization) => {
        const res = await me(authorization).expect(401)
        expect(res.body).toEqual({ success: false, error: 'Authentication required' })
    })

    it('refuses an expired token', async () => {
        const { user } = await createAccount('jane')
        const expired = jwt.sign({ exp: 1 }, process.env.JWT_SECRET as string, { subject: user.id })
        expect((await me(`Bearer ${expired}`)).status).toBe(401)
    })

    it('refuses the token of a deactivated or deleted user', async () => {
        const { user, auth } = await createAccount('jane')
        const status = async (authorization: string) => (await me(authorization)).status
        expect(await status(auth)).toBe(200)

        await userModel.updateOne({ _id: user._id }, { isActive: false })
        expect(await status(auth)).toBe(401)
        await user.deleteOne()
        expect(await status(auth)).toBe(401)
        expect(await status(`Bearer ${signAccessToken(id)}`)).toBe(401)
    })
})

// "name=value", as a browser would send the cookie back
const setCookie = (res: request.Response) => String(res.headers['set-cookie'])
const cookieOf = (res: request.Response) => setCookie(res).split(';')[0]
const refresh = (cookie: string) => request(app).post('/api/auth/refresh').set('Cookie', cookie)
const logout = (cookie: string) => request(app).post('/api/auth/logout').set('Cookie', cookie)
// A registered user and the cookie of that first login
const signUp = async () => {
    const res = await request(app).post('/api/auth/register').send(input()).expect(201)
    return { id: res.body.data.user._id as string, cookie: cookieOf(res) }
}
const logIn = async (password = 'password123') =>
    cookieOf(await login({ email: 'jane@example.com', password }).expect(200))

describe('refresh token cookie', () => {
    it.each([
        ['register', 201],
        ['login', 200],
    ])('is set by %s, out of reach of page scripts', async (route, status) => {
        if (route === 'login') await register()
        const res = await request(app).post(`/api/auth/${route}`).send(input()).expect(status)

        expect(setCookie(res)).toMatch(/^refreshToken=[^;]+;/)
        for (const attribute of ['HttpOnly', 'SameSite=Strict', 'Path=/api/auth', 'Max-Age=604800']) {
            expect(setCookie(res)).toContain(attribute)
        }
        // Only the access token is in the body
        expect(Object.keys(res.body.data).toSorted()).toEqual(['token', 'user'])
        expect(JSON.stringify(res.body)).not.toContain(cookieOf(res).split('=')[1])
    })

    it('is not set when the login fails', async () => {
        const res = await login({ email: 'jane@example.com', password: 'password123' }).expect(401)
        expect(res.headers).not.toHaveProperty('set-cookie')
    })
})

describe('refresh', () => {
    it('gives a new access token and a new cookie', async () => {
        const { id: userId, cookie } = await signUp()
        const res = await refresh(cookie).expect(200)

        expect(res.body.data.user._id).toBe(userId)
        expect(res.body.data.user).not.toHaveProperty('passwordHash')
        expect(cookieOf(res)).not.toBe(cookie)
        expect((await me(`Bearer ${res.body.data.token}`)).status).toBe(200)
        expect((await refresh(cookieOf(res))).status).toBe(200)
        expect(await sessionModel.countDocuments()).toBe(1)
    })

    it('ends the session when a used token comes back, and leaves other logins alone', async () => {
        const { cookie } = await signUp()
        const otherDevice = await logIn()
        const newer = cookieOf(await refresh(cookie).expect(200))

        const res = await refresh(cookie).expect(401)
        expect(res.body).toEqual({ success: false, error: 'Authentication required' })
        expect(setCookie(res)).toContain('Expires=Thu, 01 Jan 1970')
        expect((await refresh(newer)).status).toBe(401)
        expect((await refresh(otherDevice)).status).toBe(200)
    })

    it('lets only one of two requests use the same token', async () => {
        const { cookie } = await signUp()
        const answers = await Promise.all([refresh(cookie), refresh(cookie)])

        expect(answers.map((res) => res.status).toSorted()).toEqual([200, 401])
    })

    it.each([
        ['no cookie', () => ''],
        ['a made up token', () => 'refreshToken=abc'],
        ['an access token', () => `refreshToken=${signAccessToken(id)}`],
        [
            'another secret',
            () =>
                `refreshToken=${jwt.sign({ sid: id }, 'another-secret', { subject: id, audience: 'refresh' })}`,
        ],
        [
            'an expired token',
            () =>
                `refreshToken=${jwt.sign({ sid: id, exp: 1 }, process.env.JWT_SECRET as string, { subject: id, audience: 'refresh' })}`,
        ],
    ])('refuses %s', async (_name, cookie) => {
        expect((await refresh(cookie())).status).toBe(401)
    })

    it('does not take a refresh token in place of an access token', async () => {
        const { cookie } = await signUp()
        expect((await me(`Bearer ${cookie.split('=')[1]}`)).status).toBe(401)
    })

    it('refuses a token whose session belongs to someone else', async () => {
        await signUp()
        const session = await sessionModel.findOne().orFail()
        const { user } = await createAccount('john')

        expect(
            (await refresh(`refreshToken=${signRefreshToken(user.id, session.id, session.tokenId)}`)).status,
        ).toBe(401)
    })

    it('refuses a deactivated or deleted user', async () => {
        const { id: userId, cookie } = await signUp()

        await userModel.updateOne({ _id: userId }, { isActive: false })
        expect((await refresh(cookie)).status).toBe(401)
        await userModel.deleteOne({ _id: userId })
        expect((await refresh(cookie)).status).toBe(401)
    })
})

describe('logout', () => {
    it('ends this session only and clears the cookie', async () => {
        const { cookie } = await signUp()
        const otherDevice = await logIn()

        const res = await logout(cookie).expect(200)
        expect(res.body).toEqual({ success: true, message: 'Logged out' })
        expect(setCookie(res)).toContain('Expires=Thu, 01 Jan 1970')
        expect(setCookie(res)).toContain('Path=/api/auth')
        expect((await refresh(cookie)).status).toBe(401)
        expect((await refresh(otherDevice)).status).toBe(200)
    })

    it.each(['', 'refreshToken=abc'])('succeeds with the cookie "%s"', async (cookie) => {
        expect((await logout(cookie)).status).toBe(200)
    })
})

describe('changes that end every session', () => {
    const patch = async (userId: string, body: object) => {
        const admin = await createAccount('boss', 'admin')
        await request(app)
            .patch(`/api/users/${userId}`)
            .set('Authorization', admin.auth)
            .send(body)
            .expect(200)
    }

    it.each([{ password: 'newpassword1' }, { isActive: false }])('updating %j', async (change) => {
        const { id: userId, cookie } = await signUp()
        const otherDevice = await logIn()
        await patch(userId, change)

        expect(await sessionModel.countDocuments({ userId })).toBe(0)
        // Still refused after the account is active again
        await userModel.updateOne({ _id: userId }, { isActive: true })
        expect((await refresh(cookie)).status).toBe(401)
        expect((await refresh(otherDevice)).status).toBe(401)
    })

    it('but not another update', async () => {
        const { id: userId, cookie } = await signUp()
        await patch(userId, { firstName: 'Janet', isActive: true })

        expect((await refresh(cookie)).status).toBe(200)
    })

    it('deleting the account', async () => {
        const { id: userId } = await signUp()
        const admin = await createAccount('boss', 'admin')
        await request(app).delete(`/api/users/${userId}`).set('Authorization', admin.auth).expect(200)

        expect(await sessionModel.countDocuments({ userId })).toBe(0)
    })
})

// A new route is protected unless its YAML says "security: []"
const protectedOperations = Object.entries(openapiSpec.paths).flatMap(([path, operations]) =>
    Object.entries(operations)
        .filter(([method]) => ['get', 'post', 'put', 'patch', 'delete'].includes(method))
        .filter(([, operation]) => (operation as { security?: unknown[] }).security?.length !== 0)
        .map(([method]) => [method as 'get' | 'post' | 'put' | 'patch' | 'delete', path] as const),
)

describe('protected routes', () => {
    it.each(protectedOperations)('need a token on %s %s', async (method, path) => {
        const res = await request(app)[method](path.replace('{id}', id))
        expect(res.status).toBe(401)
    })
})

describe('who may manage users', () => {
    it('lets only an admin list and create users', async () => {
        const { auth } = await createAccount('jane')
        const admin = await createAccount('boss', 'admin')

        await request(app).get('/api/users').set('Authorization', auth).expect(403)
        const res = await request(app).post('/api/users').set('Authorization', auth).send(input()).expect(403)
        expect(res.body).toEqual({ success: false, error: 'Not allowed' })

        await request(app).get('/api/users').set('Authorization', admin.auth).expect(200)
    })

    it.each(['get', 'patch', 'delete'] as const)('refuses %s on another account', async (method) => {
        const { auth } = await createAccount('jane')
        const other = await createAccount('john')

        await request(app)
            [method](`/api/users/${other.user.id}`)
            .set('Authorization', auth)
            .send({ password: 'taken-over-1' })
            .expect(403)
        expect(await userModel.exists({ _id: other.user._id, passwordHash: 'salt:hash' })).toBeTruthy()
    })

    it('lets a user manage their own account, but not their role', async () => {
        const { user, auth } = await createAccount('jane')
        const url = `/api/users/${user.id.toUpperCase()}`

        await request(app).get(url).set('Authorization', auth).expect(200)
        const res = await request(app)
            .patch(url)
            .set('Authorization', auth)
            .send({ firstName: 'Janet', role: 'admin' })
            .expect(200)
        expect(res.body.data).toMatchObject({ firstName: 'Janet', role: 'user' })
        await request(app).delete(url).set('Authorization', auth).expect(200)
    })
})
