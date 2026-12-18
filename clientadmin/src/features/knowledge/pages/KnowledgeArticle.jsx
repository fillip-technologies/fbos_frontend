import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { policiesApi } from '@/features/policies/api.js'
import { usersApi } from '@/features/users/api.js'
import { knowledgeApi } from '@/features/knowledge/api.js'
import {
  audienceLabel,
  canArchiveKnowledge,
  canEditKnowledge,
  canGiveFeedback,
  canPublishKnowledge,
  canViewRevisions,
  findPolicyBySopCode,
  isArticleReviewOverdue,
} from '@/features/knowledge/knowledge.js'
import '@/features/knowledge/knowledge.css'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import SimpleText from '@/shared/text/simpleText.js'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'

function MetaItem({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

export default function KnowledgeArticle() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()

  const [actionError, setActionError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [feedbackComment, setFeedbackComment] = useState('')
  const [selectedRevId, setSelectedRevId] = useState(null)

  const detail = useQuery(
    ['kb-article', orgId, id],
    ({ signal }) => knowledgeApi.article(orgId, id, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const article = detail.data

  const canSeeRevs = canViewRevisions(article, user)
  const tab = canSeeRevs && params.get('tab') === 'revisions' ? 'revisions' : 'article'
  const setTab = (next) => setParams(next === 'article' ? {} : { tab: next }, { replace: true })

  const canReadUsers = hasAccess(user, ACCESS.users)
  const canReadPolicies = hasAccess(user, ACCESS.policies)

  const usersQuery = useLookup(
    ['users-active', orgId],
    ({ signal }) => usersApi.listAll(orgId, { status: 'active' }, { signal }),
    { enabled: Boolean(orgId && canReadUsers) },
  )

  const sopSearchQuery = useQuery(
    ['kb-sop-lookup', orgId, article?.sop_code],
    ({ signal }) => policiesApi.list(orgId, { q: article.sop_code, limit: 25 }, { signal }),
    { enabled: Boolean(orgId && canReadPolicies && article?.sop_code) },
  )

  const revisionsQuery = useQuery(
    ['kb-article-revisions', orgId, id],
    ({ signal }) => knowledgeApi.revisions(orgId, id, { signal }),
    { enabled: Boolean(orgId && id && canSeeRevs && tab === 'revisions') },
  )

  const userById = useMemo(
    () => Object.fromEntries((usersQuery.data ?? []).map((u) => [u.id, u])),
    [usersQuery.data],
  )

  const matchedSop = useMemo(
    () =>
      canReadPolicies && article?.sop_code
        ? findPolicyBySopCode(sopSearchQuery.data?.data ?? [], article.sop_code)
        : null,
    [canReadPolicies, article?.sop_code, sopSearchQuery.data],
  )

  if (detail.loading && !article) return <DetailSkeleton />
  if (!article) {
    return (
      <div className="kb-shell">
        <ErrorBanner error={detail.error} onRetry={detail.reload} />
        <div>
          <Link className="btn secondary" to="/knowledge">← Back to knowledge base</Link>
        </div>
      </div>
    )
  }

  const today = todayIso()
  const overdue = isArticleReviewOverdue(article, today)
  const canEdit = canEditKnowledge(article, user)
  const canPublish = canPublishKnowledge(article, user)
  const canArchive = canArchiveKnowledge(article, user)
  const allowFeedback = canGiveFeedback(article, user)

  const ownerLabel =
    article.owner_user_id === user?.id
      ? `${user.name || 'You'} (you)`
      : userById[article.owner_user_id]?.name || 'Assigned owner'

  const revisions = revisionsQuery.data ?? []
  const activeRevision =
    revisions.find((r) => r.id === selectedRevId) ?? revisions[0] ?? null

  async function runAction(fn) {
    setBusy(true)
    setActionError(null)
    try {
      const updated = await fn()
      if (updated?.id) detail.setData(updated)
      invalidate(['kb-articles', orgId])
      invalidate(['kb-article', orgId, id])
      invalidate(['kb-article-revisions', orgId, id])
    } catch (err) {
      setActionError(err)
    } finally {
      setBusy(false)
    }
  }

  async function submitFeedback(helpful) {
    await runAction(async () => {
      const comment = feedbackComment.trim() || article.my_feedback?.comment || null
      return knowledgeApi.feedback(orgId, id, { helpful, comment })
    })
  }

  return (
    <div className="kb-shell">
      <div className="page-head">
        <div>
          <div className="small muted" style={{ marginBottom: 4 }}>
            <Link to="/knowledge">← Knowledge base</Link>
          </div>
          <h1>{article.title}</h1>
          <div className="kb-badge-row" style={{ marginTop: 6 }}>
            <span className="mono small muted">{article.number}</span>
            <span className={`kb-audience-pill ${article.audience === 'customer' ? 'customer' : 'internal'}`}>
              {audienceLabel(article.audience)}
            </span>
            <StatusBadge
              status={article.status === 'published' ? 'active' : article.status === 'archived' ? 'inactive' : 'draft'}
              label={article.status}
            />
            {overdue && <span className="badge escalated">Review overdue</span>}
          </div>
        </div>

        <div className="row-actions">
          {canEdit && (
            <Link className="btn secondary" to={`/knowledge/${article.id}/edit`}>
              Edit
            </Link>
          )}
          {canPublish && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              aria-busy={busy}
              onClick={() => runAction(() => knowledgeApi.publishArticle(orgId, article.id))}
            >
              Publish
            </button>
          )}
          {canArchive && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={() => runAction(() => knowledgeApi.archiveArticle(orgId, article.id))}
            >
              Archive
            </button>
          )}
        </div>
      </div>

      <ErrorBanner error={actionError || detail.error} onRetry={detail.reload} />

      <div className="panel kb-meta-bar">
        <MetaItem label="Category">
          {article.category_name ? (
            <Link to={`/knowledge?category=${article.category_id}`}>{article.category_name}</Link>
          ) : null}
        </MetaItem>
        <MetaItem label="Owner">{ownerLabel}</MetaItem>
        <MetaItem label="Related SOP">
          {article.sop_code ? (
            matchedSop ? (
              <Link to={`/policies/${matchedSop.id}`}>
                <span className="mono">{matchedSop.code}</span> — {matchedSop.title}
              </Link>
            ) : (
              <span className="mono">{article.sop_code}</span>
            )
          ) : null}
        </MetaItem>
        <MetaItem label="Ticket categories">
          {(article.ticket_categories ?? []).length > 0 ? article.ticket_categories.join(', ') : null}
        </MetaItem>
        <MetaItem label="Review date">
          {article.review_by ? (
            <span className={overdue ? 'overdue' : ''}>
              {formatDate(article.review_by)}
              {overdue ? ' · overdue' : ''}
            </span>
          ) : null}
        </MetaItem>
        <MetaItem label="Linked tickets">
          {article.linked_ticket_count} ticket{article.linked_ticket_count === 1 ? '' : 's'}
        </MetaItem>
        <MetaItem label="Last updated">{formatDateTime(article.updated_at)}</MetaItem>
      </div>

      {canSeeRevs && (
        <div className="version-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'article'}
            className={`version-tab${tab === 'article' ? ' active' : ''}`}
            onClick={() => setTab('article')}
          >
            Article
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'revisions'}
            className={`version-tab${tab === 'revisions' ? ' active' : ''}`}
            onClick={() => setTab('revisions')}
          >
            Revisions
          </button>
        </div>
      )}

      {tab === 'revisions' && canSeeRevs ? (
        <div className="panel">
          <ErrorBanner error={revisionsQuery.error} onRetry={revisionsQuery.reload} />
          {revisionsQuery.loading ? (
            <table>
              <tbody>
                <TableSkeleton cols={2} rows={3} />
              </tbody>
            </table>
          ) : revisions.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              No saved revisions yet. Revisions are recorded automatically whenever a published article is edited.
            </p>
          ) : (
            <div className="kb-revision-split">
              <div style={{ display: 'grid', gap: 6 }}>
                <div className="detail-label">Saved snapshots (newest first)</div>
                {revisions.map((rev) => {
                  const isActive = activeRevision?.id === rev.id
                  const editorName =
                    rev.edited_by === user?.id
                      ? `${user.name || 'You'} (you)`
                      : userById[rev.edited_by]?.name || 'Editor'
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      className={`kb-cat-btn${isActive ? ' active' : ''}`}
                      onClick={() => setSelectedRevId(rev.id)}
                    >
                      <span>
                        <strong>Revision #{rev.revision_no}</strong>
                        <span className="muted small" style={{ display: 'block' }}>
                          {editorName} · {formatDateTime(rev.created_at)}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>

              {activeRevision && (
                <div className="panel" style={{ background: 'var(--surface-2)' }}>
                  <div className="small muted" style={{ marginBottom: 6 }}>
                    Revision #{activeRevision.revision_no} · {formatDateTime(activeRevision.created_at)}
                  </div>
                  <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>{activeRevision.title}</h2>
                  {activeRevision.summary && <p className="kb-summary">{activeRevision.summary}</p>}
                  {activeRevision.body ? (
                    <SimpleText text={activeRevision.body} />
                  ) : (
                    <p className="muted small">No body text in this revision.</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="panel">
            <div className="kb-reading-body">
              {article.summary && <p className="kb-summary">{article.summary}</p>}
              {article.body ? (
                <SimpleText text={article.body} />
              ) : (
                <p className="muted small">No article content written yet.</p>
              )}
            </div>

            {(article.tags ?? []).length > 0 && (
              <div className="kb-tag-list" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                {article.tags.map((tag) => (
                  <Link key={tag} className="kb-tag" to={`/knowledge?q=${encodeURIComponent(tag)}`}>
                    {tag}
                  </Link>
                ))}
              </div>
            )}
          </div>

          {allowFeedback && (
            <div className="panel kb-feedback-box">
              <div>
                <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Was this helpful?</h2>
                <p className="muted small" style={{ margin: 0 }}>
                  Your vote helps support agents rank the best answers for tickets.
                </p>
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="kb-fb-comment">Optional note (e.g. what was unclear or missing)</label>
                <input
                  id="kb-fb-comment"
                  maxLength={1000}
                  placeholder={article.my_feedback?.comment || 'Share optional feedback…'}
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                />
              </div>

              <div className="kb-feedback-actions">
                <button
                  type="button"
                  className={`btn secondary kb-feedback-btn${article.my_feedback?.helpful === true ? ' is-chosen' : ''}`}
                  disabled={busy}
                  onClick={() => submitFeedback(true)}
                >
                  Yes, helpful ({article.helpful_yes})
                </button>
                <button
                  type="button"
                  className={`btn secondary kb-feedback-btn${article.my_feedback?.helpful === false ? ' is-chosen' : ''}`}
                  disabled={busy}
                  onClick={() => submitFeedback(false)}
                >
                  No ({article.helpful_no})
                </button>
                {article.my_feedback && (
                  <span className="small muted">
                    You marked this as {article.my_feedback.helpful ? 'helpful' : 'not helpful'}.
                  </span>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
