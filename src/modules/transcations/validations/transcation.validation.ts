import type { Schema } from 'express-validator'
import {
    forUpdate,
    queryOneOf,
    requiredString,
    validate,
    validateList,
} from '../../../shared/middlewares/validate.ts'

const transaction: Schema = {
    description: requiredString('Must provide description'),
    amount: {
        isInt: {
            options: {
                max: 10000000,
                min: 0,
            },
        },
        errorMessage: 'Amount must be an integer between 0 and 10000000',
    },
    type: {
        isString: { bail: true },
        isIn: {
            // isIn takes ONE argument: the list of allowed values, hence the nested array.
            // A flat ['income', 'expense'] is read as isIn('income', 'expense'),
            // which does a substring check against "income".
            options: [['income', 'expense']],
        },
        errorMessage: "Type must be either 'income' or 'expense'",
    },
    categoryId: {
        isString: { bail: true },
        isMongoId: true,
        errorMessage: 'categoryId must be a valid MongoDB ID',
    },
}

export const validateListTranscations = validateList(['amount', 'description', 'createdAt'], {
    type: queryOneOf(['income', 'expense'], 'type'),
    categoryId: {
        optional: true,
        isString: { bail: true },
        isMongoId: true,
        errorMessage: 'Invalid categoryId',
    },
})
export const validateCreateTranscation = validate(transaction)
export const validateUpdateTranscation = validate(forUpdate(transaction))
