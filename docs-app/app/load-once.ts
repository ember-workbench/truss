/**
 * Gives a function that calls `load` on its first call, and then gives the same result. After a
 * failure, the next call loads again.
 */
export function loadOnce<T>(load: () => Promise<T>): () => Promise<T> {
  let result: Promise<T> | undefined
  return () =>
    (result ??= load().catch((error: unknown) => {
      result = undefined
      throw error
    }))
}
