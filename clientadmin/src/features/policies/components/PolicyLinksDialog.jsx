import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { policiesApi, policyLookups } from '@/features/policies/api.js'
import { MAX_POLICY_LINKS } from '@/features/policies/policies.js'
import { useLookup } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

export default function PolicyLinksDialog({ orgId, policy, onClose, onSaved }) {
  const { user } = useAuth()
  const canReadTasks = hasAccess(user, ACCESS.tasks)
  const canReadWorkflows = hasAccess(user, ACCESS.workflows)

  const taskTypesQuery = useLookup(
    ['task-types', orgId],
    ({ signal }) => policyLookups.taskTypes(orgId, { signal }),
    { enabled: Boolean(orgId && canReadTasks) },
  )
  const workflowsQuery = useLookup(
    ['workflow-definitions', orgId, 'task.task'],
    ({ signal }) => policyLookups.workflows(orgId, { signal }),
    { enabled: Boolean(orgId && canReadWorkflows) },
  )

  const [links, setLinks] = useState(() =>
    (policy.links ?? []).map((l) => ({
      target_type: l.target_type,
      target_id: l.target_id,
      label: l.label,
    })),
  )
  const [selectedTaskType, setSelectedTaskType] = useState('')
  const [selectedWorkflow, setSelectedWorkflow] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const taskTypes = (taskTypesQuery.data ?? []).filter((t) => !t.archived)
  const workflows = (workflowsQuery.data ?? []).filter((w) => w.status === 'active')

  const hasLink = (type, id) => links.some((l) => l.target_type === type && l.target_id === id)

  const addLink = (targetType, targetId, label) => {
    if (!targetId || hasLink(targetType, targetId) || links.length >= MAX_POLICY_LINKS) return
    setLinks((prev) => [...prev, { target_type: targetType, target_id: targetId, label }])
  }

  const removeLink = (idx) => {
    setLinks((prev) => prev.filter((_, i) => i !== idx))
  }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const saved = await policiesApi.replaceLinks(orgId, policy.id, links)
      onSaved(saved)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Link to work · ${policy.code}`} onClose={onClose}>
      <form onSubmit={save}>
        <ErrorBanner error={error} />
        <p className="muted small" style={{ marginTop: 0 }}>
          Linked task types and workflows show this SOP directly on matching tasks ({links.length}/{MAX_POLICY_LINKS}).
        </p>

        {canReadTasks && (
          <div className="field">
            <label htmlFor="pl-tt">Add task type</label>
            <div className="row-actions" style={{ gap: 8 }}>
              <select
                id="pl-tt"
                value={selectedTaskType}
                onChange={(e) => setSelectedTaskType(e.target.value)}
                style={{ flex: 1 }}
              >
                <option value="">— Choose a task type —</option>
                {taskTypes
                  .filter((t) => !hasLink('task_type', t.id))
                  .map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
              </select>
              <button
                type="button"
                className="btn secondary small-btn"
                disabled={!selectedTaskType || links.length >= MAX_POLICY_LINKS}
                onClick={() => {
                  const found = taskTypes.find((t) => t.id === selectedTaskType)
                  if (found) {
                    addLink('task_type', found.id, found.name)
                    setSelectedTaskType('')
                  }
                }}
              >
                Add
              </button>
            </div>
          </div>
        )}

        {canReadWorkflows && (
          <div className="field">
            <label htmlFor="pl-wf">Add workflow</label>
            <div className="row-actions" style={{ gap: 8 }}>
              <select
                id="pl-wf"
                value={selectedWorkflow}
                onChange={(e) => setSelectedWorkflow(e.target.value)}
                style={{ flex: 1 }}
              >
                <option value="">— Choose a workflow —</option>
                {workflows
                  .filter((w) => !hasLink('workflow_definition', w.id))
                  .map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
              </select>
              <button
                type="button"
                className="btn secondary small-btn"
                disabled={!selectedWorkflow || links.length >= MAX_POLICY_LINKS}
                onClick={() => {
                  const found = workflows.find((w) => w.id === selectedWorkflow)
                  if (found) {
                    addLink('workflow_definition', found.id, found.name)
                    setSelectedWorkflow('')
                  }
                }}
              >
                Add
              </button>
            </div>
          </div>
        )}

        <div className="field">
          <label>Linked items</label>
          {links.length === 0 ? (
            <p className="muted small" style={{ margin: '4px 0 0' }}>No linked task types or workflows.</p>
          ) : (
            <ul className="sop-to-ack-list">
              {links.map((link, idx) => (
                <li key={`${link.target_type}-${link.target_id}`} className="sop-to-ack-item">
                  <span>
                    <span className="badge" style={{ marginRight: 8 }}>
                      {link.target_type === 'task_type' ? 'Task type' : 'Workflow'}
                    </span>
                    <strong>{link.label}</strong>
                  </span>
                  <button type="button" className="btn secondary small-btn" onClick={() => removeLink(idx)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : 'Save links'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
