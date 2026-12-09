import { api, uuidv4 } from '@/shared/api/http.js'
import { IDENTITY } from '@/shared/api/paths.js'
import { inOrg, listAll } from '@/shared/api/query.js'

// ---------- Business lines (verticals): shared across your companies ----------
export const verticalsApi = {
  list: (orgId, params, { signal } = {}) => listAll(`${IDENTITY}/verticals`, orgId, params, { signal }),
  create: (orgId, body) =>
    api.post(`${IDENTITY}/verticals`, body, { headers: inOrg(orgId, { 'Idempotency-Key': uuidv4() }) }),
  // { name } and/or { status: 'active' | 'archived' }
  update: (orgId, id, body) => api.patch(`${IDENTITY}/verticals/${id}`, body, { headers: inOrg(orgId) }),
}
