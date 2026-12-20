import { createApp } from '../server/app.js'
import { requiredJwtSecret } from '../server/config.js'
import { openHostedDatabase } from '../server/postgres.js'

const jwtSecret = requiredJwtSecret()
const db = openHostedDatabase(process.env.DATABASE_URL)

export default createApp(db, jwtSecret)
