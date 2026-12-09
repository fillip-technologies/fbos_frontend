// Leads CSV import helpers: delegates shared parsing/validation to shared/utils/csvImport.js while
// preserving leads' contact_name + contact_email/contact_phone validation rule for existing callers and tests.
import { mappingProblems as baseMappingProblems } from '../../shared/utils/csvImport.js'

export {
  KEEP,
  REQUIRED_LABELS,
  SKIP,
  batches,
  checkSummary,
  columnKey,
  guessMapping,
  problemsCsv,
  readCsv,
  rowValues,
} from '../../shared/utils/csvImport.js'

export function mappingProblems(mapping, headers) {
  return baseMappingProblems(mapping, headers, [], (byKey, problems) => {
    if (!byKey.contact_name) problems.push('Match a column to contact_name: every lead needs a name.')
    if (!byKey.contact_email && !byKey.contact_phone) {
      problems.push('Match a column to contact_email or contact_phone: every lead needs one of them.')
    }
  })
}
