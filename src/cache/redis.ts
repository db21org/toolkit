import {
  type CacheBackend,
  type CacheOptions,
  TransientCache,
} from "@db21/toolkit/cache";
import { assert, isDefined, isNotEmpty } from "@db21/toolkit/utils";
import { createClient, createKeyv } from "@keyv/redis";

import {
  reportCacheFailure,
  validateTimeoutMilliseconds,
} from "./transient-cache.js";

export type RedisCacheOptions = CacheOptions & {
  url: string;
  namespace: string;
  connectTimeoutMs: number;
  /** Omit to disable reconnection. Retries are bounded and never queue commands. */
  reconnect?: { attempts: number; delayMs: number };
};

const redisBackend = (
  options: RedisCacheOptions,
  cacheOptions: CacheOptions,
): CacheBackend => {
  const reconnect = options.reconnect;

  const client = createClient({
    url: options.url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: options.connectTimeoutMs,
      reconnectStrategy: isDefined(reconnect)
        ? (attempts): number | false =>
            attempts < reconnect.attempts ? reconnect.delayMs : false
        : false,
    },
  });

  const keyv = createKeyv(client, {
    namespace: options.namespace,
    throwOnErrors: true,
  });

  keyv.on("error", () => {
    reportCacheFailure(cacheOptions, {
      operation: "connection",
      reason: "error",
    });
  });

  let connecting: Promise<void> | undefined;
  let closed = false;

  const run = async (command: () => Promise<unknown>): Promise<unknown> => {
    // Redis marks the socket open before the handshake can accept commands.
    if (!client.isOpen && !closed) {
      connecting ??= client
        .connect()
        .then(() => undefined)
        .finally(() => {
          connecting = undefined;
        });
    }

    if (isDefined(connecting)) {
      await connecting;
    }

    assert.true(!closed && client.isReady, "Cache unavailable");

    return command();
  };

  return {
    get: (key) => run(() => keyv.get<unknown>(key)),
    set: (key, value, ttl) => run(() => keyv.set(key, value, ttl)),
    delete: (key) => run(() => keyv.delete(key)),
    close: (): Promise<void> => {
      closed = true;

      if (client.isOpen) {
        client.destroy();
      }

      return Promise.resolve();
    },
  };
};

/**
 * Creates a lazy Redis connection owned by the returned cache.
 * @param options Explicit application configuration; no environment lookup.
 * @returns Cache whose close method destroys its Redis connection.
 */
export const createRedisCache = (
  options: RedisCacheOptions,
): TransientCache => {
  assert.true(URL.canParse(options.url), "Invalid Redis URL");
  const { protocol, hostname } = new URL(options.url);

  assert.true(isNotEmpty(hostname), "Redis hostname is required");

  assert.true(
    protocol === "redis:" || protocol === "rediss:",
    "Invalid Redis URL protocol",
  );
  assert.true(
    isNotEmpty(options.namespace.trim()),
    "Cache namespace is required",
  );
  validateTimeoutMilliseconds(options.connectTimeoutMs);
  validateTimeoutMilliseconds(options.operationTimeoutMs);

  const reconnect = options.reconnect;

  if (isDefined(reconnect)) {
    assert.true(
      Number.isSafeInteger(reconnect.attempts) && reconnect.attempts > 0,
      "Reconnect attempts must be a positive integer",
    );
    validateTimeoutMilliseconds(reconnect.delayMs);
  }

  const cacheOptions: CacheOptions = {
    operationTimeoutMs: options.operationTimeoutMs,
  };

  if (isDefined(options.onFailure)) {
    cacheOptions.onFailure = options.onFailure;
  }

  return new TransientCache(redisBackend(options, cacheOptions), cacheOptions);
};
