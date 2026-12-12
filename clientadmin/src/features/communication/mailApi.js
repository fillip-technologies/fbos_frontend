import { api, uuidv4 } from '@/shared/api/http.js'
import { COMMUNICATION } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const mailAccountsApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${COMMUNICATION}/mail-accounts?${pageQuery({ limit: 25, ...opts })}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${COMMUNICATION}/mail-accounts/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${COMMUNICATION}/mail-accounts`, body, { headers: inOrg(orgId, { 'Idempotency-Key': uuidv4() }) }),
  update: (orgId, id, body) =>
    api.patch(`${COMMUNICATION}/mail-accounts/${id}`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) =>
    api.del(`${COMMUNICATION}/mail-accounts/${id}`, { headers: inOrg(orgId) }),
  setUsers: (orgId, id, userIds) =>
    api.put(`${COMMUNICATION}/mail-accounts/${id}/users`, Array.isArray(userIds) ? { user_ids: userIds } : userIds, {
      headers: inOrg(orgId),
    }),
  test: (orgId, id, body = {}) =>
    api.post(`${COMMUNICATION}/mail-accounts/${id}/test`, body, { headers: inOrg(orgId) }),
  assignableUsers: (orgId, { signal } = {}) =>
    api.get(`${COMMUNICATION}/mail-accounts/assignable-users`, { headers: inOrg(orgId), signal }),
  mine: (orgId, { signal } = {}) =>
    api.get(`${COMMUNICATION}/mail-accounts/mine`, { headers: inOrg(orgId), signal }),
}

export const mailsApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${COMMUNICATION}/mails?${pageQuery({ limit: 25, ...opts })}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${COMMUNICATION}/mails/${id}`, { headers: inOrg(orgId), signal }),
  send: (orgId, body) =>
    api.post(`${COMMUNICATION}/mails`, body, { headers: inOrg(orgId) }),
}
