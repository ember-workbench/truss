import type RouterService from '@ember/routing/router-service'

/** Scrolls to the heading `id`. The prose of a page renders after its route, so it can wait. */
function scrollWhenThere(id: string) {
  const scroll = () => {
    const heading = document.getElementById(id)
    heading?.scrollIntoView()
    return Boolean(heading)
  }
  if (scroll()) return
  const observer = new MutationObserver(() => scroll() && observer.disconnect())
  observer.observe(document.body, { childList: true, subtree: true })
  setTimeout(() => observer.disconnect(), 10_000)
}

/** Goes to `path`, an app-relative URL. The router ignores its `#anchor`, so this adds it. */
export async function goTo(router: RouterService, path: string): Promise<void> {
  const [page, anchor] = path.split('#')
  await router.transitionTo(page!)
  if (!anchor) return
  history.replaceState(history.state, '', `${location.pathname}#${anchor}`)
  scrollWhenThere(anchor)
}
