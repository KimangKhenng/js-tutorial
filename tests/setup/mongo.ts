// A throwaway MongoDB for the test run. Tests never touch the database in .env.
import { MongoMemoryServer } from 'mongodb-memory-server'
import type { TestProject } from 'vitest/node'

// What inject('mongoUri') returns in a test
declare module 'vitest' {
    export interface ProvidedContext {
        mongoUri: string
    }
}

export default async function setup(project: TestProject) {
    const mongo = await MongoMemoryServer.create()
    project.provide('mongoUri', mongo.getUri())
    return async () => {
        await mongo.stop()
    }
}
