import type { IncomingMessage, ServerResponse } from 'node:http'
import { createApp } from '../server/app.js'
import { requiredJwtSecret } from '../server/config.js'
import { openHostedDatabase } from '../server/postgres.js'

const jwtSecret = requiredJwtSecret()
const db = openHostedDatabase(process.env.DATABASE_URL)
const app = createApp(db, jwtSecret)

export default function handler(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? '/', 'http://localhost')
  if (url.pathname === '/api/handler') {
    const path = url.searchParams.get('__api_path')
    if (path) {
      url.searchParams.delete('__api_path')
      request.url = `/api/${path}${url.search}`
    }
  }
  app(request, response)
}
