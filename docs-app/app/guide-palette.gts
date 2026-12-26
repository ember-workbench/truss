import Component from '@glimmer/component'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { modifier } from 'ember-modifier'
import type { Doc, Hit, SearchProvider, SearchQuery } from '@scribe-ts/core'
import { local } from '@scribe-ts/local'
import { CommandPalette, PaletteMachine } from '@scribe-ts/palette'
import { goTo } from './go-to.ts'
import { loadOnce } from './load-once.ts'

/** One search entry: a page (its h1), or one h2 or h3 section of it. */
export interface GuideEntry extends Doc {
  /** The URL of the page, with `#anchor` for a section. */
  id: string
  title: string
  page: string
  text: string
}

// Vite finds the pages at build time. Each one loads on the first search, not with the guide.
const PAGES = import.meta.glob<string>('./templates/**/*.md', { query: '?raw', import: 'default' })

/** Markdown to plain text: no emphasis, code ticks or link targets. */
const plain = (md: string) =>
  md
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*]/g, '')
    // An underscore in a word is a part of a name (SPEC_VERSION).
    .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

/** The anchor that the guide gives a heading (as GitHub does). */
const slug = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/ /g, '-')

/** A heading of a page, and the lines of prose below it. */
interface Section {
  /** `#`, `##` or `###`. */
  level: string
  heading: string
  body: string[]
}

/** The sections of a page. The code blocks, and the text before the first heading, stay out. */
function sectionsOf(markdown: string): Section[] {
  const sections: Section[] = []
  let fenced = false
  for (const line of markdown.split('\n')) {
    const fence = line.startsWith('```')
    if (fence) fenced = !fenced
    if (fence || fenced) continue
    const match = /^(#{1,3}) (.+)$/.exec(line)
    if (match) sections.push({ level: match[1]!, heading: match[2]!, body: [] })
    else sections.at(-1)?.body.push(line)
  }
  return sections
}

/** A page can repeat a heading: MiniSearch needs unique ids, and GitHub adds -1, -2. */
function uniqueAnchors(): (anchor: string) => string {
  const seen = new Map<string, number>()
  return anchor => {
    const count = seen.get(anchor) ?? 0
    seen.set(anchor, count + 1)
    return count ? `${anchor}-${count}` : anchor
  }
}

/** The entries of one page: `path` is relative to app/templates (`features/why-not.md`). */
export function entriesOf(path: string, markdown: string): GuideEntry[] {
  const url = `/${path}`
  const unique = uniqueAnchors()
  const sections = sectionsOf(markdown)
  const page = plain(sections[0]?.heading ?? '')
  return sections.map(({ level, heading, body }) => {
    const title = plain(heading)
    const anchor = unique(slug(title))
    const id = level === '#' ? url : `${url}#${anchor}`
    return { id, title, page, text: plain(body.join(' ')).slice(0, 300) }
  })
}

async function loadGuide(): Promise<SearchProvider> {
  const pages = await Promise.all(
    Object.entries(PAGES).map(async ([file, load]) =>
      entriesOf(file.replace('./templates/', ''), await load()),
    ),
  )
  const schema = { searchable: ['title', 'page', 'text'] }
  return local({ engine: 'minisearch', indexes: { guide: { schema, docs: pages.flat() } } })
}

const guide = loadOnce(loadGuide)

/** The guide index as a search provider. It reads the pages on its first search. */
const guideSearch: SearchProvider = {
  name: 'guide',
  supports: [],
  async search<T extends Doc = Doc>(index: string, query: SearchQuery) {
    return (await guide()).search<T>(index, query)
  },
  async multiSearch(requests) {
    return (await guide()).multiSearch(requests)
  },
}

const label = (hit: Hit) => {
  const { title, page } = hit.document as GuideEntry
  return title === page ? title : `${page} › ${title}`
}

/** The Scribe palette over the guide: ⌘K / Ctrl+K, or the search of the header, opens it. */
export default class GuidePalette extends Component {
  @service declare router: RouterService

  palette = new PaletteMachine({
    commands: [],
    search: {
      provider: guideSearch,
      index: 'guide',
      label,
      onSelect: hit => goTo(this.router, hit.id),
    },
  })

  /**
   * The search control of the shared header and footer opens this palette. On ember-workbench.dev
   * the palette of the Workbench takes its place: it searches this guide and the other tools.
   */
  listen = modifier(() => {
    const click = (event: MouseEvent) => {
      const control = (event.target as Element | null)?.closest('[data-workbench-search]')
      const shared = document.querySelector('script[src*="command-palette/boot.js"]')
      if (!control || shared || event.metaKey || event.ctrlKey || event.shiftKey) return
      event.preventDefault()
      this.palette.open()
    }
    document.addEventListener('click', click)
    return () => document.removeEventListener('click', click)
  })

  <template>
    {{! The class tells the palette of the Workbench that this guide has its own search. }}
    <span class='guide-search' hidden {{this.listen}}></span>
    <CommandPalette @palette={{this.palette}} @placeholder='Search the guide…' />
  </template>
}
