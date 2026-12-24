import { Link } from 'react-router-dom'
import { prospectCaps } from '@/features/prospects/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'

// Where to go when a provider key is missing: a link to Prospecting setup for people who manage prospecting,
// otherwise who to ask. The key itself is added there, by the company, never on the server.
export default function KeyHint({ prefix = '' }) {
  const { user } = useAuth()
  const caps = prospectCaps(user)
  return (
    <span>
      {prefix}
      {caps.manage ? (
        <>Add the key in <Link to="/settings/prospecting">Prospecting setup</Link>.</>
      ) : (
        <>Ask someone who manages prospecting to add the key.</>
      )}
    </span>
  )
}
