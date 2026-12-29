import sonarjs from "eslint-plugin-sonarjs";
import unicorn from "eslint-plugin-unicorn";

import {
  prismaRepositoryPlugin,
  promiseAllPolicyPlugin,
  rawSqlPolicyPlugin,
  testPolicyPlugin,
} from "./plugins/index.mjs";

const SONAR_COGNITIVE_COMPLEXITY_WARNING_THRESHOLD = 15;

export const sonarRules = {
  "sonarjs/no-all-duplicated-branches": "error",
  "sonarjs/no-duplicated-branches": "error",
  "sonarjs/no-element-overwrite": "error",
  "sonarjs/no-empty-collection": "error",
  "sonarjs/no-gratuitous-expressions": "error",
  "sonarjs/no-identical-conditions": "error",
  "sonarjs/no-identical-expressions": "error",
  "sonarjs/no-redundant-assignments": "error",
  "sonarjs/no-redundant-jump": "error",
  "sonarjs/no-use-of-empty-return-value": "error",
  "sonarjs/cognitive-complexity": [
    "warn",
    SONAR_COGNITIVE_COMPLEXITY_WARNING_THRESHOLD,
  ],
  "sonarjs/no-dead-store": "warn",
  "sonarjs/no-ignored-exceptions": "warn",
};

export const typescriptSonarRules = {
  "sonarjs/no-ignored-return": "warn",
  "sonarjs/null-dereference": "warn",
};

export const unicornRules = {
  "unicorn/consistent-boolean-name": [
    "error",
    {
      checkArguments: "prohibit",
      checkFunctions: "prohibit",
      checkVariables: "prohibit",
    },
  ],
  "unicorn/error-message": "error",
  "unicorn/no-abusive-eslint-disable": "error",
  "unicorn/no-array-fill-with-reference-type": "error",
  "unicorn/no-array-reverse": ["error", { allowExpressionStatement: false }],
  "unicorn/no-array-sort": ["error", { allowExpressionStatement: false }],
  "unicorn/no-async-promise-finally": "error",
  "unicorn/no-await-expression-member": "error",
  "unicorn/no-await-in-promise-methods": "error",
  "unicorn/no-boolean-sort-comparator": "error",
  "unicorn/no-invalid-fetch-options": "error",
  "unicorn/no-invalid-remove-event-listener": "error",
  "unicorn/no-multiple-promise-resolver-calls": "error",
  "unicorn/no-single-promise-in-promise-methods": "error",
  "unicorn/no-unsafe-promise-all-settled-values": "error",
  "unicorn/no-unused-array-method-return": "error",
  "unicorn/prefer-node-protocol": "error",
  "unicorn/prefer-string-replace-all": "error",
  "unicorn/prefer-structured-clone": "error",
  "unicorn/require-array-sort-compare": "error",
  "unicorn/throw-new-error": "error",
};

export const sourcePolicy = {
  plugins: {
    sonarjs,
    unicorn,
    "db21-prisma": prismaRepositoryPlugin,
    "db21-promises": promiseAllPolicyPlugin,
    "db21-sql": rawSqlPolicyPlugin,
    "db21-tests": testPolicyPlugin,
  },
  rules: {
    ...sonarRules,
    ...unicornRules,
    "db21-sql/require-justification": "error",
    "db21-prisma/repository-only": "error",
    "db21-promises/prefer-native-batch": "error",
    "db21-promises/require-local-reason": "error",
    "db21-sql/require-local-reason": "error",
    "db21-tests/require-justification": "error",
    "db21-tests/require-local-reason": "error",
  },
};

export const typedSourcePolicy = (extensions, plugins, rules) => [
  {
    files: [`**/*.${extensions}`],
    plugins,
    rules: { ...rules, ...typescriptSonarRules },
  },
  {
    files: [`**/src/**/generated/**/*.${extensions}`],
    rules: { "no-restricted-syntax": "off" },
  },
  {
    files: [`**/src/**/*.${extensions}`],
    ignores: [
      "**/src/**/generated/**",
      "**/src/**/test/**",
      `**/src/**/*.test.${extensions}`,
      `**/src/**/*.test-helpers.${extensions}`,
    ],
    rules: {
      "db21-types/no-unsafe-double-assertion": "error",
    },
  },
  {
    files: [`**/*.${extensions}`],
    ignores: [
      "**/generated/**",
      "**/test/**",
      `**/*.fixture.${extensions}`,
      `**/*.test.${extensions}`,
      `**/*.test-helpers.${extensions}`,
    ],
    rules: {
      "db21-constants/exported-constant-naming": "error",
    },
  },
];
