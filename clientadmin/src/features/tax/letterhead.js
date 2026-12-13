// Rules for the company's letterhead images (no React, no imports: tested in tests/letterhead.test.mjs).
// The server checks again, and trims fully transparent borders off what it stores.

export const LETTERHEAD_MAX_BYTES = 2 * 1024 * 1024
export const LETTERHEAD_TYPES = ['image/png', 'image/jpeg']
export const LETTERHEAD_ACCEPT = '.png,.jpg,.jpeg,image/png,image/jpeg'

export const LETTERHEAD_PARTS = [
  {
    part: 'header',
    title: 'Top of the page',
    hint: 'Your logo and contact details, as on your printed letterhead. Drawn across the full width at the top of every page.',
    has: 'has_header',
  },
  {
    part: 'footer',
    title: 'Bottom of the page',
    hint: 'Registration numbers and address. Drawn across the full width at the foot of every page, above the page number.',
    has: 'has_footer',
  },
]

// Why this file can't be used, or null. Checked before reading it, so a large file is never loaded.
export function letterheadFileError(file) {
  if (!file) return 'Choose an image.'
  if (!LETTERHEAD_TYPES.includes(file.type)) return 'Use a PNG or JPEG image.'
  if (!file.size) return 'The file is empty.'
  if (file.size > LETTERHEAD_MAX_BYTES) return 'The image is over 2 MB. Save a smaller PNG or JPEG and upload it again.'
  return null
}
