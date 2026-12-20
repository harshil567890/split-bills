import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Navigate, Route, Routes, useParams } from 'react-router'
import { LogOut, Split } from 'lucide-react'
import type { Session } from '../shared/types.js'
import { Login } from './Login.js'
import { Groups } from './Groups.js'
import { Group } from './Group.js'
import './styles.css'

const sessionKey = 'split-bills-session'

function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(sessionKey)
    if (!raw) return null
    const session = JSON.parse(raw) as Session
    if (typeof session.token === 'string' && typeof session.user?.id === 'string' && session.expiresAt > Date.now()) {
      return session
    }
    sessionStorage.removeItem(sessionKey)
  } catch {
    // A corrupt or inaccessible stored session can be replaced at sign-in.
  }
  return null
}

function GroupRoute(props: { session: Session; signOut: () => void }) {
  const { id } = useParams()
  return id ? <Group key={id} id={id} {...props} /> : <Navigate to="/" replace />
}

function App() {
  const [session, setSession] = useState(readSession)
  const signOut = useCallback(() => {
    sessionStorage.removeItem(sessionKey)
    setSession(null)
  }, [])

  useEffect(() => {
    if (!session) return
    const timer = window.setTimeout(signOut, Math.max(0, session.expiresAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [session, signOut])

  function signIn(nextSession: Session) {
    sessionStorage.setItem(sessionKey, JSON.stringify(nextSession))
    setSession(nextSession)
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link className="wordmark" to="/" aria-label="Split Bills home">
            <span className="mark"><Split size={19} aria-hidden="true" /></span>
            Split Bills
          </Link>
          {session && (
            <div className="account">
              <span className="avatar" aria-hidden="true">{session.user.name.slice(0, 1)}</span>
              <span>{session.user.name}</span>
              <button className="quiet-button" type="button" onClick={signOut}>
                <LogOut size={16} aria-hidden="true" /> <span className="sign-out-label">Sign out</span>
              </button>
            </div>
          )}
        </div>
      </header>
      <Routes>
        <Route path="/login" element={session ? <Navigate to="/" replace /> : <Login signIn={signIn} />} />
        <Route path="/" element={session ? <Groups session={session} signOut={signOut} /> : <Navigate to="/login" replace />} />
        <Route path="/group/:id" element={session ? <GroupRoute session={session} signOut={signOut} /> : <Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>,
)
