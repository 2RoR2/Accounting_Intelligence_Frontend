import { FlatCompat } from "@eslint/eslintrc";
import path from "node:path";
import { fileURLToPath } from "node:url";
const compat = new FlatCompat({
  baseDirectory: path.dirname(fileURLToPath(import.meta.url)),
});
const config = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      ".next*/**",
      ".npm-cache/**",
      "test-results/**",
      "node_modules/**",
      "next-env.d.ts",
    ],
  },
  // UI-07: money, numbers and dates are formatted only in src/lib/format.ts, on the locale's own data. Anywhere else
  // in src/, these are refused; use formatMoney, formatNumber, formatPercent, formatDate (and the others there),
  // plainAmount for a CSV or API value, and fixed for an SVG or CSS number.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/format.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.object.name='Intl'][callee.property.name=/^(NumberFormat|DateTimeFormat)$/]",
          message: "Format with src/lib/format.ts (UI-07), not Intl.NumberFormat or Intl.DateTimeFormat.",
        },
        {
          selector: "CallExpression[callee.property.name=/^(toLocaleString|toLocaleDateString|toLocaleTimeString)$/]",
          message: "Format with src/lib/format.ts (UI-07), not toLocaleString.",
        },
        {
          selector: "CallExpression[callee.property.name='toFixed']",
          message: "Use formatMoney or formatNumber for a person, plainAmount for a CSV or API value, or fixed for SVG and CSS (src/lib/format.ts, UI-07).",
        },
        {
          selector: "TemplateElement[value.raw=/(^|[^A-Za-z])(RM|MYR) ?$/]",
          message: "Join no currency to a figure by hand: formatMoney (src/lib/format.ts, UI-07).",
        },
        {
          selector: "Literal[value=/^(RM|MYR) $/]",
          message: "Join no currency to a figure by hand: formatMoney (src/lib/format.ts, UI-07).",
        },
      ],
    },
  },
];
export default config;
