import type { Request, Response } from 'express'
import mongoose from 'mongoose'
import { validationResult } from 'express-validator'
import jwt from 'jsonwebtoken'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { sessionModel } from '../../src/modules/auth/models/session.model.ts'
import { validateLogin } from '../../src/modules/auth/validations/auth.validation.ts'
import { hashPassword, verifyPassword } from '../../src/shared/utils/password.ts'
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from '../../src/shared/utils/cookies.ts'
import { jwtSecret, signAccessToken, signRefreshToken } from '../../src/shared/utils/token.ts'

afterEach(() => {
    vi.unstubAllEnvs()
})

describe('passwords', () => {
    it('accepts only the password that was hashed', async () => {
        const stored = await hashPassword('password123')

        expect(await verifyPassword('password123', stored)).toBe(true)
        expect(await verifyPassword('password124', stored)).toBe(false)
    })

    it.each(['', 'salt', 'salt:', 'salt:abcd'])('refuses the broken hash "%s"', async (stored) => {
        expect(await verifyPassword('password123', stored)).toBe(false)
    })
})

describe('tokens', () => {
    const verify = (token: string) => jwt.verify(token, jwtSecret()) as jwt.JwtPayload
    const lifetime = (payload: jwt.JwtPayload) => (payload.exp as number) - (payload.iat as number)

    it('gives an access token that expires after 15 minutes', () => {
        const payload = verify(signAccessToken('abc'))

        expect(payload).toMatchObject({ sub: 'abc', aud: 'access' })
        expect(lifetime(payload)).toBe(15 * 60)
    })

    it('gives a refresh token that names its session and lasts 7 days', () => {
        const payload = verify(signRefreshToken('abc', 'session', 'once'))

        expect(payload).toMatchObject({ sub: 'abc', aud: 'refresh', sid: 'session', jti: 'once' })
        expect(lifetime(payload)).toBe(7 * 24 * 60 * 60)
    })

    it('needs JWT_SECRET', () => {
        vi.stubEnv('JWT_SECRET', '')
        expect(() => signAccessToken('abc')).toThrow('JWT_SECRET is not set')
    })
})

describe('refresh cookie', () => {
    const response = () => ({ cookie: vi.fn(), clearCookie: vi.fn() })

    it.each([
        ['production', true, true, '/api/auth'],
        ['development', false, false, '/'],
        ['test', true, false, '/api/auth'],
        ['', true, false, '/api/auth'],
    ])('with NODE_ENV "%s" has httpOnly: %s, secure: %s, path: %s', (mode, httpOnly, secure, path) => {
        vi.stubEnv('NODE_ENV', mode)
        const res = response()
        setRefreshCookie(res as unknown as Response, 'value')
        clearRefreshCookie(res as unknown as Response)

        const options = { httpOnly, sameSite: 'strict', path, secure }
        expect(res.cookie).toHaveBeenCalledWith('refreshToken', 'value', { ...options, maxAge: 604_800_000 })
        expect(res.clearCookie).toHaveBeenCalledWith('refreshToken', options)
    })

    it.each([
        ['development', 2],
        ['production', 0],
    ])('in "%s" expires a cookie left on the auth path %i times', (mode, times) => {
        vi.stubEnv('NODE_ENV', mode)
        const res = response()
        setRefreshCookie(res as unknown as Response, 'value')
        clearRefreshCookie(res as unknown as Response)

        const onAuthPath = res.clearCookie.mock.calls.filter(
            ([, options]) => options.path === '/api/auth' && !options.httpOnly,
        )
        expect(onAuthPath).toHaveLength(times)
    })

    it.each([
        [{ cookies: { refreshToken: 'value' } }, 'value'],
        [{ cookies: {} }, null],
        [{}, null],
    ])('is read from %j', (req, expected) => {
        expect(readRefreshCookie(req as unknown as Request)).toBe(expected)
    })
})

describe('session model', () => {
    const session = { userId: new mongoose.Types.ObjectId(), tokenId: 'once', expiresAt: new Date() }

    it('accepts a complete session', async () => {
        await expect(new sessionModel(session).validate()).resolves.toBeUndefined()
    })

    it.each(['userId', 'tokenId', 'expiresAt'] as const)('requires %s', async (field) => {
        const incomplete = new sessionModel({ ...session, [field]: undefined })
        await expect(incomplete.validate()).rejects.toThrow(field)
    })

    it('is deleted by the database once expired', () => {
        expect(sessionModel.schema.indexes()).toContainEqual([
            { expiresAt: 1 },
            expect.objectContaining({ expireAfterSeconds: 0 }),
        ])
    })
})

describe('login validation', () => {
    const failing = async (body: object) => {
        const req = { body }
        await Promise.all(validateLogin.map((chain) => chain.run(req)))
        return validationResult(req)
            .array()
            .map((error) => error.msg)
    }

    it('accepts an email and password', async () => {
        expect(await failing({ email: 'a@example.com', password: ' x ' })).toEqual([])
    })

    it.each(['', 'jane', 'jane@', '@example.com', 'jane@example', 'a b@example.com'])(
        'rejects the email "%s"',
        async (email) => {
            expect(await failing({ email, password: 'x' })).toEqual(['Invalid email address'])
        },
    )

    it('rejects missing or oversized values', async () => {
        expect((await failing({})).toSorted()).toEqual(['Must provide email', 'Must provide password'])
        expect(await failing({ email: 'a@example.com', password: 'x'.repeat(129) })).toHaveLength(1)
    })
})
