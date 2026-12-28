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
let categoryId: string

beforeEach(async () => {
    const res = await request.post('/api/categories').send({ name: 'Food' }).expect(201)
    categoryId = res.body.data._id
})

const input = (changes?: object) => ({
    description: 'Lunch',
    amount: 12,
    type: 'expense',
    categoryId,
    ...changes,
})
const createTransaction = async (changes?: object) =>
    (await request.post('/api/transcations').send(input(changes)).expect(201)).body.data

describe('transactions API', () => {
    it('creates a transaction and ignores fields a client may not set', async () => {
        const created = await createTransaction({ createdAt: '2000-01-01', _id: missingId })
        expect(created).toMatchObject({ description: 'Lunch', amount: 12, type: 'expense', categoryId })
        expect(created._id).not.toBe(missingId)
        expect(created.createdAt).not.toContain('2000-01-01')
    })

    it.each([
        [{ description: '  ' }, 'Must provide description'],
        [{ amount: -1 }, 'Amount must be an integer'],
        [{ amount: 1.5 }, 'Amount must be an integer'],
        [{ amount: 10000001 }, 'Amount must be an integer'],
        [{ type: 'inc' }, "Type must be either 'income' or 'expense'"],
        [{ categoryId: 'abc' }, 'categoryId must be a valid MongoDB ID'],
        [{ categoryId: missingId }, 'Category does not exist'],
    ])('rejects %j', async (changes, message) => {
        const res = await request.post('/api/transcations').send(input(changes)).expect(400)
        expect(res.body.error).toContain(message)
    })

    it('filters by type and category, and sorts by amount', async () => {
        await createTransaction({ amount: 30 })
        await createTransaction({ amount: 5 })
        await createTransaction({ amount: 100, type: 'income' })

        const res = await request
            .get(`/api/transcations?type=expense&categoryId=${categoryId}&sort=amount`)
            .expect(200)
        expect(res.body.data.map((t: { amount: number }) => t.amount)).toEqual([5, 30])
        expect(res.body.pagination.totalDocs).toBe(2)
    })

    it.each([
        ['type=other', 'Invalid type'],
        ['type=income&type=expense', 'Invalid type'],
        ['categoryId=abc', 'Invalid categoryId'],
        // isMongoId lets the "0x" prefix through, so the database cast has to catch it
        [`categoryId=0x${'a'.repeat(22)}`, 'Invalid categoryId'],
        ['page=0', 'Invalid page'],
        ['limit=101', 'Invalid limit'],
        ['sort=password', 'Invalid sort'],
        ['type=other&page=0', 'Invalid type, Invalid page'],
    ])('rejects the query %s', async (query, error) => {
        const res = await request.get(`/api/transcations?${query}`).expect(400)
        expect(res.body).toEqual({ success: false, error })
    })

    it.each(['get', 'patch', 'delete'] as const)('checks the id on %s', async (method) => {
        const send = (id: string) => request[method](`/api/transcations/${id}`).send({ amount: 1 })

        for (const id of ['abc', `0x${'a'.repeat(22)}`]) {
            const bad = await send(id).expect(400)
            expect(bad.body).toEqual({ success: false, error: 'Invalid id' })
        }
        const missing = await send(missingId).expect(404)
        expect(missing.body.error).toBe('Transaction not found')
    })

    it('gets, updates and deletes one transaction', async () => {
        const url = `/api/transcations/${(await createTransaction())._id}`
        await request.get(url).expect(200)

        const updated = await request.patch(url).send({ amount: 20 }).expect(200)
        expect(updated.body.data).toMatchObject({ amount: 20, description: 'Lunch' })

        await request.delete(url).expect(200)
        await request.get(url).expect(404)
    })

    it('does not move a transaction to a missing category', async () => {
        const url = `/api/transcations/${(await createTransaction())._id}`
        await request.patch(url).send({ categoryId: missingId }).expect(400)
        const res = await request.get(url).expect(200)
        expect(res.body.data.categoryId).toBe(categoryId)
    })
})
