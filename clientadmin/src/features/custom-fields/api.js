import { api } from '@/shared/api/http.js'
import { IDENTITY } from '@/shared/api/paths.js'
import { inOrg, listAll } from '@/shared/api/query.js'

// ---------- Custom fields: each form's extra fields, kept by Identity ----------
export const customFieldsApi = {
  list: (orgId, params, { signal } = {}) => listAll(`${IDENTITY}/field-definitions`, orgId, params, { signal }),
}

const formPath = (code) => `${IDENTITY}/field-definitions/forms/${encodeURIComponent(code)}`

export const formFieldsApi = {
  get: (orgId, code, { signal } = {}) => api.get(formPath(code), { headers: inOrg(orgId), signal }),
  save: (orgId, code, revision, fields, categories = []) =>
    api.put(formPath(code), { categories, fields }, { headers: inOrg(orgId, { 'If-Match': `"${revision}"` }) }),
  // Keyed per form (C1.5): all published custom fields for `object_type` apply company-wide.
  forRecord: (orgId, code, _scope = {}, { signal } = {}) =>
    listAll(
      `${IDENTITY}/field-definitions`,
      orgId,
      { object_type: code, status: 'published' },
      { signal },
    ),
}
