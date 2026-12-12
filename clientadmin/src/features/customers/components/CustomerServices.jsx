import { useCallback, useEffect, useState } from 'react'
import { clientServicesApi } from '@/features/customers/api.js'
import useServiceCatalog from '@/features/customers/useServiceCatalog.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate } from '@/shared/api/useQuery.js'
import Pager from '@/shared/components/Pager.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import ServiceForm from '@/features/customers/components/ServiceForm.jsx'
import ServicesTable from '@/features/customers/components/ServicesTable.jsx'

// The outside services one customer uses, with add / edit / delete for those allowed.
export default function CustomerServices({ orgId, customerId, canManage, defaultCurrency }) {
  const catalog = useServiceCatalog(canManage ? orgId : null)
  const [services, setServices] = useState([])
  const paging = useNumberedPaging(25)
  const { page: pageNo, limit: pageLimit } = paging
  const [pageData, setPageData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  // null: no form; 'new': adding; a record: editing it.
  const [editing, setEditing] = useState(null)

  // Providers may have been added elsewhere since this tab opened; refetch for each form.
  function openForm(target) {
    catalog.reload()
    setEditing(target)
  } 

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    clientServicesApi
      .listForCustomer(orgId, customerId, { limit: pageLimit, page: pageNo })
      .then((res) => {
        setServices(res.data)
        setPageData(res)
      })
      .catch(setError)
      .finally(() => setLoading(false))
  }, [orgId, customerId, pageNo, pageLimit])
  useEffect(load, [load])

  function reloadFromStart() {
    setEditing(null)
    invalidate(['client-services', orgId]) // the cross-customer list
    if (pageNo === 1) load()
    else paging.reset()
  }

  async function save(body) {
    if (editing === 'new') await clientServicesApi.create(orgId, customerId, body)
    else if (Object.keys(body).length) await clientServicesApi.update(orgId, editing.id, editing.version, body)
    reloadFromStart()
  }

  async function remove(service) {
    if (!window.confirm(`Delete “${service.name}”? This can't be undone.`)) return
    setError(null)
    try {
      await clientServicesApi.remove(orgId, service.id)
      reloadFromStart()
    } catch (err) {
      setError(err)
    }
  }

  return (
    <div>
      <div className="section-head">
        <p className="muted small" style={{ margin: 0 }}>
          Hosting, domains, insurance, telecom and anything else this customer uses, with renewal dates.
        </p>
        {canManage && !editing && (
          <button type="button" className="btn" onClick={() => openForm('new')}>+ Add subscription</button>
        )}
      </div>

      <ErrorBanner error={error || catalog.error} onRetry={error ? load : catalog.reload} />
      {editing && !catalog.loading && (
        <ServiceForm
          key={editing === 'new' ? 'new' : editing.id}
          orgId={orgId}
          service={editing === 'new' ? null : editing}
          providers={catalog.providers}
          categories={catalog.categories}
          defaultCurrency={defaultCurrency}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}

      <div style={{ marginTop: 14 }}>
        <ServicesTable
          services={services}
          loading={loading && !services.length}
          onEdit={canManage ? openForm : null}
          onDelete={canManage ? remove : null}
        />
      </div>
      <Pager {...paging.pagerProps(pageData)} disabled={loading} />
    </div>
  )
}
