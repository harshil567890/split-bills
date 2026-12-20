import { Pool, type PoolClient } from 'pg'
import type { Database, Queryable } from './database.js'

function postgresQueries(client: Pool | PoolClient): Queryable {
  return {
    query: <Row extends object>(sql: string, values?: unknown[]) => client.query<Row>(sql, values),
    exec: (sql) => client.query(sql),
  }
}

export function openHostedDatabase(connectionString: string | undefined): Database {
  if (!connectionString) throw new Error('Set DATABASE_URL to a hosted Postgres connection string.')

  const pool = new Pool({
    connectionString,
    max: 3,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
  })
  pool.on('error', (error) => console.error('An idle Postgres connection failed.', error))

  return {
    ...postgresQueries(pool),
    async transaction(execute) {
      const client = await pool.connect()
      let rollbackError: Error | undefined
      try {
        await client.query('BEGIN')
        const result = await execute(postgresQueries(client))
        await client.query('COMMIT')
        return result
      } catch (error) {
        try {
          await client.query('ROLLBACK')
        } catch (failure) {
          rollbackError = failure as Error
        }
        throw error
      } finally {
        client.release(rollbackError)
      }
    },
    close: () => pool.end(),
  }
}
