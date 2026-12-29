import { assert } from "@db21/toolkit/utils";

export type CacheFailure = {
  operation: "get" | "set" | "delete" | "close" | "connection";
  reason: "error" | "timeout";
};

export type CacheOptions = {
  operationTimeoutMs: number;
  onFailure?: (failure: CacheFailure) => void;
};

export type CacheBackend = {
  get: (key: string) => Promise<unknown>;
  set: (
    key: string,
    value: unknown,
    ttlMilliseconds: number,
  ) => Promise<unknown>;
  delete: (key: string) => Promise<unknown>;
  close?: () => Promise<unknown>;
};

export const validatePositiveMilliseconds = (value: number): void => {
  assert.true(
    Number.isSafeInteger(value) && value > 0,
    "Cache durations must be positive safe integers in milliseconds",
  );
};

export const validateTimeoutMilliseconds = (value: number): void => {
  const maximumTimerDelayMs = 2_147_483_647;

  validatePositiveMilliseconds(value);
  assert.true(
    value <= maximumTimerDelayMs,
    "Cache timeout exceeds Node timer limit",
  );
};

export const reportCacheFailure = (
  options: CacheOptions,
  failure: CacheFailure,
): void => {
  try {
    options.onFailure?.(failure);
  } catch {
    // Diagnostics must not turn an optional cache failure into a request failure.
  }
};

/** Optional transient storage; never use for locks, durable work or authorization. */
export class TransientCache {
  private closed = false;
  private closing: Promise<void> | undefined;
  private readonly options: CacheOptions;

  /**
   * @param backend Owned transient storage adapter.
   * @param options Operation deadline and optional safe diagnostics.
   */
  public constructor(
    private readonly backend: CacheBackend,
    options: CacheOptions,
  ) {
    validateTimeoutMilliseconds(options.operationTimeoutMs);
    this.options = { ...options };
  }

  /**
   * Reads are untrusted; callers validate payloads. Nullish values are misses.
   * @param key Application-owned namespaced key.
   * @returns Untrusted payload, or undefined on miss, failure or after close.
   */
  public async get(key: string): Promise<unknown> {
    const value = await this.attempt("get", () => this.backend.get(key));

    return value ?? undefined;
  }

  /**
   * TTL is mandatory and positive; zero must never accidentally mean permanent.
   * @param key Application-owned namespaced key.
   * @param value Payload to serialize.
   * @param ttlMilliseconds Positive retention duration in milliseconds.
   */
  public async set(
    key: string,
    value: unknown,
    ttlMilliseconds: number,
  ): Promise<void> {
    validatePositiveMilliseconds(ttlMilliseconds);
    await this.attempt("set", () =>
      this.backend.set(key, value, ttlMilliseconds),
    );
  }

  /**
   * Invalidates a transient entry; failures remain advisory.
   * @param key Application-owned namespaced key.
   */
  public async delete(key: string): Promise<void> {
    await this.attempt("delete", () => this.backend.delete(key));
  }

  /**
   * Stops new operations and closes the owned backend once, within the deadline.
   * @returns Shared completion promise; infrastructure errors are swallowed.
   */
  public close(): Promise<void> {
    this.closed = true;
    this.closing ??= this.attempt("close", async () => {
      await this.backend.close?.();
    }).then(() => undefined);

    return this.closing;
  }

  private async attempt(
    operation: CacheFailure["operation"],
    execute: () => Promise<unknown>,
  ): Promise<unknown> {
    if (this.closed && operation !== "close") {
      return undefined;
    }

    const deadlineError = new Error("Cache deadline exceeded");
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(deadlineError);
        }, this.options.operationTimeoutMs);
      });

      const result = await Promise.race([
        Promise.resolve().then(execute),
        deadline,
      ]);

      return result;
    } catch (error) {
      reportCacheFailure(this.options, {
        operation,
        reason: error === deadlineError ? "timeout" : "error",
      });

      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }
}
