import assert from "node:assert/strict";
import { createRequire } from "node:module";

import { TransientCache } from "@db21/toolkit/cache";
import { createMoney } from "@db21/toolkit/money";
import { isEmpty } from "@db21/toolkit/utils";

const require = createRequire(import.meta.url);

assert.equal(isEmpty([]), true);
assert.equal(createMoney("12.34", "USD").amount.toString(), "12.34");
assert.equal(require("@db21/toolkit/utils").isEmpty([]), true);
const operationTimeoutMs = 100;
const backend = {
  get: () => Promise.resolve("cached"),
  set: () => Promise.resolve(),
  delete: () => Promise.resolve(),
};
const cache = new TransientCache(backend, { operationTimeoutMs });
const commonJsCache = new (require("@db21/toolkit/cache").TransientCache)(
  backend,
  { operationTimeoutMs },
);

const cachedValue = await cache.get("key");
const commonJsValue = await commonJsCache.get("key");

assert.equal(cachedValue, "cached");
assert.equal(commonJsValue, "cached");
await cache.close();
await commonJsCache.close();
assert.equal(
  require("@db21/toolkit/money").createMoney("12.34", "USD").amount.toString(),
  "12.34",
);

// React Hooks diagnostics bring Zod transitively; it is not an absent-host contract.
for (const host of [
  "react",
  "eslint",
  "@prisma/client",
  "@nestjs/common",
  "@keyv/redis",
  "keyv",
]) {
  assert.throws(
    () => require.resolve(host),
    { code: "MODULE_NOT_FOUND" },
    host,
  );
}
