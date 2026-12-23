import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ledgerApi } from '@/features/finance/api.js'
import { MoneyAccountSelect, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { money } from '@/features/finance/utils.js'
import { fixedAssetsApi } from '@/features/money/accountingApi.js'
import AssetTermsFields from '@/features/money/components/AssetTermsFields.jsx'
import { assetTerms, lastMonth, methodLabel } from '@/features/money/filing.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'

const EMPTY = { name: '', account: '', cost: '', usedOn: '', method: 'slm', basis: 'life', life: '36', rate: '', salvage: '', opening: '', openingMonth: '' }

// The register of things the company keeps and writes down over time.
export default function FixedAssets() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.manageBooks)
  const canPost = hasAccess(user, ACCESS.writeJournals)
  const paging = useNumberedPaging()
  const [adding, setAdding] = useState(false)
  const [disposing, setDisposing] = useState(null)
  const [month, setMonth] = useState(() => lastMonth(todayIso()))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [note, setNote] = useState('')
  const list = useQuery(['fixed-assets', orgId, paging.page, paging.limit],
    ({ signal }) => fixedAssetsApi.list(orgId, { page: paging.page, limit: paging.limit }, { signal }), { enabled: Boolean(orgId), keepPrevious: true })
  const rows = list.data?.data ?? []

  async function act(action) {
    setBusy(true)
    setError(null)
    setNote('')
    try {
      await action()
      invalidateBooks(orgId)
      list.reload()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const depreciate = (e) => {
    e.preventDefault()
    act(async () => {
      const result = await fixedAssetsApi.depreciate(orgId, month)
      setNote(result.posted ? `Posted ${result.posted} entries, ${money(result.total)} in all.` : 'Nothing was left to post up to that month.')
    })
  }
  const remove = (asset) => {
    if (window.confirm(`Remove "${asset.name}" from the register? Use this only for one added by mistake.`)) {
      act(() => fixedAssetsApi.remove(orgId, asset.id))
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Fixed assets</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            What the company keeps and uses for years, what each is worth today, and its monthly depreciation.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManage && <button type="button" className="btn" onClick={() => setAdding(true)}>Add asset</button>}
        </div>
      </div>

      {canPost && (
        <form className="toolbar" onSubmit={depreciate}>
          <label className="small muted" htmlFor="fa-month">Depreciate up to</label>
          <input id="fa-month" type="month" value={month} max={lastMonth(todayIso())} onChange={(e) => setMonth(e.target.value)} required />
          <button className="btn secondary" disabled={busy} aria-busy={busy}>Post depreciation</button>
          {note && <span className="muted small" role="status">{note}</span>}
        </form>
      )}

      <ErrorBanner error={error || list.error} onRetry={list.error ? list.reload : undefined} />
      <div className={`panel${list.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Asset</th><th>In use from</th><th>Method</th><th style={{ textAlign: 'right' }}>Cost</th>
              <th style={{ textAlign: 'right' }}>Value today</th><th>Depreciated to</th><th>Status</th><th />
            </tr>
          </thead>
          <tbody>
            {list.loading ? <TableSkeleton cols={8} /> : rows.length === 0 ? (
              <tr><td colSpan={8} className="center-note">No assets yet. Add one here, or from a bill line.</td></tr>
            ) : rows.map((a) => (
              <tr key={a.id}>
                <td style={{ fontWeight: 600 }}>{a.name}</td>
                <td>{a.put_to_use_on}</td>
                <td className="small">{methodLabel(a)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(a.cost)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(a.book_value)}</td>
                <td>{a.depreciated_through ?? '—'}</td>
                <td><StatusBadge status={a.status === 'in_use' ? 'active' : 'closed'} label={a.status === 'in_use' ? 'In use' : `Disposed ${a.disposed_on}`} /></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {canPost && a.status === 'in_use' && <button type="button" className="link-btn" disabled={busy} onClick={() => setDisposing(a)}>Sell or scrap</button>}
                  {canManage && a.status === 'in_use' && Number(a.accumulated_depreciation) === Number(a.opening_depreciation) && (
                    <>{' · '}<button type="button" className="link-btn" disabled={busy} onClick={() => remove(a)}>Remove</button></>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(list.data)} disabled={list.loading || list.refreshing} />

      {adding && <AddAsset orgId={orgId} onClose={() => setAdding(false)} onDone={() => { setAdding(false); invalidateBooks(orgId); list.reload() }} />}
      {disposing && <Dispose orgId={orgId} asset={disposing} onClose={() => setDisposing(null)} onDone={() => { setDisposing(null); invalidateBooks(orgId); list.reload() }} />}
    </div>
  )
}

function AddAsset({ orgId, onClose, onDone }) {
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const fields = getFieldErrors(error)
  const accounts = useQuery(['finance-accounts', orgId, 'active'], ({ signal }) => ledgerApi.accounts(orgId, { activeOnly: true }, { signal }), { enabled: Boolean(orgId) })
  const choices = (accounts.data?.data ?? []).filter((a) => a.sub_type === 'fixed_asset')
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await fixedAssetsApi.create(orgId, {
        ...assetTerms(form), account_id: form.account || null, cost: form.cost, put_to_use_on: form.usedOn,
        opening_depreciation: form.opening || '0', opening_month: form.openingMonth || null,
      })
      onDone()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title="Add asset" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted small">The cost must already be in the books (from a bill, an opening balance or a journal entry).</p>
        <ErrorBanner error={error} />
        <div className="field">
          <label htmlFor="fa-name">Name</label>
          <input id="fa-name" value={form.name} onChange={set('name')} maxLength={200} required />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="fa-account">Account</label>
            <select id="fa-account" value={form.account} onChange={set('account')}>
              <option value="">Fixed assets</option>
              {choices.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="fa-cost">Cost</label>
            <input id="fa-cost" type="number" min="0.01" step="0.01" value={form.cost} onChange={set('cost')} required />
          </div>
          <div className="field">
            <label htmlFor="fa-used">Put to use on</label>
            <input id="fa-used" type="date" value={form.usedOn} max={todayIso()} onChange={set('usedOn')} required />
          </div>
        </div>
        <AssetTermsFields form={form} set={set} fields={fields} />
        <p className="muted small">
          For an asset you already had: how much was written down before, and up to which month. With written-down value,
          give the figure at the end of a fiscal year (for example up to March), so the next year's charge starts from the right base.
        </p>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="fa-opening">Depreciation so far (optional)</label>
            <input id="fa-opening" type="number" min="0" step="0.01" value={form.opening} onChange={set('opening')} />
            {fields.opening_depreciation && <div className="field-error">{fields.opening_depreciation}</div>}
          </div>
          <div className="field">
            <label htmlFor="fa-opening-month">Up to month</label>
            <input id="fa-opening-month" type="month" value={form.openingMonth} onChange={set('openingMonth')} required={Boolean(form.opening)} />
            {fields.opening_month && <div className="field-error">{fields.opening_month}</div>}
          </div>
        </div>
        <div className="row-actions"><button className="btn" disabled={busy} aria-busy={busy}>Add asset</button></div>
      </form>
    </Dialog>
  )
}

function Dispose({ orgId, asset, onClose, onDone }) {
  const [on, setOn] = useState(todayIso())
  const [proceeds, setProceeds] = useState('')
  const [account, setAccount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const accounts = useQuery(['finance-money-accounts', orgId], ({ signal }) => ledgerApi.moneyAccounts(orgId, { signal }), { enabled: Boolean(orgId) })

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const sold = Number(proceeds) > 0
      await fixedAssetsApi.dispose(orgId, asset.id, {
        disposed_on: on, proceeds: proceeds || '0',
        money_account_id: sold ? account || accounts.data?.default_account_id : null,
      })
      onDone()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title={`Sell or scrap ${asset.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted small">
          Value today {money(asset.book_value)}. The difference from what you get is recorded as a gain or loss.
          Depreciation must be posted up to the month before.
        </p>
        <ErrorBanner error={error} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor="fd-on">Date</label>
            <input id="fd-on" type="date" value={on} max={todayIso()} onChange={(e) => setOn(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="fd-proceeds">Money received, without GST (0 if scrapped)</label>
            <input id="fd-proceeds" type="number" min="0" step="0.01" value={proceeds} onChange={(e) => setProceeds(e.target.value)} placeholder="0" />
          </div>
          {Number(proceeds) > 0 && (
            <MoneyAccountSelect orgId={orgId} id="fd-account" label="Received into" value={account} onChange={(e) => setAccount(e.target.value)} />
          )}
        </div>
        <div className="row-actions"><button className="btn" disabled={busy} aria-busy={busy}>Record</button></div>
      </form>
    </Dialog>
  )
}
