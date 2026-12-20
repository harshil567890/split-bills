import { MAX_AMOUNT } from '../shared/types.js'

export async function request<T>(path: string, options: {
  token?: string
  body?: object
  signal?: AbortSignal
  onUnauthorized?: () => void
} = {}): Promise<T> {
  const { token, body, signal, onUnauthorized } = options
  const headers = new Headers()
  if (body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('Could not reach the server. Try again.')
  }

  if (response.status === 401) onUnauthorized?.()
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The server is unavailable. Try again.')
  }
  const data = await response.json()
  if (!response.ok) throw new Error(data.message ?? 'The request failed.')
  return data
}

export function parseRupees(input: string, minimum: number): number {
  const match = /^([0-9]{1,6})(?:\.([0-9]{1,2}))?$/.exec(input.trim())
  if (!match) throw new Error('Enter a rupee amount with up to two decimal places.')
  const amount = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  if (amount < minimum || amount > MAX_AMOUNT) {
    throw new Error(`Enter an amount between ${rupees(minimum)} and ${rupees(MAX_AMOUNT)}.`)
  }
  return amount
}

const moneyFormat = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
})

export function rupees(amount: number) {
  return moneyFormat.format(amount / 100)
}

export function rupeeInput(amount: number) {
  return `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, '0')}`
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}
