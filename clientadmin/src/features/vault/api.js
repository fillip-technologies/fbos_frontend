import { api } from '@/shared/api/http.js'
import { ASSETS, DELIVERY, IDENTITY, REVENUE } from '@/shared/api/paths.js'
import { inOrg, listAll, pageQuery } from '@/shared/api/query.js'
import { invalidate } from '@/shared/api/useQuery.js'

export const VAULT_SCOPES = [
  { value: 'company', label: 'Company' },
  { value: 'client', label: 'Customer' },
  { value: 'project', label: 'Project' },
]

export const VAULT_KINDS = [
  { value: 'login', label: 'Login' },
  { value: 'api_key', label: 'API key' },
  { value: 'ssh_key', label: 'SSH key' },
  { value: 'database', label: 'Database' },
  { value: 'server', label: 'Server' },
  { value: 'bank_card', label: 'Bank card' },
  { value: 'note', label: 'Secure note' },
  { value: 'other', label: 'Other' },
]

export const VAULT_LEVELS = [
  { value: 'view', label: 'View' },
  { value: 'edit', label: 'Edit' },
  { value: 'manage', label: 'Manage' },
]

export const SCOPE_LABELS = Object.fromEntries(VAULT_SCOPES.map((s) => [s.value, s.label]))
export const KIND_LABELS = Object.fromEntries(VAULT_KINDS.map((k) => [k.value, k.label]))
export const LEVEL_LABELS = Object.fromEntries(VAULT_LEVELS.map((l) => [l.value, l.label]))

export const EVENT_LABELS = {
  create: 'Created',
  read_meta: 'Viewed details',
  reveal: 'Revealed secret',
  break_glass_reveal: 'Break-glass reveal',
  reveal_denied: 'Reveal denied',
  update: 'Updated details',
  rotate_value: 'Updated secret value',
  grant_add: 'Access granted',
  grant_remove: 'Access revoked',
  archive: 'Archived',
}

export const vaultApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${ASSETS}/vault/secrets?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${ASSETS}/vault/secrets`, body, { headers: inOrg(orgId) }),
  get: (orgId, secretId, { signal } = {}) =>
    api.get(`${ASSETS}/vault/secrets/${secretId}`, { headers: inOrg(orgId), signal }),
  update: (orgId, secretId, body) =>
    api.patch(`${ASSETS}/vault/secrets/${secretId}`, body, { headers: inOrg(orgId) }),
  archive: (orgId, secretId) =>
    api.del(`${ASSETS}/vault/secrets/${secretId}`, { headers: inOrg(orgId) }),
  // Never pass reveal() into useQuery — decrypted payloads live strictly in ephemeral state.
  reveal: (orgId, secretId, body = {}) =>
    api.post(`${ASSETS}/vault/secrets/${secretId}/reveals`, body, { headers: inOrg(orgId) }),
  versions: (orgId, secretId, { signal } = {}) =>
    api.get(`${ASSETS}/vault/secrets/${secretId}/versions`, { headers: inOrg(orgId), signal }),
  grants: (orgId, secretId, { signal } = {}) =>
    api.get(`${ASSETS}/vault/secrets/${secretId}/grants`, { headers: inOrg(orgId), signal }),
  addGrant: (orgId, secretId, body) =>
    api.post(`${ASSETS}/vault/secrets/${secretId}/grants`, body, { headers: inOrg(orgId) }),
  removeGrant: (orgId, secretId, grantId) =>
    api.del(`${ASSETS}/vault/secrets/${secretId}/grants/${grantId}`, { headers: inOrg(orgId) }),
  accessEvents: (orgId, secretId, opts = {}, { signal } = {}) =>
    api.get(`${ASSETS}/vault/secrets/${secretId}/access-events?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
}

export const vaultLookupsApi = {
  users: (orgId, { signal } = {}) =>
    listAll(`${IDENTITY}/users`, orgId, { status: 'active' }, { signal }).catch(() => []),
  orgUnits: (orgId, { signal } = {}) =>
    listAll(`${IDENTITY}/org-units`, orgId, {}, { signal }).catch(() => []),
  customers: (orgId, { signal } = {}) =>
    listAll(`${REVENUE}/clients`, orgId, {}, { signal }).catch(() => []),
  projects: (orgId, { signal } = {}) =>
    listAll(`${DELIVERY}/work-units`, orgId, {}, { signal }).catch(() => []),
}

export function invalidateVault(orgId, secretId = null) {
  invalidate(['vault', orgId])
  if (secretId) {
    invalidate(['vault-secret', orgId, secretId])
    invalidate(['vault-versions', orgId, secretId])
    invalidate(['vault-grants', orgId, secretId])
    invalidate(['vault-events', orgId, secretId])
  }
}

export function generateSecretValue(length = 24) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const symbols = '!@#$%^&*-_=+'
  const all = upper + lower + digits + symbols
  const pick = (charset, rand) => charset[rand % charset.length]

  const buf = new Uint32Array(Math.max(length, 16))
  crypto.getRandomValues(buf)
  const chars = [
    pick(upper, buf[0]),
    pick(lower, buf[1]),
    pick(digits, buf[2]),
    pick(symbols, buf[3]),
  ]
  for (let i = 4; i < buf.length; i += 1) {
    chars.push(pick(all, buf[i]))
  }
  const shuffle = new Uint32Array(chars.length)
  crypto.getRandomValues(shuffle)
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = shuffle[i] % (i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

export function safeHttpUrl(url) {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}
