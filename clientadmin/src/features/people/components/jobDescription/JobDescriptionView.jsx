import { useMemo } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { skills as fetchSkills } from '@/features/management/api.js'
import { skillLevelLabel } from '@/features/management/skills.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import '@/features/people/jobDescriptions.css'
import {
  frequencyLabel,
  groupByArea,
  requirementKindLabel,
  weightWarning,
} from '@/features/people/jobDescriptions.js'
import { formatDate } from '@/features/people/utils.js'
import { useLookup } from '@/shared/api/useQuery.js'

// Read-only view of a job description version (published, retired, or draft preview).
export default function JobDescriptionView({ jd, title, reportsToTitle, compact = false }) {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canReadSkills = hasAccess(user, ACCESS.skills)
  const hasSkillCodes = Boolean(jd?.requirements?.some((q) => q.skill_code))
  const skillsQ = useLookup(['management-skills', orgId], ({ signal }) => fetchSkills(orgId, {}, { signal }), {
    enabled: Boolean(orgId && canReadSkills && hasSkillCodes),
  })
  const skillNames = useMemo(
    () => Object.fromEntries((skillsQ.data ?? []).map((s) => [s.code, s.name])),
    [skillsQ.data],
  )

  if (!jd) return null

  const groups = groupByArea(jd.responsibilities)
  const responsibilities = jd.responsibilities || []
  const requirements = jd.requirements || []
  const warn = !compact ? weightWarning(jd.weight_total) : null

  let metaStatus = 'Draft, not published'
  if (jd.status === 'template') {
    metaStatus = 'Template'
  } else if (jd.status === 'published') {
    metaStatus = jd.published_at ? `Version ${jd.version} · Published ${formatDate(jd.published_at)}` : `Version ${jd.version} · Published`
  } else if (jd.status === 'retired') {
    metaStatus = jd.published_at ? `Version ${jd.version} · Retired · Published ${formatDate(jd.published_at)}` : `Version ${jd.version} · Retired`
  }

  return (
    <div className="jd-view">
      {title && <h3 className="jd-view-title">{title}</h3>}
      <p className="jd-meta">
        {metaStatus}
        {reportsToTitle ? ` · Reports to ${reportsToTitle}` : ''}
      </p>

      <div className="jd-section">
        <h3>Why this job exists</h3>
        {jd.purpose ? (
          <p className="jd-purpose">{jd.purpose}</p>
        ) : (
          <p className="muted small">None listed.</p>
        )}
      </div>

      <div className="jd-section">
        <h3>Responsibilities</h3>
        {responsibilities.length === 0 ? (
          <p className="muted small">None listed.</p>
        ) : (
          <>
            {groups.map((group) => (
              <div key={group.area} className="jd-area">
                <h4 className="jd-area-title">{group.area}</h4>
                <ul className="jd-list">
                  {group.items.map((r, idx) => {
                    const chips = [
                      r.frequency ? frequencyLabel(r.frequency) : null,
                      r.weight_pct != null ? `${r.weight_pct}%` : null,
                      !compact && r.measure ? `Measured by: ${r.measure}` : null,
                      !compact && r.target ? `Target: ${r.target}` : null,
                    ].filter(Boolean)
                    return (
                      <li key={r.id || `${group.area}-${idx}`} className="jd-resp">
                        <p className="jd-resp-text">{r.text}</p>
                        {chips.length > 0 && (
                          <div className="jd-chips">
                            {chips.map((c, cIdx) => (
                              <span key={cIdx} className="jd-chip">{c}</span>
                            ))}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
            {!compact && jd.weight_total != null && (
              <div className="jd-weight-line">
                <span>Total weight: {jd.weight_total}%</span>
                {warn && <span className="jd-weight-warn">{warn}</span>}
              </div>
            )}
          </>
        )}
      </div>

      <div className="jd-section">
        <h3>Requirements</h3>
        {requirements.length === 0 ? (
          <p className="muted small">None listed.</p>
        ) : (
          <ul className="jd-list">
            {requirements.map((q, idx) => {
              const years = q.years != null ? `${q.years} ${Number(q.years) === 1 ? 'year' : 'years'}` : null
              const skillText =
                q.kind === 'skill' && q.skill_code
                  ? `Skill: ${skillNames[q.skill_code] || q.skill_code}${q.min_level ? `, level ${q.min_level} (${skillLevelLabel(q.min_level)}) or higher` : ''}`
                  : null
              const meta = [
                requirementKindLabel(q.kind),
                years,
                q.required === false ? 'Nice to have' : 'Required',
              ].filter(Boolean).join(' · ')
              return (
                <li key={`${q.kind}-${idx}`} className="jd-req">
                  <p className="jd-req-text">{q.text}</p>
                  {skillText && <div className="small"><strong>{skillText}</strong></div>}
                  <div className="muted small">{meta}</div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {jd.working_conditions && (
        <div className="jd-section">
          <h3>Working conditions</h3>
          <p className="jd-purpose">{jd.working_conditions}</p>
        </div>
      )}
    </div>
  )
}
