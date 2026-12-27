// Private, reader-local, short-lived cache. It never uses persistent browser
// storage, shares data between users, or bypasses the protected page endpoint.
export function createReaderPages(fetchPage, {
  maxPages = 5, maxBytes = 12 * 1024 * 1024, ttl = 45_000, now = Date.now,
} = {}) {
  const cache = new Map();
  const pending = new Map();
  let size = 0;

  function remove(page) {
    const item = cache.get(page);
    if (item) size -= item.blob.size;
    cache.delete(page);
  }

  function prune() {
    for (const [page, item] of cache) {
      if (item.expires <= now()) remove(page);
    }
  }

  function cancelExcept(page) {
    for (const [number, request] of pending) {
      if (number !== page) {
        pending.delete(number);
        request.controller.abort();
      }
    }
  }

  function clear() {
    cancelExcept(null);
    cache.clear();
    size = 0;
  }

  function load(page) {
    prune();
    const cached = cache.get(page);
    if (cached) {
      cache.delete(page);
      cache.set(page, cached);
      return Promise.resolve(cached.blob);
    }
    if (pending.has(page)) return pending.get(page).promise;

    const controller = new AbortController();
    const request = { controller };
    request.promise = Promise.resolve().then(() => {
      if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");
      return fetchPage(page, controller.signal);
    }).then(blob => {
      if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");
      if (blob.size <= maxBytes) {
        prune();
        while (cache.size && (cache.size >= maxPages || size + blob.size > maxBytes)) {
          remove(cache.keys().next().value);
        }
        if (maxPages > 0) {
          cache.set(page, { blob, expires: now() + ttl });
          size += blob.size;
        }
      }
      return blob;
    }).finally(() => {
      if (pending.get(page) === request) pending.delete(page);
    });
    pending.set(page, request);
    return request.promise;
  }

  return { load, cancelExcept, clear };
}
