// Every endpoint that uses the database passes a failure on to the error handler
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'

import app from '../../src/app.ts'
import { categoryModel } from '../../src/modules/categories/models/category.model.ts'
import { transcationModel } from '../../src/modules/transcations/models/transcation.model.ts'
import { userModel } from '../../src/modules/users/models/user.model.ts'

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
        vi.spyOn(model as Record<string, () => unknown>, call).mockRejectedValue(failure)

        const res = await request(app)[method](url).send(body).expect(500)

        expect(res.body).toEqual({ success: false, error: 'Something went wrong' })
        expect(log).toHaveBeenCalledWith(failure)
    })
})
