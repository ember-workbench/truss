/** Words the sidebar spells in capitals. */
const ACRONYMS = new Map([['json', 'JSON']])

/** Names with a spelling of their own. */
const NAMES = new Map([['why-not', 'Why Not?']])

/**
 * A page or section's name in the sidebar, in title case: `rule-priorities` → "Rule Priorities",
 * `json-spec` → "JSON Spec". A section's `index` page is its "Overview".
 */
export function title(name: string): string {
  const bare = name.replace(/\.(g[jt]s\.)?md$/, '')
  if (bare === 'index') return 'Overview'
  const own = NAMES.get(bare)
  if (own) return own
  return bare
    .split('-')
    .filter(Boolean)
    .map(word => ACRONYMS.get(word) ?? word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}
