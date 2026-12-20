import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import express, { type ErrorRequestHandler } from 'express'
import jwt from 'jsonwebtoken'
import { MAX_AMOUNT, MIN_EXPENSE, type Expense, type GroupSummary, type Settlement, type User } from '../shared/types.js'
import { calculateBalances, splitAmount, suggestPayments } from './money.js'
import type { Database, Queryable } from './database.js'

const issuer = 'split-bills'
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

function requiredText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `${label} must have 1–${maxLength} characters.`)
  }
  return value.trim()
}

function requiredAmount(value: unknown, minimum: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > MAX_AMOUNT) {
    throw new HttpError(400, `Amount must be an integer from ${minimum} to ${MAX_AMOUNT} paise.`)
  }
  return value
}

async function getMemberGroup(db: Queryable, id: string, userId: string) {
  if (!uuidPattern.test(id)) throw new HttpError(404, 'Group not found.')
  const { rows: [group] } = await db.query<{ id: string; name: string }>(
    'SELECT id, name FROM groups WHERE id = $1', [id],
  )
  if (!group) throw new HttpError(404, 'Group not found.')

  const { rows: members } = await db.query<User>(`
    SELECT users.id, users.name FROM users
    JOIN group_members ON users.id = group_members.user_id
    WHERE group_members.group_id = $1 ORDER BY users.id
  `, [id])
  if (!members.some((member) => member.id === userId)) {
    throw new HttpError(403, 'Only group members can access this group.')
  }
  return { ...group, members, memberCount: members.length }
}

export function createApp(db: Database, jwtSecret: string, webDirectory?: string) {
  const app = express()
  const api = express.Router()
  app.disable('x-powered-by')
  api.use(express.json({ limit: '16kb' }))

  api.get('/health', async (_req, res) => {
    await db.query('SELECT 1')
    res.json({ status: 'ok' })
  })

  api.post('/auth/login', async (req, res) => {
    const email = requiredText(req.body?.email, 'Email', 254).toLowerCase()
    const password = req.body?.password
    if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 72) {
      throw new HttpError(400, 'Enter a password of up to 72 bytes.')
    }

    const { rows: [user] } = await db.query<User & { passwordHash: string }>(
      'SELECT id, name, password_hash AS "passwordHash" FROM users WHERE email = $1', [email],
    )
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new HttpError(401, 'Email or password is incorrect.')
    }

    const expires = Math.floor(Date.now() / 1000) + 2 * 60 * 60
    const token = jwt.sign({ exp: expires }, jwtSecret, { algorithm: 'HS256', issuer, subject: user.id })
    res.json({ token, user: { id: user.id, name: user.name }, expiresAt: expires * 1000 })
  })

  api.use(['/users', '/groups'], (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.get('authorization') ?? '')?.[1]
    if (!token) throw new HttpError(401, 'Sign in to continue.')

    try {
      const claims = jwt.verify(token, jwtSecret, { algorithms: ['HS256'], issuer })
      if (typeof claims === 'string' || typeof claims.sub !== 'string') throw new Error('Missing subject')
      res.locals.userId = claims.sub
    } catch {
      throw new HttpError(401, 'Your session is invalid or has expired. Sign in again.')
    }
    next()
  })

  api.get('/users', async (_req, res) => {
    const { rows } = await db.query<User>('SELECT id, name FROM users ORDER BY id')
    res.json(rows)
  })

  api.get('/groups', async (_req, res) => {
    const { rows } = await db.query<GroupSummary>(`
      SELECT groups.id, groups.name, COUNT(members.user_id)::int AS "memberCount"
      FROM groups
      JOIN group_members mine ON mine.group_id = groups.id AND mine.user_id = $1
      JOIN group_members members ON members.group_id = groups.id
      GROUP BY groups.id
      ORDER BY groups.created_at DESC, groups.id
    `, [res.locals.userId])
    res.json(rows)
  })

  api.post('/groups', async (req, res) => {
    const name = requiredText(req.body?.name, 'Group name', 80)
    const requestedIds: unknown = req.body?.memberIds
    if (!Array.isArray(requestedIds) || requestedIds.some((id) => typeof id !== 'string' || !id)) {
      throw new HttpError(400, 'Choose members using their user IDs.')
    }

    const memberIds = [...new Set<string>([res.locals.userId, ...requestedIds])]
    if (memberIds.length < 2) throw new HttpError(400, 'A group needs at least two different members.')

    const { rows: users } = await db.query<User>('SELECT id, name FROM users WHERE id = ANY($1::text[])', [memberIds])
    if (users.length !== memberIds.length) throw new HttpError(400, 'One or more selected users do not exist.')

    const id = randomUUID()
    await db.transaction(async (tx) => {
      await tx.query('INSERT INTO groups (id, name) VALUES ($1, $2)', [id, name])
      await tx.query('INSERT INTO group_members (group_id, user_id) SELECT $1, unnest($2::text[])', [id, memberIds])
    })
    res.status(201).json({ id, name, memberCount: memberIds.length })
  })

  api.get('/groups/:id', async (req, res) => {
    const detail = await db.transaction(async (tx) => {
      const group = await getMemberGroup(tx, req.params.id, res.locals.userId)
      const { rows: expenses } = await tx.query<Expense>(`
        SELECT id, description, amount, paid_by AS "paidBy", created_at AS "createdAt", shares
        FROM expenses WHERE group_id = $1 ORDER BY created_at DESC, id DESC
      `, [group.id])
      const { rows: settlements } = await tx.query<Settlement>(`
        SELECT id, sender AS "from", recipient AS "to", amount, created_at AS "createdAt"
        FROM settlements WHERE group_id = $1 ORDER BY created_at DESC, id DESC
      `, [group.id])
      const balances = calculateBalances(group.members.map(({ id }) => id), expenses, settlements)
      const members = group.members.map((member) => ({ ...member, balance: balances[member.id] }))

      return { ...group, members, expenses, settlements, suggestions: suggestPayments(balances) }
    })
    res.json(detail)
  })

  api.post('/groups/:id/expenses', async (req, res) => {
    const group = await getMemberGroup(db, req.params.id, res.locals.userId)
    const description = requiredText(req.body?.description, 'Description', 120)
    const amount = requiredAmount(req.body?.amount, MIN_EXPENSE)
    const paidBy = req.body?.paidBy
    const memberIds = group.members.map(({ id }) => id)
    if (!memberIds.includes(paidBy)) throw new HttpError(400, 'The payer must be a group member.')

    const shares = splitAmount(amount, memberIds)
    const { rows: [expense] } = await db.query<Expense>(`
      INSERT INTO expenses (group_id, description, amount, paid_by, shares)
      VALUES ($1, $2, $3, $4, $5::jsonb)
      RETURNING id, description, amount, paid_by AS "paidBy", created_at AS "createdAt", shares
    `, [group.id, description, amount, paidBy, JSON.stringify(shares)])
    res.status(201).json(expense)
  })

  api.post('/groups/:id/settlements', async (req, res) => {
    const group = await getMemberGroup(db, req.params.id, res.locals.userId)
    const { from, to } = req.body ?? {}
    const amount = requiredAmount(req.body?.amount, 1)
    const memberIds = group.members.map(({ id }) => id)
    if (from === to || !memberIds.includes(from) || !memberIds.includes(to)) {
      throw new HttpError(400, 'Choose two different group members.')
    }

    const { rows: [settlement] } = await db.query<Settlement>(`
      INSERT INTO settlements (group_id, sender, recipient, amount)
      VALUES ($1, $2, $3, $4)
      RETURNING id, sender AS "from", recipient AS "to", amount, created_at AS "createdAt"
    `, [group.id, from, to, amount])
    res.status(201).json(settlement)
  })

  const notFound = (_req: express.Request, _res: express.Response, next: express.NextFunction) =>
    next(new HttpError(404, 'Endpoint not found.'))
  app.use('/api', api, notFound)
  app.use(api)
  app.use(['/auth', '/groups', '/users'], notFound)

  if (webDirectory) {
    app.use(express.static(webDirectory))
    app.get(['/login', '/group/:id'], (_req, res) => res.sendFile('index.html', { root: webDirectory }))
  }
  app.use(notFound)

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof HttpError) return void res.status(error.status).json({ message: error.message })
    if (error.type === 'entity.parse.failed') return void res.status(400).json({ message: 'Send valid JSON.' })
    if (error.type === 'entity.too.large') return void res.status(413).json({ message: 'Request body is too large.' })
    console.error(error)
    res.status(500).json({ message: 'Something went wrong. Try again.' })
  }
  app.use(handleError)

  return app
}
