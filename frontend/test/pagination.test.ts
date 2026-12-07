import { describe, expect, it } from 'vitest'
import { computePaginationWindow } from '../src/utils/pagination'

describe('computePaginationWindow', () => {
  it('returns empty array when totalPages is zero or negative', () => {
    expect(computePaginationWindow(1, 0)).toEqual([])
    expect(computePaginationWindow(1, -2)).toEqual([])
  })

  it('returns all pages when totalPages <= maxVisible', () => {
    expect(computePaginationWindow(1, 3)).toEqual([1, 2, 3])
    expect(computePaginationWindow(3, 5)).toEqual([1, 2, 3, 4, 5])
  })

  it('centers window around current page and clamps at boundaries', () => {
    expect(computePaginationWindow(1, 10)).toEqual([1, 2, 3, 4, 5])
    expect(computePaginationWindow(5, 10)).toEqual([3, 4, 5, 6, 7])
    expect(computePaginationWindow(10, 10)).toEqual([6, 7, 8, 9, 10])
    expect(computePaginationWindow(9, 10)).toEqual([6, 7, 8, 9, 10])
  })
})
