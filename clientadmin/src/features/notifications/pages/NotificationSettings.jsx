import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import ChannelsPanel from '../components/ChannelsPanel.jsx'
import DeliveryLog from '../components/DeliveryLog.jsx'
import EventSettings from '../components/EventSettings.jsx'
import MessageEditor from '../components/MessageEditor.jsx'
import { notificationChannelsApi, notificationSettingsApi, notificationTemplatesApi } from '../settingsApi.js'
import '../notification-settings.css'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'

const TABS = [
  ['events', 'What is sent'],
  ['channels', 'Channels'],
  ['log', 'Delivery log'],
]

// Which events send a notice, to whom and on which channel, for one company. Read each time a notice is
// raised, so a change applies at once.
export default function NotificationSettings() {
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'events'
  const [editing, setEditing] = useState(null)

  const settings = useQuery(['notification-settings', orgId], (o) => notificationSettingsApi.list(orgId, o), { enabled: Boolean(orgId) })
  const channels = useQuery(['notification-channels', orgId], (o) => notificationChannelsApi.list(orgId, o), { enabled: Boolean(orgId) })
  const templates = useQuery(['notification-templates', orgId], (o) => notificationTemplatesApi.list(orgId, o), { enabled: Boolean(orgId) })
  const events = useMemo(() => (settings.data?.modules ?? []).flatMap((m) => m.events), [settings.data])

  return (
    <div className="ns-page">
      <div className="page-head">
        <div>
          <h1>Notifications</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Choose what {orgId ? 'the selected company' : 'your company'} sends, to whom, and on which channel. A change applies to the next notice.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <div className="tab-bar" role="tablist" aria-label="Notification settings">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'active' : undefined} onClick={() => setParams(id === 'events' ? {} : { tab: id })}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'events' && (
        <EventSettings
          orgId={orgId} settings={settings} channels={channels.data ?? []} templates={templates.data ?? []}
          onEditMessage={(event, options = {}) => setEditing({ event, ...options })}
        />
      )}
      {tab === 'channels' && <ChannelsPanel orgId={orgId} channels={channels} templates={templates.data ?? []} />}
      {tab === 'log' && <DeliveryLog orgId={orgId} events={events} channels={channels.data ?? []} />}

      {editing && (
        <MessageEditor
          orgId={orgId} event={editing.event} draft={editing.draft} startOn={editing.channel}
          templates={templates.data ?? []} channels={channels.data ?? []} onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
