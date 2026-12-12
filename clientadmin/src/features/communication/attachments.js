export const MAX_ATTACHMENT_FILES = 20
export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024

// Checks total file count and combined decoded byte size before reading into memory or sending.
// Works with File instances (`file.size`) as well as stored attachment objects (`item.size_bytes`).
export function validateAttachments(files) {
  const list = Array.from(files || [])
  if (list.length > MAX_ATTACHMENT_FILES) {
    return `You can attach at most ${MAX_ATTACHMENT_FILES} files per email.`
  }
  const totalBytes = list.reduce((sum, f) => sum + (f?.size_bytes ?? f?.size ?? 0), 0)
  if (totalBytes > MAX_ATTACHMENT_BYTES) {
    return 'Attachments must total at most 15 MB.'
  }
  return null
}

export function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const raw = String(reader.result || '')
      const comma = raw.indexOf(',')
      resolve({
        file_name: file.name,
        mime_type: file.type || 'application/octet-stream',
        content_base64: comma >= 0 ? raw.slice(comma + 1) : raw,
        size_bytes: file.size,
      })
    }
    reader.onerror = () => reject(reader.error || new Error(`Could not read ${file.name}`))
    reader.readAsDataURL(file)
  })
}
