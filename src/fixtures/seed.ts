// pnpm seed                          add fake data
// pnpm seed --reset                  delete ALL users, categories and transactions first
//                                    (roles and permissions are kept)
// pnpm seed --users=5 --transactions=200
// pnpm seed --admin                  also make the first new user an admin
import 'dotenv/config'
import { parseArgs } from 'node:util'
import { faker } from '@faker-js/faker'
import mongoose, { type HydratedDocument } from 'mongoose'

import { connectDB } from '../db/index.ts'
import { sessionModel } from '../modules/auth/models/session.model.ts'
import { categoryModel, type Category } from '../modules/categories/models/category.model.ts'
import { transcationModel } from '../modules/transcations/models/transcation.model.ts'
import { userModel } from '../modules/users/models/user.model.ts'
import { ensureDefaultAccess } from '../shared/authorization/access.ts'
import { roleModel } from '../shared/authorization/role.model.ts'
import { hashPassword } from '../shared/utils/password.ts'
import { fakeCategories, fakeTransaction, fakeUser } from './generate.ts'

// Every fake user gets this password
const PASSWORD = 'password123'

const { values } = parseArgs({
    options: {
        reset: { type: 'boolean', default: false },
        admin: { type: 'boolean', default: false },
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
if (transactionCount > 0 && userCount === 0) throw new Error('--transactions needs --users to own them')

await connectDB()

try {
    if (values.reset) {
        await Promise.all([
            transcationModel.deleteMany({}),
            categoryModel.deleteMany({}),
            userModel.deleteMany({}),
            sessionModel.deleteMany({}),
        ])
        console.log('Old data deleted')
    }

    await ensureDefaultAccess()

    // Reuse a category with the same name, so running twice makes no duplicates
    const categories: HydratedDocument<Category>[] = []
    for (const { name } of fakeCategories()) {
        categories.push(
            (await categoryModel.findOne({ name, userId: null })) ?? (await categoryModel.create({ name })),
        )
    }

    const [userRole, adminRole] = await Promise.all(
        ['user', 'admin'].map((name) => roleModel.findOne({ name }).orFail()),
    )
    const passwordHash = await hashPassword(PASSWORD)
    const users = await userModel.create(
        faker.helpers
            .multiple(() => fakeUser(passwordHash, userRole._id), { count: userCount })
            .map((user, i) =>
                values.admin && i === 0 ? { ...user, role: adminRole._id, isActive: true } : user,
            ),
    )

    // Dealt out in turn, so every user owns some
    const transactions = await transcationModel.insertMany(
        Array.from({ length: transactionCount }, (_, i) =>
            fakeTransaction(categories, users[i % users.length]._id),
        ),
        { throwOnValidationError: true },
    )

    console.log(
        `Seeded ${categories.length} categories, ${users.length} users, ${transactions.length} transactions`,
    )
    for (const user of users) {
        const owned = transactions.filter((tx) => user._id.equals(tx.userId)).length
        const notes = `${values.admin && user === users[0] ? '  (admin)' : ''}${user.isActive ? '' : '  (deactivated)'}`
        console.log(`  ${user.email}  ${owned} transactions${notes}`)
    }
} finally {
    await mongoose.disconnect()
}
