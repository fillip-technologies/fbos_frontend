import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { knowledgeApi } from '@/features/knowledge/api.js'
import {
  audienceLabel,
  canInsertArticleInReply,
  canWriteKnowledge,
} from '@/features/knowledge/knowledge.js'
import '@/features/knowledge/knowledge.css'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'

export default function TicketKnowledgePanel({
  orgId,
  user,
  ticket,
  canWriteSupport,
  isInternalReply,
  onInsertReply,
  onChanged,
  onError,
}) {
  const navigate = useNavigate()
  const [busyId, setBusyId] = useState(null)
  const [creatingFromTicket, setCreatingFromTicket] = useState(false)

  const canDraftKb = canWriteKnowledge(user)
  const linked = ticket.kb_articles ?? []
  const linkedIds = new Set(linked.map((a) => a.id))

  const suggestionsQuery = useQuery(
    ['kb-suggestions', orgId, ticket.id],
    ({ signal }) => knowledgeApi.ticketSuggestions(orgId, ticket.id, { signal }),
    { enabled: Boolean(orgId && ticket?.id) },
  )

  const suggestions = suggestionsQuery.data ?? []

  async function writeFromTicket() {
    setCreatingFromTicket(true)
    onError(null)
    try {
      const created = await knowledgeApi.createArticle(orgId, { from_ticket_id: ticket.id })
      invalidate(['kb-articles', orgId])
      invalidate(['support-ticket', orgId, ticket.id])
      onChanged()
      navigate(`/knowledge/${created.id}/edit`)
    } catch (err) {
      onError(err)
      setCreatingFromTicket(false)
    }
  }

  async function linkArticle(articleId) {
    setBusyId(articleId)
    onError(null)
    try {
      await knowledgeApi.linkTicketArticle(orgId, ticket.id, articleId)
      invalidate(['kb-article', orgId, articleId])
      onChanged()
    } catch (err) {
      onError(err)
    } finally {
      setBusyId(null)
    }
  }

  async function unlinkArticle(articleId) {
    setBusyId(articleId)
    onError(null)
    try {
      await knowledgeApi.unlinkTicketArticle(orgId, ticket.id, articleId)
      invalidate(['kb-article', orgId, articleId])
      onChanged()
    } catch (err) {
      onError(err)
    } finally {
      setBusyId(null)
    }
  }

  async function insertArticle(articleRef, { forceInternal = false } = {}) {
    setBusyId(articleRef.id)
    onError(null)
    try {
      const full = await knowledgeApi.article(orgId, articleRef.id)
      const targetInternal = forceInternal || isInternalReply
      if (!canInsertArticleInReply(full, { isInternal: targetInternal })) {
        onError(new Error('Internal articles can only be inserted into internal notes, not customer replies.'))
        return
      }
      onInsertReply(full, { asInternal: targetInternal })
    } catch (err) {
      onError(err)
    } finally {
      setBusyId(null)
    }
  }

  const renderInsertButtons = (item) => {
    if (!canWriteSupport) return null
    const canInsertHere = canInsertArticleInReply(item, { isInternal: isInternalReply })
    return (
      <>
        <button
          type="button"
          className="btn secondary small-btn"
          disabled={busyId === item.id || !canInsertHere}
          title={
            canInsertHere
              ? 'Insert article title, summary, and text into the reply box'
              : 'Internal articles can only go in internal notes'
          }
          onClick={() => insertArticle(item)}
        >
          Insert in reply
        </button>
        {!isInternalReply && item.audience !== 'customer' && (
          <button
            type="button"
            className="btn secondary small-btn"
            disabled={busyId === item.id}
            onClick={() => insertArticle(item, { forceInternal: true })}
          >
            Insert as internal note
          </button>
        )}
      </>
    )
  }

  return (
    <div className="kb-ticket-section">
      <div className="page-head" style={{ marginBottom: 0 }}>
        <h3 style={{ fontSize: 14, margin: 0 }}>Knowledge base</h3>
        {canDraftKb && (
          <button
            type="button"
            className="btn secondary small-btn"
            disabled={creatingFromTicket}
            onClick={writeFromTicket}
          >
            {creatingFromTicket ? 'Creating draft…' : 'Write an article from this ticket'}
          </button>
        )}
      </div>

      {linked.length > 0 && (
        <div style={{ display: 'grid', gap: 6 }}>
          <div className="detail-label">Linked articles ({linked.length})</div>
          {linked.map((a) => (
            <div key={`${a.id}-${a.kind}`} className="kb-ticket-row">
              <div>
                <Link to={`/knowledge/${a.id}`} style={{ fontWeight: 600 }}>
                  <span className="mono small">{a.number}</span> · {a.title}
                </Link>
                <div className="kb-badge-row" style={{ marginTop: 4 }}>
                  <span className={`kb-audience-pill ${a.audience === 'customer' ? 'customer' : 'internal'}`}>
                    {audienceLabel(a.audience)}
                  </span>
                  <span className="muted small">
                    {a.kind === 'created_from' ? 'Created from this ticket' : 'Used on ticket'}
                  </span>
                </div>
              </div>
              <div className="row-actions">
                {renderInsertButtons(a)}
                {canWriteSupport && (
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    disabled={busyId === a.id}
                    onClick={() => unlinkArticle(a.id)}
                  >
                    Unlink
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'grid', gap: 6 }}>
        <div className="detail-label">Suggested articles</div>
        {suggestionsQuery.loading ? (
          <p className="muted small" style={{ margin: 0 }}>Checking matching articles…</p>
        ) : suggestions.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>
            No published articles match this ticket’s category or subject yet.
          </p>
        ) : (
          suggestions.map((s) => {
            const isLinked = linkedIds.has(s.id)
            return (
              <div key={s.id} className="kb-ticket-row">
                <div>
                  <Link to={`/knowledge/${s.id}`} style={{ fontWeight: 600 }}>
                    <span className="mono small">{s.number}</span> · {s.title}
                  </Link>
                  {s.summary && <div className="muted small" style={{ marginTop: 2 }}>{s.summary}</div>}
                  <div className="kb-badge-row" style={{ marginTop: 4 }}>
                    <span className={`kb-audience-pill ${s.audience === 'customer' ? 'customer' : 'internal'}`}>
                      {audienceLabel(s.audience)}
                    </span>
                    <span className="muted small">
                      {s.reason === 'category'
                        ? 'Matches ticket category'
                        : `Matches: ${s.reason}`}
                      {s.helpful_yes > 0 ? ` · ${s.helpful_yes} helpful` : ''}
                    </span>
                  </div>
                </div>
                <div className="row-actions">
                  {canWriteSupport && (
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      disabled={busyId === s.id || isLinked}
                      onClick={() => linkArticle(s.id)}
                    >
                      {isLinked ? 'Linked' : 'Link'}
                    </button>
                  )}
                  {renderInsertButtons(s)}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
