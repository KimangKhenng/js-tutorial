import type { Schema } from 'express-validator'
import {
    forUpdate,
    queryOneOf,
    requiredString,
    validate,
    validateList,
} from '../../../shared/middlewares/validate.ts'

// Formats (username, email, phone) are checked by the mongoose model
const user: Schema = {
    username: requiredString('Must provide username'),
    email: requiredString('Must provide email'),
    password: {
        isString: { bail: true },
        isLength: { options: { min: 8, max: 128 } },
        errorMessage: 'Password must be 8 to 128 characters',
    },
    firstName: requiredString('Must provide firstName'),
    lastName: requiredString('Must provide lastName'),
    dateOfBirth: {
        optional: true,
        isISO8601: true,
        errorMessage: 'dateOfBirth must be a date like 2000-01-31',
    },
    phoneNumber: {
        optional: true,
        isString: true,
        errorMessage: 'phoneNumber must be a string',
    },
    address: {
        optional: true,
        isObject: true,
        errorMessage: 'address must be an object',
    },
    isActive: {
        optional: true,
        isBoolean: { options: { strict: true } },
        errorMessage: 'isActive must be true or false',
    },
}

export const validateListUsers = validateList(['username', 'firstName', 'lastName', 'createdAt'], {
    // Any role name: roles are added in the database
    role: {
        optional: true,
        isString: { bail: true },
        matches: { options: /^[a-z0-9_]+$/ },
        errorMessage: 'Invalid role',
    },
    isActive: queryOneOf(['true', 'false'], 'isActive'),
})
export const validateCreateUser = validate(user)
export const validateUpdateUser = validate(forUpdate(user))
