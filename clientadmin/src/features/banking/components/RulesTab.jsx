import { useEffect, useMemo, useState } from 'react'
import { bankingApi } from '@/features/banking/api.js'
import { money } from '@/features/finance/utils.js'
import { ledgerApi } from '@/features/finance/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

const EMPTY_FORM = {
  name: '',
  money_account_id: '',
  direction: '',
  text_contains: '',
  amount_min: '',
  amount_max: '',
  priority: '100',
  ledger_account_id: '',
  memo: '',
  apply_automatically: false,
  is_active: true,
}

const MONEY_SUB_TYPES = new Set(['bank', 'cash', 'card', 'gateway'])
const DISALLOWED_KEYS = new Set(['receivables', 'payables'])

export default function RulesTab({ canWrite, prefill, onPrefillConsumed }) {
  const { orgId } = useActiveOrg()
  const rulesQuery = useQuery(
    ['banking-rules', orgId],
    ({ signal }) => bankingApi.rules(orgId, {}, { signal }),
    { enabled: Boolean(orgId) },
  )
  const accountsQuery = useLookup(
    ['banking-accounts', orgId],
    ({ signal }) => bankingApi.accounts(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const ledgerQuery = useLookup(
    ['finance-ledger-accounts', orgId],
    ({ signal }) => ledgerApi.accounts(orgId, { activeOnly: true }, { signal }),
    { enabled: Boolean(orgId) },
  )

  const [editing, setEditing] = useState(null) // null | 'new' | rule
  const [form, setForm] = useState(EMPTY_FORM)
  const [busy, setBusy] = useState(false)
  const [applyReport, setApplyReport] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (prefill && canWrite) {
      setForm({ ...EMPTY_FORM, ...prefill })
      setEditing('new')
      if (onPrefillConsumed) onPrefillConsumed()
    }
  }, [prefill, canWrite, onPrefillConsumed])

  const rules = rulesQuery.data?.data ?? []
  const accounts = accountsQuery.data?.data ?? []
  const targetAccounts = useMemo(
    () =>
      (ledgerQuery.data?.data ?? []).filter(
        (a) =>
          a.is_active &&
          !DISALLOWED_KEYS.has(a.system_key) &&
          !(MONEY_SUB_TYPES.has(a.sub_type) && (a.account_type === 'asset' || a.account_type === 'liability')),
      ),
    [ledgerQuery.data],
  )

  function openNew() {
    setError(null)
    setForm(EMPTY_FORM)
    setEditing('new')
  }

  function openEdit(rule) {
    setError(null)
    setForm({
      name: rule.name || '',
      money_account_id: rule.money_account_id || '',
      direction: rule.direction || '',
      text_contains: rule.text_contains || '',
      amount_min: rule.amount_min ?? '',
      amount_max: rule.amount_max ?? '',
      priority: String(rule.priority ?? 100),
      ledger_account_id: rule.ledger_account_id || '',
      memo: rule.memo || '',
      apply_automatically: Boolean(rule.apply_automatically),
      is_active: Boolean(rule.is_active),
    })
    setEditing(rule)
  }

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const payload = {
        name: form.name.trim(),
        money_account_id: form.money_account_id || null,
        direction: form.direction || null,
        text_contains: form.text_contains.trim(),
        amount_min: form.amount_min === '' ? null : String(form.amount_min).trim(),
        amount_max: form.amount_max === '' ? null : String(form.amount_max).trim(),
        priority: Number(form.priority || 100),
        ledger_account_id: form.ledger_account_id,
        memo: form.memo.trim() || null,
        apply_automatically: Boolean(form.apply_automatically),
        is_active: Boolean(form.is_active),
      }
      if (editing === 'new') {
        await bankingApi.createRule(orgId, payload)
      } else {
        await bankingApi.updateRule(orgId, editing.id, payload)
      }
      invalidate(['banking-rules', orgId])
      setEditing(null)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function remove(rule) {
    if (!window.confirm(`Delete rule "${rule.name}"?`)) return
    setError(null)
    try {
      await bankingApi.deleteRule(orgId, rule.id)
      invalidate(['banking-rules', orgId])
    } catch (err) {
      setError(err)
    }
  }

  async function runApply() {
    setBusy(true)
    setError(null)
    setApplyReport(null)
    try {
      const report = await bankingApi.applyRules(orgId)
      setApplyReport(report)
      invalidate(['banking-transactions', orgId])
      invalidate(['banking-rules', orgId])
      invalidate(['banking-accounts', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <p className="muted small" style={{ margin: 0 }}>
          Rules match imported lines in priority order (lowest number first). Only rules marked auto-apply post by themselves.
        </p>
        {canWrite && (
          <div className="row-actions">
            <button type="button" className="btn secondary" disabled={busy || rules.length === 0} onClick={runApply}>
              {busy ? 'Applying…' : 'Apply rules now'}
            </button>
            {!editing && <button type="button" className="btn" onClick={openNew}>+ New rule</button>}
          </div>
        )}
      </div>

      <ErrorBanner error={error || rulesQuery.error} onRetry={rulesQuery.error ? rulesQuery.reload : undefined} />

      {applyReport && (
        <div className="alert info" style={{ marginBottom: 12 }}>
          Checked rules: {applyReport.matched} matched, {applyReport.suggested} suggested, {applyReport.categorized} auto-categorized.
          {applyReport.skipped?.length > 0 && (
            <div className="small" style={{ marginTop: 4 }}>
              Skipped: {applyReport.skipped.map((s) => `${s.rule_name} (${s.reason})`).join('; ')}
            </div>
          )}
        </div>
      )}

      {editing && (
        <form className="panel" onSubmit={save} style={{ marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>{editing === 'new' ? 'New banking rule' : `Edit ${editing.name}`}</h3>
          <div className="details-grid" style={{ gap: 12 }}>
            <div className="field">
              <label htmlFor="br-name">Name *</label>
              <input id="br-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="br-text">Description or reference contains *</label>
              <input id="br-text" required value={form.text_contains} onChange={(e) => setForm((f) => ({ ...f, text_contains: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="br-acct">Account scope</label>
              <select id="br-acct" value={form.money_account_id} onChange={(e) => setForm((f) => ({ ...f, money_account_id: e.target.value }))}>
                <option value="">All accounts</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="br-dir">Direction</label>
              <select id="br-dir" value={form.direction} onChange={(e) => setForm((f) => ({ ...f, direction: e.target.value }))}>
                <option value="">Both in and out</option>
                <option value="in">Money in only</option>
                <option value="out">Money out only</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="br-min">Min amount (₹)</label>
              <input id="br-min" type="number" step="0.01" min="0" value={form.amount_min}
                onChange={(e) => setForm((f) => ({ ...f, amount_min: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="br-max">Max amount (₹)</label>
              <input id="br-max" type="number" step="0.01" min="0" value={form.amount_max}
                onChange={(e) => setForm((f) => ({ ...f, amount_max: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="br-prio">Priority (lower runs first)</label>
              <input id="br-prio" type="number" min="0" max="10000" value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="br-target">Categorize to *</label>
              <select id="br-target" required value={form.ledger_account_id}
                onChange={(e) => setForm((f) => ({ ...f, ledger_account_id: e.target.value }))}>
                <option value="">Choose account…</option>
                {targetAccounts.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
              </select>
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="br-memo">Memo (optional)</label>
              <input id="br-memo" value={form.memo} onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))} />
            </div>
            <label className="row-actions small">
              <input type="checkbox" checked={form.apply_automatically}
                onChange={(e) => setForm((f) => ({ ...f, apply_automatically: e.target.checked }))} />
              <span>Apply automatically on import (categorizes and posts without waiting for review)</span>
            </label>
            <label className="row-actions small">
              <input type="checkbox" checked={form.is_active}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} />
              <span>Active</span>
            </label>
          </div>
          <div className="row-actions" style={{ marginTop: 12 }}>
            <button type="submit" className="btn" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Save rule'}</button>
            <button type="button" className="btn secondary" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>
          </div>
        </form>
      )}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Priority</th>
              <th>Rule</th>
              <th>Matches</th>
              <th>Category</th>
              <th>Mode</th>
              <th>Used</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rulesQuery.loading && !rulesQuery.data ? (
              <TableSkeleton cols={7} />
            ) : rules.length === 0 ? (
              <tr><td colSpan={7} className="center-note">No rules yet. Create one here, or click "Make a rule from this" on a categorized line.</td></tr>
            ) : (
              rules.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.priority}</td>
                  <td>
                    <div>{r.name} {!r.is_active && <StatusBadge status="closed" label="Off" />}</div>
                    {r.memo && <div className="muted small">{r.memo}</div>}
                  </td>
                  <td className="small">
                    Contains “{r.text_contains}”
                    {r.direction && ` · ${r.direction === 'in' ? 'Money in' : 'Money out'}`}
                    {(r.amount_min != null || r.amount_max != null) && (
                      <div className="muted">
                        {r.amount_min != null ? `≥ ${money(r.amount_min)}` : ''}
                        {r.amount_min != null && r.amount_max != null ? ' and ' : ''}
                        {r.amount_max != null ? `≤ ${money(r.amount_max)}` : ''}
                      </div>
                    )}
                  </td>
                  <td className="small"><span className="mono">{r.ledger_account_code}</span> · {r.ledger_account_name}</td>
                  <td>
                    <StatusBadge
                      status={r.apply_automatically ? 'active' : 'pending'}
                      label={r.apply_automatically ? 'Auto-apply' : 'Suggest'}
                    />
                  </td>
                  <td className="mono">{r.times_used}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {canWrite && (
                      <>
                        <button type="button" className="link-btn small" onClick={() => openEdit(r)}>Edit</button>{' '}
                        <button type="button" className="link-btn small" onClick={() => remove(r)}>Delete</button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
