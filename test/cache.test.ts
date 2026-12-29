import { type CacheBackend, TransientCache } from "@db21/toolkit/cache";
import { afterEach, expect, test, vi } from "vitest";

const operationTimeoutMs = 100;
const ttlMilliseconds = 500;
const cachedPayloads = [null, undefined, false, 0, "", { cached: true }];
const backend = (): CacheBackend => ({
  get: vi.fn().mockResolvedValue(undefined),
  set: vi.fn().mockResolvedValue(undefined),
  delete: vi.fn().mockResolvedValue(undefined),
  close: vi.fn().mockResolvedValue(undefined),
});

afterEach(() => {
  vi.useRealTimers();
});

// eslint-disable-next-line db21-tests/require-justification -- Risk: optional cache outages fail business requests or expose sensitive keys; Contract: failures become misses or successful writes with sanitized diagnostics even when diagnostics throw.
test("contains backend and diagnostic failures without hiding configuration errors", async () => {
  const unavailable = (): Promise<never> =>
    Promise.reject(new Error("secret-key and credentials"));

  const onFailure = vi.fn(() => {
    throw new Error("logger failed");
  });

  const cache = new TransientCache(
    { get: unavailable, set: unavailable, delete: unavailable },
    { operationTimeoutMs, onFailure },
  );

  await expect(cache.get("private-key")).resolves.toBeUndefined();
  await expect(
    cache.set("private-key", "value", ttlMilliseconds),
  ).resolves.toBeUndefined();
  await expect(cache.delete("private-key")).resolves.toBeUndefined();
  expect(onFailure.mock.calls).toEqual([
    [{ operation: "get", reason: "error" }],
    [{ operation: "set", reason: "error" }],
    [{ operation: "delete", reason: "error" }],
  ]);
  await expect(cache.set("key", "value", 0)).rejects.toThrow(
    "positive safe integers",
  );
});

// eslint-disable-next-line db21-tests/require-justification -- Risk: hung cache operations block requests or late failures escape unhandled; Contract: each operation settles at its deadline and late backend rejection remains contained.
test("bounds hung operations and handles rejection after timeout", async () => {
  vi.useFakeTimers();
  const onFailure = vi.fn();
  let rejectBackend: (error: Error) => void = () => undefined;
  const pending = new Promise<never>((_resolve, reject) => {
    rejectBackend = reject;
  });
  const stall = (): Promise<never> => pending;
  const cache = new TransientCache(
    { get: stall, set: stall, delete: stall },
    { operationTimeoutMs, onFailure },
  );

  const operations = Promise.all([
    cache.get("key"),
    cache.set("key", "value", ttlMilliseconds),
    cache.delete("key"),
  ]);

  await vi.advanceTimersByTimeAsync(operationTimeoutMs);
  await expect(operations).resolves.toEqual([undefined, undefined, undefined]);
  rejectBackend(new Error("late backend failure"));
  await Promise.resolve();
  expect(onFailure.mock.calls).toEqual([
    [{ operation: "get", reason: "timeout" }],
    [{ operation: "set", reason: "timeout" }],
    [{ operation: "delete", reason: "timeout" }],
  ]);
  expect(vi.getTimerCount()).toBe(0);
});

// eslint-disable-next-line db21-tests/require-justification -- Risk: misses get confused with valid cached falsy payloads or timers leak; Contract: only nullish values normalize to undefined and completed reads clear their deadline.
test.each(cachedPayloads)(
  "preserves payload semantics for %j",
  async (value) => {
    vi.useFakeTimers();
    const store = backend();

    store.get = vi.fn().mockResolvedValue(value);

    const cache = new TransientCache(store, { operationTimeoutMs });
    const result = await cache.get("key");

    expect(result).toEqual(value ?? undefined);
    expect(vi.getTimerCount()).toBe(0);
  },
);

// eslint-disable-next-line db21-tests/require-justification -- Risk: shutdown hangs or permits writes after resource disposal; Contract: close runs once within deadline and all subsequent cache operations avoid the backend.
test("closes once and rejects new work without throwing", async () => {
  vi.useFakeTimers();
  const store = backend();

  store.close = vi.fn(() => new Promise<never>(() => undefined));

  const cache = new TransientCache(store, { operationTimeoutMs });
  const firstClose = cache.close();

  expect(cache.close()).toBe(firstClose);
  await vi.advanceTimersByTimeAsync(operationTimeoutMs);
  await firstClose;
  await cache.set("key", "value", ttlMilliseconds);
  await cache.delete("key");
  await expect(cache.get("key")).resolves.toBeUndefined();
  expect(store.close).toHaveBeenCalledOnce();
  expect(store.get).not.toHaveBeenCalled();
  expect(store.set).not.toHaveBeenCalled();
  expect(store.delete).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

// eslint-disable-next-line db21-tests/require-justification -- Risk: invalid durations silently disable expiration or overflow timers; Contract: nonpositive and unsafe durations fail before any backend work.
test("rejects invalid timeout and TTL settings", async () => {
  const store = backend();
  const overflowTimerMs = 2_147_483_648;
  const invalidTimeouts = [0, -1, NaN, Infinity, overflowTimerMs];
  const invalidTtls = [0, -1, NaN, Infinity];

  for (const operationTimeoutMs of invalidTimeouts) {
    expect(() => new TransientCache(store, { operationTimeoutMs })).toThrow();
  }

  const cache = new TransientCache(store, { operationTimeoutMs });

  for (const ttl of invalidTtls) {
    await expect(cache.set("key", "value", ttl)).rejects.toThrow();
  }

  expect(store.set).not.toHaveBeenCalled();
});
