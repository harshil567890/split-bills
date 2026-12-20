import 'dotenv/config'
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import bcrypt from 'bcryptjs'
import { demoPassword, demoUsers } from '../shared/demo-users.js'
import type { Database } from './database.js'
import { openHostedDatabase } from './postgres.js'

export async function openDatabase(): Promise<Database> {
  if (process.env.DATABASE_URL) return openHostedDatabase(process.env.DATABASE_URL)

  const path = resolve(process.env.DB_PATH || '.data/postgres')
  await mkdir(dirname(path), { recursive: true })
  return new PGlite(path)
}

export async function initializeDatabase(db: Database) {
  await db.transaction(async (tx) => {
    await tx.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id text PRIMARY KEY,
        name text NOT NULL,
        email text NOT NULL UNIQUE,
        password_hash text NOT NULL
      );

      CREATE TABLE IF NOT EXISTS groups (
        id uuid PRIMARY KEY,
        name text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS group_members (
        group_id uuid NOT NULL REFERENCES groups(id),
        user_id text NOT NULL REFERENCES users(id),
        PRIMARY KEY (group_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS group_members_user_idx ON group_members(user_id);

      CREATE TABLE IF NOT EXISTS expenses (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        group_id uuid NOT NULL,
        description text NOT NULL,
        amount integer NOT NULL CHECK (amount BETWEEN 100 AND 10000000),
        paid_by text NOT NULL,
        shares jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        FOREIGN KEY (group_id, paid_by) REFERENCES group_members(group_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS expenses_group_idx ON expenses(group_id, created_at DESC, id DESC);

      CREATE TABLE IF NOT EXISTS settlements (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        group_id uuid NOT NULL,
        sender text NOT NULL,
        recipient text NOT NULL,
        amount integer NOT NULL CHECK (amount BETWEEN 1 AND 10000000),
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (sender <> recipient),
        FOREIGN KEY (group_id, sender) REFERENCES group_members(group_id, user_id),
        FOREIGN KEY (group_id, recipient) REFERENCES group_members(group_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS settlements_group_idx ON settlements(group_id, created_at DESC, id DESC);
    `)

    const { rows } = await tx.query<{ id: string }>('SELECT id FROM users')
    const existingIds = new Set(rows.map(({ id }) => id))

    for (const user of demoUsers) {
      if (existingIds.has(user.id)) continue
      const passwordHash = await bcrypt.hash(demoPassword, 10)
      await tx.query('INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
        [user.id, user.name, user.email, passwordHash])
    }
  })
}
