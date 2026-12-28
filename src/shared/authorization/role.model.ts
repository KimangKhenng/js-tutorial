import mongoose, { type InferSchemaType } from 'mongoose'
import { SCOPES } from './permissions.ts'

const grantSchema = new mongoose.Schema(
    {
        permission: { type: mongoose.Schema.Types.ObjectId, ref: 'Permission', required: true },
        scope: { type: String, enum: SCOPES, required: true },
    },
    { _id: false },
)

// A user's "role" field holds the id of one of these
const roleSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
            match: [/^[a-z0-9_]+$/, 'Role name can only contain letters, numbers and _'],
        },
        description: { type: String, trim: true },
        permissions: [grantSchema],
    },
    { timestamps: true },
)

export type Role = InferSchemaType<typeof roleSchema>

export const roleModel = mongoose.model<Role>('Role', roleSchema)
