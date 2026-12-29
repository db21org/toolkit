import assert from "node:assert/strict";

import astroConfig from "@db21/toolkit/eslint/astro";
import { ESLint } from "eslint";
import { test } from "vitest";

const eslint = new ESLint({
  ignore: false,
  overrideConfig: astroConfig,
  overrideConfigFile: true,
});

// eslint-disable-next-line db21-tests/require-justification -- Risk: Astro redirects crash typed linting or bypass the shared rules; Contract: a page with a top-level redirect reports a floating promise, invalid guard and nested conditions across frontmatter and markup.
test("applies repository TypeScript rules to Astro components", async () => {
  const [result] = await eslint.lintFiles([
    "test/fixtures/astro/src/Page.astro",
  ]);

  assert.equal(result.fatalErrorCount, 0, result.messages[0]?.message);
  assert.ok(
    result.messages.some(
      (message) => message.ruleId === "@typescript-eslint/no-floating-promises",
    ),
  );
  const assertionMessages = result.messages.filter(
    (message) => message.ruleId === "db21-assertions/prefer-assertions",
  );

  assert.equal(assertionMessages.length, 1);
  const nested = result.messages.filter(
    (message) => message.ruleId === "no-nested-ternary",
  );

  const frontmatterAndTemplate = 2;

  assert.equal(nested.length, frontmatterAndTemplate);
});
