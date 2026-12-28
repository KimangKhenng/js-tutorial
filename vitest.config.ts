import { defineConfig } from 'vitest/config'

// Signs the tokens in tests. Not the secret in .env.
const env = { JWT_SECRET: 'test-only-secret-of-32-characters-or-more' }

// Integration and e2e tests share one in-memory MongoDB. The first run downloads it.
const withDatabase = (name: string) => ({
    test: {
        name,
        include: [`tests/${name}/**/*.test.ts`],
        globalSetup: 'tests/setup/mongo.ts',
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
