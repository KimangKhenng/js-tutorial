import { defineConfig } from 'vitest/config'

// Signs the tokens in tests. Not the secret in .env.
// An empty REDIS_URL keeps dotenv from pointing a test at the Redis in .env.
const env = { JWT_SECRET: 'test-only-secret-of-32-characters-or-more', REDIS_URL: '' }

// Integration and e2e tests get a throwaway MongoDB and Redis. The first run downloads them.
const withDatabase = (name: string) => ({
    test: {
        name,
        include: [`tests/${name}/**/*.test.ts`],
        globalSetup: ['tests/setup/mongo.ts', 'tests/setup/redis.ts'],
        testTimeout: 30_000,
        hookTimeout: 120_000,
        env,
    },
})

export default defineConfig({
    test: {
        projects: [
            { test: { name: 'unit', include: ['tests/unit/**/*.test.ts'], env } },
            withDatabase('integration'),
            withDatabase('e2e'),
        ],
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts'],
            // server.ts and seed.ts run in child processes (tests/e2e), which coverage can't see.
            // data/store.ts is old sample data that nothing imports.
            exclude: ['src/server.ts', 'src/fixtures/seed.ts', 'src/data/**'],
            // Per file, so a new file without tests fails even if the average is high
            thresholds: { perFile: true, statements: 90, branches: 85, functions: 90, lines: 90 },
        },
    },
})
