import { describe, it, expect, vi } from 'vitest'
import type { Request, Response } from 'express'
import { validationResult } from 'express-validator'

import { HttpError, paginateOptions, pick, sendData, sendPage } from '../../src/shared/utils/http.ts'
import { hashPassword } from '../../src/shared/utils/password.ts'
import { errorHandler, notFound } from '../../src/shared/middlewares/errors.ts'
import {
    forUpdate,
    handleValidation,
    queryOneOf,
    requiredString,
    validate,
    validateId,
    validateList,
} from '../../src/shared/middlewares/validate.ts'

// The handlers under test never read the request
const noRequest = {} as Request

const response = () => {
    const res = { status: vi.fn(), json: vi.fn() }
    res.status.mockReturnValue(res)
    // Only the two methods the helpers call
    return res as typeof res & Response
}

// Runs a middleware and gives what it throws to the error handler, as Express does
const handled = (middleware: () => void) => {
    const res = response()
    try {
        middleware()
    } catch (error) {
        errorHandler(error as Error, noRequest, res, vi.fn())
    }
    return res
}

const runRequest = async (chains: ReturnType<typeof validate>, req: object) => {
    await Promise.all(chains.map((chain) => chain.run(req)))
    return validationResult(req)
        .array()
        .map(({ msg }) => msg)
}
const run = (chains: ReturnType<typeof validate>, body: object) => runRequest(chains, { body })

describe('HTTP helpers', () => {
    it('stores an HTTP status and message', () => {
        const error = new HttpError(422, 'Invalid value')
        expect(error).toBeInstanceOf(Error)
        expect(error).toMatchObject({ status: 422, message: 'Invalid value' })
    })

    it('picks allowed defined fields, retaining null and false', () => {
        expect(pick({ name: null, active: false, ignored: 1 }, ['name', 'active', 'missing'])).toEqual({
            name: null,
            active: false,
        })
        expect(pick(null, ['name'])).toEqual({})
    })

    it('sends data with default and explicit statuses', () => {
        const res = response()
        sendData(res, { id: 1 })
        expect(res.status).toHaveBeenCalledWith(200)
        expect(res.json).toHaveBeenCalledWith({ success: true, data: { id: 1 } })
        sendData(res, ['saved'], 201)
        expect(res.status).toHaveBeenLastCalledWith(201)
        expect(res.json).toHaveBeenLastCalledWith({ success: true, data: ['saved'] })
    })

    it('sends documents and pagination metadata', () => {
        const res = response()
        const pagination = {
            page: 2,
            limit: 10,
            totalDocs: 12,
            totalPages: 2,
            hasNextPage: false,
            hasPrevPage: true,
        }
        sendPage(res, { docs: [{ id: 1 }], ...pagination, ignored: true })
        expect(res.json).toHaveBeenCalledWith({
            success: true,
            data: [{ id: 1 }],
            pagination,
        })
    })

    it('uses pagination defaults and turns query strings into numbers', () => {
        expect(paginateOptions({})).toEqual({ page: 1, limit: 10, sort: '-createdAt' })
        expect(paginateOptions({ page: '2', limit: '25', sort: 'name' })).toEqual({
            page: 2,
            limit: 25,
            sort: 'name',
        })
    })
})

describe('query and id validation', () => {
    const list = validateList(['createdAt', 'name'])

    it.each([{}, { page: '2', limit: '25', sort: 'name' }, { page: '1000000', limit: '100', sort: '-name' }])(
        'accepts the list query %j',
        async (query) => {
            expect(await runRequest(list, { query })).toEqual([])
        },
    )

    it.each([
        [{ page: '0' }, 'Invalid page'],
        [{ page: '-1' }, 'Invalid page'],
        [{ page: '+5' }, 'Invalid page'],
        [{ page: '1.5' }, 'Invalid page'],
        [{ page: '' }, 'Invalid page'],
        [{ page: '1000001' }, 'Invalid page'],
        [{ page: ['2', '3'] }, 'Invalid page'],
        [{ limit: '0' }, 'Invalid limit'],
        [{ limit: '101' }, 'Invalid limit'],
        [{ limit: '2x' }, 'Invalid limit'],
        [{ limit: ['10', '20'] }, 'Invalid limit'],
        [{ sort: 'email' }, 'Invalid sort'],
        [{ sort: '--name' }, 'Invalid sort'],
        [{ sort: ['name'] }, 'Invalid sort'],
    ])('rejects invalid pagination query %j', async (query, message) => {
        expect(await runRequest(list, { query })).toEqual([message])
    })

    it('accepts only the listed filter values', async () => {
        const chains = validateList([], { type: queryOneOf(['income', 'expense'], 'type') })
        expect(await runRequest(chains, { query: { type: 'income' } })).toEqual([])
        for (const type of ['other', 'inc', '', ['income', 'expense']]) {
            expect(await runRequest(chains, { query: { type } })).toEqual(['Invalid type'])
        }
    })

    it('accepts a MongoDB id', async () => {
        expect(await runRequest(validateId, { params: { id: '665f1c2e8a1b2c3d4e5f6a7b' } })).toEqual([])
    })

    it.each(['abc', '665f1c2e8a1b2c3d4e5f6a7', '665f1c2e8a1b2c3d4e5f6a7bc', 'zzzzzzzzzzzzzzzzzzzzzzzz'])(
        'rejects the id %s',
        async (id) => {
            expect(await runRequest(validateId, { params: { id } })).toEqual(['Invalid id'])
        },
    )
})

describe('password hashing', () => {
    it('returns a hex salt and hash with a fresh salt each call', async () => {
        const first = await hashPassword('same password')
        const second = await hashPassword('same password')
        expect(first).toMatch(/^[a-f0-9]{32}:[a-f0-9]{128}$/)
        expect(second).toMatch(/^[a-f0-9]{32}:[a-f0-9]{128}$/)
        expect(first.split(':')[0]).not.toBe(second.split(':')[0])
        expect(first).not.toContain('same password')
    })
})

describe('error middleware', () => {
    it('returns a 404 for an unknown route', () => {
        const res = handled(notFound)
        expect(res.status).toHaveBeenCalledWith(404)
        expect(res.json).toHaveBeenCalledWith({ success: false, error: 'Route not found' })
    })

    it.each([
        [{ name: 'CastError', path: '_id' }, 'Invalid id'],
        [{ name: 'CastError', path: 'amount' }, 'Invalid amount'],
        [
            {
                name: 'ValidationError',
                errors: {
                    amount: { name: 'CastError', path: 'amount' },
                    email: { name: 'ValidatorError', message: 'Bad email' },
                },
            },
            'Invalid amount, Bad email',
        ],
        [{ code: 11000, keyValue: { email: 'taken@example.com' } }, 'email already exists'],
        [{ code: 11000 }, 'Value already exists'],
        [{ type: 'entity.parse.failed' }, 'Invalid JSON'],
        [{ status: 403, message: 'Forbidden' }, 'Forbidden'],
    ])('returns a client error for %j', (error, message) => {
        const res = response()
        errorHandler(error, noRequest, res, vi.fn())
        expect(res.status).toHaveBeenCalledWith(
            'status' in error ? error.status : 'code' in error ? 409 : 400,
        )
        expect(res.json).toHaveBeenCalledWith({ success: false, error: message })
    })

    it.each([{ message: 'secret' }, { status: 503, message: 'unavailable' }])(
        'logs and hides server error %j',
        (error) => {
            const log = vi.spyOn(console, 'error').mockImplementation(() => {})
            try {
                const res = response()
                errorHandler(error, noRequest, res, vi.fn())
                expect(log).toHaveBeenCalledWith(error)
                expect(res.status).toHaveBeenCalledWith(500)
                expect(res.json).toHaveBeenCalledWith({
                    success: false,
                    error: 'Something went wrong',
                })
            } finally {
                log.mockRestore()
            }
        },
    )
})

describe('validation middleware', () => {
    it('runs required string rules and trims accepted input', async () => {
        const chains = validate({ name: requiredString('Name required') })
        const req = { body: { name: '  Ada  ' } }
        await Promise.all(chains.map((chain) => chain.run(req)))
        expect(req.body.name).toBe('Ada')
        expect(validationResult(req).isEmpty()).toBe(true)
        expect(await run(chains, {})).toEqual(['Name required'])
        expect(await run(chains, { name: '  ' })).toEqual(['Name required'])
        expect(await run(chains, { name: 7 })).toEqual(['Name required'])
    })

    it('makes fields optional for updates and validates fields that are present', async () => {
        const schema = { name: requiredString('Name required') }
        const chains = validate(forUpdate(schema))
        expect(schema.name.optional).toBeUndefined()
        expect(await run(chains, {})).toEqual([])
        expect(await run(chains, { name: ' ' })).toEqual(['Name required'])
    })

    it('calls next after valid input and throws joined errors after invalid input', async () => {
        const chains = validate({
            first: requiredString('First required'),
            last: requiredString('Last required'),
        })
        const next = vi.fn()
        const valid = { body: { first: 'Ada', last: 'Lovelace' } }
        await Promise.all(chains.map((chain) => chain.run(valid)))
        handleValidation(valid as Request, response(), next)
        expect(next).toHaveBeenCalledOnce()

        const invalid = { body: {} }
        await Promise.all(chains.map((chain) => chain.run(invalid)))
        const res = handled(() => handleValidation(invalid as Request, response(), next))
        expect(res.status).toHaveBeenCalledWith(400)
        expect(res.json).toHaveBeenCalledWith({
            success: false,
            error: 'First required, Last required',
        })
        expect(next).toHaveBeenCalledOnce()
    })
})
