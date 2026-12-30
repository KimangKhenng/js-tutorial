// Builds the OpenAPI document from the YAML files that sit next to each route and model
import { fileURLToPath } from 'node:url'
import swaggerJsdoc from 'swagger-jsdoc'

const src = fileURLToPath(new URL('..', import.meta.url))

// swagger-jsdoc only promises an object. These are the parts we read.
interface OpenApiSpec {
    tags: { name: string }[]
    paths: Record<string, Record<string, unknown>>
}

export const openapiSpec = swaggerJsdoc({
    definition: {
        openapi: '3.0.3',
        info: {
            title: 'Expense Tracker API',
            version: '1.0.0',
            description: [
                'Express + MongoDB expense tracker.',
                '**Logging in:** register or log in, then send the access token as `Authorization: Bearer <token>`. It lasts 15 minutes. `POST /api/auth/refresh` gives a new one using the refresh token cookie.',
                '**Access:** your role says which actions you may take, on your `own` data or on `any`. Roles and permissions are kept in the database, and there are no routes to manage them.',
                'By default a `user` works with their own transactions, categories and account, and can read shared categories. An `admin` can do everything.',
                '**Rate limits:** there is a limit for the whole API, for each resource and for each endpoint. Going over one answers 429 with a `Retry-After` header. Responses carry GitHub’s headers (`x-ratelimit-limit`, `-remaining`, `-used`, `-reset` in seconds since 1970, and `-resource`) for the limit that will be reached first.',
                'Keys starting with `$` are removed from the body and query before they are read. Values may contain it.',
                'A missing action answers 403. Another user’s transaction or personal category answers 404, as if it did not exist.',
            ].join('\n\n'),
        },
        // Relative, so "try it" calls go to whichever host served the docs
        servers: [{ url: '/' }],
        // Every route needs a token, unless its YAML says "security: []"
        security: [{ bearerAuth: [] }],
    },
    apis: [`${src}docs/*.yaml`, `${src}modules/*/routes/*.yaml`, `${src}modules/*/models/*.yaml`],
    // A broken YAML file stops the server instead of silently leaving a gap in the docs
    failOnErrors: true,
}) as OpenApiSpec

// Tags arrive in whatever order the files were found
openapiSpec.tags.sort((a, b) => a.name.localeCompare(b.name))
