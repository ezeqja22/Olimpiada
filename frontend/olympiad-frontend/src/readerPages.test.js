import { describe, it } from "vitest";
import assert from "node:assert/strict";
import { createReaderPages } from "./readerPages";

const blob = page => new Blob([String(page)], { type: "image/jpeg" });

describe("private reader page cache", () => {
  it("deduplicates an in-flight prefetch and navigation to the same page", async () => {
    let calls = 0;
    const expected = blob(2);
    const pages = createReaderPages(async page => { calls++; assert.equal(page, 2); return expected; });
    const prefetch = pages.load(2);
    assert.strictEqual(pages.load(2), prefetch);
    assert.strictEqual(await prefetch, expected);
    assert.strictEqual(await pages.load(2), expected);
    assert.equal(calls, 1);
  });

  it("cancels obsolete work without caching its late response", async () => {
    const requests = [];
    let resolveFirst;
    const pages = createReaderPages((page, signal) => {
      requests.push({ page, signal });
      return page === 1 && requests.length === 1
        ? new Promise(resolve => { resolveFirst = resolve; })
        : Promise.resolve(blob(page));
    });
    const first = pages.load(1);
    const rejected = assert.rejects(first, { name: "AbortError" });
    await Promise.resolve();
    pages.cancelExcept(2);
    assert.equal(requests[0].signal.aborted, true);
    resolveFirst(blob(1));
    await rejected;
    await pages.load(2);
    await pages.load(1);
    assert.deepEqual(requests.map(request => request.page), [1, 2, 1]);
  });

  it("bounds cached pages and bytes, and expires old pages", async () => {
    const calls = [];
    let clock = 0;
    const pages = createReaderPages(async page => { calls.push(page); return blob(page); },
      { maxPages: 2, maxBytes: 2, ttl: 10, now: () => clock });
    await pages.load(1);
    await pages.load(2);
    await pages.load(1);
    await pages.load(3);
    await pages.load(2);
    clock = 11;
    await pages.load(2);
    assert.deepEqual(calls, [1, 2, 3, 2, 2]);
    pages.clear();
    await pages.load(2);
    assert.deepEqual(calls, [1, 2, 3, 2, 2, 2]);
  });

  it("never caches oversized or failed responses", async () => {
    let calls = 0;
    const pages = createReaderPages(async page => {
      calls++;
      if (page === 1) throw new Error("offline");
      return new Blob(["too large"]);
    }, { maxBytes: 1 });
    await assert.rejects(pages.load(1), /offline/);
    await assert.rejects(pages.load(1), /offline/);
    await pages.load(2);
    await pages.load(2);
    assert.equal(calls, 4);
  });

  it("clears all pending requests and cache on reader exit", async () => {
    let signal;
    let resolve;
    const pages = createReaderPages((page, requestSignal) => {
      if (page === 1) return Promise.resolve(blob(page));
      signal = requestSignal;
      return new Promise(done => { resolve = done; });
    });
    await pages.load(1);
    const pending = pages.load(2);
    const rejected = assert.rejects(pending, { name: "AbortError" });
    await Promise.resolve();
    pages.clear();
    assert.equal(signal.aborted, true);
    resolve(blob(2));
    await rejected;
  });
});
