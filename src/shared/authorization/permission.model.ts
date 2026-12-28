import mongoose, { type InferSchemaType } from 'mongoose'

// The catalogue of actions that a role can be given, for a management screen to list
const permissionSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            match: [/^[a-z_]+:[a-z_]+$/, 'A permission is named like "transaction:read"'],
        },
        description: { type: String, trim: true },
    },
    { timestamps: true },
)

export type Permission = InferSchemaType<typeof permissionSchema>

export const permissionModel = mongoose.model<Permission>('Permission', permissionSchema)
