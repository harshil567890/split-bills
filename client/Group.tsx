import { type FormEvent, useEffect, useRef, useState } from 'react'
import { ArrowDownRight, ArrowLeft, ArrowRight, Plus, ReceiptText } from 'lucide-react'
import { Link } from 'react-router'
import { MIN_EXPENSE, type GroupDetail, type Session, type Transfer } from '../shared/types.js'
import { errorMessage, parseRupees, request, rupeeInput, rupees } from './api.js'

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export function Group({ id, session, signOut }: { id: string; session: Session; signOut: () => void }) {
  const [group, setGroup] = useState<GroupDetail>()
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>()
  const [action, setAction] = useState<'expenses' | 'settlements'>('expenses')
  const [description, setDescription] = useState('')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [paidBy, setPaidBy] = useState(session.user.id)
  const [from, setFrom] = useState(session.user.id)
  const [to, setTo] = useState('')
  const [settlementAmount, setSettlementAmount] = useState('')
  const actionPanel = useRef<HTMLElement>(null)
  const endpoint = `/groups/${id}`
  const token = session.token

  useEffect(() => {
    const controller = new AbortController()
    request<GroupDetail>(endpoint, { token, signal: controller.signal, onUnauthorized: signOut })
      .then((data) => {
        if (!controller.signal.aborted) setGroup(data)
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(error))
      })
    return () => controller.abort()
  }, [endpoint, token, signOut, attempt])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setFeedback(undefined)
    const isExpense = action === 'expenses'
    const options = { token, onUnauthorized: signOut }

    try {
      const body = isExpense
        ? { description, amount: parseRupees(expenseAmount, MIN_EXPENSE), paidBy }
        : { from, to, amount: parseRupees(settlementAmount, 1) }
      await request(`${endpoint}/${action}`, { ...options, body })
    } catch (error) {
      setFeedback({ message: errorMessage(error), error: true })
      setPending(false)
      return
    }

    if (isExpense) {
      setDescription('')
      setExpenseAmount('')
    } else {
      setSettlementAmount('')
    }

    try {
      setGroup(await request<GroupDetail>(endpoint, options))
      setLoadError('')
      setFeedback({ message: isExpense ? 'Expense added.' : 'Settlement recorded.', error: false })
    } catch (error) {
      setLoadError(`Saved, but the group could not refresh. ${errorMessage(error)}`)
    } finally {
      setPending(false)
    }
  }

  function openSettlement(suggestion: Transfer) {
    setAction('settlements')
    setFeedback(undefined)
    setFrom(suggestion.from)
    setTo(suggestion.to)
    setSettlementAmount(rupeeInput(suggestion.amount))
    actionPanel.current?.focus()
  }

  const memberName = (memberId: string) => group?.members.find(({ id }) => id === memberId)?.name ?? memberId

  return (
    <main className="workspace">
      <Link className="back-link" to="/"><ArrowLeft size={16} aria-hidden="true" /> My groups</Link>
      {loadError && (
        <div className="load-error">
          <p className="feedback error" role="alert">{loadError}</p>
          <button className="secondary" onClick={() => {
            setLoadError('')
            setAttempt((current) => current + 1)
          }}>Refresh group</button>
        </div>
      )}
      {!group && !loadError && <p className="empty" role="status">Loading group…</p>}
      {group && (
        <>
          <div className="page-heading">
            <div><h1>{group.name}</h1><p>{group.memberCount} members</p></div>
            <a className="secondary mobile-action" href="#group-actions">Group actions <ArrowDownRight size={16} aria-hidden="true" /></a>
          </div>
          <div className="workspace-grid">
            <div className="group-content">
              <section>
                <h2>Balances</h2>
                <ul className="detail-list balance-list">
                  {group.members.map((member) => (
                    <li key={member.id}>
                      <span className="avatar" aria-hidden="true">{member.name[0]}</span>
                      <span className="row-label"><strong>{member.name}</strong>{member.id === session.user.id && <small>You</small>}</span>
                      <span className={member.balance > 0 ? 'positive amount' : member.balance < 0 ? 'negative amount' : 'amount'}>
                        <strong>{rupees(member.balance)}</strong>
                        <small>{member.balance > 0 ? 'Gets back' : member.balance < 0 ? 'Owes' : 'Settled'}</small>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <section>
                <h2>Who pays whom</h2>
                {group.suggestions.length === 0
                  ? <p className="empty">Everyone is settled up.</p>
                  : <ul className="detail-list">
                    {group.suggestions.map((suggestion) => (
                      <li key={`${suggestion.from}-${suggestion.to}`}>
                        <span className="row-label">{memberName(suggestion.from)} pays {memberName(suggestion.to)}</span>
                        <strong className="amount">{rupees(suggestion.amount)}</strong>
                        <button className="secondary compact" type="button" disabled={pending} onClick={() => openSettlement(suggestion)}>Use</button>
                      </li>
                    ))}
                  </ul>}
              </section>
              <section>
                <h2>Expenses</h2>
                {group.expenses.length === 0
                  ? <p className="empty">No expenses yet.</p>
                  : <ul className="detail-list">
                    {group.expenses.map((expense) => (
                      <li key={expense.id}>
                        <span className="group-icon"><ReceiptText size={17} aria-hidden="true" /></span>
                        <span className="row-label"><strong>{expense.description}</strong><small>Paid by {memberName(expense.paidBy)} · {dateFormat.format(new Date(expense.createdAt))}</small></span>
                        <strong className="amount">{rupees(expense.amount)}</strong>
                      </li>
                    ))}
                  </ul>}
              </section>
              {group.settlements.length > 0 && (
                <section>
                  <h2>Settlements</h2>
                  <ul className="detail-list">
                    {group.settlements.map((settlement) => (
                      <li key={settlement.id}>
                        <span className="group-icon"><ArrowRight size={17} aria-hidden="true" /></span>
                        <span className="row-label"><strong>{memberName(settlement.from)} paid {memberName(settlement.to)}</strong><small>{dateFormat.format(new Date(settlement.createdAt))}</small></span>
                        <strong className="amount">{rupees(settlement.amount)}</strong>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            <section className="action-panel" id="group-actions" tabIndex={-1} ref={actionPanel} aria-label={action === 'expenses' ? 'Add expense' : 'Settle up'}>
              <div className="action-switch" aria-label="Group actions">
                {(['expenses', 'settlements'] as const).map((choice) => (
                  <button type="button" key={choice} aria-pressed={action === choice} disabled={pending} onClick={() => {
                    setAction(choice)
                    setFeedback(undefined)
                  }}>{choice === 'expenses' ? 'Add expense' : 'Settle up'}</button>
                ))}
              </div>
              <form className="form-stack" onSubmit={submit} key={action}>
                {action === 'expenses' ? (
                  <>
                    <label>Description<input required maxLength={120} value={description} placeholder="Dinner" onChange={(event) => setDescription(event.target.value)} /></label>
                    <label>Amount (₹)<input required inputMode="decimal" maxLength={9} placeholder="0.00" value={expenseAmount} onChange={(event) => setExpenseAmount(event.target.value)} /></label>
                    <label>Paid by<select value={paidBy} onChange={(event) => setPaidBy(event.target.value)}>
                      {group.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                    </select></label>
                  </>
                ) : (
                  <>
                    <label>From<select value={from} onChange={(event) => {
                      setFrom(event.target.value)
                      if (to === event.target.value) setTo('')
                    }}>
                      {group.members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                    </select></label>
                    <label>To<select required value={to} onChange={(event) => setTo(event.target.value)}>
                      <option value="">Choose a member</option>
                      {group.members.filter((member) => member.id !== from).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                    </select></label>
                    <label>Amount (₹)<input required inputMode="decimal" maxLength={9} placeholder="0.00" value={settlementAmount} onChange={(event) => setSettlementAmount(event.target.value)} /></label>
                  </>
                )}
                {feedback && <p className={`feedback ${feedback.error ? 'error' : 'success'}`} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
                <button className="primary" disabled={pending}>
                  {pending ? 'Saving…' : action === 'expenses' ? 'Add expense' : 'Record settlement'}
                  {action === 'expenses' ? <Plus size={17} aria-hidden="true" /> : <ArrowDownRight size={17} aria-hidden="true" />}
                </button>
              </form>
            </section>
          </div>
        </>
      )}
    </main>
  )
}
