export type Memoize = <K, T>(load: (key: K) => Promise<T>) => (key: K) => Promise<T>

export const memoize: Memoize = memoizeRecent(Number.POSITIVE_INFINITY)

export function memoizeRecent(limit: number): Memoize {
  return <K, T>(load: (key: K) => Promise<T>) => {
    const loaded = new Map<K, Promise<T>>()
    return (key: K) => {
      const known = loaded.get(key)
      if (known) {
        loaded.delete(key)
        loaded.set(key, known)
        return known
      }
      const promise = load(key)
      loaded.set(key, promise)
      for (const oldest of loaded.keys()) {
        if (loaded.size <= limit) break
        loaded.delete(oldest)
      }
      promise.catch(() => {
        if (loaded.get(key) === promise) loaded.delete(key)
      })
      return promise
    }
  }
}
