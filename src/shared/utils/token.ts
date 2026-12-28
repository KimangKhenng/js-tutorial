import jwt from 'jsonwebtoken'

// The one algorithm used to sign and to accept a token
export const JWT_ALGORITHM = 'HS256'

// The audience says what a token is for, so one kind is never accepted as the other
export const ACCESS_AUDIENCE = 'access'
export const REFRESH_AUDIENCE = 'refresh'

export const ACCESS_TTL_SECONDS = 15 * 60
export const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60

export function jwtSecret() {
    const secret = process.env.JWT_SECRET
    if (!secret) throw new Error('JWT_SECRET is not set')
    return secret
}

// The token only says who the user is. The role is read from the database on every request.
export function signAccessToken(userId: string) {
    return jwt.sign({}, jwtSecret(), {
        algorithm: JWT_ALGORITHM,
        audience: ACCESS_AUDIENCE,
        subject: userId,
        expiresIn: ACCESS_TTL_SECONDS,
    })
}

// sid is the login it belongs to. tokenId changes every time the token is exchanged.
export function signRefreshToken(userId: string, sessionId: string, tokenId: string) {
    return jwt.sign({ sid: sessionId }, jwtSecret(), {
        algorithm: JWT_ALGORITHM,
        audience: REFRESH_AUDIENCE,
        subject: userId,
        jwtid: tokenId,
        expiresIn: REFRESH_TTL_SECONDS,
    })
}
