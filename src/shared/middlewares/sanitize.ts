// Removes MongoDB operators ("$" keys) from a request. db/index.ts has a second guard on the queries.
import type { NextFunction, Request, Response } from 'express'
import mongoSanitize from 'mongo-sanitize'

export function sanitize(req: Request, res: Response, next: NextFunction) {
    mongoSanitize(req.body)
    // mongo-sanitize skips an object without a prototype, which req.query is, so it gets a copy.
    // Express also parses the query again on every read, so the clean copy has to replace it.
    Object.defineProperty(req, 'query', { value: mongoSanitize({ ...req.query }), enumerable: true })
    next()
}
