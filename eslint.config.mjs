import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "packages/*/dist/**",
    ".forms/**",
    // The Zapier, Make and Activepieces apps build with their own tools.
    "integrations/**",
    // Design skills for Claude Code: their own scripts, not the app.
    ".claude/**",
  ]),
]);

export default eslintConfig;
