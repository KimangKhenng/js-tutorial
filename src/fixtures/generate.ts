// Fake data that matches the mongoose models. Nothing here touches the database.
import { faker } from '@faker-js/faker'
import type { Types } from 'mongoose'

// name: [type, smallest amount, biggest amount]
// Amounts are whole numbers because the API validator only accepts integers
export const CATEGORIES: Record<string, [type: 'income' | 'expense', min: number, max: number]> = {
    Salary: ['income', 1500, 4000],
    Freelance: ['income', 100, 1500],
    Gift: ['income', 20, 300],
    Housing: ['expense', 300, 1200],
    Food: ['expense', 3, 120],
    Utilities: ['expense', 15, 150],
    Transport: ['expense', 2, 80],
    Entertainment: ['expense', 5, 200],
    Health: ['expense', 10, 400],
}

export function fakeCategories() {
    return Object.keys(CATEGORIES).map((name) => ({ name }))
}

export function fakeUser(passwordHash: string, role: Types.ObjectId) {
    const firstName = faker.person.firstName()
    const lastName = faker.person.lastName()
    // The random ending keeps username and email unique, even across runs
    const username = `${firstName
        .toLowerCase()
        .replace(/[^a-z]/g, '')
        .slice(0, 20)}_${faker.string.alphanumeric({ length: 6, casing: 'lower' })}`

    return {
        username,
        // example.com is reserved, so no real person can receive mail sent to it
        email: `${username}@example.com`,
        passwordHash,
        firstName,
        lastName,
        dateOfBirth: faker.date.birthdate({ mode: 'age', min: 18, max: 70 }),
        phoneNumber: faker.phone.number({ style: 'international' }),
        address: {
            street: faker.location.streetAddress(),
            city: faker.location.city(),
            state: faker.location.state(),
            postalCode: faker.location.zipCode(),
            country: faker.location.country(),
        },
        role,
        isActive: faker.datatype.boolean({ probability: 0.9 }),
    }
}

// categories: saved documents, so each one has an _id and a name from CATEGORIES. userId: the owner.
export function fakeTransaction(categories: { _id: Types.ObjectId; name: string }[], userId: Types.ObjectId) {
    const category = faker.helpers.arrayElement(categories)
    const [type, min, max] = CATEGORIES[category.name]
    const createdAt = faker.date.recent({ days: 90 })

    return {
        description:
            type === 'income'
                ? `${category.name} from ${faker.company.name()}`
                : faker.commerce.productName(),
        amount: faker.number.int({ min, max }),
        type,
        categoryId: category._id,
        userId,
        // Spread over the last 90 days so sorting by createdAt shows something
        createdAt,
        updatedAt: createdAt,
    }
}
