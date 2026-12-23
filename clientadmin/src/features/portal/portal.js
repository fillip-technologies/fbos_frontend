// Pure rules of the customer's page (no React, tested in tests/portal.test.mjs).

// The same plain `upi://pay` link the invoice PDF's QR code carries; null unless it is a rupee
// amount above zero and the company has a UPI ID.
export function upiUri({ upiId, payeeName, amount, currency, note }) {
  const value = Number(amount)
  if (!upiId?.trim() || currency !== 'INR' || !(value > 0)) return null
  const parts = [`pa=${encodeURIComponent(upiId.trim()).replace('%40', '@')}`]
  if (payeeName?.trim()) parts.push(`pn=${encodeURIComponent(payeeName.trim().slice(0, 80))}`)
  parts.push(`am=${value.toFixed(2)}`, 'cu=INR')
  if (note?.trim()) parts.push(`tn=${encodeURIComponent(note.trim().slice(0, 50))}`)
  return `upi://pay?${parts.join('&')}`
}

// What a customer is told when something fails: never how the system is built.
export function portalError(err) {
  if (err?.code === 'PORTAL_LINK_NOT_FOUND') return 'This link doesn’t work any more. Please ask for a new one.'
  if (err?.code === 'ONLINE_PAYMENT_UNAVAILABLE') return err.message
  if (err?.code === 'PAYMENT_LINK_NOT_ALLOWED') return 'There is nothing to pay online on this invoice. Please reload the page.'
  if (err?.code === 'INVOICE_NOT_FOUND') return 'This invoice is no longer available. Please reload the page.'
  return 'That didn’t work. Please try again in a little while.'
}
