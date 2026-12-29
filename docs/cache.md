# Transient cache

Optional, failure-tolerant storage. Never use for locks, durable work,
authorization, idempotency records or other correctness state. Applications own
environment parsing, keys, payload validation, domain TTLs and load deduplication.

## Redis

Install optional Redis hosts only when using this adapter:

```sh
yarn add @keyv/redis@5.1.6 keyv@5.6.0
```

```ts
import { createRedisCache } from "@db21/toolkit/cache/redis";

const cache = createRedisCache({
  url: redisUrl, // Validated application configuration; never log it.
  namespace: "my-app-cache",
  operationTimeoutMs: 200,
  connectTimeoutMs: 1_000,
  onFailure: ({ operation, reason }) => {
    logger.warn({ operation, reason }, "Optional cache unavailable");
  },
});

await cache.set("exchange-rates", snapshot, 60_000);
const cached: unknown = await cache.get("exchange-rates");
// Validate cached with an application schema before using it.
await cache.delete("exchange-rates");
await cache.close(); // Required for manually owned instances.
```

Concurrent first operations share a lazy connection. Offline command queuing and reconnection are disabled by
default. Opt into bounded connection retries with
`reconnect: { attempts: 3, delayMs: 100 }`. This retries connections, not failed
application operations. A later operation may initiate another connection attempt.
Namespaces are applied once (`useKeyPrefix: false`), not access-control boundaries.
Check existing namespaces and serializers before reusing old entries.

Reads return `unknown`, with `undefined` for missing/nullish values and failures.
Falsy payloads remain intact. There is no generic `get<T>` implying validation.
Writes and deletes are best-effort, with no success guarantee. TTLs are mandatory,
positive safe integers in milliseconds: zero never means permanent. Invalid
options and TTLs throw. Timer durations cannot exceed 2,147,483,647 ms.

Deadlines bound **caller waiting**, not Redis execution. An in-flight write/delete
may complete after timeout: no cancellation, rollback or operation retry.
Late rejected promises remain handled. `close()` is idempotent, prevents new
operations and destroys the owned Redis client without erasing stored entries.

Diagnostics include only operation and failure category, never keys, values,
URLs, credentials or raw errors. Connection failures may produce both connection
and operation diagnostics. Keep callbacks synchronous and cheap. Their exceptions
are contained, but blocking callbacks cannot be preempted by a timer.

## Nest

Use Nest 11 (`@nestjs/common >=11.1.28 <12`) with its normal Nest peers and the
Redis hosts above. No `@nestjs/cache-manager`, `cache-manager` or `@nestjs/config`
dependency is required by toolkit: the adapter owns one Keyv-backed cache directly.

```ts
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { CacheModule } from "@db21/toolkit/nestjs/cache";

@Module({
  imports: [
    CacheModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        url: config.getOrThrow<string>("CACHE_REDIS_URL"),
        namespace: "my-app-cache",
        operationTimeoutMs: 200,
        connectTimeoutMs: 1_000,
      }),
    }),
  ],
  exports: [CacheModule],
})
export class ApplicationCacheModule {}
```

Inject `TransientCache` from `@db21/toolkit/nestjs/cache` in consumers of that
application-owned module. Static configuration uses `CacheModule.register(options)`.
The module is not global: register once and re-export rather than constructing
independent caches in each feature. `app.close()` closes the owned connection;
enable Nest shutdown hooks for process signals. Configuration validation fails
module creation; Redis availability is not required at startup.

## Backend-independent core

`@db21/toolkit/cache` needs no Nest or Redis dependencies. Construct `TransientCache`
with a `CacheBackend` providing promise-returning `get`, `set`, `delete` and
optional `close`, plus `CacheOptions`. The core owns backend lifecycle: do not
share a disposable backend across independently owned caches. Core deadline and
diagnostic settings are copied at construction.

## Migration and validation

Novyn and Amatok are not migrated here. Deliberately adapt `null` misses to
`undefined`, replace unchecked generic reads with payload validation, preserve
domain TTLs and keys, and remove sensitive logging. Verify namespace/serializer
compatibility before sharing existing entries.

Core failure/deadline contracts run in the normal test suite. Real Redis/Nest
integration runs in CI and requires Docker locally.

```sh
yarn test:cache
# Optional image override:
TOOLKIT_REDIS_IMAGE=redis:7.4-alpine yarn test:cache
```
