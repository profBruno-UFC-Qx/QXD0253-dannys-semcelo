/** Render only the formatting offered by the campaign editor. */
export function renderCampaignDescription(value: string): string {
  const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  const inline = (text: string) => escape(text)
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
  return value.split('\n').map((line) => line.startsWith('- ')
    ? `<span class="description-list-item">• ${inline(line.slice(2))}</span>`
    : inline(line)).join('<br>')
}
