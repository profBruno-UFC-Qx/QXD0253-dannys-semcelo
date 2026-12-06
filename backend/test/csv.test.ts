import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildCsv } from '../src/utils/csv.js'

test('CSV escapes quotes, separators and spreadsheet formulas', () => {
  assert.equal(buildCsv([['Nome', 'Itens'], ['  =SUM(A1)', 'Arroz; "kg"\nFeijão']]),
    '\uFEFF"Nome";"Itens"\r\n"\'  =SUM(A1)";"Arroz; ""kg""\nFeijão"')
})

