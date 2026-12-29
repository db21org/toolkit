import assert from "node:assert/strict";

import commonConfig from "@db21/toolkit/eslint";
import astro from "@db21/toolkit/eslint/astro";
import { recommended } from "@db21/toolkit/eslint/base";
import { createExpoConfig } from "@db21/toolkit/eslint/expo";
import { createNestConfig } from "@db21/toolkit/eslint/nest";
import react from "@db21/toolkit/eslint/react";
import { ESLint } from "eslint";
import { test } from "vitest";

const cwd = process.cwd();
const expo = createExpoConfig({ cwd });
const nest = createNestConfig({ cwd });

const effectiveRules = async (config, path) => {
  const eslint = new ESLint({
    overrideConfig: config,
    overrideConfigFile: true,
  });
  const resolved = await eslint.calculateConfigForFile(path);

  assert.ok(resolved, path);

  return resolved.rules;
};

// TSX uses component descriptions instead of parameter and return tags, and
// permits longer component bodies. Ordinary TS helpers retain the full policy.
const componentOverrides = new Set([
  "jsdoc/require-param",
  "jsdoc/require-returns",
  "jsdoc/require-jsdoc",
  "max-lines-per-function",
]);

// These are existing repository conventions. Pin them only at the base-to-common
// boundary so individual frameworks cannot broaden either exception.
const repositoryOptions = new Map([
  [
    "@typescript-eslint/no-extraneous-class",
    [{ allowStaticOnly: true, allowWithDecorator: true }],
  ],
  ["@typescript-eslint/no-unused-vars", [{ argsIgnorePattern: "^_" }]],
]);

const checkRules = (
  base,
  actual,
  { component = false, repository = false },
) => {
  for (const [name, [severity, ...options]] of Object.entries(base)) {
    if (!severity || (component && componentOverrides.has(name))) {
      continue;
    }

    const [level, ...settings] = actual[name] ?? [];

    assert.ok(level >= severity, name);

    if (repository && repositoryOptions.has(name)) {
      assert.deepEqual(options, [], name);
      assert.deepEqual(settings, repositoryOptions.get(name), name);
    } else if (
      name === "no-restricted-syntax" ||
      name === "no-restricted-imports"
    ) {
      assert.partialDeepStrictEqual(settings, options, name);
    } else {
      assert.deepEqual(settings, options, name);
    }
  }

  if (component) {
    const error = 2;
    const componentLimit = 150;

    assert.equal(actual["jsdoc/require-jsdoc"][0], error);
    assert.equal(actual["jsdoc/no-restricted-syntax"][0], error);
    assert.equal(actual["jsdoc/require-description"][0], error);
    assert.equal(actual["max-lines-per-function"][0], error);
    assert.ok(actual["max-lines-per-function"][1].max <= componentLimit);
  }
};

const cases = [
  ["Nest", nest, "src/features/news/news.service.ts"],
  ["React", react, "src/components/Story.tsx"],
  ["React helper", react, "src/format.ts"],
  ["Expo", expo, "src/components/Story.tsx"],
  [
    "Expo navigation hook",
    expo,
    "src/components/navigation/use-app-router.hook.ts",
  ],
  ["Astro", astro, "src/pages/Story.astro"],
  ["Astro helper", astro, "src/format.ts"],
  ["Astro JavaScript", astro, "src/format.js"],
];

// eslint-disable-next-line db21-tests/require-justification -- Risk: framework presets silently drop shared correctness checks or replace import restrictions; Contract: effective source rules retain base and repository severity and options except documented component policies.
test.each(cases)(
  "%s inherits shared source rules",
  async (_label, preset, path) => {
    const reference = path.replace(/\.astro$/u, ".ts");
    const base = await effectiveRules(recommended, reference);
    const common = await effectiveRules(commonConfig, reference);
    const actual = await effectiveRules(preset, path);

    checkRules(base, common, { repository: true });
    checkRules(common, actual, { component: path.endsWith(".tsx") });
  },
);
