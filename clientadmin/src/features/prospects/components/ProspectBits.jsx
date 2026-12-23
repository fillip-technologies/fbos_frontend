import { Link } from 'react-router-dom'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { BADGE_LABELS, RULE_HINTS, RULE_LABELS, STATUS_TONE, countryName, mailHref, safeWebUrl, telHref } from '@/features/prospects/rules.js'

export function ProspectStatus({ status }) {
  return <StatusBadge status={STATUS_TONE[status] || 'inactive'} label={BADGE_LABELS[status] || status} />
}

// The country, and under it what the country's rule allows: quiet, but always there.
export function CountryCell({ prospect }) {
  const rule = prospect.country_rule?.rule
  return (
    <>
      <div>{countryName(prospect.country)}</div>
      <div className="muted small" title={RULE_HINTS[rule]}>
        {RULE_LABELS[rule] || 'Blocked'}
      </div>
    </>
  )
}

// Shown wherever the person, phone or website is on the do-not-contact list.
export function DoNotContactNote({ prospect }) {
  if (!prospect.do_not_contact) return null
  return <span className="overdue small">Do not contact</span>
}

// An email or phone as a link; anything that isn't a plain address or number stays plain text.
export function EmailLink({ value }) {
  const href = mailHref(value)
  return href ? <a href={href}>{value}</a> : <>{value}</>
}

export function PhoneLink({ value }) {
  const href = telHref(value)
  return href ? <a href={href}>{value}</a> : <>{value}</>
}

// A website from outside: a link only when it is http or https, and it never hands the new page this one.
export function WebsiteLink({ value }) {
  const href = safeWebUrl(value)
  if (!value) return null
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {value}
    </a>
  ) : (
    <>{value}</>
  )
}

export function ProspectLink({ id, children }) {
  return <Link to={`/prospects/${id}`}>{children}</Link>
}
