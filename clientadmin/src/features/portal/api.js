import { api } from '@/shared/api/http.js'
import { FINANCE } from '@/shared/api/paths.js'

// The customer's page: no sign-in, the token in the address says who it is.
const base = (token) => `${FINANCE}/public/portal/${encodeURIComponent(token)}`
const query = (params) => {
  const text = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString()
  return text ? `?${text}` : ''
}

export const portalApi = {
  summary: (token, { signal } = {}) => api.get(base(token), { auth: false, signal }),
  invoices: (token, { limit, offset }, { signal } = {}) =>
    api.get(`${base(token)}/invoices?limit=${limit}&offset=${offset}`, { auth: false, signal }),
  invoicePdf: (token, id) => api.getBlob(`${base(token)}/invoices/${id}/pdf`, { auth: false }),
  statementPdf: (token, params) => api.getBlob(`${base(token)}/statement.pdf${query(params)}`, { auth: false }),
  // → { url, amount, currency }
  payLink: (token, id) => api.post(`${base(token)}/invoices/${id}/payment-link`, undefined, { auth: false }),
}
