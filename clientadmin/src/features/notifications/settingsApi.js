import { api } from '@/shared/api/http.js'
import { COMMUNICATION } from '@/shared/api/paths.js'
import { inOrg } from '@/shared/api/query.js'

// The organization's notification settings (communication service). Every call is for one
// organization: a client admin may act in any company of their client (`orgId`).
const base = `${COMMUNICATION}/notification-settings`

export const notificationSettingsApi = {
  // The catalog with the organization's setting for each event, grouped by module.
  list: (orgId, { signal } = {}) => api.get(base, { headers: inOrg(orgId), signal }),
  // `update` is every field of the setting (the whole row is replaced).
  save: (orgId, eventType, update) => api.put(`${base}/${encodeURIComponent(eventType)}`, update, { headers: inOrg(orgId) }),
  saveMany: (orgId, items) => api.put(base, { items }, { headers: inOrg(orgId) }),
}

export const notificationChannelsApi = {
  list: (orgId, { signal } = {}) => api.get(`${COMMUNICATION}/notification-channels`, { headers: inOrg(orgId), signal }),
  connect: (orgId, body) => api.post(`${COMMUNICATION}/notification-channels`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body) => api.patch(`${COMMUNICATION}/notification-channels/${id}`, body, { headers: inOrg(orgId) }),
  test: (orgId, id, address) =>
    api.post(`${COMMUNICATION}/notification-channels/${id}/test`, address ? { address } : {}, { headers: inOrg(orgId) }),
}

// The company's notification defaults (phone country code), and whether this server sends at all.
export const notificationDefaultsApi = {
  get: (orgId, { signal } = {}) => api.get(`${COMMUNICATION}/notification-defaults`, { headers: inOrg(orgId), signal }),
  save: (orgId, body) => api.put(`${COMMUNICATION}/notification-defaults`, body, { headers: inOrg(orgId) }),
}

export const notificationTemplatesApi = {
  list: (orgId, { signal } = {}) => api.get(`${COMMUNICATION}/notification-templates`, { headers: inOrg(orgId), signal }),
  save: (orgId, eventType, channelType, body) =>
    api.put(`${COMMUNICATION}/notification-templates/${encodeURIComponent(eventType)}/${channelType}`, body, { headers: inOrg(orgId) }),
  // Back to the default wording.
  remove: (orgId, eventType, channelType) =>
    api.del(`${COMMUNICATION}/notification-templates/${encodeURIComponent(eventType)}/${channelType}`, { headers: inOrg(orgId) }),
}

export const notificationDeliveriesApi = {
  list: (orgId, { eventType, channelType, status, limit = 50, offset = 0 } = {}, { signal } = {}) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
    if (eventType) params.set('event_type', eventType)
    if (channelType) params.set('channel_type', channelType)
    if (status) params.set('status', status)
    return api.get(`${COMMUNICATION}/notification-deliveries?${params}`, { headers: inOrg(orgId), signal })
  },
}

// The signed-in person's own choices (per kind of notification and channel).
export const myPreferencesApi = {
  // Each kind of notice: the channels it can reach me on, and whether it is locked on.
  categories: ({ signal } = {}) => api.get(`${COMMUNICATION}/notification-settings/mine`, { signal }),
  get: ({ signal } = {}) => api.get(`${COMMUNICATION}/preferences`, { signal }),
  save: (preferences) => api.put(`${COMMUNICATION}/preferences`, { preferences }),
}
