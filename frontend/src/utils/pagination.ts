export function computePaginationWindow(
  currentPage: number,
  totalPages: number,
  maxVisible = 5,
): number[] {
  if (totalPages <= 0 || maxVisible <= 0) return []
  const safePage = Math.min(Math.max(1, currentPage), totalPages)
  const half = Math.floor(maxVisible / 2)
  const start = Math.max(1, safePage - half)
  const end = Math.min(totalPages, start + maxVisible - 1)
  const adjustedStart = Math.max(1, end - maxVisible + 1)
  return Array.from({ length: end - adjustedStart + 1 }, (_, index) => adjustedStart + index)
}
