// Lead ads CSV (Meta Facebook / Instagram instant forms, also Google Ads lead forms or a sales team's
// follow-up sheet) -> FBOS lead import rows. Pure functions, no React (tests/meta_leads.test.mjs).
//
// Each file column gets a ROLE (guessed from its header, changeable on screen): the contact fields the
// lead import needs, Meta's reserved columns (id, created_time, ad / ad set / campaign / form names,
// platform, is_organic), and the form's own questions, which differ per form and are kept on the lead
// and in its first history note. The rows then go through the check-first lead import (POST /lead-imports),
// with this campaign's code in the campaign column, which links every lead to the campaign.
import { columnKey, readCsv } from '../../shared/utils/csvImport.js'

// Meta prefixes some cells: ids `l:123`, phones `p:+91...`, ads `ag:`, ad sets `as:`, campaigns `c:`, forms `f:`.
const META_PREFIX = /^(?:l|p|ag|as|c|f):/i

const PLATFORM_LABELS = { fb: 'Facebook', ig: 'Instagram', an: 'Audience Network', msg: 'Messenger', wa: 'WhatsApp', th: 'Threads' }

const SERVICE_LABELS = {
  ai_automation: 'AI automation',
  digital_marketing: 'Digital marketing',
  google_meta_ads: 'Google & Meta ads',
  seo: 'SEO',
  mobile_app_development: 'Mobile app development',
  web_development: 'Web development',
}

// What a column may be used as. `multi`: several columns may share the role.
export const LEAD_ROLES = [
  { key: 'external_id', label: 'Lead id (avoids duplicates on re-import)', group: 'Lead' },
  { key: 'created', label: 'Date the lead came in', group: 'Lead' },
  { key: 'full_name', label: 'Full name', group: 'Contact' },
  { key: 'first_name', label: 'First name', group: 'Contact' },
  { key: 'last_name', label: 'Last name', group: 'Contact' },
  { key: 'email', label: 'Email', group: 'Contact' },
  { key: 'phone', label: 'Phone', group: 'Contact' },
  { key: 'whatsapp', label: 'WhatsApp number', group: 'Contact' },
  { key: 'company', label: 'Company', group: 'Contact' },
  { key: 'job_title', label: 'Job title', group: 'Contact' },
  { key: 'city', label: 'City', group: 'Location' },
  { key: 'state', label: 'State', group: 'Location' },
  { key: 'country', label: 'Country', group: 'Location' },
  { key: 'zip', label: 'PIN / ZIP code', group: 'Location' },
  { key: 'street', label: 'Street address', group: 'Location' },
  { key: 'service', label: 'Service wanted', group: 'Answers' },
  { key: 'budget', label: 'Budget', group: 'Answers' },
  { key: 'answer', label: 'Other form answer (kept + in notes)', group: 'Answers', multi: true },
  { key: 'follow_up', label: 'Follow-up / call remark', group: 'Sales sheet', multi: true },
  { key: 'notes', label: 'Notes', group: 'Sales sheet', multi: true },
  { key: 'sheet_status', label: 'Status in the sheet', group: 'Sales sheet' },
  { key: 'owner_email', label: 'Owner email (who follows up)', group: 'Sales sheet' },
  { key: 'next_follow_up', label: 'Next follow-up date', group: 'Sales sheet' },
  { key: 'meta_campaign', label: 'Ad campaign name', group: 'Ad' },
  { key: 'meta_adset', label: 'Ad set name', group: 'Ad' },
  { key: 'meta_ad', label: 'Ad name', group: 'Ad' },
  { key: 'meta_form', label: 'Form name', group: 'Ad' },
  { key: 'platform', label: 'Platform (fb / ig)', group: 'Ad' },
  { key: 'organic', label: 'Organic lead flag', group: 'Ad' },
  { key: 'keep', label: 'Keep with the lead only', group: 'Other', multi: true },
  { key: 'ignore', label: 'Leave out', group: 'Other', multi: true },
]
const MULTI = new Set(LEAD_ROLES.filter((r) => r.multi).map((r) => r.key))

// Header (normalized by columnKey, with `?` and other punctuation dropped) -> role.
// Meta's reserved and standard question names first, then common sheet / Google Ads / Hindi-English variants.
const ALIASES = {
  external_id: ['id', 'lead_id', 'leadgen_id', 'meta_lead_id'],
  created: ['created_time', 'created_at', 'created', 'submitted_at', 'submission_time', 'lead_date', 'date', 'timestamp', 'time'],
  full_name: ['full_name', 'name', 'contact_name', 'customer_name', 'user_name', 'your_name', 'naam'],
  first_name: ['first_name', 'given_name'],
  last_name: ['last_name', 'surname', 'family_name'],
  email: ['email', 'email_address', 'work_email', 'e_mail', 'user_email', 'contact_email'],
  phone: ['phone_number', 'phone', 'mobile', 'mobile_number', 'contact_number', 'work_phone_number', 'user_phone', 'contact_phone', 'phone_no', 'mobile_no'],
  whatsapp: ['whatsapp_number', 'whatsapp', 'whatsapp_no', 'whats_app_number'],
  company: ['company_name', 'company', 'business_name', 'organisation', 'organization', 'firm_name'],
  job_title: ['job_title', 'designation', 'title', 'role'],
  city: ['city', 'town', 'location'],
  state: ['state', 'province', 'region'],
  country: ['country'],
  zip: ['zip_code', 'zip', 'post_code', 'postcode', 'postal_code', 'pin_code', 'pincode'],
  street: ['street_address', 'address', 'full_address'],
  sheet_status: ['lead_status', 'status', 'stage'],
  owner_email: ['owner_email', 'assigned_to_email'],
  next_follow_up: ['next_follow_up', 'next_follow_up_on', 'next_follow_up_date', 'follow_up_date', 'callback_date'],
  notes: ['notes', 'note', 'remarks', 'remark', 'comments', 'comment'],
  meta_campaign: ['campaign_name', 'campaign'],
  meta_adset: ['adset_name', 'ad_set_name', 'ad_group_name'],
  meta_ad: ['ad_name'],
  meta_form: ['form_name', 'lead_form_name'],
  platform: ['platform', 'source_platform'],
  organic: ['is_organic', 'organic'],
  ignore: ['ad_id', 'adset_id', 'campaign_id', 'form_id', 'ad_group_id', 'gcl_id', 'gclid', 'inbox_url', 'custom_disclaimer_responses', 'is_test', 'retailer_item_id', 'vehicle'],
}
const ROLE_BY_ALIAS = new Map()
for (const [role, names] of Object.entries(ALIASES)) for (const name of names) if (!ROLE_BY_ALIAS.has(name)) ROLE_BY_ALIAS.set(name, role)

const clean = (value) => String(value ?? '').trim()
const stripMeta = (value) => clean(value).replace(META_PREFIX, '').trim()
// Header key without punctuation: `which_service_are_you_looking_for?` -> `which_service_are_you_looking_for`.
export const headerKey = (header) => columnKey(String(header ?? '').replace(/[^\p{L}\p{N}\s_-]+/gu, ' '))

// --- Reading the file ----------------------------------------------------------------------------

// Bytes -> text: UTF-8, or UTF-16 (Meta's own "Download leads" CSV is often UTF-16, tab separated).
export function decodeBytes(buffer) {
  const bytes = new Uint8Array(buffer)
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  // No byte order mark but every other byte zero: UTF-16 all the same.
  const sample = bytes.subarray(0, Math.min(bytes.length, 400))
  let oddZeros = 0
  let evenZeros = 0
  sample.forEach((b, i) => { if (b === 0) (i % 2 ? oddZeros++ : evenZeros++) })
  if (sample.length >= 4 && oddZeros > sample.length / 4) return new TextDecoder('utf-16le').decode(bytes)
  if (sample.length >= 4 && evenZeros > sample.length / 4) return new TextDecoder('utf-16be').decode(bytes)
  return new TextDecoder('utf-8').decode(bytes)
}

// Text -> { headers, rows, problems }; the delimiter (comma, tab, semicolon) is detected by papaparse.
// A title or blank line above the header (some exports have one) is skipped.
export function readLeadSheet(text) {
  const sheet = readCsv(String(text ?? '').replace(/^﻿/, ''))
  const looksLikeHeader = (cells) => cells.filter((c) => ROLE_BY_ALIAS.has(headerKey(c))).length >= 2
  if (looksLikeHeader(sheet.headers) || !sheet.rows.length) return sheet
  const at = sheet.rows.slice(0, 5).findIndex((r) => looksLikeHeader(r.cells.map(clean)))
  if (at === -1) return sheet
  const headerRow = sheet.rows[at]
  return { headers: headerRow.cells.map(clean), rows: sheet.rows.slice(at + 1), problems: sheet.problems }
}

// --- Guessing what each column is -----------------------------------------------------------------

function guessRole(header) {
  const key = headerKey(header)
  if (!key) return 'ignore'
  if (ROLE_BY_ALIAS.has(key)) return ROLE_BY_ALIAS.get(key)
  if (/^follow_?up_?\d*$|^call_?\d+$|^remark_?\d+$|^attempt_?\d+$|^followup/.test(key)) return 'follow_up'
  if (/whats_?app/.test(key)) return 'whatsapp'
  if (/(^|_)(e_?mail)(_|$)/.test(key)) return 'email'
  if (/(^|_)(phone|mobile|contact_no|contact_number)(_|$)/.test(key)) return 'phone'
  if (/budget|spend|investment/.test(key)) return 'budget'
  if (/service|looking_for|interested_in|requirement|which_product|what_product/.test(key)) return 'service'
  if (/(^|_)city(_|$)/.test(key)) return 'city'
  if (/company|business_name/.test(key)) return 'company'
  if (/(^|_)(id)$/.test(key)) return 'ignore'
  // Anything else on a lead form is one of its own questions.
  return 'answer'
}

// header index -> role; single roles go to the first column only (later ones are kept as answers).
export function guessRoles(headers) {
  const taken = new Set()
  const roles = {}
  headers.forEach((header, index) => {
    let role = guessRole(header)
    if (!MULTI.has(role) && taken.has(role)) role = role === 'ignore' ? 'ignore' : 'answer'
    if (!MULTI.has(role)) taken.add(role)
    roles[index] = role
  })
  return roles
}

// Problems that stop the import, and a note when the file doesn't look like a lead export.
export function roleProblems(roles) {
  const used = Object.values(roles)
  const count = (role) => used.filter((r) => r === role).length
  const problems = []
  for (const role of LEAD_ROLES) {
    if (!role.multi && count(role.key) > 1) problems.push(`Only one column can be "${role.label}".`)
  }
  if (!used.some((r) => r === 'full_name' || r === 'first_name')) problems.push('Pick the column with the person\'s name (Full name, or First name).')
  if (!used.some((r) => r === 'email' || r === 'phone' || r === 'whatsapp')) problems.push('Pick an Email or Phone column: every lead needs one of them.')
  return problems
}

// A leads file (one person per row) rather than a results report (spend per day): it has the name and
// contact columns a lead needs and no spend / cost / amount spent column.
export function looksLikeLeadFile(text) {
  const { headers } = readLeadSheet(text)
  if (!headers.length) return false
  const hasSpend = headers.some((h) => /spend|cost|amount_spent|impressions|impr/.test(headerKey(h)))
  return !hasSpend && roleProblems(guessRoles(headers)).length === 0
}

export function isMetaLeadExport(headers) {
  const keys = new Set(headers.map(headerKey))
  return ['form_id', 'form_name', 'ad_id', 'adset_id', 'is_organic', 'platform', 'created_time'].filter((k) => keys.has(k)).length >= 2
}

// --- Values --------------------------------------------------------------------------------------

// `<test lead: dummy data for ...>` cells, or test@meta.com, mark a lead from Meta's Lead Ads Testing Tool.
export function isTestLead(cells) {
  return cells.some((cell) => /<test lead:/i.test(String(cell ?? '')) || clean(cell).toLowerCase() === 'test@meta.com')
}

// `google_&_meta_ads|seo` -> `Google & Meta ads, SEO`; plain text is kept.
export function serviceLabels(raw) {
  return clean(raw)
    .split(/[|;]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => SERVICE_LABELS[columnKey(part.replace(/&/g, ''))] || (/_/.test(part) && !/\s/.test(part) ? part.replace(/_+/g, ' ') : part))
    .join(', ')
}

// A phone the lead import accepts (digits, spaces, + - . and brackets, 7 to 15 digits), else ''.
export function metaPhone(raw) {
  let text = stripMeta(raw).replace(/^'+/, '').replace(/\./g, ' ').trim()
  // Spreadsheets turn 919876543210 into 9.19876543210E+11.
  if (/^\d(\s\d+)?e\+\d+$/i.test(text.replace(/\s/g, ''))) text = String(Math.round(Number(text.replace(/\s/g, '.'))))
  if (!text || !/^[+\d\s()-]+$/.test(text)) return ''
  const digits = text.replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15) return ''
  // 0091 / 091 trunk prefixes -> +91.
  if (/^00\d/.test(digits) && !text.startsWith('+')) return `+${digits.slice(2)}`
  return text
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }
const pad = (n) => String(n).padStart(2, '0')

// A lead's date as YYYY-MM-DD in `timeZone`: Meta's `2026-11-15T04:35:11-05:00` (or +0000), plain
// dates, DD/MM/YYYY (India), `15 Nov 2026`, `Nov 15, 2026`, and Excel serial day numbers. '' if unreadable.
export function metaDate(raw, timeZone = 'Asia/Kolkata') {
  const text = clean(raw)
  if (!text) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  let m = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ ,T].*)?$/)
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`
  m = text.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s,-]+(\d{4})/)
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}`
  m = text.match(/^([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})/)
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(m[2])}`
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const when = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(text)) * 86400000)
    return when.toISOString().slice(0, 10)
  }
  // Meta writes offsets as +0000; Date wants +00:00.
  const when = new Date(text.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'))
  if (Number.isNaN(when.getTime())) return ''
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(when)
}

// A company cell that says nothing (`.`, `-`, `Others`, `NA`) is left out.
function companyName(raw) {
  const text = clean(raw)
  if (!text || /^[\s.\-_/]+$/.test(text) || /^(?:others?|n\/?a|none|nil|self|-)$/i.test(text)) return ''
  return text
}

// --- Columns out of line ----------------------------------------------------------------------------
// Meta exports (and sheets made from them) sometimes name a question in the header that the rows don't
// have (a question added to or removed from the form): from that column on, every value sits one column
// to the left and the row ends with a blank. We find that column from what the cells look like.

const LOOKS_LIKE = {
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
  phone: (v) => Boolean(metaPhone(v)),
  whatsapp: (v) => Boolean(metaPhone(v)),
  created: (v) => /\d{4}/.test(v) && Boolean(metaDate(v)),
  external_id: (v) => /^l:\d+$|^\d{8,}$/.test(v),
  platform: (v) => /^(fb|ig|an|msg|wa|th|facebook|instagram)$/i.test(v),
  organic: (v) => /^(true|false|0|1|yes|no)$/i.test(v),
  full_name: (v) => !/@/.test(v) && !metaPhone(v) && /\p{L}/u.test(v),
  first_name: (v) => !/@/.test(v) && !metaPhone(v) && /\p{L}/u.test(v),
  // Meta writes multiple-choice answers as snake_case values joined by |.
  service: (v) => /^[a-z0-9&]+(?:_[a-z0-9&]+)*(?:\|[a-z0-9&]+(?:_[a-z0-9&]+)*)*$/.test(v) || /\p{L}{3}/u.test(v),
  budget: (v) => /\d|lakh|lac|crore|k\b|under|above|less|more|₹|rs/i.test(v),
}

function rowScore(cells, roles) {
  let score = 0
  for (const [index, role] of Object.entries(roles)) {
    const test = LOOKS_LIKE[role]
    const value = clean(cells[index])
    if (test && value) score += test(value) ? 1 : -1
  }
  return score
}

// A blank at `at`; the row keeps its width, and a value pushed past the last column is joined to it.
function insertBlank(cells, at, width) {
  const moved = [...cells.slice(0, at), '', ...cells.slice(at)]
  if (moved.length <= width) return moved
  const tail = moved.slice(width - 1).map(clean).filter(Boolean).join(' | ')
  return [...moved.slice(0, width - 1), tail]
}

/**
 * Puts values back under their header when the rows lack one of the header's columns.
 * The column is found from the whole file; a row is moved only when its contents then fit their
 * headers better. Nothing is lost: a value pushed past the last column is joined to the last one.
 * @returns {{ sheet, missingColumn: string|null, movedRows: number }}
 */
export function realignSheet(sheet, roles) {
  const width = sheet.headers.length
  const candidates = sheet.rows.filter((r) => r.cells.length >= width - 1)
  if (!candidates.length) return { sheet, missingColumn: null, movedRows: 0 }
  let best = { at: -1, gain: 0 }
  for (let at = 0; at < width - 1; at++) {
    let gain = 0
    for (const row of candidates) gain += rowScore(insertBlank(row.cells, at, width), roles) - rowScore(row.cells, roles)
    // On a tie the later column wins: the fewest values move.
    if (gain > 0 && gain >= best.gain) best = { at, gain }
  }
  // Worth doing only if it helps clearly: at least one matching cell per two candidate rows.
  if (best.at === -1 || best.gain < Math.max(2, candidates.length / 2)) return { sheet, missingColumn: null, movedRows: 0 }
  let movedRows = 0
  const rows = sheet.rows.map((row) => {
    const moved = insertBlank(row.cells, best.at, width)
    if (rowScore(moved, roles) <= rowScore(row.cells, roles)) return row
    movedRows++
    return { ...row, cells: moved }
  })
  return { sheet: { ...sheet, rows }, missingColumn: sheet.headers[best.at], movedRows }
}

// --- Building the import rows ---------------------------------------------------------------------

// Distinct values of the ad-campaign column, with how many rows each has (for the "which rows" filter).
export function adCampaigns(sheet, roles) {
  const index = Object.keys(roles).find((i) => roles[i] === 'meta_campaign')
  if (index == null) return []
  const counts = new Map()
  for (const row of sheet.rows) {
    if (isTestLead(row.cells)) continue
    const name = stripMeta(row.cells[index]) || ''
    counts.set(name, (counts.get(name) || 0) + 1)
  }
  return [...counts.entries()].map(([name, rows]) => ({ name, rows })).sort((a, b) => b.rows - a.rows)
}

/**
 * Turns a read sheet into lead import rows.
 * @param {{headers:string[], rows:{rowNo:number, cells:string[]}[]}} sheet from readLeadSheet
 * @param {Record<number,string>} roles header index -> role (guessRoles, changed on screen)
 * @param {{campaignRef?:string, today?:string, onlyAdCampaigns?:string[]|null, source?:string, timeZone?:string}} options
 *   campaignRef: this campaign's code, written to every row so the import links each lead to it;
 *   onlyAdCampaigns: keep only rows whose ad campaign name is one of these (null: all rows);
 *   nameFromContact: a row without a name is named after its phone or email instead of failing the check.
 * @returns {{ rows:{row_no:number, values:object}[], skippedTest:number[], skippedOther:number[], unnamed:number[] }}
 */
export function buildLeadRows(sheet, roles, { campaignRef, today, onlyAdCampaigns = null, source = 'campaign', timeZone, nameFromContact = true } = {}) {
  const columns = (role) => sheet.headers.map((_, i) => i).filter((i) => roles[i] === role)
  const first = (role) => columns(role)[0] ?? -1
  const out = []
  const skippedTest = []
  const skippedOther = []
  const unnamed = []
  const only = onlyAdCampaigns ? new Set(onlyAdCampaigns) : null
  const iMetaCampaign = first('meta_campaign')

  for (const row of sheet.rows) {
    const cell = (i) => (i === -1 ? '' : clean(row.cells[i]))
    const all = (role) => columns(role).map((i) => [sheet.headers[i], cell(i)]).filter(([, v]) => v)
    if (isTestLead(row.cells)) {
      skippedTest.push(row.rowNo)
      continue
    }
    if (only && !only.has(stripMeta(cell(iMetaCampaign)) || '')) {
      skippedOther.push(row.rowNo)
      continue
    }

    let name = cell(first('full_name')) || [cell(first('first_name')), cell(first('last_name'))].filter(Boolean).join(' ')
    const whatsappRaw = stripMeta(cell(first('whatsapp')))
    const phone = metaPhone(cell(first('phone'))) || metaPhone(whatsappRaw)
    if (!name && nameFromContact && (phone || cell(first('email')))) {
      name = `Lead ${phone || cell(first('email'))}`
      unnamed.push(row.rowNo)
    }
    const service = serviceLabels(cell(first('service')))
    const budget = cell(first('budget')).replace(/_/g, ' ')
    const created = metaDate(cell(first('created')), timeZone)
    const followUp = metaDate(cell(first('next_follow_up')), timeZone)
    const place = ['street', 'city', 'state', 'zip', 'country'].map((r) => cell(first(r))).filter(Boolean).join(', ')
    const answers = all('answer').map(([h, v]) => [h.replace(/[_?]+/g, ' ').replace(/\s+/g, ' ').trim(), serviceLabels(v) || v])
    const calls = all('follow_up')
    const status = cell(first('sheet_status'))

    const noteLines = [
      service && `Looking for: ${service}`,
      budget && `Budget: ${budget}`,
      cell(first('job_title')) && `Job title: ${cell(first('job_title'))}`,
      place && `Location: ${place}`,
      ...answers.map(([q, a]) => `${q}: ${a}`),
      status && `Status in sheet: ${status}`,
      ...calls.map(([h, v]) => `${h.trim()}: ${v}`),
      ...all('notes').map(([, v]) => v),
    ].filter(Boolean)

    // Without a Meta lead id, the phone (else the email) keeps a second import of the file from adding the lead again.
    const id = stripMeta(cell(first('external_id')))
    const contactRef = phone ? `phone:${phone.replace(/[^\d+]/g, '')}` : cell(first('email')) ? `email:${cell(first('email')).toLowerCase()}` : ''
    const values = {
      external_ref: id ? `meta:${id}` : contactRef || null,
      contact_name: name || null,
      contact_email: cell(first('email')) || null,
      contact_phone: phone || null,
      company_name: companyName(cell(first('company'))) || null,
      source,
      campaign: campaignRef || null,
      owner_email: cell(first('owner_email')) || null,
      // Submitting a lead form is the person asking to be contacted.
      consent: 'yes',
      created_on: created && (!today || created <= today) ? created : null,
      next_follow_up_on: followUp || null,
      notes: noteLines.length ? noteLines.join('\n') : null,
      // Kept with the lead's imported details.
      services_interested: service || null,
      budget: budget || null,
      job_title: cell(first('job_title')) || null,
      city: cell(first('city')) || null,
      state: cell(first('state')) || null,
      country: cell(first('country')) || null,
      zip_code: cell(first('zip')) || null,
      street_address: cell(first('street')) || null,
      whatsapp_number: whatsappRaw || null,
      ad_platform: PLATFORM_LABELS[cell(first('platform')).toLowerCase()] || cell(first('platform')) || null,
      ad_organic: cell(first('organic')) || null,
      ad_campaign: stripMeta(cell(iMetaCampaign)) || null,
      ad_set: stripMeta(cell(first('meta_adset'))) || null,
      ad_name: stripMeta(cell(first('meta_ad'))) || null,
      ad_form: stripMeta(cell(first('meta_form'))) || null,
      ad_lead_time: cell(first('created')) || null,
      sheet_lead_status: status || null,
    }
    calls.forEach(([, v], n) => { values[`follow_up_${n + 1}`] = v })
    for (const [header, value] of [...answers.map(([q, a]) => [q, a]), ...all('keep')]) {
      const key = headerKey(header).slice(0, 90) || 'answer'
      if (!(key in values)) values[key] = value
    }
    for (const key of Object.keys(values)) if (values[key] == null || values[key] === '') delete values[key]
    out.push({ row_no: row.rowNo, values })
  }
  return { rows: out, skippedTest, skippedOther, unnamed }
}

// Text -> rows with guessed roles: the one-call path (tests, and files that need no changes).
export function metaLeadRows(text, options = {}) {
  const read = readLeadSheet(text)
  const roles = guessRoles(read.headers)
  const { sheet, missingColumn, movedRows } = realignSheet(read, roles)
  return {
    ...buildLeadRows(sheet, roles, options),
    sheet,
    roles,
    missingColumn,
    movedRows,
    problems: [...read.problems, ...roleProblems(roles)],
  }
}
