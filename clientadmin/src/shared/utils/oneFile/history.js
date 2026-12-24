// "Everything in one file" in Past jobs: one entry for the file, and all rows of all its parts in one list.
import Papa from 'papaparse'
import { csvCell, recordPath, resultLabel, rowReason, rowResult, rowTitle } from '../importRows.js'
import { KIND_ORDER, KINDS } from './columns.js'

const n = (value) => Number(value ?? 0)

// The id of every import that belongs to a listed file. Those are shown inside the file, not on their own.
export function attachedImportIds(files) {
  return new Set((files || []).flatMap((file) => (file.parts || []).map((part) => part.import_id)))
}

// The jobs of the single lists without the ones that belong to a listed file.
export const withoutAttached = (jobs, files) => {
  const hidden = attachedImportIds(files)
  return hidden.size ? jobs.filter((job) => !hidden.has(job.id)) : jobs
}

// A file as one line of the Past jobs table.
export function fileJob(record) {
  const parts = record.parts || []
  return {
    ...record,
    _area: 'Everything in one file',
    _source: 'one_file',
    _kindLabel: parts.length ? parts.map((p) => KINDS[p.kind].label).join(', ') : 'Everything in one file',
    started_at: record.started_at,
    started_by: record.started_by,
    created: parts.reduce((sum, p) => sum + n(p.created) + n(p.updated), 0),
    updated: 0,
    skipped: parts.reduce((sum, p) => sum + n(p.skipped), 0),
    failure: parts.map((p) => p.failure).find(Boolean) || null,
  }
}

// A part's rows are about what it did only once it is imported; before that they say what the check expects.
export const partSaved = (part) => part?.status === 'imported'

// Every row of every part in one list, by row number in the file, then by kind.
export function mergeRows(rowsByKind) {
  const all = []
  for (const kind of KIND_ORDER) {
    for (const row of rowsByKind?.[kind] || []) all.push({ ...row, _kind: kind })
  }
  return all.sort((a, b) => a.row_no - b.row_no || KIND_ORDER.indexOf(a._kind) - KIND_ORDER.indexOf(b._kind))
}

// What the screen shows for one row of the merged list.
export function describeRow(row, parts) {
  const part = (parts || []).find((p) => p.kind === row._kind)
  const saved = partSaved(part)
  const { title, ref } = rowTitle(row, KINDS[row._kind].rowKind)
  const result = rowResult(row, saved)
  return {
    rowNo: row.row_no,
    kind: row._kind,
    kindLabel: KINDS[row._kind].label,
    title,
    ref,
    result,
    resultLabel: resultLabel(result, saved),
    reason: rowReason(row),
    path: saved ? recordPath(KINDS[row._kind].rowKind, row) : null,
    saved,
  }
}

export function filterDescribed(rows, { kind = 'all', result = 'all' } = {}) {
  return rows.filter((r) => (kind === 'all' || r.kind === kind) && (result === 'all' || r.result === result))
}

export function describedCounts(rows) {
  const counts = { all: rows.length, added: 0, updated: 0, left_out: 0, error: 0 }
  for (const row of rows) counts[row.result] += 1
  return counts
}

// All rows as a CSV that is safe to open in a spreadsheet.
export function describedCsv(rows) {
  return Papa.unparse(
    rows.map((r) => ({
      row: r.rowNo,
      type: r.kindLabel,
      result: r.resultLabel,
      name: csvCell(r.title),
      reference: csvCell(r.ref),
      reason: csvCell(r.reason),
    })),
    { columns: ['row', 'type', 'result', 'name', 'reference', 'reason'] },
  )
}

// What to say above the rows of a file that was not (all) saved.
export function fileNote(record) {
  if (!record) return ''
  const parts = record.parts || []
  const saved = parts.filter(partSaved)
  const notSaved = parts.filter((p) => !partSaved(p))
  if (!notSaved.length) return ''
  const names = (list) => list.map((p) => KINDS[p.kind].label.toLowerCase()).join(', ')
  if (!saved.length) return 'Nothing was saved from this file. The results below are what the check found.'
  return `Saved: ${names(saved)}. Not saved: ${names(notSaved)}. For the parts not saved, the results below are what the check found.`
}
