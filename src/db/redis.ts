import { createClient } from 'redis'

// Only with REDIS_URL set. Without it, each server keeps its own counts in memory.
export const redis = process.env.REDIS_URL
    ? createClient({
          url: process.env.REDIS_URL,
          // While disconnected, fail a command at once instead of holding the request
          disableOfflineQueue: true,
      })
    : undefined

// Without a listener, a lost connection would stop the server. The client reconnects by itself.
redis?.on('error', (error) => console.error('Redis error:', String(error)))

// Connected here, not in server.ts: the rate limit store sends commands as soon as it is created
await redis?.connect()
