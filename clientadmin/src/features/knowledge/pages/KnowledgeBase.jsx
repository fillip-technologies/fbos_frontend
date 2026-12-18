import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { knowledgeApi } from '@/features/knowledge/api.js'
import CategoriesTab from '@/features/knowledge/components/CategoriesTab.jsx'
import {
  audienceLabel,
  canManageKnowledge,
  canWriteKnowledge,
  isArticleReviewOverdue,
  previousDayIso,
} from '@/features/knowledge/knowledge.js'
import '@/features/knowledge/knowledge.css'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate, prefetch, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

export default function KnowledgeBase() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = canWriteKnowledge(user)
  const canManage = canManageKnowledge(user)

  const [params, setParams] = useSearchParams()
  const q = params.get('q') || ''
  const categoryId = params.get('category') || ''
  const tab = canManage && params.get('tab') === 'categories' ? 'categories' : 'browse'

  const [audience, setAudience] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [mineOnly, setMineOnly] = useState(false)
  const [reviewOverdue, setReviewOverdue] = useState(false)

  const paging = useNumberedPaging(25)
  const today = todayIso()
  const overdueBefore = canManage && reviewOverdue ? previousDayIso(today) : undefined

  const updateUrlParams = (patch) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }

  const categoriesQuery = useQuery(
    ['kb-categories', orgId, canManage ? 'all' : 'active'],
    ({ signal }) => knowledgeApi.categories(orgId, { include_archived: canManage }, { signal }),
    { enabled: Boolean(orgId) },
  )

  const articlesQuery = useQuery(
    [
      'kb-articles',
      orgId,
      {
        q: q.trim() || undefined,
        categoryId: categoryId || undefined,
        audience: audience || undefined,
        status: canManage && statusFilter ? statusFilter : undefined,
        mine: canWrite && mineOnly ? 'true' : undefined,
        overdueBefore,
        page: paging.page,
        limit: paging.limit,
      },
    ],
    ({ signal }) =>
      knowledgeApi.articles(
        orgId,
        {
          q: q.trim() || undefined,
          category_id: categoryId || undefined,
          audience: audience || undefined,
          status: canManage && statusFilter ? statusFilter : undefined,
          mine: canWrite && mineOnly ? 'true' : undefined,
          review_due_before: overdueBefore,
          page: paging.page,
          limit: paging.limit,
        },
        { signal },
      ),
    { enabled: Boolean(orgId && tab === 'browse'), keepPrevious: true },
  )

  const allCategories = categoriesQuery.data ?? []
  const activeCategories = allCategories.filter((c) => !c.archived)
  const rows = articlesQuery.data?.data ?? []

  const refreshCategories = () => {
    invalidate(['kb-categories', orgId])
    invalidate(['kb-articles', orgId])
  }

  return (
    <div className="kb-shell">
      <div className="page-head">
        <div>
          <h1>Knowledge base</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Help articles and troubleshooting guides for staff and customer support replies.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canWrite && (
            <Link className="btn" to="/knowledge/new">
              + New article
            </Link>
          )}
        </div>
      </div>

      {canManage && (
        <div className="version-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'browse'}
            className={`version-tab${tab === 'browse' ? ' active' : ''}`}
            onClick={() => updateUrlParams({ tab: '' })}
          >
            Articles
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'categories'}
            className={`version-tab${tab === 'categories' ? ' active' : ''}`}
            onClick={() => updateUrlParams({ tab: 'categories' })}
          >
            Categories ({allCategories.length})
          </button>
        </div>
      )}

      {tab === 'categories' ? (
        <CategoriesTab
          orgId={orgId}
          categories={allCategories}
          loading={categoriesQuery.loading}
          onChanged={refreshCategories}
        />
      ) : (
        <>
          <ErrorBanner
            error={articlesQuery.error || categoriesQuery.error}
            onRetry={() => {
              articlesQuery.reload()
              categoriesQuery.reload()
            }}
          />

          <div className="kb-browse-layout">
            <aside className="panel kb-rail" aria-label="Knowledge filters">
              <div>
                <h2 className="kb-rail-heading">Categories</h2>
                <ul className="kb-cat-list">
                  <li>
                    <button
                      type="button"
                      className={`kb-cat-btn${categoryId === '' ? ' active' : ''}`}
                      onClick={() => {
                        updateUrlParams({ category: '' })
                        paging.reset()
                      }}
                    >
                      <span>All categories</span>
                    </button>
                  </li>
                  {activeCategories.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className={`kb-cat-btn${categoryId === c.id ? ' active' : ''}`}
                        onClick={() => {
                          updateUrlParams({ category: c.id })
                          paging.reset()
                        }}
                      >
                        <span>{c.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h2 className="kb-rail-heading">Audience</h2>
                <select
                  aria-label="Filter audience"
                  style={{ width: '100%' }}
                  value={audience}
                  onChange={(e) => {
                    setAudience(e.target.value)
                    paging.reset()
                  }}
                >
                  <option value="">All audiences</option>
                  <option value="internal">Internal staff</option>
                  <option value="customer">Customer-ready</option>
                </select>
              </div>

              {(canWrite || canManage) && (
                <div style={{ display: 'grid', gap: 8 }}>
                  <h2 className="kb-rail-heading" style={{ marginBottom: 0 }}>Editorial</h2>
                  {canWrite && (
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={mineOnly}
                        onChange={(e) => {
                          setMineOnly(e.target.checked)
                          paging.reset()
                        }}
                      />
                      My drafts & articles
                    </label>
                  )}
                  {canManage && (
                    <>
                      <select
                        aria-label="Filter status"
                        style={{ width: '100%' }}
                        value={statusFilter}
                        onChange={(e) => {
                          setStatusFilter(e.target.value)
                          paging.reset()
                        }}
                      >
                        <option value="">All statuses</option>
                        <option value="published">Published</option>
                        <option value="draft">Draft</option>
                        <option value="archived">Archived</option>
                      </select>
                      <label className="inline-check">
                        <input
                          type="checkbox"
                          checked={reviewOverdue}
                          onChange={(e) => {
                            setReviewOverdue(e.target.checked)
                            paging.reset()
                          }}
                        />
                        Review overdue
                      </label>
                    </>
                  )}
                </div>
              )}
            </aside>

            <div className="kb-results-col">
              <div className="toolbar" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <SearchBox
                  value={q}
                  placeholder="Search articles, numbers or tags"
                  onChange={(nextQ) => {
                    updateUrlParams({ q: nextQ })
                    paging.reset()
                  }}
                />
                {(q || categoryId || audience || statusFilter || mineOnly || reviewOverdue) && (
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    onClick={() => {
                      updateUrlParams({ q: '', category: '' })
                      setAudience('')
                      setStatusFilter('')
                      setMineOnly(false)
                      setReviewOverdue(false)
                      paging.reset()
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </div>

              <div className={`kb-article-list${articlesQuery.refreshing ? ' is-refreshing' : ''}`}>
                {articlesQuery.loading ? (
                  <div className="panel" style={{ padding: 0 }}>
                    <table>
                      <tbody>
                        <TableSkeleton cols={3} rows={5} />
                      </tbody>
                    </table>
                  </div>
                ) : rows.length === 0 ? (
                  <div className="panel center-note">
                    No knowledge base articles match these filters.
                  </div>
                ) : (
                  rows.map((a) => {
                    const overdue = isArticleReviewOverdue(a, today)
                    return (
                      <article
                        key={a.id}
                        className="panel kb-article-card"
                        onMouseEnter={() =>
                          prefetch(['kb-article', orgId, a.id], ({ signal }) =>
                            knowledgeApi.article(orgId, a.id, { signal }),
                          )
                        }
                      >
                        <div className="kb-article-head">
                          <div>
                            <Link className="kb-article-title" to={`/knowledge/${a.id}`}>
                              {a.title}
                            </Link>
                            <div className="muted small mono" style={{ marginTop: 2 }}>
                              {a.number}
                              {a.category_name ? ` · ${a.category_name}` : ''}
                              {a.sop_code ? ` · SOP ${a.sop_code}` : ''}
                            </div>
                          </div>
                          <div className="kb-badge-row">
                            <span className={`kb-audience-pill ${a.audience === 'customer' ? 'customer' : 'internal'}`}>
                              {audienceLabel(a.audience)}
                            </span>
                            {a.status !== 'published' && (
                              <StatusBadge
                                status={a.status === 'archived' ? 'inactive' : 'draft'}
                                label={a.status}
                              />
                            )}
                          </div>
                        </div>

                        {a.summary && <p className="small muted" style={{ margin: 0 }}>{a.summary}</p>}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <div className="kb-tag-list">
                            {(a.tags ?? []).map((t) => (
                              <span key={t} className="kb-tag">{t}</span>
                            ))}
                          </div>
                          <div className="small muted">
                            {overdue && (
                              <span className="overdue" style={{ marginRight: 8 }}>
                                Review overdue ({formatDate(a.review_by)})
                              </span>
                            )}
                            Updated {formatDate(a.updated_at)}
                            {a.status === 'published' && (a.helpful_yes > 0 || a.helpful_no > 0) && (
                              <span> · {a.helpful_yes} helpful</span>
                            )}
                          </div>
                        </div>
                      </article>
                    )
                  })
                )}
              </div>

              <Pager {...paging.pagerProps(articlesQuery.data)} disabled={articlesQuery.refreshing} />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
