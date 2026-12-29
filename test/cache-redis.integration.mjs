import "reflect-metadata";

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { createRedisCache } from "@db21/toolkit/cache/redis";
import { CacheModule, TransientCache } from "@db21/toolkit/nestjs/cache";
import { createClient } from "@keyv/redis";
import { NestFactory } from "@nestjs/core";

const require = createRequire(import.meta.url);
const operationTimeoutMs = 500;
const connectTimeoutMs = 250;
const ttlMilliseconds = 60_000;
const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();

const waitForRedis = async (url) => {
  const readinessAttempts = 50;
  const readinessDelayMs = 100;

  for (let attempt = 0; attempt < readinessAttempts; attempt += 1) {
    // Probe the published port. Redis can accept in-container requests before host forwarding works.
    const probe = createClient({
      url,
      socket: { connectTimeout: connectTimeoutMs, reconnectStrategy: false },
    });

    probe.on("error", () => undefined);

    try {
      await probe.connect();
      const response = await probe.ping();

      assert.equal(response, "PONG");

      return;
    } catch {
      await delay(readinessDelayMs);
    } finally {
      if (probe.isOpen) {
        probe.destroy();
      }
    }
  }

  throw new Error("Redis did not become ready");
};

const verifyStorage = async (primary, isolated) => {
  const shortTtlMilliseconds = 50;
  const expirationWaitMs = 100;

  // eslint-disable-next-line db21-promises/prefer-native-batch -- A batch would bypass the race between independent callers opening one connection.
  await Promise.all([
    primary.set("same-key", { value: "payload" }, ttlMilliseconds),
    primary.set("concurrent", "second", ttlMilliseconds),
  ]);
  const concurrent = await primary.get("concurrent");

  assert.equal(concurrent, "second");
  const stored = await primary.get("same-key");

  await isolated.set("same-key", "isolated", ttlMilliseconds);
  const separateNamespace = await isolated.get("same-key");
  const original = await primary.get("same-key");

  assert.deepEqual(stored, { value: "payload" });
  assert.equal(separateNamespace, "isolated");
  assert.deepEqual(original, stored);
  await primary.delete("same-key");
  const deleted = await primary.get("same-key");

  assert.equal(deleted, undefined);
  await primary.set("expires", "payload", shortTtlMilliseconds);
  await delay(expirationWaitMs);
  const expired = await primary.get("expires");

  assert.equal(expired, undefined);
};

const verifyNestLifecycle = async (settings, primary) => {
  const settingsToken = Symbol("app-cache-settings");
  const settingsModule = {
    module: class SettingsModule {},
    providers: [{ provide: settingsToken, useValue: settings }],
    exports: [settingsToken],
  };

  const app = await NestFactory.createApplicationContext(
    CacheModule.registerAsync({
      imports: [settingsModule],
      inject: [settingsToken],
      useFactory: (injectedSettings) => Promise.resolve(injectedSettings),
    }),
    { logger: false, abortOnError: false },
  );

  try {
    const injected = app.get(TransientCache);

    await injected.set("nest-owned", "payload", ttlMilliseconds);
    const sharedValue = await primary.get("nest-owned");

    assert.equal(sharedValue, "payload");
    await app.close();
    const afterShutdown = await injected.get("nest-owned");
    const retainedValue = await primary.get("nest-owned");

    assert.equal(afterShutdown, undefined);
    assert.equal(retainedValue, "payload");
  } finally {
    await app.close();
  }
};

// eslint-disable-next-line db21-tests/require-justification -- Risk: Redis namespace collisions, permanent entries or leaked connections corrupt cache isolation and shutdown; Contract: real Redis preserves concurrent first writes, TTL and namespace isolation, Nest injects and closes the cache, and outages remain advisory.
test("Redis cache isolation, expiry, Nest shutdown and outage containment", async () => {
  const container = docker(
    "run",
    "--rm",
    "-d",
    "-p",
    "127.0.0.1::6379",
    "--entrypoint",
    "redis-server",
    process.env.TOOLKIT_REDIS_IMAGE ?? "redis:7-alpine",
    "--save",
    "",
    "--appendonly",
    "no",
    "--protected-mode",
    "no",
  );
  const caches = [];

  try {
    const address = docker("port", container, "6379/tcp");
    const failures = [];
    const settings = {
      onFailure: (failure) => failures.push(failure),
      url: `redis://${address}`,
      namespace: "toolkit-cache-integration",
      operationTimeoutMs,
      connectTimeoutMs,
    };

    await waitForRedis(settings.url);
    const primary = createRedisCache(settings);
    const isolated = require("@db21/toolkit/cache/redis").createRedisCache({
      ...settings,
      namespace: "other-cache",
    });

    caches.push(primary, isolated);
    await verifyStorage(primary, isolated);
    await verifyNestLifecycle(settings, primary);
    assert.deepEqual(failures, []);
    docker("stop", container);
    const unavailable = await primary.get("private-key");

    assert.equal(unavailable, undefined);
    await primary.set("private-key", "payload", ttlMilliseconds);
    await primary.delete("private-key");
  } finally {
    for (const cache of caches) {
      await cache.close();
    }

    try {
      docker("rm", "-f", container);
    } catch {
      // --rm already removed the container after the outage check.
    }
  }
});
