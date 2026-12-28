import type { NextFunction, Request, Response } from 'express'
import type { HydratedDocument } from 'mongoose'
import passport from 'passport'
import { ExtractJwt, Strategy as JwtStrategy, type StrategyOptionsWithoutRequest } from 'passport-jwt'

import { userModel, type User } from '../../modules/users/models/user.model.ts'
import { readRefreshCookie } from '../utils/cookies.ts'
import { HttpError } from '../utils/http.ts'
import { ACCESS_AUDIENCE, JWT_ALGORITHM, jwtSecret, REFRESH_AUDIENCE } from '../utils/token.ts'

// What a valid refresh token says. Whether it was already used is checked by the controller.
export interface RefreshClaims {
    sessionId: string
    tokenId: string
}

const jwtOptions = (
    audience: string,
    jwtFromRequest: StrategyOptionsWithoutRequest['jwtFromRequest'],
): StrategyOptionsWithoutRequest => ({
    jwtFromRequest,
    audience,
    // Read when a token arrives, not when this file is imported
    secretOrKeyProvider: (req, token, done) => done(null, jwtSecret()),
    algorithms: [JWT_ALGORITHM],
})

// A deleted or deactivated user is refused, even with a token that has not expired
const findActiveUser = (id: string) => userModel.findOne({ _id: id, isActive: true })

// Access token, from "Authorization: Bearer <token>"
passport.use(
    'jwt',
    new JwtStrategy(
        jwtOptions(ACCESS_AUDIENCE, ExtractJwt.fromAuthHeaderAsBearerToken()),
        async (payload: { sub: string }, done) => {
            try {
                done(null, (await findActiveUser(payload.sub)) ?? false)
            } catch (error) {
                done(error)
            }
        },
    ),
)

// Refresh token, from the httpOnly cookie
passport.use(
    'jwt-refresh',
    new JwtStrategy(
        jwtOptions(REFRESH_AUDIENCE, readRefreshCookie),
        async (payload: { sub: string; sid: string; jti: string }, done) => {
            try {
                const user = await findActiveUser(payload.sub)
                const claims: RefreshClaims = { sessionId: payload.sid, tokenId: payload.jti }
                done(null, user ?? false, claims)
            } catch (error) {
                done(error)
            }
        },
    ),
)

// The logged in user. Only for routes behind requireAuth or requireRefreshToken.
export const currentUser = (req: Pick<Request, 'user'>) => req.user as HydratedDocument<User>

// Only for routes behind requireRefreshToken or readRefreshToken
export const refreshClaims = (res: Response) => res.locals.refresh as RefreshClaims | undefined

// Runs one of the strategies above. A required one answers 401 when it does not accept the request.
const authenticate =
    (strategy: 'jwt' | 'jwt-refresh', required = true) =>
    (req: Request, res: Response, next: NextFunction) => {
        const done = (error: unknown, user?: Express.User | false, info?: unknown) => {
            if (error) return next(error)
            if (!user) return next(required ? new HttpError(401, 'Authentication required') : undefined)
            req.user = user
            if (strategy === 'jwt-refresh') res.locals.refresh = info
            next()
        }
        passport.authenticate(strategy, { session: false }, done)(req, res, next)
    }

// Needs "Authorization: Bearer <token>"
export const requireAuth = authenticate('jwt')
// Needs the refresh token cookie
export const requireRefreshToken = authenticate('jwt-refresh')
// Reads the cookie when it is good, and lets the request through when it is not (for logout)
export const readRefreshToken = authenticate('jwt-refresh', false)
