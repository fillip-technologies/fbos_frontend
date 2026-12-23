import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import MyHome from '@/features/dashboard/components/MyHome.jsx'

const LANDED_KEY = 'fbos_landed'

function alreadyLanded() {
  try {
    return sessionStorage.getItem(LANDED_KEY) === '1'
  } catch {
    return true // storage blocked: never redirect, so the dashboard stays reachable
  }
}

// "/" — a client admin has no Dashboard: their home is the MIS, which carries what the Dashboard gave
// them (what needs them, check-in, their plan and service period), so "/" always sends them there
// (the user's decision, 2026-12-23). Anyone else gets a home page built from their own access; whoever
// may also open the MIS lands on it the first time they open the app in a tab, the Dashboard staying
// one click away in the sidebar.
export default function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const isClientAdmin = hasAccess(user, ACCESS.subscription)
  const [landOnCeo] = useState(() => !isClientAdmin && hasAccess(user, ACCESS.ceoDashboard) && !alreadyLanded())
  useEffect(() => {
    if (!landOnCeo) return
    try {
      sessionStorage.setItem(LANDED_KEY, '1')
    } catch {
      // Nothing to remember; the redirect below still happens once.
    }
    navigate('/ceo', { replace: true })
  }, [landOnCeo, navigate])
  if (isClientAdmin) return <Navigate to="/ceo" replace />
  if (landOnCeo) return null
  return <MyHome />
}
