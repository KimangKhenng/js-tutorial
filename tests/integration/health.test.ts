import request from 'supertest'
import { describe, expect, it } from 'vitest'

import app from '../../src/app.ts'

describe('health and app wiring', () => {
    it('reports a healthy server', async () => {
        const res = await request(app).get('/api/health').expect(200)
        expect(res.body).toEqual({ success: true, data: { message: 'Server is healthy!' } })
    })

    it('answers unknown routes with 404', async () => {
        const res = await request(app).get('/api/nope').expect(404)
        expect(res.body).toEqual({ success: false, error: 'Route not found' })
    })

    it('answers broken JSON with 400', async () => {
        const res = await request(app)
            .post('/api/categories')
            .set('Content-Type', 'application/json')
            .send('{"name":')
            .expect(400)
        expect(res.body).toEqual({ success: false, error: 'Invalid JSON' })
    })

    it('refuses a body over 10kb', async () => {
        const res = await request(app)
            .post('/api/categories')
            .send({ name: 'x'.repeat(11_000) })
            .expect(413)
        expect(res.body).toEqual({ success: false, error: 'request entity too large' })
    })

    it('sends security headers', async () => {
        const res = await request(app).get('/api/health').expect(200)
        expect(res.headers['content-security-policy']).toBeDefined()
        expect(res.headers['x-content-type-options']).toBe('nosniff')
    })
})
