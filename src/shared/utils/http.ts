// Small helpers shared by all controllers
import type { Response } from 'express'
import type { PaginateResult } from 'mongoose'

export class HttpError extends Error {
    status: number

    constructor(status: number, message: string) {
        super(message)
        this.status = status
    }
}

// Keep only the fields a client is allowed to write. The values are not checked here:
// the route's validation and the mongoose model do that.
export function pick<T = Record<string, unknown>>(
    body: unknown,
    fields: readonly (keyof T & string)[],
): Partial<T> {
    const source = (body || {}) as Record<string, unknown>
    return Object.fromEntries(
        fields.filter((f) => source[f] !== undefined).map((f) => [f, source[f]]),
    ) as Partial<T>
}

export function sendData(res: Response, data: unknown, status = 200) {
    res.status(status).json({ success: true, data })
}

export function sendPage<T>(res: Response, result: PaginateResult<T> | PageOf<T>) {
    const { docs, page, limit, totalDocs, totalPages, hasNextPage, hasPrevPage } = result
    res.json({
        success: true,
        data: docs,
        pagination: { page, limit, totalDocs, totalPages, hasNextPage, hasPrevPage },
    })
}

// The part of a mongoose-paginate-v2 result that the response uses
type PageOf<T> = Pick<
    PaginateResult<T>,
    'docs' | 'page' | 'limit' | 'totalDocs' | 'totalPages' | 'hasNextPage' | 'hasPrevPage'
>

// ?page=2&limit=10&sort=-createdAt   ("-" means newest / biggest first)
// The values are not checked here: the route's validateList does that.
export function paginateOptions(query: Record<string, unknown>) {
    const { page = 1, limit = 10, sort = '-createdAt' } = query
    return { page: Number(page), limit: Number(limit), sort: String(sort) }
}
