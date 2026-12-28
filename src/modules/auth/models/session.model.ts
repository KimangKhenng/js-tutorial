import mongoose, { type InferSchemaType } from 'mongoose'

// One login on one device. It remembers which refresh token is still good,
// so a refresh token can be used once and a login can be ended before it expires.
const sessionSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
            index: true,
        },
        // The jti of the only refresh token this session accepts
        tokenId: {
            type: String,
            required: true,
        },
        // MongoDB deletes the session once this time has passed
        expiresAt: {
            type: Date,
            required: true,
            expires: 0,
        },
    },
    { timestamps: true },
)

export type Session = InferSchemaType<typeof sessionSchema>

export const sessionModel = mongoose.model<Session>('Session', sessionSchema)
