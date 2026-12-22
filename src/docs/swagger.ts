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
            description: 'Express + MongoDB expense tracker.',
        },
        // Relative, so "try it" calls go to whichever host served the docs
        servers: [{ url: '/' }],
    },
    apis: [`${src}docs/*.yaml`, `${src}modules/*/routes/*.yaml`, `${src}modules/*/models/*.yaml`],
    // A broken YAML file stops the server instead of silently leaving a gap in the docs
    failOnErrors: true,
}) as OpenApiSpec

// Tags arrive in whatever order the files were found
openapiSpec.tags.sort((a, b) => a.name.localeCompare(b.name))
