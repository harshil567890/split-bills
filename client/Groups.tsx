import { type FormEvent, useEffect, useState } from 'react'
import { ArrowDownRight, ArrowRight, Plus, Users } from 'lucide-react'
import { Link } from 'react-router'
import type { GroupSummary, Session, User } from '../shared/types.js'
import { errorMessage, request } from './api.js'

export function Groups({ session, signOut }: { session: Session; signOut: () => void }) {
  const [groups, setGroups] = useState<GroupSummary[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [name, setName] = useState('')
  const [members, setMembers] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [loadError, setLoadError] = useState('')
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>()

  useEffect(() => {
    const controller = new AbortController()
    const options = { token: session.token, signal: controller.signal, onUnauthorized: signOut }
    Promise.all([request<GroupSummary[]>('/groups', options), request<User[]>('/users', options)])
      .then(([groupList, userList]) => {
        if (controller.signal.aborted) return
        setGroups(groupList)
        setUsers(userList)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [session.token, signOut, attempt])

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setFeedback(undefined)
    try {
      const group = await request<GroupSummary>('/groups', {
        token: session.token,
        body: { name, memberIds: members },
        onUnauthorized: signOut,
      })
      setGroups((current) => [group, ...current])
      setName('')
      setMembers([])
      setFeedback({ message: `${group.name} created.`, error: false })
    } catch (error) {
      setFeedback({ message: errorMessage(error), error: true })
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="workspace">
      <div className="page-heading">
        <h1>My groups</h1>
        <a className="secondary jump-link" href="#create-group"><Plus size={17} aria-hidden="true" /> Create group</a>
      </div>
      {loadError && (
        <div className="load-error">
          <p className="feedback error" role="alert">{loadError}</p>
          <button className="secondary" onClick={() => {
            setLoadError('')
            setLoading(true)
            setAttempt((current) => current + 1)
          }}>Try again</button>
        </div>
      )}
      <div className="workspace-grid">
        <section aria-label="Your groups">
          {loading && <p className="empty" role="status">Loading groups…</p>}
          {!loading && !loadError && groups.length === 0 && (
            <div className="empty with-icon">
              <Users size={29} strokeWidth={1.6} aria-hidden="true" />
              <div><strong>No groups yet</strong><p>Create a group to start sharing expenses.</p></div>
            </div>
          )}
          <ul className="group-list">
            {groups.map((group) => (
              <li key={group.id}>
                <Link to={`/group/${group.id}`} className="group-link">
                  <span className="group-icon"><Users size={20} aria-hidden="true" /></span>
                  <span className="group-label"><strong>{group.name}</strong><small>{group.memberCount} members</small></span>
                  <ArrowRight size={19} className="row-arrow" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="action-panel" id="create-group">
          <h2>Create group <ArrowDownRight size={21} aria-hidden="true" /></h2>
          <form className="form-stack" onSubmit={create}>
            <label>Group name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Goa Trip" required maxLength={80} /></label>
            <fieldset disabled={pending || loading || Boolean(loadError)}>
              <legend>Members</legend>
              <p className="form-hint">You’re included. Pick at least one other person.</p>
              <div className="member-picker">
                {users.filter(({ id }) => id !== session.user.id).map((user) => (
                  <label className="checkbox-label" key={user.id}>
                    <input type="checkbox" checked={members.includes(user.id)} onChange={(event) => {
                      const checked = event.target.checked
                      setMembers((current) => checked ? [...current, user.id] : current.filter((id) => id !== user.id))
                    }} />
                    {user.name}
                  </label>
                ))}
              </div>
            </fieldset>
            {feedback && <p className={`feedback ${feedback.error ? 'error' : 'success'}`} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
            <button className="primary" disabled={pending || loading || Boolean(loadError)}>
              {pending ? 'Creating…' : 'Create group'} <Plus size={17} aria-hidden="true" />
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}
