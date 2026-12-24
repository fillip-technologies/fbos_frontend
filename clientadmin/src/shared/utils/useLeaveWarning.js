import { useEffect } from 'react'

// While `active`, closing or reloading the tab asks first (the browser's own question), and so does a click
// on a link inside the app (the app uses BrowserRouter, so there is no router blocker to use). The browser's
// Back button cannot be asked.
export default function useLeaveWarning(active, message) {
  useEffect(() => {
    if (!active) return undefined
    const beforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const onClick = (event) => {
      const link = event.target?.closest?.('a[href]')
      if (!link || event.defaultPrevented || link.target === '_blank' || event.metaKey || event.ctrlKey) return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin) return // the browser asks for those itself
      if (url.pathname + url.search === window.location.pathname + window.location.search) return
      if (!window.confirm(message)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [active, message])
}
