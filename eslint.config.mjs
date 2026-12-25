import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [".claude/**", "pipelines/**","**/node_modules/**", "**/dist/**", "**/.next/**", "**/.next-e2e/**", "**/.next-*/**", "**/playwright-report/**", "**/next-env.d.ts", "apps/mobile/android/**", "apps/mobile/ios/**", "apps/mobile/www/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // Every AI feature asks the Model (apps/api/src/ai); only its Gemini adapter talks to the SDK.
    files: ["apps/api/src/**/*.ts"],
    ignores: ["apps/api/src/ai/gemini/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [{ name: "@google/genai", message: "Only src/ai/gemini/ talks to Gemini: ask the Model (src/ai) instead." }] },
      ],
    },
  },
  {
    files: ["apps/api/test/**/*.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // The web names its endpoints: call() builds the request from the table in contracts. Only these files still need
    // the old helpers: api.ts has them, call.ts is built on them, and the other three send a path they did not write.
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/web/src/lib/api.ts",
      "apps/web/src/lib/call.ts",
      "apps/web/src/lib/route-save.ts",
      "apps/web/src/lib/outbox.ts",
      "apps/web/src/lib/event-stream.ts",
      "apps/web/src/**/*.test.*",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              // @/lib/api, ./api, ../api, ../lib/api and deeper.
              regex: "^(@/|(\\.{1,2}/)+)(lib/)?api(\\.[jt]s)?$",
              importNames: ["api", "upload", "download", "request"],
              message: "Name the endpoint in packages/contracts/src/endpoints.ts and use call().",
            },
          ],
        },
      ],
    },
  },
);
