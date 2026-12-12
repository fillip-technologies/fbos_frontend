import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import SecretDrawer from '@/features/vault/components/SecretDrawer.jsx'
import SecretForm from '@/features/vault/components/SecretForm.jsx'
import SecretList from '@/features/vault/components/SecretList.jsx'
import { invalidateVault } from '@/features/vault/api.js'
import '@/features/vault/vault.css'

export default function Vault() {
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  const [selectedPreview, setSelectedPreview] = useState(null)

  const selectedSecretId = params.get('secret')
  const canCreate = hasAccess(me, ACCESS.vaultWrite)

  function openSecret(item) {
    setSelectedPreview(item)
    setParams({ secret: item.id }, { replace: true })
  }

  function closeSecret() {
    setSelectedPreview(null)
    if (params.has('secret')) setParams({}, { replace: true })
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
          <OrgSwitcher />
          {canCreate && orgId && (
            <button type="button" className="btn" onClick={() => setCreating(true)}>
              + Add secret
            </button>
          )}
        </div>
      </div>

      {!orgId ? (
        <div className="panel muted">Select a company to view its secrets.</div>
      ) : (
        <SecretList
          orgId={orgId}
          onSelect={openSecret}
          onAdd={() => setCreating(true)}
        />
      )}

      {creating && orgId && (
        <SecretForm
          orgId={orgId}
          onClose={() => setCreating(false)}
          onSaved={(saved) => {
            setCreating(false)
            invalidateVault(orgId, saved.id)
            openSecret(saved)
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
