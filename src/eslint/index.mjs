import {
  javascriptRecommended,
  react,
  reactRestrictedSyntax,
  typescriptRecommended,
} from "@db21/toolkit/eslint/base";

import {
  exportedConstantNamingPlugin,
  exportedTypeAliasPlugin,
  multilineConstPaddingPlugin,
  noUnsafeDoubleAssertionPlugin,
  preferAssertionsPlugin,
  preferAwaitedValuesPlugin,
  requireExtractedHooksPlugin,
  typescriptFilenameConventionsPlugin,
} from "./plugins/index.mjs";
import { sourcePolicy, typedSourcePolicy } from "./source-policy.mjs";

const javascriptFiles = ["**/*.{cjs,js,jsx,mjs}"];
const typescriptFiles = ["**/*.{ts,tsx,mts,cts}"];
const sourceFiles = [...javascriptFiles, ...typescriptFiles];

const collectRestrictedSyntax = (configurations) =>
  configurations.reduce((selectors, config) => {
    const rule = config.rules?.["no-restricted-syntax"];

    return Array.isArray(rule) ? rule.slice(1) : selectors;
  }, []);

const javascriptRestrictedSyntax = collectRestrictedSyntax(
  javascriptRecommended,
);

export const inheritedRestrictedSyntax = collectRestrictedSyntax(
  typescriptRecommended,
);

export const commonPredicateRestrictedSyntax = [
  {
    selector:
      'BinaryExpression[operator=/^(===|!==|>|>=|<|<=)$/][left.type="MemberExpression"][left.property.name="length"][right.value=0], BinaryExpression[operator=/^(===|!==|>|>=|<|<=)$/][right.type="MemberExpression"][right.property.name="length"][left.value=0]',
    message:
      "Use isEmpty/isNotEmpty from @db21/toolkit/utils instead of length checks.",
  },
  {
    selector:
      'BinaryExpression[operator=/^(===|!==)$/][left.type="Literal"][left.value=""], BinaryExpression[operator=/^(===|!==)$/][right.type="Literal"][right.value=""]',
    message:
      "Use isEmpty/isNotEmpty from @db21/toolkit/utils instead of comparing with an empty string.",
  },
  {
    selector:
      'BinaryExpression[operator=/^(===|!==)$/][left.type="Identifier"][left.name="undefined"], BinaryExpression[operator=/^(===|!==)$/][right.type="Identifier"][right.name="undefined"]',
    message:
      "Use isDefined/isNotDefined from @db21/toolkit/utils instead of comparing with undefined.",
  },
  {
    selector:
      'BinaryExpression[operator=/^(===|!==)$/][left.type="Literal"][left.value=null], BinaryExpression[operator=/^(===|!==)$/][right.type="Literal"][right.value=null]',
    message:
      "Use isDefined/isNotDefined from @db21/toolkit/utils instead of comparing with null.",
  },
  {
    selector:
      'UnaryExpression[operator="!"] > CallExpression[callee.name=/^(isDefined|isNotDefined|isEmpty|isNotEmpty)$/]',
    message:
      "Use the existing opposite predicate instead of negating a shared predicate.",
  },
];

export const reactHookRules = Object.fromEntries(
  Object.entries(react.rules ?? {}).filter(([name]) =>
    name.startsWith("react-hooks/"),
  ),
);

export {
  sonarRules,
  typescriptSonarRules,
  unicornRules,
} from "./source-policy.mjs";

export const typescriptRepositoryPlugins = {
  "db21-assertions": preferAssertionsPlugin,
  "db21-await": preferAwaitedValuesPlugin,
  "db21-constants": exportedConstantNamingPlugin,
  "db21-filenames": typescriptFilenameConventionsPlugin,
  "db21-hooks": requireExtractedHooksPlugin,
  "db21-padding": multilineConstPaddingPlugin,
  "db21-types": noUnsafeDoubleAssertionPlugin,
  "db21-type-aliases": exportedTypeAliasPlugin,
};

export const typescriptRepositoryRules = {
  "db21-type-aliases/no-redundant-alias": "error",
  "db21-assertions/prefer-assertions": "error",
  "db21-await/prefer-awaited-values": "error",
  "db21-filenames/typescript-filename": "error",
  "db21-padding/multiline-const-padding": "error",
  "@typescript-eslint/no-extraneous-class": [
    "error",
    { allowStaticOnly: true, allowWithDecorator: true },
  ],
  "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
  "no-nested-ternary": "error",
  "no-restricted-syntax": [
    "error",
    ...inheritedRestrictedSyntax,
    ...commonPredicateRestrictedSyntax,
    {
      selector: "TSUnionType > TSNullKeyword",
      message:
        "Use Maybe<T> from @db21/toolkit/utils instead of explicit `| null` unions.",
    },
  ],
};

export const reactConfig = {
  ...react,
  rules: {
    ...react.rules,
    "no-restricted-syntax": [
      "error",
      ...typescriptRepositoryRules["no-restricted-syntax"].slice(1),
      ...reactRestrictedSyntax,
    ],
  },
};

export const commonConfig = [
  {
    ignores: [
      "**/.astro/**",
      "**/.expo/**",
      "**/coverage/**",
      "**/dist/**",
      "**/dist-dev/**",
      "**/node_modules/**",
      ".yarn/**",
    ],
  },
  ...javascriptRecommended,
  { ...sourcePolicy, files: sourceFiles },
  {
    files: ["**/src/generated/**/*.{cjs,js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: { "unicorn/no-abusive-eslint-disable": "off" },
  },
  {
    files: javascriptFiles,
    languageOptions: {
      globals: {
        __dirname: "readonly",
        Buffer: "readonly",
        console: "readonly",
        module: "readonly",
        process: "readonly",
        require: "readonly",
      },
    },
    plugins: {
      "db21-assertions": preferAssertionsPlugin,
      "db21-await": preferAwaitedValuesPlugin,
      "db21-padding": multilineConstPaddingPlugin,
    },
    rules: {
      "db21-assertions/prefer-assertions": "error",
      "db21-await/prefer-awaited-values": "error",
      "db21-padding/multiline-const-padding": "error",
      "no-nested-ternary": "error",
      "no-restricted-syntax": [
        "error",
        ...javascriptRestrictedSyntax,
        ...commonPredicateRestrictedSyntax,
      ],
    },
  },
  ...typescriptRecommended,
  ...typedSourcePolicy(
    "{ts,tsx,mts,cts}",
    typescriptRepositoryPlugins,
    typescriptRepositoryRules,
  ),
  {
    files: sourceFiles,
    processor: "db21-sql/policy-guard",
  },
];

export const reactPackageConfig = [
  ...commonConfig,
  {
    files: ["**/*.{ts,tsx}"],
    plugins: react.plugins,
    rules: reactHookRules,
  },
  {
    files: ["**/*.tsx"],
    ...reactConfig,
    rules: {
      ...reactConfig.rules,
      "db21-hooks/require-extracted-hooks": "error",
    },
  },
];

export default commonConfig;

export { createUtilityExtractionConfig } from "./utilities.mjs";
