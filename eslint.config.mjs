import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx}"],
    rules: {
      // Apostrophes in JSX copy are intentional and render correctly.
      "react/no-unescaped-entities": "off",
      // Browser-only state (install prompt, push support, fetch loading flags) is read on mount by design.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // CommonJS test tooling (tests/cloud) legitimately uses require().
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "public/sw.js",
  ]),
]);

export default eslintConfig;
