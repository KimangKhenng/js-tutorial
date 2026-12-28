import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import app from '../../src/app.ts'
import { createAccount } from '../helpers/auth.ts'
import { useTestDatabase } from '../helpers/database.ts'

useTestDatabase()

const request = supertest.agent(app)
beforeEach(async () => {
    request.set('Authorization', (await createAccount('admin_account', 'admin')).auth)
})

const missingId = '665f1c2e8a1b2c3d4e5f6a7b'
const createCategory = async (name = 'Food') =>
    (await request.post('/api/categories').send({ name }).expect(201)).body.data

describe('categories API', () => {
    let category: { _id: string }

    beforeEach(async () => {
        category = await createCategory()
    })

    it('creates a category with a trimmed name', async () => {
        expect(await createCategory('  Rent  ')).toMatchObject({ name: 'Rent' })
    })

    it.each([{}, { name: '   ' }, { name: 5 }])('rejects %j', async (body) => {
        const res = await request.post('/api/categories').send(body).expect(400)
        expect(res.body).toEqual({ success: false, error: 'Must provide name' })
    })

    it('lists categories one page at a time', async () => {
        await createCategory('Rent')
        const res = await request.get('/api/categories?limit=1&sort=name').expect(200)
        expect(res.body.data.map((c: { name: string }) => c.name)).toEqual(['Food'])
        expect(res.body.pagination).toMatchObject({ page: 1, limit: 1, totalDocs: 2, hasNextPage: true })
    })

    it('rejects a sort field that is not allowed', async () => {
        await request.get('/api/categories?sort=secret').expect(400)
    })

    it('gets, renames and deletes one category', async () => {
        const url = `/api/categories/${category._id}`
        await request.get(url).expect(200)

        const renamed = await request.patch(url).send({ name: 'Meals' }).expect(200)
        expect(renamed.body.data.name).toBe('Meals')

        await request.delete(url).expect(200)
        await request.get(url).expect(404)
    })

    it('answers 404 for a missing id and 400 for a malformed one', async () => {
        const res = await request.get(`/api/categories/${missingId}`).expect(404)
        expect(res.body.error).toBe('Category not found')
        const bad = await request.get('/api/categories/abc').expect(400)
        expect(bad.body.error).toBe('Invalid id')
    })

    it.each(['page=0', 'limit=101', 'page=1&page=2', 'sort=name&sort=createdAt'])(
        'rejects the query %s',
        async (query) => {
            await request.get(`/api/categories?${query}`).expect(400)
        },
    )

    it.each(['get', 'patch', 'delete'] as const)('checks the id on %s', async (method) => {
        const send = (id: string) => request[method](`/api/categories/${id}`).send({ name: 'Meals' })

        const bad = await send('abc').expect(400)
        expect(bad.body).toEqual({ success: false, error: 'Invalid id' })
        const missing = await send(missingId).expect(404)
        expect(missing.body.error).toBe('Category not found')
    })

    it('keeps a category that a transaction uses', async () => {
        await request
            .post('/api/transcations')
            .send({ description: 'Lunch', amount: 12, type: 'expense', categoryId: category._id })
            .expect(201)

        const res = await request.delete(`/api/categories/${category._id}`).expect(400)
        expect(res.body.error).toBe('Category is used by transactions')
    })
})
