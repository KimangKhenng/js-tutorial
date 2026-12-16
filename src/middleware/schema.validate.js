import { checkSchema } from "express-validator"

export const validateCreateTranscation = checkSchema({
    description: {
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
        errorMessage: "Amount must be interger"
    },
    type: {
        isIn: {
            options: ['income', 'expense']
        },
        errorMessage: "Type must be either 'income' or 'expense'"
    }
})