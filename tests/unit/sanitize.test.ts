import type { Request, Response } from 'express'
import { describe, expect, it, vi } from 'vitest'

import { sanitize } from '../../src/shared/middlewares/sanitize.ts'

function run(body: unknown, query: object = {}) {
    // Express 5 builds the query without a prototype
    const req = { body, query: Object.assign(Object.create(null), query) } as Request
    const next = vi.fn()
    sanitize(req, {} as Response, next)
    expect(next).toHaveBeenCalledOnce()
    return { body: req.body as unknown, query: { ...req.query } }
}

describe('sanitize', () => {
    it.each([
        ['an operator', { $ne: null }, {}],
        ['an operator inside a field', { email: { $gt: '' }, name: 'x' }, { email: {}, name: 'x' }],
        ['an operator inside a list', { ids: [1, { $where: 'sleep(1000)' }] }, { ids: [1, {}] }],
    ])('removes %s from the body', (_name, body, expected) => {
        expect(run(body).body).toEqual(expected)
    })

    it('removes an operator from the query', () => {
        expect(run(undefined, { $where: '1', page: '2' }).query).toEqual({ page: '2' })
    })

    it.each([
        ['nothing', undefined],
        ['text', '$ne'],
        ['values with "$"', { description: '$5.00', tags: ['$in'] }],
        ['a "$" later in a key', { price$: 1 }],
    ])('leaves %s as it is', (_name, body) => {
        expect(run(structuredClone(body)).body).toEqual(body)
    })
})
