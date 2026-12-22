// Guardrails for new features: every route is documented, and every module is tested.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import type { Router } from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'

import app from '../../src/app.ts'
import { openapiSpec } from '../../src/docs/swagger.ts'

const root = new URL('../../', import.meta.url)
const modules = readdirSync(new URL('src/modules/', root), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)

// "app.use('/api/x', xRouter)" lines in app.ts, matched to their import
const appSource = readFileSync(new URL('src/app.ts', root), 'utf8')
const imports = Object.fromEntries(
    [...appSource.matchAll(/import (\w+) from '\.\/(modules\/[^']+)'/g)].map((m) => [m[1], m[2]]),
)
const mounts = [...appSource.matchAll(/app\.use\('(\/api\/[^']+)', (\w+)\)/g)].map((m) => ({
    path: m[1],
    file: imports[m[2]],
}))

async function routesOf({ path, file }: { path: string; file: string }) {
    const { default: router } = (await import(new URL(`src/${file}`, root).href)) as { default: Router }
    return router.stack
        .flatMap((layer) => layer.route ?? [])
        .flatMap((route) =>
            // "methods" is missing from Express's types
            Object.keys((route as typeof route & { methods: object }).methods).map((method) => {
                const full = `${path}${route.path === '/' ? '' : route.path}`
                return `${method.toUpperCase()} ${full.replace(/:(\w+)/g, '{$1}')}`
            }),
        )
}

const documented = Object.entries(openapiSpec.paths).flatMap(([path, operations]) =>
    Object.keys(operations)
        .filter((key) => ['get', 'post', 'put', 'patch', 'delete'].includes(key))
        .map((method) => `${method.toUpperCase()} ${path}`),
)

describe('project rules', () => {
    it('documents every route in a .routes.yaml file, and nothing that does not exist', async () => {
        const routes = (await Promise.all(mounts.map(routesOf))).flat()
        expect(routes.toSorted()).toEqual(documented.toSorted())
    })

    it('mounts every module in app.ts', () => {
        expect(mounts.map((mount) => mount.file.split('/')[1]).toSorted()).toEqual(modules.toSorted())
    })

    it.each(modules)('has an integration test for the %s module', (name) => {
        expect(existsSync(new URL(`tests/integration/${name}.test.ts`, root))).toBe(true)
    })

    it('serves the API reference', async () => {
        const res = await request(app).get('/docs').expect(200)
        expect(res.text).toContain('Expense Tracker API')
        expect(res.headers['content-security-policy']).toContain("'nonce-")
    })
})
