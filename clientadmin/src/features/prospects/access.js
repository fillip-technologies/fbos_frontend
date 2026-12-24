// Who may use Prospects, kept small because the menu needs it on every page (the rest of the prospect rules
// load only with the prospect screens). Relative imports only, so the tests can load it.
import { hasAccess, ACCESS } from '../auth/access.js'

export function prospectCaps(user) {
  return {
    userId: user?.id ?? null,
    read: hasAccess(user, ACCESS.prospects),
    write: hasAccess(user, ACCESS.manageProspects),
    writeLeads: hasAccess(user, ACCESS.manageLeads),
    assign: hasAccess(user, ACCESS.assignLeads),
    spend: hasAccess(user, ACCESS.spendProspectCredits),
    mobile: hasAccess(user, ACCESS.revealProspectMobile),
    manage: hasAccess(user, ACCESS.manageProspecting),
  }
}

// A menu entry marked `needs: 'prospecting'` is also hidden until the server says this company may prospect.
export function navItemOpen(item, user, { prospecting = false } = {}) {
  if (!hasAccess(user, item.access)) return false
  return item.needs === 'prospecting' ? Boolean(prospecting) : true
}
