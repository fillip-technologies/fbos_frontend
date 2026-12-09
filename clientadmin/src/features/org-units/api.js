import { api, uuidv4 } from '@/shared/api/http.js'
import { IDENTITY } from '@/shared/api/paths.js'
import { inOrg, listAll } from '@/shared/api/query.js'

// ---------- Org units: the branch → department → team structure (the organization is the company) ----------
export const orgUnitsApi = {
  // Every unit, active and inactive, for the structure screen.
  listAll: (orgId, { signal } = {}) => listAll(`${IDENTITY}/org-units`, orgId, {}, { signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${IDENTITY}/org-units/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${IDENTITY}/org-units`, body, { headers: inOrg(orgId, { 'Idempotency-Key': uuidv4() }) }),
  update: (orgId, id, version, body) =>
    api.patch(`${IDENTITY}/org-units/${id}`, body, { headers: inOrg(orgId, { 'If-Match': `"${version}"` }) }),
  move: (orgId, id, version, body) =>
    api.post(`${IDENTITY}/org-units/${id}/move`, body, { headers: inOrg(orgId, { 'If-Match': `"${version}"` }) }),
  // Everyone active in the company, to draw the people on the structure chart (identity.user.read).
  listPeople: (orgId, { signal } = {}) => listAll(`${IDENTITY}/users`, orgId, { status: 'active' }, { signal }),
}
