import { describe, it, expect, vi } from 'vitest'
import { validationResult, type FieldValidationError } from 'express-validator'
import mongoose, { type Document } from 'mongoose'

import type { validate } from '../../src/shared/middlewares/validate.ts'
import {
    validateCreateCategory,
    validateListCategories,
    validateUpdateCategory,
} from '../../src/modules/categories/validations/category.validation.ts'
import {
    validateCreateTranscation,
    validateListTranscations,
    validateUpdateTranscation,
} from '../../src/modules/transcations/validations/transcation.validation.ts'
import {
    validateCreateUser,
    validateListUsers,
    validateUpdateUser,
} from '../../src/modules/users/validations/user.validation.ts'
import { categoryModel } from '../../src/modules/categories/models/category.model.ts'
import { transcationModel } from '../../src/modules/transcations/models/transcation.model.ts'
import { userModel } from '../../src/modules/users/models/user.model.ts'
import { CATEGORIES, fakeCategories, fakeTransaction, fakeUser } from '../../src/fixtures/generate.ts'

const categoryId = new mongoose.Types.ObjectId()
const validBodies: Record<string, Record<string, unknown>> = {
    category: { name: 'Food' },
    transcation: { description: 'Lunch', amount: 12, type: 'expense', categoryId: String(categoryId) },
    user: {
        username: 'ada_lovelace',
        email: 'ada@example.com',
        password: 'password123',
        firstName: 'Ada',
        lastName: 'Lovelace',
    },
}

// The validation errors of a document by field, or undefined when it is valid
const errorsOf = (doc: Document) =>
    doc.validate().then(
        () => undefined,
        (error: mongoose.Error.ValidationError) => error.errors,
    )

const run = async (chains: ReturnType<typeof validate>, body: object) => {
    const req = { body }
    await Promise.all(chains.map((chain) => chain.run(req)))
    return (
        validationResult(req)
            .array()
            // Only body fields are checked, so every error belongs to one field
            .map((error) => ({ path: (error as FieldValidationError).path, msg: error.msg }))
    )
}

describe.each([
    ['category', validateCreateCategory, validateUpdateCategory, ['name']],
    [
        'transcation',
        validateCreateTranscation,
        validateUpdateTranscation,
        ['description', 'amount', 'type', 'categoryId'],
    ],
    [
        'user',
        validateCreateUser,
        validateUpdateUser,
        ['username', 'email', 'password', 'firstName', 'lastName'],
    ],
])('%s request validation', (name, create, update, required) => {
    it('accepts a complete create body', async () => {
        expect(await run(create, { ...validBodies[name] })).toEqual([])
    })

    it.each(required)('requires %s on create', async (field) => {
        const body = { ...validBodies[name] }
        delete body[field]
        expect((await run(create, body)).map(({ path }) => path)).toContain(field)
    })

    it('allows an empty update and checks only supplied fields', async () => {
        expect(await run(update, {})).toEqual([])
        for (const field of required) {
            expect(await run(update, { [field]: validBodies[name][field] })).toEqual([])
        }
    })

    it('rejects invalid supplied update fields', async () => {
        for (const field of required) {
            const invalid = field === 'amount' ? '1.5' : field === 'type' ? 'other' : ' '
            expect((await run(update, { [field]: invalid })).map(({ path }) => path)).toContain(field)
        }
    })
})

describe.each([
    ['category', validateListCategories, { sort: '-name' }, { sort: 'amount' }],
    [
        'transcation',
        validateListTranscations,
        { type: 'income', categoryId: String(categoryId), sort: 'amount' },
        { type: 'other', categoryId: 'abc', sort: 'username' },
    ],
    [
        'user',
        validateListUsers,
        { role: 'admin', isActive: 'false', sort: 'username' },
        { role: 'not a role', isActive: '1', sort: 'email' },
    ],
])('%s list query validation', (name, list, valid, invalid) => {
    const failing = async (query: object) => {
        const req = { query }
        await Promise.all(list.map((chain) => chain.run(req)))
        return validationResult(req)
            .array()
            .map((error) => (error as FieldValidationError).path)
    }

    it('accepts its own filters and sort fields', async () => {
        expect(await failing(valid)).toEqual([])
    })

    it('rejects each bad parameter', async () => {
        expect(await failing(invalid)).toEqual(Object.keys(invalid))
    })
})

describe('model validation without a database', () => {
    it('validates categories and requires a name', async () => {
        expect(await errorsOf(new categoryModel({ name: ' Food ' }))).toBeUndefined()
        expect(await errorsOf(new categoryModel({}))).toHaveProperty('name')
        expect(new categoryModel({ name: ' Food ' }).name).toBe('Food')
    })

    it('validates transcations and rejects missing fields, bad types, and bad IDs', async () => {
        const data: Record<string, unknown> = {
            description: 'Lunch',
            amount: 12,
            type: 'expense',
            categoryId,
            userId: new mongoose.Types.ObjectId(),
        }
        expect(await errorsOf(new transcationModel(data))).toBeUndefined()
        for (const field of Object.keys(data)) {
            const missing = { ...data }
            delete missing[field]
            expect(await errorsOf(new transcationModel(missing))).toHaveProperty(field)
        }
        expect(await errorsOf(new transcationModel({ ...data, type: 'refund' }))).toHaveProperty('type')
        expect(await errorsOf(new transcationModel({ ...data, categoryId: 'bad-id' }))).toHaveProperty(
            'categoryId',
        )
    })

    it('validates users and requires all stored identity fields', async () => {
        const stored: Record<string, unknown> = {
            username: 'ada_lovelace',
            email: 'ada@example.com',
            passwordHash: 'salt:hash',
            firstName: 'Ada',
            lastName: 'Lovelace',
            role: new mongoose.Types.ObjectId(),
        }
        expect(await errorsOf(new userModel(stored))).toBeUndefined()
        for (const field of ['username', 'email', 'passwordHash', 'firstName', 'lastName', 'role']) {
            const missing = { ...stored }
            delete missing[field]
            expect(await errorsOf(new userModel(missing))).toHaveProperty(field)
        }
    })

    it('enforces user formats and omits passwordHash from JSON', async () => {
        const user = new userModel({
            username: ' ADA_LOVELACE ',
            email: ' ADA@EXAMPLE.COM ',
            passwordHash: 'salt:hash',
            firstName: 'Ada',
            lastName: 'Lovelace',
            role: new mongoose.Types.ObjectId(),
        })
        expect(await errorsOf(user)).toBeUndefined()
        expect(user.username).toBe('ada_lovelace')
        expect(user.email).toBe('ada@example.com')
        expect(user.toJSON()).not.toHaveProperty('passwordHash')
        expect(await errorsOf(new userModel({ ...user.toObject(), username: 'bad name' }))).toHaveProperty(
            'username',
        )
        expect(await errorsOf(new userModel({ ...user.toObject(), email: 'bad' }))).toHaveProperty('email')
        expect(
            await errorsOf(new userModel({ ...user.toObject(), dateOfBirth: '2999-01-01' })),
        ).toHaveProperty('dateOfBirth')
    })
})

describe('fixture generation', () => {
    it('generates categories accepted by the category model', async () => {
        const connect = vi.spyOn(mongoose, 'connect')
        const categories = fakeCategories()
        expect(categories.map(({ name }) => name)).toEqual(Object.keys(CATEGORIES))
        for (const category of categories) {
            expect(await errorsOf(new categoryModel(category))).toBeUndefined()
        }
        expect(connect).not.toHaveBeenCalled()
        connect.mockRestore()
    })

    it('generates users accepted by the user model', async () => {
        for (let i = 0; i < 5; i++) {
            const user = fakeUser('salt:hash', new mongoose.Types.ObjectId())
            expect(user.passwordHash).toBe('salt:hash')
            expect(await errorsOf(new userModel(user))).toBeUndefined()
        }
    })

    it('generates integer transcation amounts within each category range', async () => {
        for (const { name } of fakeCategories()) {
            const category = { _id: new mongoose.Types.ObjectId(), name }
            const [type, min, max] = CATEGORIES[name]
            for (let i = 0; i < 5; i++) {
                const userId = new mongoose.Types.ObjectId()
                const transaction = fakeTransaction([category], userId)
                expect(transaction.userId).toEqual(userId)
                expect(await errorsOf(new transcationModel(transaction))).toBeUndefined()
                expect(transaction.categoryId).toEqual(category._id)
                expect(transaction.type).toBe(type)
                expect(Number.isInteger(transaction.amount)).toBe(true)
                expect(transaction.amount).toBeGreaterThanOrEqual(min)
                expect(transaction.amount).toBeLessThanOrEqual(max)
            }
        }
    })
})
