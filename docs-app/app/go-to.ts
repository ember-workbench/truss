import type RouterService from '@ember/routing/router-service'
import { idOf } from './heading-anchors.ts'

let observer: MutationObserver | undefined
let timer: ReturnType<typeof setTimeout> | undefined

/** Stops the wait for the heading of the last navigation. */
export function stopWaiting(): void {
  observer?.disconnect()
  clearTimeout(timer)
}

/** Scrolls to the heading `id`. The prose of a page renders after its route, so it can wait. */
function scrollWhenThere(id: string) {
  const scroll = () => {
    const heading = document.getElementById(id)
    heading?.scrollIntoView()
    return Boolean(heading)
  }
  if (scroll()) return
  observer = new MutationObserver(() => scroll() && stopWaiting())
  observer.observe(document.body, { childList: true, subtree: true })
  timer = setTimeout(stopWaiting, 10_000)
}

/** Goes to `path`, an app-relative URL. The router ignores its `#anchor`, so this adds it. */
export async function goTo(router: RouterService, path: string): Promise<void> {
  stopWaiting()
  const [page, anchor] = path.split('#')
  try {
    await router.transitionTo(page!)
  } catch (error) {
    // A newer navigation replaced this one.
    if ((error as Error | undefined)?.name === 'TransitionAborted') return
    throw error
  }
  if (!anchor) return
  history.replaceState(history.state, '', `${location.pathname}#${anchor}`)
  scrollWhenThere(idOf(anchor))
}
