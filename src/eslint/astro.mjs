import { typescriptRecommended } from "@db21/toolkit/eslint/base";
import astro from "eslint-plugin-astro";
import typescriptEslint from "typescript-eslint";

import {
  commonConfig,
  typescriptRepositoryPlugins,
  typescriptRepositoryRules,
} from "./index.mjs";
import { sourcePolicy, typedSourcePolicy } from "./source-policy.mjs";

// The Astro plugin owns parsing and script extraction. Reuse the rule layers
// without their TypeScript-only globs, language service or file processor.
const astroSourceConfig = [
  { ...sourcePolicy, files: ["**/*.astro"] },
  ...typescriptRecommended.map(({ plugins, rules }) => ({
    files: ["**/*.astro"],
    plugins: plugins ?? {},
    rules: rules ?? {},
  })),
  ...typedSourcePolicy(
    "astro",
    typescriptRepositoryPlugins,
    typescriptRepositoryRules,
  ),
];

export const astroConfig = [
  ...commonConfig,
  ...astroSourceConfig,
  ...astro.configs.recommended,
  {
    files: ["**/*.astro"],
    languageOptions: {
      parserOptions: {
        extraFileExtensions: [".astro"],
        parser: typescriptEslint.parser,
        // astro-eslint-parser supports project lookup but not projectService.
        project: true,
        tsconfigRootDir: process.cwd(),
      },
    },
  },
];

export default astroConfig;
