import { useMemo } from 'react'
import { formFieldsApi } from '@/features/custom-fields/api.js'
import { useLookup } from '@/shared/api/useQuery.js'
import { categoriesFromDefinitions, fieldsFromDefinitions, isShown } from '@/shared/utils/customFields.js'

// The custom fields a record form shows: the form's published list for `formCode`, less any
// field whose `show_when` rule hides it for `values`.
export default function useFormFields(orgId, formCode, { values, keepHidden = false } = {}) {
  const { data } = useLookup(
    ['record-fields', orgId, formCode],
    ({ signal }) => formFieldsApi.forRecord(orgId, formCode, {}, { signal }),
    { enabled: Boolean(orgId && formCode) },
  )
  const fields = useMemo(() => fieldsFromDefinitions(data ?? []), [data])
  return keepHidden ? fields : fields.filter((field) => isShown(field, values))
}

export function useFormCategories(orgId, formCode) {
  const { data } = useLookup(
    ['record-fields', orgId, formCode],
    ({ signal }) => formFieldsApi.forRecord(orgId, formCode, {}, { signal }),
    { enabled: Boolean(orgId && formCode) },
  )
  return useMemo(() => categoriesFromDefinitions(data ?? []), [data])
}
