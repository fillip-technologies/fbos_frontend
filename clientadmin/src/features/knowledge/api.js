import { api } from '@/shared/api/http.js'
import { DELIVERY } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const knowledgeApi = {
  categories: (orgId, { include_archived = false } = {}, { signal } = {}) => {
    const qs = include_archived ? '?include_archived=true' : ''
    return api.get(`${DELIVERY}/kb-categories${qs}`, { headers: inOrg(orgId), signal })
  },
  createCategory: (orgId, body) =>
    api.post(`${DELIVERY}/kb-categories`, body, { headers: inOrg(orgId) }),
  updateCategory: (orgId, id, body) =>
    api.patch(`${DELIVERY}/kb-categories/${id}`, body, { headers: inOrg(orgId) }),

  articles: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/kb-articles?${pageQuery({ limit: 25, ...opts })}`, { headers: inOrg(orgId), signal }),
  article: (orgId, id, { signal } = {}) =>
    api.get(`${DELIVERY}/kb-articles/${id}`, { headers: inOrg(orgId), signal }),
  createArticle: (orgId, body) =>
    api.post(`${DELIVERY}/kb-articles`, body, { headers: inOrg(orgId) }),
  updateArticle: (orgId, id, body) =>
    api.patch(`${DELIVERY}/kb-articles/${id}`, body, { headers: inOrg(orgId) }),
  publishArticle: (orgId, id) =>
    api.post(`${DELIVERY}/kb-articles/${id}/publication`, undefined, { headers: inOrg(orgId) }),
  archiveArticle: (orgId, id) =>
    api.post(`${DELIVERY}/kb-articles/${id}/archival`, undefined, { headers: inOrg(orgId) }),
  revisions: (orgId, id, { signal } = {}) =>
    api.get(`${DELIVERY}/kb-articles/${id}/revisions`, { headers: inOrg(orgId), signal }),
  feedback: (orgId, id, body) =>
    api.post(`${DELIVERY}/kb-articles/${id}/feedback`, body, { headers: inOrg(orgId) }),

  ticketSuggestions: (orgId, ticketId, { signal } = {}) =>
    api.get(`${DELIVERY}/support-tickets/${ticketId}/kb-suggestions`, { headers: inOrg(orgId), signal }),
  linkTicketArticle: (orgId, ticketId, articleId) =>
    api.put(`${DELIVERY}/support-tickets/${ticketId}/kb-links/${articleId}`, undefined, { headers: inOrg(orgId) }),
  unlinkTicketArticle: (orgId, ticketId, articleId) =>
    api.delete(`${DELIVERY}/support-tickets/${ticketId}/kb-links/${articleId}`, { headers: inOrg(orgId) }),
}
