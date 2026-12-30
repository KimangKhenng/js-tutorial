// MongoDB operator injection. A test passes when the attack fails.
import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'

import app from '../../src/app.ts'
import { categoryModel } from '../../src/modules/categories/models/category.model.ts'
import { userModel } from '../../src/modules/users/models/user.model.ts'
import { sanitize } from '../../src/shared/middlewares/sanitize.ts'
import { createAccount } from '../helpers/auth.ts'
import { useTestDatabase } from '../helpers/database.ts'
import { call } from '../helpers/world.ts'

useTestDatabase()

describe('operators in a request', () => {
    // A route that answers with what the handlers after the sanitizer would read
    const echo = express()
    echo.use(express.json())
    echo.use(sanitize)
    echo.post('/', (req, res) => {
        res.json({ body: req.body, query: req.query })
    })

    it('are removed from the body and the query before anything reads them', async () => {
        const res = await request(echo)
            .post('/?$where=1&page=2')
            .send({ email: { $ne: null }, $set: { role: 'admin' }, name: '$5.00' })
            .expect(200)

        expect(res.body).toEqual({ body: { email: {}, name: '$5.00' }, query: { page: '2' } })
    })

    // mongo-sanitize calls itself for each level, and how deep that can go depends on the machine
    const nested = (depth: number) =>
        request(app)
            .post('/api/auth/logout')
            .set('Content-Type', 'application/json')
            .send(`${'['.repeat(depth)}${']'.repeat(depth)}`)

    it('accepts a body nested 32 deep', async () => {
        expect((await nested(32)).status).toBe(200)
    })

    it.each([33, 5000])('refuses a body nested %i deep', async (depth) => {
        const res = await nested(depth).expect(400)

        expect(res.body).toEqual({ success: false, error: 'Request is nested too deeply' })
    })

    it('cannot log in as someone', async () => {
        await createAccount('jane')
        const res = await request(app)
            .post('/api/auth/login')
            .send({ email: { $ne: null }, password: { $ne: null } })
            .expect(400)

        expect(res.body.success).toBe(false)
        expect(res.body).not.toHaveProperty('data')
    })

    it('are dropped from an otherwise good request', async () => {
        const admin = await createAccount('boss', 'admin')
        const name = '$5.00 {"$ne":null}'

        const res = await call(admin, 'post', '/api/categories', { name, $where: 'sleep(1000)' }).expect(201)

        expect(res.body.data.name).toBe(name)
        expect(await categoryModel.countDocuments()).toBe(1)
    })
})

// The second guard, for a query that a future route builds from input nothing has checked
describe('operators that reach a query', () => {
    it('are compared as plain values, so they match nobody', async () => {
        await createAccount('jane')
        const attack = { $ne: null } as unknown as string

        await expect(userModel.findOne({ email: attack })).rejects.toThrow(/Cast to string failed/)
        await expect(userModel.deleteMany({ email: attack })).rejects.toThrow(/Cast to string failed/)
        expect(await userModel.countDocuments()).toBe(1)
    })
})
