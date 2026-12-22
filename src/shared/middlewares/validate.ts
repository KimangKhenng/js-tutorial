import type { NextFunction, Request, Response } from 'express'
import { checkSchema, validationResult, type ParamSchema, type Schema } from 'express-validator'
import { HttpError } from '../utils/http.ts'

export function handleValidation(req: Request, res: Response, next: NextFunction) {
    const errors = validationResult(req)
    if (!errors.isEmpty()) {
        const error = errors
            .array()
            .map((e) => e.msg)
            .join(', ')
        throw new HttpError(400, error)
    }
    next()
}

export const validate = (schema: Schema) => checkSchema(schema, ['body'])

// The :id of the get, update and delete routes
export const validateId = checkSchema({ id: { isMongoId: true, errorMessage: 'Invalid id' } }, ['params'])

// An optional query parameter that takes one of a few values. isString comes first: without it,
// a repeated parameter (?type=a&type=b) is an array that is checked item by item, and passes.
export const queryOneOf = (values: readonly string[], name: string): ParamSchema => ({
    optional: true,
    isString: { bail: true },
    isIn: { options: [values] },
    errorMessage: `Invalid ${name}`,
})

const queryPositiveInt = (name: string, max: number): ParamSchema => ({
    optional: true,
    isString: { bail: true },
    // isInt alone would also accept "+5"
    matches: { options: /^\d+$/, bail: true },
    isInt: { options: { min: 1, max } },
    errorMessage: `Invalid ${name}`,
})

// The query of a list route: its filters, then ?page=2&limit=10&sort=-createdAt
export const validateList = (sortable: readonly string[], filters: Schema = {}) =>
    checkSchema(
        {
            ...filters,
            sort: queryOneOf(
                sortable.flatMap((field) => [field, `-${field}`]),
                'sort',
            ),
            page: queryPositiveInt('page', 1_000_000),
            limit: queryPositiveInt('limit', 100),
        },
        ['query'],
    )

// Create: every field is required. Update: a field is checked only when it is sent.
export const forUpdate = (schema: Schema): Schema =>
    Object.fromEntries(Object.entries(schema).map(([field, rules]) => [field, { optional: true, ...rules }]))

export const requiredString = (message: string): ParamSchema => ({
    isString: { bail: true },
    trim: true,
    notEmpty: true,
    errorMessage: message,
})
