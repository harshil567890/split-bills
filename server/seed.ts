import { initializeDatabase, openDatabase } from './db.js'

if (process.argv.includes('--hosted') && !process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL before seeding hosted Postgres.')
}

const db = await openDatabase()
try {
  await initializeDatabase(db)
  console.log('Database schema and three demo users are ready.')
} finally {
  await db.close()
}
