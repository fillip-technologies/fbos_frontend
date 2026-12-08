import { journeyApi } from '@/features/journey/api.js'
import { useQuery } from '@/shared/api/useQuery.js'

// The project template of what was sold: the quotation (or the contract's accepted one) → its
// offerings → the first that names a template. Null when there is none or it can't be read.
export default function useSaleTemplate(orgId, { quotationId, contractId }) {
  const { data } = useQuery(
    ['sale-template', orgId, quotationId || contractId],
    async ({ signal }) => {
      const id = quotationId || (await journeyApi.contract(orgId, contractId, { signal })).accepted_quotation_id
      if (!id) return null
      const [quote, offerings] = await Promise.all([journeyApi.quotation(orgId, id, { signal }), journeyApi.offerings(orgId, { signal })])
      const codes = (quote.items ?? []).map((line) => offerings.find((o) => o.id === line.offering_id)?.default_work_template_code)
      return codes.find(Boolean) ?? null
    },
    { enabled: Boolean(orgId && (quotationId || contractId)) }
  )
  return data ?? null
}
