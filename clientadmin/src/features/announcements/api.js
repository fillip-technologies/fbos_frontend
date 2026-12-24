import { api } from '@/shared/api/http.js'
import { COMMUNICATION } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'
import { readFileAsBase64 } from '@/features/communication/attachments.js'

const base = `${COMMUNICATION}/announcements`
const mine = `${COMMUNICATION}/me/announcements`

export const announcementsApi = {
  // ── Reader endpoints (no permission code required) ────────────────────────────
  listMine: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${mine}?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),

  listMineQuiet: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${mine}?${pageQuery(opts)}`, { headers: inOrg(orgId), signal, background: true }),

  getMine: (orgId, id, { signal } = {}) =>
    api.get(`${mine}/${id}`, { headers: inOrg(orgId), signal }),

  markRead: (orgId, id) =>
    api.post(`${mine}/${id}/read`, undefined, { headers: inOrg(orgId), background: true }),

  confirm: (orgId, id) =>
    api.post(`${mine}/${id}/confirm`, undefined, { headers: inOrg(orgId) }),

  readerFileLink: (orgId, id, fileId) =>
    api.get(`${mine}/${id}/files/${fileId}`, { headers: inOrg(orgId) }),

  // ── Author / manager endpoints ────────────────────────────────────────────────
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${base}?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),

  get: (orgId, id, { signal } = {}) =>
    api.get(`${base}/${id}`, { headers: inOrg(orgId), signal }),

  create: (orgId, body) =>
    api.post(base, body, { headers: inOrg(orgId) }),

  update: (orgId, id, body) =>
    api.patch(`${base}/${id}`, body, { headers: inOrg(orgId) }),

  previewAudience: (orgId, body, { signal } = {}) =>
    api.post(`${base}/audience-preview`, body, { headers: inOrg(orgId), signal, background: true }),

  publish: (orgId, id, body) =>
    api.post(`${base}/${id}/publish`, body ?? undefined, { headers: inOrg(orgId) }),

  end: (orgId, id) =>
    api.post(`${base}/${id}/end`, undefined, { headers: inOrg(orgId) }),

  withdraw: (orgId, id) =>
    api.post(`${base}/${id}/withdraw`, undefined, { headers: inOrg(orgId) }),

  remind: (orgId, id) =>
    api.post(`${base}/${id}/remind`, undefined, { headers: inOrg(orgId) }),

  readers: async (orgId, id, opts = {}, { signal } = {}) => {
    const res = await api.get(`${base}/${id}/readers?${pageQuery(opts)}`, { headers: inOrg(orgId), signal })
    // Normalize flat cursor fields into `page` so `useCursorPaging` + `<Pager />` work directly.
    return {
      data: res.data ?? [],
      totals: res.totals ?? { recipients: 0, read: 0, confirmed: 0 },
      page: {
        next_cursor: res.next_cursor ?? null,
        has_more: Boolean(res.has_more),
        limit: res.limit ?? opts.limit ?? 25,
      },
    }
  },

  uploadFile: async (orgId, id, file) => {
    const encoded = await readFileAsBase64(file)
    return api.post(
      `${base}/${id}/files`,
      { file_name: encoded.file_name, content_base64: encoded.content_base64 },
      { headers: inOrg(orgId) },
    )
  },

  deleteFile: (orgId, id, fileId) =>
    api.del(`${base}/${id}/files/${fileId}`, { headers: inOrg(orgId) }),

  authorFileLink: (orgId, id, fileId) =>
    api.get(`${base}/${id}/files/${fileId}`, { headers: inOrg(orgId) }),
}
