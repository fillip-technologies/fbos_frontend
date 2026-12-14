import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import CustomFieldInputs from '@/shared/components/CustomFieldInputs.jsx'

export function CustomizeFormLink({ formCode }) {
  const { user } = useAuth()
  if (!hasAccess(user, ACCESS.editFormFields)) return null
  return <Link className="small" to={`/custom-fields/${formCode}`}>Customize this form</Link>
}

export default function CustomFieldsSection({
  formCode,
  fields,
  values,
  onChange,
  errors = {},
  idPrefix = 'cf',
  hideHeader = false,
  title = 'More details',
}) {
  const { user } = useAuth()
  if (!fields.length && !hasAccess(user, ACCESS.editFormFields)) return null
  const inputs = fields.length > 0 ? (
    <CustomFieldInputs fields={fields} values={values} onChange={onChange} errors={errors} idPrefix={idPrefix} />
  ) : (
    <p className="muted small" style={{ marginTop: 0 }}>No custom fields apply here yet.</p>
  )
  if (hideHeader) return inputs
  return (
    <div className="subpanel">
      <div className="subpanel-head">
        <div className="subpanel-title">{title}</div>
        <CustomizeFormLink formCode={formCode} />
      </div>
      {inputs}
    </div>
  )
}
