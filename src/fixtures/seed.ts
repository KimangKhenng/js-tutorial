// pnpm seed                          add fake data
// pnpm seed --reset                  delete ALL users, categories and transactions first
// pnpm seed --users=5 --transactions=200
import 'dotenv/config'
import { parseArgs } from 'node:util'
import { faker } from '@faker-js/faker'
import mongoose, { type HydratedDocument } from 'mongoose'

import { connectDB } from '../db/index.ts'
import { categoryModel, type Category } from '../modules/categories/models/category.model.ts'
import { transcationModel } from '../modules/transcations/models/transcation.model.ts'
import { userModel } from '../modules/users/models/user.model.ts'
import { hashPassword } from '../shared/utils/password.ts'
import { fakeCategories, fakeTransaction, fakeUser } from './generate.ts'

// Every fake user gets this password
const PASSWORD = 'password123'

const { values } = parseArgs({
    options: {
        reset: { type: 'boolean', default: false },
        users: { type: 'string', default: '10' },
        transactions: { type: 'string', default: '50' },
    },
})

function count(name: 'users' | 'transactions') {
    const number = Number(values[name])
    if (!Number.isInteger(number) || number < 0) throw new Error(`--${name} must be 0 or more`)
    return number
}

const userCount = count('users')
const transactionCount = count('transactions')

await connectDB()

try {
    if (values.reset) {
        await Promise.all([
            transcationModel.deleteMany({}),
            categoryModel.deleteMany({}),
            userModel.deleteMany({}),
        ])
        console.log('Old data deleted')
    }

    // Reuse a category with the same name, so running twice makes no duplicates
    const categories: HydratedDocument<Category>[] = []
    for (const { name } of fakeCategories()) {
        categories.push((await categoryModel.findOne({ name })) ?? (await categoryModel.create({ name })))
    }

    const passwordHash = await hashPassword(PASSWORD)
    const users = await userModel.create(
        faker.helpers.multiple(() => fakeUser(passwordHash), { count: userCount }),
    )

    const transactions = await transcationModel.insertMany(
        faker.helpers.multiple(() => fakeTransaction(categories), { count: transactionCount }),
        { throwOnValidationError: true },
    )

    console.log(
        `Seeded ${categories.length} categories, ${users.length} users, ${transactions.length} transactions`,
    )
} finally {
    await mongoose.disconnect()
}
