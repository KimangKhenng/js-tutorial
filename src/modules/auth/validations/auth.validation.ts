import type { Schema } from 'express-validator'
import { validate } from '../../../shared/middlewares/validate.ts'

// Register is validated like creating a user: see user.validation.ts
const login: Schema = {
    // No normalizeEmail: it would change the address that is looked up
    email: {
        isString: { bail: true, errorMessage: 'Must provide email' },
        trim: true,
        isEmail: { errorMessage: 'Invalid email address' },
    },
    // Not trimmed, and limited in length so a huge value is never hashed
    password: {
        isString: { bail: true },
        isLength: { options: { min: 1, max: 128 } },
        errorMessage: 'Must provide password',
    },
}

export const validateLogin = validate(login)
