// The API reference (Scalar), mounted at /docs
import { randomBytes } from 'node:crypto'
import { Scalar } from '@scalar/express-api-reference'
import express, { type Response } from 'express'
import asyncHandler from 'express-async-handler'
import helmet from 'helmet'

import { rateLimits } from '../shared/middlewares/limits.ts'
import { openapiSpec } from './swagger.ts'

const SCALAR_CDN = 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.89.0'

const docsRouter = express.Router()

// Scalar needs a CDN script and an inline script, which helmet blocks by default.
// A new nonce on every request allows exactly those two, on this page only.
docsRouter.get(
    '/',
    rateLimits.docs,
    (req, res, next) => {
        res.locals.nonce = randomBytes(16).toString('base64')
        next()
    },
    helmet.contentSecurityPolicy({
        directives: {
            // helmet types this as a plain Node response, but Express passes its own
            scriptSrc: ["'self'", (req, res) => `'nonce-${(res as Response).locals.nonce}'`],
        },
    }),
    asyncHandler((req, res, next) => {
        Scalar({
            // Put into the page itself, so /docs is the only URL the docs need
            content: openapiSpec,
            pageTitle: 'Expense Tracker API',
            cdn: SCALAR_CDN,
            nonce: res.locals.nonce,
            // Keep the API description on this machine
            telemetry: false,
            agent: { disabled: true },
            mcp: { disabled: true },
            // Hides the toolbar with Share and Deploy, which upload the document
            showDeveloperTools: 'never',
            // Scalar says it reads nothing from the request, so its type takes no normal one
        })(req as never, res, next)
    }),
)

export default docsRouter
