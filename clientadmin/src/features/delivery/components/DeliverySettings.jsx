import { Link } from 'react-router-dom'
import { useState } from 'react'
import { setupApi } from '@/features/delivery/api.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// How the company runs its delivery. Each setting is off until it is turned on here, so
// turning one on is the moment its behaviour starts.
export default function DeliverySettings({ orgId }) {
  const { data: settings, error: loadError, reload, setData } = useQuery(
    ['delivery-settings', orgId],
    ({ signal }) => setupApi.settings(orgId, { signal }),
    { enabled: Boolean(orgId) }
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function change(body) {
    setBusy(true)
    setError(null)
    try {
      setData(await setupApi.updateSettings(orgId, settings, body))
      // The assign forms offer other people now, and lists may show other tasks and projects.
      invalidate(['assignable-people', orgId])
      invalidate(['tasks', orgId])
      invalidate(['projects', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (!settings) return <ErrorBanner error={loadError} onRetry={reload} />
  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 17 }}>Delivery settings</h2>
      <ErrorBanner error={error} onRetry={reload} />
      <label className="inline-check">
        <input
          type="checkbox"
          checked={settings.team_assignment_only}
          disabled={busy}
          aria-busy={busy}
          onChange={(e) => change({ team_assignment_only: e.target.checked })}
        />
        Give tasks only to people in the task’s team
      </label>
      <p className="muted small" style={{ margin: '6px 0 0' }}>
        When on, a task can be assigned, taken from the queue, or accepted from a handover only by someone who
        belongs to its team: their home unit is the team (or a unit below it), or they are an extra member of it.
        Reviewers can still be anyone.
      </p>
      <label className="inline-check" style={{ marginTop: 14 }}>
        <input
          type="checkbox"
          checked={settings.team_visibility}
          disabled={busy}
          aria-busy={busy}
          onChange={(e) => change({ team_visibility: e.target.checked })}
        />
        People see work by their teams
      </label>
      <p className="muted small" style={{ margin: '6px 0 0' }}>
        When on, someone whose access to tasks or projects covers only some branches, departments or teams sees just
        their work, plus their own. Everyone whose view is limited also sees their teams’ unassigned tasks, so they can
        take work from the queue. When off, access limited to a unit shows the whole company, as before.
      </p>
      <label className="inline-check" style={{ marginTop: 14 }}>
        <input
          type="checkbox"
          checked={settings.team_alerts}
          disabled={busy}
          aria-busy={busy}
          onChange={(e) => change({ team_alerts: e.target.checked })}
        />
        Warn about time limits and tell team heads
      </label>
      <p className="muted small" style={{ margin: '6px 0 0' }}>
        When on, a task’s assignee is warned when its time limit is close (or its team head, when nobody has it), the
        assignee and team head hear when the limit is missed, and the head above them when it is half as long again
        overdue. Team heads also hear about new requests and handovers for their team. Work that ran out of time long
        before this is switched on isn’t announced. When off, only the people a task names hear about it.
      </p>
      <label className="inline-check" style={{ marginTop: 14 }}>
        <input
          type="checkbox"
          checked={settings.working_hours}
          disabled={busy}
          aria-busy={busy}
          onChange={(e) => change({ working_hours: e.target.checked })}
        />
        Count time limits in working hours
      </label>
      <p className="muted small" style={{ margin: '6px 0 0' }}>
        When on, time limits count only working time from the task’s team calendar (else the nearest unit’s above it, else
        the company’s), so nights, days off and holidays don’t use them up. Set calendars on the Calendars page; a team
        with none runs around the clock. Due dates of open tasks given by a time limit stay as they are until the task
        changes priority. When off, time limits run around the clock.
      </p>
      {settings.maker_checker !== undefined && (
        <>
          <label className="inline-check" style={{ marginTop: 14 }}>
            <input
              type="checkbox"
              checked={settings.maker_checker}
              disabled={busy}
              aria-busy={busy}
              onChange={(e) => change({ maker_checker: e.target.checked })}
            />
            Review rules: nobody checks their own work
          </label>
          <p className="muted small" style={{ margin: '6px 0 0' }}>
            When on, whoever did a task (or the workflow stages before a review) can’t pass its check: not as its named checker,
            not as a team lead or manager, not with the review permission. A team task’s checker can’t be the person doing it,
            and a team task with a named checker always goes to them, even when its kind of work isn’t set to be checked.
            When off, anyone allowed to review passes any check, as before.
          </p>
        </>
      )}
      {settings.rework_to_previous !== undefined && (
        <>
          <label className="inline-check" style={{ marginTop: 14 }}>
            <input
              type="checkbox"
              checked={settings.rework_to_previous}
              disabled={busy}
              aria-busy={busy}
              onChange={(e) => change({ rework_to_previous: e.target.checked })}
            />
            Send rework back to whoever did that stage
          </label>
          <p className="muted small" style={{ margin: '6px 0 0' }}>
            When on, work a workflow sends back to a stage someone already did goes back to that person, if they are still
            active and may be given that team’s work; otherwise the team hands it out as usual. When off, it goes to the
            team’s queue or its usual way of handing out work, as before.
          </p>
        </>
      )}
      <label className="inline-check" style={{ marginTop: 14 }}>
        <input
          type="checkbox"
          checked={settings.revenue_activities}
          disabled={busy}
          aria-busy={busy}
          onChange={(e) => change({ revenue_activities: e.target.checked })}
        />
        Log finished sales tasks on the lead’s timeline
      </label>
      <p className="muted small" style={{ margin: '6px 0 0' }}>
        When on, a call, email or meeting (or any other sales task) about a lead, opportunity or contract is added to
        its activity timeline when the task is finished, with its outcome and note, so nobody logs the same call twice.
        Stop logging those by hand once this is on. Tasks finished before it was switched on aren’t added.
      </p>
      <label className="inline-check" style={{ marginTop: 14 }}>
        <input
          type="checkbox"
          checked={Boolean(settings.billing_milestones)}
          disabled={busy}
          aria-busy={busy}
          onChange={(e) => change({ billing_milestones: e.target.checked })}
        />
        Make a payment ready to bill when its milestone is reached
      </label>
      <p className="muted small" style={{ margin: '6px 0 0' }}>
        When on, accepting a billing milestone of a project linked to a contract makes the contract’s planned payment
        for that milestone ready to bill (matched by the milestone’s code), and completing the project does the same for
        an on-completion payment. The people who bill are told. Milestones reached before it was switched on aren’t sent.
      </p>
      <p className="muted small" style={{ margin: '14px 0 0' }}>
        Need to switch event-driven follow-up tasks on or off?{' '}
        <Link to="/automatic-tasks">Manage Automatic tasks</Link>.
      </p>
    </div>
  )
}
