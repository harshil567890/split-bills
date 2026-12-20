import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createApp } from './app.js'
import { initializeDatabase, openDatabase } from './db.js'
import { requiredJwtSecret } from './config.js'

const jwtSecret = requiredJwtSecret()
const port = Number(process.env.PORT || 3000)
const db = await openDatabase()
try {
  await initializeDatabase(db)
  const webDirectory = resolve('dist/client')
  const app = createApp(db, jwtSecret, existsSync(resolve(webDirectory, 'index.html')) ? webDirectory : undefined)
  const server = app.listen(port, '127.0.0.1', () => console.log(`API listening at http://127.0.0.1:${port}`))
  server.once('error', async (error) => {
    await db.close()
    console.error(error)
    process.exitCode = 1
  })
  const close = () => server.close(() => void db.close())
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
} catch (error) {
  await db.close()
  throw error
}
