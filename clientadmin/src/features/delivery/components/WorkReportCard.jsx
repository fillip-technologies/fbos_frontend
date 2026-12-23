import { useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/delivery/work-report.css'
import { reportDueWeek, weekLabel, weekOf } from '@/features/delivery/workReport.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'

// On Friday the home page offers the week's work report by itself (and on Saturday, for whoever missed
// Friday); the rest of the week it is in the menu. "Done for this week" hides it until next Friday,
// remembered per person and week in this browser.
export default function WorkReportCard() {
  const { user } = useAuth()
  const week = reportDueWeek()
  const storeKey = week && user ? `fbos_work_report_done:${user.id}:${week.from}` : null
  const [hidden, setHidden] = useState(() => {
    if (!storeKey) return true
    try {
      return localStorage.getItem(storeKey) === '1'
    } catch {
      return false
    }
  })
  if (!week || !user || hidden || !hasAccess(user, ACCESS.tasks)) return null

  const lastWeek = week.from !== weekOf().from
  const hide = () => {
    setHidden(true)
    try {
      localStorage.setItem(storeKey, '1')
    } catch {
      // Without storage it comes back on the next visit, which does no harm.
    }
  }
  return (
    <section className="wr-due" aria-labelledby="wr-due-title">
      <div className="wr-due-text">
        <h2 id="wr-due-title">{lastWeek ? 'Last week’s work report is ready' : 'Your weekly work report is ready'}</h2>
        <p>
          {weekLabel(week)}. Growth Management has filled in what you finished, what is pending and the time you logged. Add your
          challenges and plan, then print it or save it as PDF.
        </p>
      </div>
      <div className="wr-due-actions">
        <Link className="btn" to={`/work-report${lastWeek ? `?week=${week.from}` : ''}`}>Open my report</Link>
        {hasAccess(user, ACCESS.teamDashboard) && (
          <Link className="btn secondary" to={`/work-report?view=team${lastWeek ? `&week=${week.from}` : ''}`}>Open team report</Link>
        )}
        <button type="button" className="link-btn" onClick={hide}>Done for this week</button>
      </div>
    </section>
  )
}
