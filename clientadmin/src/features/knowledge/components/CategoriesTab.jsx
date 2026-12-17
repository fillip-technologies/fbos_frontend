import { useState } from 'react'
import { knowledgeApi } from '@/features/knowledge/api.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function CategoriesTab({ orgId, categories = [], loading, onChanged }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [sortOrder, setSortOrder] = useState(0)
  const [editing, setEditing] = useState(null) // { id, name, description, sort_order }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function createCategory(e) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await knowledgeApi.createCategory(orgId, {
        name: name.trim(),
        description: description.trim() || null,
        sort_order: Number(sortOrder) || 0,
      })
      setName('')
      setDescription('')
      setSortOrder(0)
      onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function saveEdit(e) {
    e.preventDefault()
    if (!editing || !editing.name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await knowledgeApi.updateCategory(orgId, editing.id, {
        name: editing.name.trim(),
        description: editing.description.trim() || null,
        sort_order: Number(editing.sort_order) || 0,
      })
      setEditing(null)
      onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function toggleArchived(cat) {
    setBusy(true)
    setError(null)
    try {
      await knowledgeApi.updateCategory(orgId, cat.id, { archived: !cat.archived })
      onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="kb-shell">
      <ErrorBanner error={error} />

      <form className="panel" onSubmit={createCategory}>
        <h2 style={{ fontSize: 15, margin: '0 0 10px' }}>New category</h2>
        <div className="toolbar" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end' }}>
          <div className="field" style={{ flex: '1 1 200px', marginBottom: 0 }}>
            <label htmlFor="kb-cat-name">Name</label>
            <input
              id="kb-cat-name"
              required
              maxLength={120}
              placeholder="e.g. Onboarding, Troubleshooting, Billing"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field" style={{ flex: '2 1 260px', marginBottom: 0 }}>
            <label htmlFor="kb-cat-desc">Description (optional)</label>
            <input
              id="kb-cat-desc"
              maxLength={500}
              placeholder="What guides live here"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="field" style={{ width: 96, marginBottom: 0 }}>
            <label htmlFor="kb-cat-order">Order</label>
            <input
              id="kb-cat-order"
              type="number"
              min={0}
              max={10000}
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
          </div>
          <button className="btn" disabled={busy || !name.trim()}>
            Add category
          </button>
        </div>
      </form>

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Category</th>
              <th>Description</th>
              <th>Order</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={5} rows={4} />
            ) : categories.length === 0 ? (
              <tr>
                <td colSpan={5} className="center-note">No knowledge base categories yet.</td>
              </tr>
            ) : (
              categories.map((cat) => {
                const isEditing = editing?.id === cat.id
                return (
                  <tr key={cat.id}>
                    <td>
                      {isEditing ? (
                        <input
                          value={editing.name}
                          maxLength={120}
                          onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                          aria-label="Category name"
                        />
                      ) : (
                        <strong>{cat.name}</strong>
                      )}
                    </td>
                    <td>
                      {isEditing ? (
                        <input
                          value={editing.description}
                          maxLength={500}
                          onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                          aria-label="Category description"
                        />
                      ) : (
                        <span className="muted small">{cat.description || '—'}</span>
                      )}
                    </td>
                    <td className="mono">
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          max={10000}
                          style={{ width: 76 }}
                          value={editing.sort_order}
                          onChange={(e) => setEditing({ ...editing, sort_order: e.target.value })}
                          aria-label="Sort order"
                        />
                      ) : (
                        cat.sort_order
                      )}
                    </td>
                    <td>
                      <StatusBadge
                        status={cat.archived ? 'inactive' : 'active'}
                        label={cat.archived ? 'archived' : 'active'}
                      />
                    </td>
                    <td>
                      <div className="row-actions">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="btn small-btn"
                              disabled={busy || !editing.name.trim()}
                              onClick={saveEdit}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busy}
                              onClick={() => setEditing(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busy}
                              onClick={() =>
                                setEditing({
                                  id: cat.id,
                                  name: cat.name,
                                  description: cat.description || '',
                                  sort_order: cat.sort_order ?? 0,
                                })
                              }
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busy}
                              onClick={() => toggleArchived(cat)}
                            >
                              {cat.archived ? 'Restore' : 'Archive'}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
