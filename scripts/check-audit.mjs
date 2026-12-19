// The dependency audit (UI-01; the backend's SEC-02 rules applied to the frontend, plan section 10, point 9).
// CI runs it after `npm ci`; locally `npm run audit:check`.
//
// It runs `npm audit --json` (or reads the file given as the first argument) and fails when:
// - an advisory is found that is not in KNOWN below (a new finding);
// - a KNOWN advisory's date has passed (ADVISORY_EXPIRED): it has to be fixed, not carried;
// - a KNOWN entry has no date, or one more than 30 days ahead (ADVISORY_EXPIRY_INVALID).
// A KNOWN entry that `npm audit` no longer reports is printed, to be deleted in the same pull request.
//
// KNOWN holds the advisories already in the lock file on `features` at e7238fd (19 December 2026), so that the step
// can start failing on new ones without first upgrading Next.js and PDF.js. Critical and high carry 14 days,
// moderate 30, as SEC-02 does for the backend. Fixing them is a package of its own (see docs/specs/UI-01.md).
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** [advisory, package, severity, expires (YYYY-MM-DD)] */
const KNOWN = [
  ["GHSA-2464-fhr4-w9xw", "next", "critical", "2027-01-02"],
  ["GHSA-p3m5-59mp-jv5r", "next", "high", "2027-01-02"],
  ["GHSA-4jqv-mc3x-m676", "next", "moderate", "2027-01-18"],
  ["GHSA-7qx7-33qx-rqx2", "next", "moderate", "2027-01-18"],
  ["GHSA-f3mh-rxg3-f5g2", "next", "moderate", "2027-01-18"],
  ["GHSA-mcj8-r9mp-w47p", "next", "moderate", "2027-01-18"],
  ["GHSA-pc58-hwjq-p385", "next", "moderate", "2027-01-18"],
  ["GHSA-hq66-cqwq-w95j", "pdfjs-dist", "high", "2027-01-02"],
  ["GHSA-ghv9-86vm-4v8m", "cross-spawn", "critical", "2027-01-02"],
  ["GHSA-m6qr-m48x-3xhh", "cross-spawn", "high", "2027-01-02"],
  ["GHSA-w3gc-668g-rf8f", "cross-spawn", "high", "2027-01-02"],
  ["GHSA-wq5f-xc86-pv6w", "sharp", "high", "2027-01-02"],
  ["GHSA-68fv-2mgg-jv7q", "source-map-js", "high", "2027-01-02"],
  ["GHSA-g3hv-75wg-m249", "minimatch", "moderate", "2027-01-18"],
  ["GHSA-c859-jr93-m5j4", "minimatch", "moderate", "2027-01-18"],
  ["GHSA-rfgr-cjwv-66j6", "semver", "moderate", "2027-01-18"],
];
const MAX_DAYS = 30;

function auditReport(file) {
  if (file) return JSON.parse(readFileSync(file, "utf8"));
  // npm exits 1 when it finds anything, so the exit code is not the answer; the JSON is.
  const run = spawnSync("npm audit --json", { encoding: "utf8", shell: true, maxBuffer: 64 * 1024 * 1024 });
  if (!run.stdout) {
    console.error(`npm audit gave no report: ${run.stderr || run.error}`);
    process.exit(2);
  }
  return JSON.parse(run.stdout);
}

/** Every advisory in the report as { id, name, severity, title }, once each. */
export function advisories(report) {
  if (report.error) throw new Error(`npm audit failed: ${report.error.summary ?? JSON.stringify(report.error)}`);
  const found = new Map();
  for (const vulnerability of Object.values(report.vulnerabilities ?? {})) {
    for (const via of vulnerability.via) {
      if (typeof via !== "object" || !via.url) continue;
      const id = via.url.split("/").pop();
      found.set(`${id} ${via.name}`, { id, name: via.name, severity: via.severity, title: via.title });
    }
  }
  return [...found.values()];
}

export function check(found, known, today) {
  const problems = [];
  const byKey = new Map(known.map(([id, name, severity, expires]) => [`${id} ${name}`, { id, name, severity, expires }]));
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + MAX_DAYS);
  for (const entry of byKey.values()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.expires ?? "") || new Date(`${entry.expires}T00:00:00Z`) > limit) {
      problems.push(`ADVISORY_EXPIRY_INVALID ${entry.id} (${entry.name}): a date within ${MAX_DAYS} days is required`);
    }
  }
  for (const advisory of found) {
    const entry = byKey.get(`${advisory.id} ${advisory.name}`);
    if (!entry) problems.push(`NEW ${advisory.severity} ${advisory.id} (${advisory.name}): ${advisory.title}`);
    else if (entry.expires < today) problems.push(`ADVISORY_EXPIRED ${advisory.id} (${advisory.name}) on ${entry.expires}: upgrade it`);
  }
  const foundKeys = new Set(found.map((advisory) => `${advisory.id} ${advisory.name}`));
  const fixed = [...byKey.values()].filter((entry) => !foundKeys.has(`${entry.id} ${entry.name}`));
  return { problems, fixed };
}

function main(argv) {
  const report = auditReport(argv[0]);
  const found = advisories(report);
  const today = new Date().toISOString().slice(0, 10);
  const { problems, fixed } = check(found, KNOWN, today);
  console.log(`Dependency audit: ${found.length} advisories found, ${KNOWN.length} carried in scripts/check-audit.mjs.`);
  for (const entry of fixed) console.log(`No longer reported, delete its line: ${entry.id} (${entry.name})`);
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    console.error("Fix the dependency (npm audit; read the lock-file change). Carry a finding only with the reviewer's agreement.");
    process.exit(1);
  }
  console.log("No new or expired advisory.");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
