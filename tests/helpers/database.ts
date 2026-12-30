import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { afterAll, beforeAll, beforeEach, inject } from 'vitest'

import { connectDB } from '../../src/db/index.ts'
import { ensureDefaultAccess } from '../../src/shared/authorization/access.ts'

// A separate database per test file, so files can run in parallel
export function testDatabaseUri() {
    const server = inject('mongoUri')
    // Without this check, a child process would fall back to the database in .env
    if (!server) throw new Error('No test MongoDB. Is globalSetup configured for this test project?')
    const uri = new URL(server)
    uri.pathname = `/test-${randomUUID()}`
    return uri.href
}

// Connects this test file to an empty database, and resets it to the default roles before every test
export function useTestDatabase() {
    beforeAll(async () => {
        process.env.MONGODB_URI = testDatabaseUri()
        await connectDB()
        // Unique indexes must exist before a test can expect a duplicate error
        await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
    })

    beforeEach(async () => {
        await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})))
        await ensureDefaultAccess()
        // Requests are counted in memory, which emptying the database does not clear. Imported
        // here, so a test file can set REDIS_URL before the limits are created.
        const { resetRateLimits } = await import('../../src/shared/middlewares/limits.ts')
        resetRateLimits()
    })

    afterAll(async () => {
        await mongoose.connection.dropDatabase()
        await mongoose.disconnect()
    })
}
