import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { policiesApi } from '@/features/policies/api.js'
import { supportApi } from '@/features/support/api.js'
import { knowledgeApi } from '@/features/knowledge/api.js'
import {
  buildArticlePayload,
  canEditKnowledge,
  parseShortTagList,
  suggestTicketCategories,
  validateArticleDraft,
} from '@/features/knowledge/knowledge.js'
import '@/features/knowledge/knowledge.css'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import SimpleText from '@/shared/text/simpleText.js'

const EMPTY_FORM = {
  title: '',
  summary: '',
  body: '',
  category_id: '',
  audience: 'internal',
  tags: '',
  ticket_categories: [],
  sop_code: '',
  review_by: '',
  version: 1,
}

function toForm(article) {
  return {
    title: article.title ?? '',
    summary: article.summary ?? '',
    body: article.body ?? '',
    category_id: article.category_id ?? '',
    audience: article.audience === 'customer' ? 'customer' : 'internal',
    tags: (article.tags ?? []).join(', '),
    ticket_categories: [...(article.ticket_categories ?? [])],
    sop_code: article.sop_code ?? '',
    review_by: article.review_by ?? '',
    version: article.version ?? 1,
  }
}

export default function KnowledgeEditor() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()

  const canReadSupport = hasAccess(user, ACCESS.support)
  const canReadPolicies = hasAccess(user, ACCESS.policies)

  const detail = useQuery(
    ['kb-article', orgId, id],
    ({ signal }) => knowledgeApi.article(orgId, id, { signal }),
    { enabled: Boolean(orgId && isEdit), live: false },
  )

  const categoriesQuery = useQuery(
    ['kb-categories', orgId, 'all'],
    ({ signal }) => knowledgeApi.categories(orgId, { include_archived: true }, { signal }),
    { enabled: Boolean(orgId) },
  )

  const ticketsQuery = useQuery(
    ['support-tickets', orgId, 'kb-category-picks'],
    ({ signal }) => supportApi.list(orgId, { limit: 100 }, { signal }).catch(() => ({ data: [] })),
    { enabled: Boolean(orgId && canReadSupport) },
  )

  const articlesLookupQuery = useQuery(
    ['kb-articles', orgId, 'category-picks'],
    ({ signal }) => knowledgeApi.articles(orgId, { limit: 100 }, { signal }).catch(() => ({ data: [] })),
    { enabled: Boolean(orgId) },
  )

  const sopsQuery = useQuery(
    ['kb-sop-options', orgId],
    ({ signal }) => policiesApi.list(orgId, { kind: 'sop', limit: 100 }, { signal }).catch(() => ({ data: [] })),
    { enabled: Boolean(orgId && canReadPolicies) },
  )

  const [form, setForm] = useState(EMPTY_FORM)
  const [seededId, setSeededId] = useState(null)
  const [customTicketCat, setCustomTicketCat] = useState('')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState(null)
  const [error, setError] = useState(null)

  const article = detail.data
  useEffect(() => {
    if (isEdit && article && seededId !== article.id) {
      setForm(toForm(article))
      setSeededId(article.id)
    }
  }, [isEdit, article, seededId])

  const selectableCategories = useMemo(
    () =>
      (categoriesQuery.data ?? []).filter(
        (c) => !c.archived || c.id === form.category_id,
      ),
    [categoriesQuery.data, form.category_id],
  )

  const ticketCategoryChoices = useMemo(
    () =>
      suggestTicketCategories({
        tickets: ticketsQuery.data?.data ?? [],
        articles: articlesLookupQuery.data?.data ?? [],
        current: form.ticket_categories,
      }),
    [ticketsQuery.data, articlesLookupQuery.data, form.ticket_categories],
  )

  const previewTags = useMemo(() => parseShortTagList(form.tags), [form.tags])

  if (isEdit && detail.loading && !article) return <DetailSkeleton />
  if (isEdit && !article) {
    return (
      <div className="kb-shell">
        <ErrorBanner error={detail.error} onRetry={detail.reload} />
        <Link className="btn secondary" to="/knowledge">← Back to knowledge base</Link>
      </div>
    )
  }

  if (isEdit && article && !canEditKnowledge(article, user)) {
    return (
      <div className="kb-shell">
        <div className="panel">
          <p className="muted">You do not have permission to edit this article.</p>
          <Link className="btn secondary" to={`/knowledge/${article.id}`}>← Back to article</Link>
        </div>
      </div>
    )
  }

  const toggleTicketCategory = (cat) => {
    const exists = form.ticket_categories.some((c) => c.toLowerCase() === cat.toLowerCase())
    const next = exists
      ? form.ticket_categories.filter((c) => c.toLowerCase() !== cat.toLowerCase())
      : [...form.ticket_categories, cat]
    setForm((prev) => ({ ...prev, ticket_categories: next }))
  }

  const addCustomTicketCategory = () => {
    const cleaned = customTicketCat.trim()
    if (!cleaned) return
    if (!form.ticket_categories.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
      setForm((prev) => ({ ...prev, ticket_categories: [...prev.ticket_categories, cleaned] }))
    }
    setCustomTicketCat('')
  }

  async function save(e) {
    e.preventDefault()
    const validationProblem = validateArticleDraft(form)
    if (validationProblem) {
      setProblem(validationProblem)
      return
    }
    setSaving(true)
    setProblem(null)
    setError(null)
    try {
      const payload = buildArticlePayload(form, { isEdit })
      const saved = isEdit
        ? await knowledgeApi.updateArticle(orgId, id, payload)
        : await knowledgeApi.createArticle(orgId, payload)
      invalidate(['kb-articles', orgId])
      invalidate(['kb-article', orgId, saved.id])
      invalidate(['kb-article-revisions', orgId, saved.id])
      navigate(`/knowledge/${saved.id}`, { replace: true })
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <div className="kb-shell">
      <div className="page-head">
        <div>
          <div className="small muted" style={{ marginBottom: 4 }}>
            <Link to={isEdit ? `/knowledge/${id}` : '/knowledge'}>
              ← {isEdit ? article.number : 'Knowledge base'}
            </Link>
          </div>
          <h1>{isEdit ? `Edit ${article.number}` : 'New knowledge article'}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {isEdit && article.status === 'published'
              ? 'Saving updates the published article right away and keeps the previous version in Revisions.'
              : 'Supports headings (# / ##), bullet lists (- item), blank-line paragraphs, and http(s) links.'}
          </p>
        </div>
      </div>

      <ErrorBanner error={error} />
      {problem && (
        <div className="panel" role="alert" style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
          {problem}
        </div>
      )}

      <form onSubmit={save} className="kb-shell">
        <div className="kb-editor-grid">
          <div className="panel">
            <h2 style={{ fontSize: 15, margin: '0 0 12px' }}>Write article</h2>

            <div className="field">
              <label htmlFor="kb-title">Title</label>
              <input
                id="kb-title"
                required
                maxLength={255}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="kb-summary">Short summary (shown in search results and replies)</label>
              <textarea
                id="kb-summary"
                rows={2}
                maxLength={500}
                value={form.summary}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="kb-body">Article body</label>
              <textarea
                id="kb-body"
                rows={12}
                placeholder={'# Overview\nExplain the fix clearly.\n\n- Step 1\n- Step 2'}
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="field">
                <label htmlFor="kb-category">Category</label>
                <select
                  id="kb-category"
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                >
                  <option value="">— No category —</option>
                  {selectableCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}{c.archived ? ' (archived)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="kb-audience">Audience</label>
                <select
                  id="kb-audience"
                  value={form.audience}
                  onChange={(e) => setForm({ ...form, audience: e.target.value })}
                >
                  <option value="internal">Internal staff only</option>
                  <option value="customer">Customer-ready (can send in ticket replies)</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="field">
                <label htmlFor="kb-sop">Related SOP code (optional)</label>
                <input
                  id="kb-sop"
                  maxLength={100}
                  list="kb-sop-list"
                  placeholder="e.g. SOP-SEC-01"
                  value={form.sop_code}
                  onChange={(e) => setForm({ ...form, sop_code: e.target.value })}
                />
                {canReadPolicies && (
                  <datalist id="kb-sop-list">
                    {(sopsQuery.data?.data ?? []).map((p) => (
                      <option key={p.id} value={p.code}>{p.title}</option>
                    ))}
                  </datalist>
                )}
              </div>

              <div className="field">
                <label htmlFor="kb-review-by">Review by (optional)</label>
                <input
                  id="kb-review-by"
                  type="date"
                  value={form.review_by}
                  onChange={(e) => setForm({ ...form, review_by: e.target.value })}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="kb-tags">Tags (comma-separated, max 20)</label>
              <input
                id="kb-tags"
                placeholder="e.g. webhook, auth, invoice"
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
              />
              {previewTags.length > 0 && (
                <div className="kb-tag-list" style={{ marginTop: 6 }}>
                  {previewTags.map((t) => (
                    <span key={t} className="kb-tag">{t}</span>
                  ))}
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor="kb-ticket-cat-custom">Ticket categories this answers</label>
              <div className="kb-ticket-cats-picks">
                {ticketCategoryChoices.map((cat) => {
                  const selected = form.ticket_categories.some((c) => c.toLowerCase() === cat.toLowerCase())
                  return (
                    <button
                      key={cat}
                      type="button"
                      className={`kb-pick-chip${selected ? ' is-on' : ''}`}
                      onClick={() => toggleTicketCategory(cat)}
                    >
                      {cat}{selected ? ' ✓' : ''}
                    </button>
                  )
                })}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <input
                  id="kb-ticket-cat-custom"
                  placeholder="Add another ticket category…"
                  maxLength={50}
                  value={customTicketCat}
                  onChange={(e) => setCustomTicketCat(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addCustomTicketCategory()
                    }
                  }}
                />
                <button type="button" className="btn secondary small-btn" onClick={addCustomTicketCategory}>
                  Add
                </button>
              </div>
            </div>

            <div className="row-actions">
              <Link className="btn secondary" to={isEdit ? `/knowledge/${id}` : '/knowledge'}>
                Cancel
              </Link>
              <button className="btn" disabled={saving} aria-busy={saving}>
                {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Save draft'}
              </button>
            </div>
          </div>

          <div className="panel">
            <h2 style={{ fontSize: 15, margin: '0 0 10px' }}>Live preview</h2>
            <div className="kb-preview-pane">
              <h3 style={{ margin: '0 0 8px', fontSize: 18 }}>
                {form.title.trim() || <span className="muted">Untitled article</span>}
              </h3>
              {form.summary.trim() && <p className="kb-summary">{form.summary.trim()}</p>}
              {form.body.trim() ? (
                <SimpleText text={form.body} />
              ) : (
                <p className="muted small">Start typing on the left to preview headings, bullet lists, paragraphs, and links.</p>
              )}
            </div>
          </div>
        </div>
      </form>
    </div>
  )
}
