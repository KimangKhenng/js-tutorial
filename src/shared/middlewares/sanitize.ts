// Removes MongoDB operators ("$" keys) from a request. db/index.ts has a second guard on the queries.
import type { NextFunction, Request, Response } from 'express'
import mongoSanitize from 'mongo-sanitize'

import { HttpError } from '../utils/http.ts'

// No request to this API needs more than 3 levels
const MAX_DEPTH = 32

const isContainer = (value: unknown): value is object => typeof value === 'object' && value !== null

// mongo-sanitize calls itself for each level, so deep nesting would run it out of stack.
// This goes level by level instead, and stops at the first level too many.
function isTooDeep(input: unknown) {
    let level = [input].filter(isContainer)
    for (let depth = 0; depth < MAX_DEPTH && level.length; depth++) {
        level = level.flatMap((value) => Object.values(value).filter(isContainer))
    }
    return level.length > 0
}

export function sanitize(req: Request, res: Response, next: NextFunction) {
    if (isTooDeep(req.body)) throw new HttpError(400, 'Request is nested too deeply')
    mongoSanitize(req.body)
    // mongo-sanitize skips an object without a prototype, which req.query is, so it gets a copy.
    // Express also parses the query again on every read, so the clean copy has to replace it.
    Object.defineProperty(req, 'query', { value: mongoSanitize({ ...req.query }), enumerable: true })
    next()
}
