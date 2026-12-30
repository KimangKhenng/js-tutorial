// A throwaway Redis for the test run. The first run downloads and compiles it.
import { RedisMemoryServer } from 'redis-memory-server'
import type { TestProject } from 'vitest/node'

// What inject('redisUrl') returns in a test
declare module 'vitest' {
    export interface ProvidedContext {
        redisUrl: string
    }
}

export async function startRedis() {
    const server = new RedisMemoryServer()
    const url = `redis://${await server.getHost()}:${await server.getPort()}`
    return { url, stop: () => server.stop() }
}

export default async function setup(project: TestProject) {
    const redis = await startRedis()
    project.provide('redisUrl', redis.url)
    return async () => {
        await redis.stop()
    }
}
