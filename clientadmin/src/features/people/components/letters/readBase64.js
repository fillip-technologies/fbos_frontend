import { stripDataUrlPrefix } from '../../letters.js'

export function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(stripDataUrlPrefix(reader.result))
    reader.onerror = () => reject(reader.error || new Error(`Could not read ${file.name}.`))
    reader.readAsDataURL(file)
  })
}
