import { useState } from 'react'
import boyPortrait from '@/assets/people/portrait-boy.png'
import girlPortrait from '@/assets/people/portrait-girl.png'
import otherPortrait from '@/assets/people/portrait-other.png'

// The ID card's photo: the employee's own passport photo when their file has one (`photoUrl`, from
// GET /workers/me/photo), else a portrait picked by gender: a boy, a girl, or a plain figure when the
// gender is other or not set.
export function portraitKind(gender) {
  const g = String(gender || '').trim().toLowerCase()
  if (['female', 'f', 'woman', 'girl'].includes(g)) return 'girl'
  if (['male', 'm', 'man', 'boy'].includes(g)) return 'boy'
  return 'neutral'
}

const FALLBACKS = { boy: boyPortrait, girl: girlPortrait, neutral: otherPortrait }

export default function IdPortrait({ photoUrl, gender, name }) {
  // A link that fails to load (expired, removed) falls back for that link only.
  const [failedUrl, setFailedUrl] = useState(null)
  if (photoUrl && photoUrl !== failedUrl) {
    return <img className="hx-portrait" src={photoUrl} alt={name ? `${name}'s photo` : 'Employee photo'} onError={() => setFailedUrl(photoUrl)} />
  }
  return <img className="hx-portrait" src={FALLBACKS[portraitKind(gender)]} alt="No photo yet" />
}
