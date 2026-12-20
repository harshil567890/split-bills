import { type FormEvent, useState } from 'react'
import { ArrowRight, ReceiptText } from 'lucide-react'
import { demoPassword, demoUsers } from '../shared/demo-users.js'
import type { Session } from '../shared/types.js'
import { errorMessage, request } from './api.js'

export function Login({ signIn }: { signIn: (session: Session) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError('')
    try {
      signIn(await request<Session>('/auth/login', { body: { email, password } }))
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="login-layout">
      <section className="login-intro" aria-label="About Split Bills">
        <div className="login-art" aria-hidden="true"><ReceiptText size={116} strokeWidth={1.05} /></div>
        <p>Share expenses.<br />See who owes what.</p>
      </section>
      <section className="login-content" aria-labelledby="login-title">
        <h1 id="login-title">Sign in</h1>
        <form onSubmit={submit} className="form-stack">
          <label>Email<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          {error && <p className="feedback error" role="alert">{error}</p>}
          <button className="primary" disabled={pending}>
            {pending ? 'Signing in…' : 'Sign in'} <ArrowRight size={17} aria-hidden="true" />
          </button>
        </form>
        <div className="demo">
          <h2>Use a demo account</h2>
          <div className="demo-options">
            {demoUsers.map((user) => (
              <button key={user.id} className="demo-button" type="button" disabled={pending} onClick={() => {
                setEmail(user.email)
                setPassword(demoPassword)
                setError('')
              }}>{user.name}</button>
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}
