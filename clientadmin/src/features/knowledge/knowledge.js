// Pure rules for Knowledge Base (zero imports so Node's test runner runs them directly).

export const MAX_KB_TAGS = 20
export const MAX_KB_TITLE = 255
export const MAX_KB_SUMMARY = 500
export const MAX_KB_BODY = 100000

const isAdmin = (user) => user?.user_type === 'client_admin'
const hasPerm = (user, code) => isAdmin(user) || (user?.permissions ?? []).includes(code)

export function canReadKnowledge(user) {
  return Boolean(user) && hasPerm(user, 'delivery.knowledge.read')
}

export function canWriteKnowledge(user) {
  return Boolean(user) && hasPerm(user, 'delivery.knowledge.write')
}

export function canManageKnowledge(user) {
  return Boolean(user) && hasPerm(user, 'delivery.knowledge.manage')
}

export function canViewRevisions(article, user) {
  return Boolean(article) && (canManageKnowledge(user) || canWriteKnowledge(user))
}

export function canEditKnowledge(article, user) {
  if (!article || !user) return false
  if (canManageKnowledge(user)) return true
  if (!canWriteKnowledge(user)) return false
  if (article.status === 'draft') {
    return article.created_by === user.id || article.owner_user_id === user.id
  }
  if (article.status === 'published') {
    return article.owner_user_id === user.id
  }
  return false
}

export function canPublishKnowledge(article, user) {
  return Boolean(article) && article.status === 'draft' && canManageKnowledge(user)
}

export function canArchiveKnowledge(article, user) {
  return (
    Boolean(article) &&
    (article.status === 'draft' || article.status === 'published') &&
    canManageKnowledge(user)
  )
}

export function canGiveFeedback(article, user) {
  return Boolean(article) && article.status === 'published' && canReadKnowledge(user)
}

export function canInsertArticleInReply(article, { isInternal = false } = {}) {
  if (!article) return false
  if (isInternal) return true
  return article.audience === 'customer'
}

export function buildReplyFromArticle(article) {
  if (!article) return ''
  const parts = [article.title, article.summary, article.body]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
  return parts.join('\n\n')
}

export function appendArticleToReply(existingText, article) {
  const addition = buildReplyFromArticle(article)
  const current = String(existingText ?? '').trim()
  if (!current) return addition
  if (!addition) return current
  return `${current}\n\n${addition}`
}

export function audienceLabel(audience) {
  return audience === 'customer' ? 'Customer-ready' : 'Internal staff'
}

export function isArticleReviewOverdue(article, todayIsoStr) {
  if (!article?.review_by || article.status === 'archived' || !todayIsoStr) return false
  return String(article.review_by).slice(0, 10) < String(todayIsoStr).slice(0, 10)
}

export function previousDayIso(todayIsoStr) {
  const [y, m, d] = String(todayIsoStr || '').slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return ''
  const dt = new Date(Date.UTC(y, m - 1, d - 1))
  return dt.toISOString().slice(0, 10)
}

export function parseShortTagList(raw) {
  if (Array.isArray(raw)) {
    return dedupeShortList(raw)
  }
  return dedupeShortList(String(raw ?? '').split(','))
}

function dedupeShortList(items) {
  const seen = new Set()
  const out = []
  for (const raw of items) {
    const cleaned = String(raw ?? '').trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned)
    if (out.length >= MAX_KB_TAGS) break
  }
  return out
}

export function suggestTicketCategories({ tickets = [], articles = [], current = [] } = {}) {
  const seen = new Set()
  const out = []
  const add = (val) => {
    const cleaned = String(val ?? '').trim()
    if (!cleaned) return
    const key = cleaned.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push(cleaned)
  }
  add('general')
  for (const t of tickets) add(t?.category)
  for (const a of articles) {
    for (const c of a?.ticket_categories ?? []) add(c)
  }
  for (const c of current) add(c)
  return out.sort((a, b) => a.localeCompare(b))
}

export function findPolicyBySopCode(policies = [], sopCode = '') {
  const target = String(sopCode ?? '').trim().toLowerCase()
  if (!target) return null
  return policies.find((p) => String(p?.code ?? '').trim().toLowerCase() === target) ?? null
}

export function validateArticleDraft(form) {
  const title = String(form?.title ?? '').trim()
  if (!title) return 'Article title is required.'
  if (title.length > MAX_KB_TITLE) return `Title must be at most ${MAX_KB_TITLE} characters.`
  const summary = String(form?.summary ?? '').trim()
  if (summary.length > MAX_KB_SUMMARY) return `Summary must be at most ${MAX_KB_SUMMARY} characters.`
  const body = String(form?.body ?? '')
  if (body.length > MAX_KB_BODY) return `Body must be at most ${MAX_KB_BODY} characters.`
  return null
}

export function buildArticlePayload(form, { isEdit = false } = {}) {
  const payload = {
    title: String(form.title ?? '').trim(),
    summary: String(form.summary ?? '').trim() || null,
    body: String(form.body ?? ''),
    category_id: form.category_id || null,
    audience: form.audience === 'customer' ? 'customer' : 'internal',
    tags: parseShortTagList(form.tags),
    ticket_categories: parseShortTagList(form.ticket_categories),
    sop_code: String(form.sop_code ?? '').trim() || null,
    review_by: String(form.review_by ?? '').trim() || null,
  }
  if (isEdit) {
    payload.version = Number(form.version)
  }
  return payload
}
