import { checkSchema } from "express-validator"

export const validateCreateTranscation = checkSchema({
    description: {
        isString: { bail: true },
        trim: true,
        notEmpty: true,
        errorMessage: "Must provide description"
    },
    amount: {
        isInt: {
            options: {
                max: 10000000,
                min: 0
            }
        },
        errorMessage: "Amount must be an integer between 0 and 10000000"
    },
    type: {
        isString: { bail: true },
        isIn: {
            // isIn takes ONE argument: the list of allowed values, hence the nested array.
            // A flat ['income', 'expense'] is read as isIn('income', 'expense'),
            // which does a substring check against "income".
            options: [['income', 'expense']]
        },
        errorMessage: "Type must be either 'income' or 'expense'"
    },
    categoryId: {
        // Optional, but when present it must be a valid MongoDB ObjectId
        optional: true,
        isString: { bail: true },
        isMongoId: true,
        errorMessage: "categoryId must be a valid MongoDB ID"
    }
})

export const validateCreateCategory = checkSchema({
    name: {
        isString: { bail: true },
        trim: true,
        notEmpty: true,
        errorMessage: "Must provide name"
    }
})
