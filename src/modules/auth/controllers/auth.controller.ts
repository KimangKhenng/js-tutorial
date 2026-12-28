import { randomUUID } from 'node:crypto'
import type { Response } from 'express'
import asyncHandler from 'express-async-handler'

import { sessionModel } from '../models/session.model.ts'
import { userModel } from '../../users/models/user.model.ts'
import { createAccount } from '../../users/controllers/users.controller.ts'
import { currentUser, refreshClaims } from '../../../shared/middlewares/auth.ts'
import { HttpError, sendData } from '../../../shared/utils/http.ts'
import { clearRefreshCookie, setRefreshCookie } from '../../../shared/utils/cookies.ts'
import { verifyPassword } from '../../../shared/utils/password.ts'
import { REFRESH_TTL_SECONDS, signAccessToken, signRefreshToken } from '../../../shared/utils/token.ts'

// Refuses a taken email or username before the password is hashed. The unique indexes still
// catch two sign-ups that arrive at the same moment (see errorHandler).
async function assertNotRegistered(email: string, username: string) {
    // The model lowercases both values in the query too
    const taken = await userModel.findOne({ $or: [{ email }, { username }] })
    if (!taken) return
    const field = taken.email === email.toLowerCase() ? 'email' : 'username'
    throw new HttpError(409, `${field} already exists`)
}

const expiryFromNow = () => new Date(Date.now() + REFRESH_TTL_SECONDS * 1000)

// The refresh token goes in the cookie only, never in the body where a page script could read it
function sendTokens(
    res: Response,
    user: { id: string },
    session: { id: string; tokenId: string },
    status = 200,
) {
    setRefreshCookie(res, signRefreshToken(user.id, session.id, session.tokenId))
    sendData(res, { token: signAccessToken(user.id), user }, status)
}

// Every register and login is its own session, so logging out on one device leaves the others
const startSession = (userId: string) =>
    sessionModel.create({ userId, tokenId: randomUUID(), expiresAt: expiryFromNow() })

export const register = asyncHandler(async (req, res) => {
    const { email, username } = req.body as { email: string; username: string }
    await assertNotRegistered(email, username)
    const user = await createAccount(req.body)
    sendTokens(res, user, await startSession(user.id), 201)
})

export const login = asyncHandler(async (req, res) => {
    const { email, password } = req.body as { email: string; password: string }
    const user = await userModel.findOne({ email }).select('+passwordHash')
    // One message for every case, so it does not tell which emails have an account
    if (!user || !(await verifyPassword(password, String(user.passwordHash))) || !user.isActive) {
        throw new HttpError(401, 'Invalid email or password')
    }
    sendTokens(res, user, await startSession(user.id))
})

// Exchanges the refresh token for a new pair. Each refresh token works once.
export const refresh = asyncHandler(async (req, res) => {
    const user = currentUser(req)
    const { sessionId, tokenId } = refreshClaims(res)!
    // One atomic step, so two requests cannot both exchange the same token
    const session = await sessionModel.findOneAndUpdate(
        { _id: sessionId, userId: user._id, tokenId },
        { tokenId: randomUUID(), expiresAt: expiryFromNow() },
        { returnDocument: 'after' },
    )
    if (!session) {
        // A used token came back, so someone may have copied it: end the whole session
        await sessionModel.deleteOne({ _id: sessionId })
        clearRefreshCookie(res)
        throw new HttpError(401, 'Authentication required')
    }
    sendTokens(res, user, session)
})

// Always succeeds: with a bad or missing cookie there is nothing left to end
export const logout = asyncHandler(async (req, res) => {
    const claims = refreshClaims(res)
    if (claims) await sessionModel.deleteOne({ _id: claims.sessionId })
    clearRefreshCookie(res)
    res.json({ success: true, message: 'Logged out' })
})

export const getMe = asyncHandler((req, res) => {
    sendData(res, currentUser(req))
})
