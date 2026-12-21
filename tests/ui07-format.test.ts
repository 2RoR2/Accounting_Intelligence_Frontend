/**
 * UI-07: the format module (src/lib/format.ts). The plan's rule (6.6): tests compare parts, not typed strings, since
 * Intl puts a no-break space after "RM" and the locale data may change it. Each money test reads the parts the
 * locale builds and checks their types and values.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  currenciesMix, formatCount, formatDate, formatDateTime, formatFileSize, formatMoney, formatMonth, formatNumber,
  formatPercent, isoDate, isoMonth, moneyParts, plainAmount, readable,
} from "../src/lib/format";

type Parts = Intl.NumberFormatPart[];
const types = (parts: Parts | null) => (parts ?? []).filter((part) => part.type !== "literal" || part.value.trim()).map((part) => part.type);
const valueOf = (parts: Parts | null, type: string) => (parts ?? []).filter((part) => part.type === type).map((part) => part.value).join("");
const digits = (parts: Parts | null) => (parts ?? []).filter((part) => ["integer", "group", "decimal", "fraction"].includes(part.type)).map((part) => part.value).join("");

test("ringgit shows the locale's own symbol, RM, then the figure", () => {
  const parts = moneyParts("1234.5");
  assert.equal(valueOf(parts, "currency"), "RM");
  assert.deepEqual(types(parts), ["currency", "integer", "group", "integer", "decimal", "fraction"]);
  assert.equal(digits(parts), "1,234.50");
  assert.equal(formatMoney("1234.5"), parts!.map((part) => part.value).join(""));
});

test("a negative has a minus sign on screens and brackets in statements", () => {
  const screen = moneyParts(-1234.5);
  assert.equal(types(screen)[0], "minusSign");
  assert.equal(valueOf(screen, "currency"), "RM");
  assert.ok(!(screen ?? []).some((part) => /[()]/.test(part.value)), "no brackets on a screen");

  const statement = moneyParts("-1234.50", { style: "statement" });
  const literals = (statement ?? []).filter((part) => part.type === "literal").map((part) => part.value.trim()).filter(Boolean);
  assert.deepEqual(literals, ["(", ")"]);
  assert.ok(!types(statement).includes("minusSign"), "a statement shows brackets, not a minus");
  assert.equal(digits(statement), "1,234.50");
  // A positive figure in a statement has neither.
  assert.deepEqual(types(moneyParts("5", { style: "statement" })), ["currency", "integer", "decimal", "fraction"]);
});

test("MYR shows only where currencies mix; any other currency shows its code", () => {
  assert.equal(valueOf(moneyParts("5"), "currency"), "RM");
  assert.equal(valueOf(moneyParts("5", { mixed: true }), "currency"), "MYR");
  assert.equal(valueOf(moneyParts("5", { currency: "usd" }), "currency"), "USD");
  assert.equal(valueOf(moneyParts("5", { currency: "RM" }), "currency"), "RM", "\"RM\" is read as ringgit");
  assert.equal(currenciesMix(["MYR", "myr", null]), false);
  assert.equal(currenciesMix(["MYR", "USD"]), true);
});

test("a decimal string is formatted exactly, and a figure that rounds to zero has no minus", () => {
  assert.equal(digits(moneyParts("12345678901234567.125")), "12,345,678,901,234,567.13");
  assert.ok(!types(moneyParts("-0.001")).includes("minusSign"));
  assert.ok(types(moneyParts("12", { signed: true })).includes("plusSign"));
  assert.equal(moneyParts(null), null);
  assert.equal(moneyParts("not a number"), null);
  assert.equal(formatMoney(undefined), "—");
  assert.equal(formatMoney("", { empty: "Not available" }), "Not available");
});

test("CSV and API values keep a plain signed number", () => {
  assert.equal(plainAmount("-1234.5"), "-1234.50");
  assert.equal(plainAmount(1850), "1850.00");
  assert.equal(plainAmount(null), "");
  assert.doesNotMatch(plainAmount("-1234.5"), /RM|MYR|,|\(/);
});

test("numbers and percentages use the locale's grouping", () => {
  const grouped = new Intl.NumberFormat("en-MY").formatToParts(1234.5);
  assert.equal(formatNumber(1234.5), grouped.map((part) => part.value).join(""));
  assert.equal(formatCount(1250), new Intl.NumberFormat("en-MY", { maximumFractionDigits: 0 }).format(1250));
  const percent = new Intl.NumberFormat("en-MY", { style: "percent", maximumFractionDigits: 1 }).formatToParts(0.9612);
  assert.equal(formatPercent(96.12), percent.map((part) => part.value).join(""));
  assert.equal(formatPercent(0.9612, { ratio: true }), formatPercent(96.12));
  assert.match(formatPercent(5, { signed: true }), /^\+/);
  assert.match(formatFileSize(12_345), /^12\.1 KB$/);
});

test("one date format, from the locale's month names, and never an ISO date", () => {
  const expected = new Intl.DateTimeFormat("en-MY", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    .formatToParts(new Date(Date.UTC(2026, 11, 1)));
  assert.equal(formatDate("2026-12-01"), expected.map((part) => part.value).join(""));
  assert.deepEqual(expected.filter((part) => part.type !== "literal").map((part) => part.type), ["day", "month", "year"]);
  assert.doesNotMatch(formatDate("2026-12-01"), /\d{4}-\d{2}/);
  assert.doesNotMatch(formatMonth("2026-11"), /\d{4}-\d{2}/);
  assert.match(formatMonth("2026-11"), /Nov/);
  assert.equal(formatDate("2026-13-40"), "—");
  assert.equal(formatDate(null, "-"), "-");
  // A timestamp is read in the companies' time zone: 23:30 UTC is the next morning in Kuala Lumpur.
  assert.equal(formatDate("2026-12-14T23:30:00Z"), formatDate("2026-12-15"));
  assert.match(formatDateTime("2026-12-15T08:55:00Z"), /4:55/);
});

test("ISO dates are kept for inputs and API values, in the companies' time zone", () => {
  assert.equal(isoDate(new Date("2026-12-15T17:00:00Z")), "2026-12-16");
  assert.equal(isoMonth(new Date("2026-12-31T17:00:00Z")), "2027-01");
});

test("a backend sentence reads with RM and the one date format, and keeps other codes", () => {
  const text = readable("Bill CU-BL-2026-0311 dated 2026-11-18 for MYR 1,320.00 (period 2026-10); USD 4.00 stays.");
  assert.doesNotMatch(text, /MYR\s?\d/);
  assert.doesNotMatch(text, /(?<![\w-])\d{4}-\d{2}(?![\w-])/);
  assert.ok(text.includes(formatMoney("1320.00")));
  assert.ok(text.includes(formatDate("2026-11-18")));
  assert.ok(text.includes("CU-BL-2026-0311"), "a reference that holds a year is left alone");
  assert.ok(text.includes("USD 4.00"));
  assert.equal(readable("-MYR 5.00"), formatMoney(-5));
  assert.equal(readable("MYR -5.00"), formatMoney(-5));
});

// ---------------------------------------------------------------- the rule against formatting by hand

const SOURCE = path.join(__dirname, "..", "src");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

test("only the format module calls Intl number and date formatters, toLocaleString or toFixed", () => {
  const offenders = files(SOURCE)
    .filter((file) => !file.endsWith(path.join("lib", "format.ts")))
    .flatMap((file) => readFileSync(file, "utf8").split(/\r?\n/).map((line, index) => ({ file, line, index })))
    .filter(({ line }) => /new Intl\.(NumberFormat|DateTimeFormat)\(|\.toLocale(Date|Time)?String\(|\.toFixed\(/.test(line))
    .map(({ file, index }) => `${path.relative(SOURCE, file)}:${index + 1}`);
  assert.deepEqual(offenders, []);
});

test("ESLint refuses formatting by hand outside the format module", () => {
  const config = readFileSync(path.join(__dirname, "..", "eslint.config.mjs"), "utf8");
  assert.match(config, /no-restricted-syntax/);
  for (const name of ["NumberFormat", "DateTimeFormat", "toLocaleString", "toFixed"]) assert.ok(config.includes(name), name);
  assert.match(config, /src\/lib\/format\.ts/);
});

test("the dashboard's counter counts once, in 400 ms, and shows the true value as text", () => {
  const ui = readFileSync(path.join(SOURCE, "components", "common", "ui", "index.tsx"), "utf8").replace(/\r\n/g, "\n");
  const counter = /export function SpinningCounter[\s\S]*?\n}\n/.exec(ui)?.[0] ?? "";
  assert.ok(counter, "SpinningCounter exists");
  assert.doesNotMatch(counter, /1400|\* 90|setTimeout|requestAnimationFrame/);
  assert.match(counter, /moneyParts/);
  assert.match(counter, /sr-only/);
  assert.match(counter, /aria-hidden/);
  const css = readFileSync(path.join(SOURCE, "styles", "common.css"), "utf8").replace(/\r\n/g, "\n");
  assert.match(css, /\.t-reel-strip \{[^}]*animation:[^;]*var\(--duration-data\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.t-reel-strip \{ animation: none; \} \}/);
  assert.match(css, /\.is-settled \.t-reel-strip \{ animation:none; \}/);
  // Each strip is the ten digits in a column: a line break (CSS "\A") between them, never a letter A.
  assert.ok(css.includes(String.raw`.t-reel-strip::before { content:"0\A 1\A 2\A 3\A 4\A 5\A 6\A 7\A 8\A 9"; }`), "the digit column");
});
