import { forUpdate, requiredString, validate, validateList } from '../../../shared/middlewares/validate.ts'

const category = {
    name: requiredString('Must provide name'),
}

export const validateListCategories = validateList(['name', 'createdAt'])

export const validateCreateCategory = validate(category)
export const validateUpdateCategory = validate(forUpdate(category))
