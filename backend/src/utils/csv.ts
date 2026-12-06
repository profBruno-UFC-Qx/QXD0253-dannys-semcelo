/** Quote every cell and neutralize spreadsheet formulas, including leading whitespace. */
export function buildCsv(rows: string[][]): string {
  const cell = (value: string) => {
    const safe = /^\s*[=+@\-\t\r]/.test(value) ? `'${value}` : value
    return `"${safe.replace(/"/g, '""')}"`
  }
  return '\uFEFF' + rows.map((row) => row.map(cell).join(';')).join('\r\n')
}
