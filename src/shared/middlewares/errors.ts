import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../utils/http.ts'

// The properties we read from the different errors that can reach the handler
interface KnownError {
    name?: string
    message?: string
    status?: number
    path?: string
    type?: string
    code?: number
    keyValue?: Record<string, unknown>
    errors?: Record<string, { name: string; path?: string; message?: string }>
}

export function notFound() {
    throw new HttpError(404, 'Route not found')
}

// Turn a known error into [status, message]
function describe(err: KnownError): [number, string | undefined] {
    if (err.name === 'CastError') {
        return [400, `Invalid ${err.path === '_id' ? 'id' : err.path}`]
    }
    if (err.name === 'ValidationError') {
        const messages = Object.values(err.errors as NonNullable<KnownError['errors']>)
            .map((e) => (e.name === 'CastError' ? `Invalid ${e.path}` : e.message))
            .join(', ')
        return [400, messages]
    }
    // MongoDB duplicate value on a unique field
    if (err.code === 11000) {
        return [400, `${Object.keys(err.keyValue ?? {})[0] ?? 'Value'} already exists`]
    }
    if (err.type === 'entity.parse.failed') {
        return [400, 'Invalid JSON']
    }
    return [err.status || 500, err.message]
}

export function errorHandler(err: KnownError, req: Request, res: Response, next: NextFunction) {
    const [status, message] = describe(err)
    if (status >= 500) {
        console.error(err)
        return res.status(500).json({ success: false, error: 'Something went wrong' })
    }
    res.status(status).json({ success: false, error: message })
}
