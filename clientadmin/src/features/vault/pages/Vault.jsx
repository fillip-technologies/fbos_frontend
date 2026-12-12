import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidateVault } from '@/features/vault/api.js'
import SecretDrawer from '@/features/vault/components/SecretDrawer.jsx'
import SecretForm from '@/features/vault/components/SecretForm.jsx'
import SecretList from '@/features/vault/components/SecretList.jsx'
import '@/features/vault/vault.css'

const VAULT_TABS = [
  ['company', 'Company'],
  ['client', 'Clients'],
  ['project', 'Projects'],
]

export default function Vault() {
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  const [selectedPreview, setSelectedPreview] = useState(null)

  const tab = VAULT_TABS.some(([key]) => key === params.get('tab')) ? params.get('tab') : 'company'
  const selectedSecretId = params.get('secret')
  const canCreate = hasAccess(me, ACCESS.vaultWrite)

  function buildSearch(nextTab, nextSecret) {
    const next = {}
    if (nextTab && nextTab !== 'company') next.tab = nextTab
    if (nextSecret) next.secret = nextSecret
    return next
  }

  function selectTab(nextTab) {
    setParams(buildSearch(nextTab, selectedSecretId), { replace: true })
  }

  function openSecret(item) {
    setSelectedPreview(item)
    setParams(buildSearch(tab, item.id), { replace: true })
  }

  function closeSecret() {
    setSelectedPreview(null)
    if (params.has('secret')) setParams(buildSearch(tab, null), { replace: true })
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Secrets Vault</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Encrypted credentials, API keys, and recovery notes for {activeOrg ? `“${activeOrg.name}”` : 'your organization'}.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => { setCreating(false); closeSecret() }} />
          {canCreate && orgId && (
            <button type="button" className="btn" onClick={() => setCreating(true)}>
              + Add secret
            </button>
          )}
        </div>
      </div>

      <div className="version-tabs" role="tablist" aria-label="Vault scopes" style={{ marginBottom: 16 }}>
        {VAULT_TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`version-tab${tab === key ? ' active' : ''}`}
            onClick={() => selectTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {!orgId ? (
        <div className="panel muted">Select a company to view its secrets.</div>
      ) : (
        <SecretList
          key={`${orgId}-${tab}`}
          orgId={orgId}
          scope={tab}
          showScopeFilter={false}
          showScopeColumn={tab !== 'company'}
          onSelect={openSecret}
          onAdd={() => setCreating(true)}
        />
      )}

      {creating && orgId && (
        <SecretForm
          orgId={orgId}
          initialScope={tab}
          onClose={() => setCreating(false)}
          onSaved={(saved) => {
            setCreating(false)
            invalidateVault(orgId, saved.id)
            const nextTab = VAULT_TABS.some(([k]) => k === saved.scope) ? saved.scope : tab
            setSelectedPreview(saved)
            setParams(buildSearch(nextTab, saved.id), { replace: true })
          }}
        />
      )}

      {selectedSecretId && orgId && (
        <SecretDrawer
          orgId={orgId}
          secretId={selectedSecretId}
          initialData={selectedPreview?.id === selectedSecretId ? selectedPreview : null}
          onClose={closeSecret}
          onChanged={() => invalidateVault(orgId, selectedSecretId)}
        />
      )}
    </div>
  )
}
