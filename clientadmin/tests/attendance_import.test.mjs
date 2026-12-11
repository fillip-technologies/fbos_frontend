import { describe, it } from 'node:test'
import assert from 'node:assert'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'

import {
  cleanCodeMap,
  dayCellMeta,
  extractCsvGrid,
  extractWorkbookGrid,
  formatCountsCompact,
} from '../src/features/people/attendanceImport.js'

describe('attendanceImport helpers', () => {
  it('extracts grid from Excel workbook via SheetJS', () => {
    const aoa = [
      ['Monthly Attendance Report\nFor the Month of  : November-2026'],
      ['Emp Code', 'Emp Name', '1', '2'],
      ['1', 'Employee 1', 'WO-I', '09:30\n18:30'],
    ]
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1')
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xls' })
    const grid = extractWorkbookGrid(buf, XLSX)
    assert.equal(grid.length, 3)
    assert.deepStrictEqual(grid[1], ['Emp Code', 'Emp Name', '1', '2'])
    assert.equal(grid[2][2], 'WO-I')
    assert.equal(grid[2][3], '09:30\n18:30')
  })

  it('extracts CSV grid via PapaParse preserving empty lines for server parser', () => {
    const csv = '\uFEFFEmp Code,Emp Name,1,2\n1,Employee 1,A,09:30\n'
    const grid = extractCsvGrid(csv, Papa)
    assert.deepStrictEqual(grid[0], ['Emp Code', 'Emp Name', '1', '2'])
    assert.deepStrictEqual(grid[1], ['1', 'Employee 1', 'A', '09:30'])
  })

  it('maps day statuses to colors, short codes, and warnings', () => {
    assert.equal(dayCellMeta({ status: 'present', write_action: 'create', working_minutes: 540 }).className, 'att-cell-present')
    assert.equal(dayCellMeta({ status: 'absent', write_action: 'create' }).className, 'att-cell-absent')
    assert.equal(dayCellMeta({ status: 'weekly_off', write_action: 'create' }).className, 'att-cell-weekly_off')
    assert.equal(dayCellMeta({ status: 'holiday', write_action: 'create' }).className, 'att-cell-holiday')
    assert.equal(dayCellMeta({ status: 'half_day', write_action: 'create', working_minutes: 240 }).className, 'att-cell-warn')
    assert.equal(dayCellMeta({ status: 'present', missing_out_punch: true, write_action: 'create', warnings: ['Missing out'] }).short, 'P?')
    assert.equal(dayCellMeta({ write_action: 'error', error: 'Bad cell' }).className, 'att-cell-error')
    assert.equal(dayCellMeta({ status: 'present', write_action: 'skip', warnings: ['App'] }).className, 'att-cell-skip')
  })

  it('formats compact counts and cleans codeMap entries', () => {
    assert.equal(formatCountsCompact({ present: 18, absent: 2, weekly_off: 9, half_day: 1, holiday: 0, skipped: 0 }), '18P · 2A · 9WO · 1HD')
    assert.deepStrictEqual(cleanCodeMap({ ' 12 ': 'w-1', '13': '', '': 'w-2' }), { 12: 'w-1' })
  })
})
