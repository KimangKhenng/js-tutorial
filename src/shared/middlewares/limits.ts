// Rate limits. A request must be within the limit of the whole API, of its resource and of its endpoint.
import type { NextFunction, Request, RequestHandler, Response } from 'express'
import {
    ipKeyGenerator,
    MemoryStore,
    rateLimit,
    type AugmentedRequest,
    type Options,
} from 'express-rate-limit'
import { RedisStore, type RedisReply } from 'rate-limit-redis'

import { redis } from '../../db/redis.ts'
import { HttpError } from '../utils/http.ts'
import { currentUser } from './auth.ts'

const MINUTE = 60 * 1000

// Requests per minute, unless a window is given. Change a limit here.
// "api" and the resources are counted per IP address. An endpoint is counted per user once the route
// has checked who is calling, and per IP address before that. Login has its own limit, below.
const LIMITS = {
    api: { limit: 600 },

    auth: { limit: 100 },
    'auth.register': { limit: 10, windowMs: 60 * MINUTE },
    'auth.refresh': { limit: 20 },
    'auth.logout': { limit: 10 },
    'auth.me': { limit: 60 },

    users: { limit: 120 },
    'users.list': { limit: 30 },
    'users.read': { limit: 60 },
    'users.create': { limit: 10 },
    'users.update': { limit: 15 },
    'users.delete': { limit: 5 },

    categories: { limit: 240 },
    'categories.list': { limit: 90 },
    'categories.read': { limit: 120 },
    'categories.create': { limit: 20 },
    'categories.update': { limit: 25 },
    'categories.delete': { limit: 10 },

    transcations: { limit: 360 },
    'transcations.list': { limit: 100 },
    'transcations.read': { limit: 200 },
    'transcations.create': { limit: 60 },
    'transcations.update': { limit: 45 },
    'transcations.delete': { limit: 30 },

    health: { limit: 120 },
    docs: { limit: 30 },
}

type Name = keyof typeof LIMITS

const memoryStores: MemoryStore[] = []

// A local copy, so TypeScript still knows it is set inside sendCommand
const client = redis

// In Redis, all servers behind a load balancer share one count. In memory, each has its own.
function createStore(prefix: string, inMemory = false) {
    if (client && !inMemory) {
        return new RedisStore({
            prefix,
            sendCommand: (...args: string[]) => client.sendCommand(args) as Promise<RedisReply>,
        })
    }
    const store = new MemoryStore()
    memoryStores.push(store)
    return store
}

// For tests: forgets what was counted in memory
export const resetRateLimits = () => memoryStores.forEach((store) => store.resetAll())

const keyGenerator = (req: Request) => (req.user ? currentUser(req).id : ipKeyGenerator(req.ip as string))

// The library's own headers are off: setHeaders sends GitHub's instead
const shared: Partial<Options> = {
    keyGenerator,
    standardHeaders: false,
    legacyHeaders: false,
}

// Each limit leaves what it counted on the request under its own name
const countedAs = (name: string) => `rateLimit:${name}`

// The headers GitHub's API sends. A request passes several limits, and they describe one: the one
// that will be reached first.
function setHeaders(req: Request, res: Response, name: string) {
    const info = (req as AugmentedRequest)[countedAs(name)]
    // Not counted: the limit was skipped, or Redis is down
    if (!info) return
    const shown = res.getHeader('x-ratelimit-remaining')
    if (shown !== undefined && Number(shown) < info.remaining) return

    const resetAt = Math.ceil((info.resetTime as Date).getTime() / 1000)
    res.set({
        'x-ratelimit-limit': String(info.limit),
        'x-ratelimit-remaining': String(info.remaining),
        'x-ratelimit-used': String(Math.min(info.used, info.limit)),
        // Seconds since 1970, when the count starts again
        'x-ratelimit-reset': String(resetAt),
        'x-ratelimit-resource': name,
    })
    if (info.used > info.limit) {
        const seconds = Math.ceil(((info.resetTime as Date).getTime() - Date.now()) / 1000)
        res.set('retry-after', String(Math.max(seconds, 1)))
    }
}

// Sets the headers once the limit has counted the request, whether it lets it through or refuses it
const withHeaders =
    (name: string, limit: RequestHandler): RequestHandler =>
    (req, res, next) =>
        limit(req, res, (error?: unknown) => {
            setHeaders(req, res, name)
            next(error)
        })

function limiter(name: Name) {
    const limit = rateLimit({
        ...shared,
        windowMs: MINUTE,
        ...LIMITS[name],
        requestPropertyName: countedAs(name),
        // The health check is about this server alone, and must not depend on Redis or on the others
        store: createStore(`limit:${name}:`, name === 'health'),
        // While Redis is down, requests are let through rather than taking the whole API down
        passOnStoreError: true,
        skip: (req) => name === 'api' && /^\/api\/health\/?$/i.test(req.path),
        handler: (req: Request, res: Response, next: NextFunction) =>
            next(new HttpError(429, 'Too many requests. Try again later.')),
    })
    return withHeaders(name, limit)
}

export const rateLimits = Object.fromEntries(
    (Object.keys(LIMITS) as Name[]).map((name) => [name, limiter(name)]),
) as Record<Name, RequestHandler>

// Counts failed logins only. Unlike the limits above, it refuses logins while Redis is down,
// so an outage cannot be used to guess passwords.
const failedLogins = rateLimit({
    ...shared,
    store: createStore('login:'),
    windowMs: 30 * MINUTE,
    limit: 5,
    requestPropertyName: countedAs('auth.login'),
    skipSuccessfulRequests: true,
    // This refusal is sent by the library, without calling next, so its headers are set here
    message: (req: Request, res: Response) => {
        setHeaders(req, res, 'auth.login')
        return { error: 'Too many attempts.' }
    },
})

export const loginLimiter = withHeaders('auth.login', failedLogins)
