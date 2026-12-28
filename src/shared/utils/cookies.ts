import type { CookieOptions, Request, Response } from 'express'

import { REFRESH_TTL_SECONDS } from './token.ts'

export const REFRESH_COOKIE = 'refreshToken'
const AUTH_PATH = '/api/auth'

// Only an explicit "development" relaxes the cookie, so a server without NODE_ENV stays protected
const isDevelopment = () => process.env.NODE_ENV === 'development'

// httpOnly: page scripts cannot read it. sameSite: other sites cannot make the browser send it.
// path: it is only sent to the auth routes, not with every API call.
// Development relaxes httpOnly and path, so scripts on any page (such as /docs) can read it.
const options = (): CookieOptions => ({
    httpOnly: !isDevelopment(),
    sameSite: 'strict',
    // HTTPS only in production. Local development runs on plain HTTP.
    secure: process.env.NODE_ENV === 'production',
    path: isDevelopment() ? '/' : AUTH_PATH,
})

// In development, a cookie left on the auth path (set before the path was "/", or by a run without
// NODE_ENV=development) would be sent ahead of the new one and win, so every refresh would fail
function dropAuthPathCookie(res: Response) {
    if (isDevelopment()) res.clearCookie(REFRESH_COOKIE, { ...options(), path: AUTH_PATH })
}

export function setRefreshCookie(res: Response, token: string) {
    dropAuthPathCookie(res)
    res.cookie(REFRESH_COOKIE, token, { ...options(), maxAge: REFRESH_TTL_SECONDS * 1000 })
}

export function clearRefreshCookie(res: Response) {
    dropAuthPathCookie(res)
    res.clearCookie(REFRESH_COOKIE, options())
}

// Needs cookie-parser. Returns null when there is no cookie, which Passport treats as "no token".
export const readRefreshCookie = (req: Request): string | null =>
    (req.cookies as Record<string, string> | undefined)?.[REFRESH_COOKIE] ?? null
