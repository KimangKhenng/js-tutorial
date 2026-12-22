import mongoose, { type InferSchemaType, type PaginateModel } from 'mongoose'
import mongoosePaginate from 'mongoose-paginate-v2'

const addressSchema = new mongoose.Schema(
    {
        street: { type: String, trim: true },
        city: { type: String, trim: true },
        state: { type: String, trim: true },
        postalCode: { type: String, trim: true },
        country: { type: String, trim: true },
    },
    {
        _id: false,
    },
)

const userSchema = new mongoose.Schema(
    {
        username: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
            minlength: 3,
            maxlength: 30,
            match: [/^[a-z0-9_.]+$/, 'Username can only contain letters, numbers, _ and .'],
        },
        email: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
            match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address'],
        },
        // Store only the hash (bcrypt/argon2), never the plain password
        passwordHash: {
            type: String,
            required: true,
            select: false,
        },
        firstName: {
            type: String,
            required: true,
            trim: true,
        },
        lastName: {
            type: String,
            required: true,
            trim: true,
        },
        dateOfBirth: {
            type: Date,
            validate: {
                validator: (value: Date | null | undefined) => !value || value < new Date(),
                message: 'Date of birth must be in the past',
            },
        },
        phoneNumber: {
            type: String,
            trim: true,
            match: [/^\+?[0-9\s-]{7,20}$/, 'Invalid phone number'],
        },
        address: addressSchema,

        role: {
            type: String,
            enum: ['user', 'admin'],
            default: 'user',
        },
        isActive: {
            type: Boolean,
            default: true,
        },
    },
    {
        timestamps: true,
        toJSON: {
            // select: false doesn't apply to a newly created document
            transform: (doc, ret) => {
                delete (ret as { passwordHash?: string }).passwordHash
                return ret
            },
        },
    },
)

userSchema.plugin(mongoosePaginate)

export type User = InferSchemaType<typeof userSchema>

export const userModel = mongoose.model<User, PaginateModel<User>>('User', userSchema)
