import CsvImportWizard from '@/shared/components/CsvImportWizard.jsx'
import { IMPORT_SPEC_BY_KEY } from '@/shared/api/imports.js'

export default function LeadImport() {
  return <CsvImportWizard spec={IMPORT_SPEC_BY_KEY.leads} />
}
