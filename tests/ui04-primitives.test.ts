/** UI-04: shadcn/ui on Base UI behind the shared components. The markup the old CSS draws with is unchanged, the
 *  copied parts use the app's tokens only, the browser's confirm() is gone, and the new packages are pinned. */
import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import React, { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// tsx compiles JSX with the classic runtime; the shared UI kit relies on Next's automatic one.
(globalThis as { React?: typeof React }).React = React;
import { Badge, Field, Modal, Panel, StatusBadge } from "../src/components/common/ui";
import { ApprovalTick, WorkingSign } from "../src/components/common/ui/motion";

const html = (element: React.ReactElement) => renderToStaticMarkup(element);
/** Renders a component whose children are required, passing them the usual way. */
const withChildren = <P extends { children?: ReactNode }>(type: ComponentType<P>, props: Omit<P, "children">, children: ReactNode) =>
  html(createElement(type as unknown as ComponentType<Omit<P, "children">>, props, children));
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });

test("Badge and StatusBadge go through the badge part and keep the classes the old CSS draws with", () => {
  const badge = html(createElement(Badge, null, "PAID"));
  assert.equal(badge, '<span data-slot="badge" data-variant="green" class="badge green"><span class="badge-dot"></span>PAID</span>');
  assert.match(html(createElement(Badge, null, "PENDING_REVIEW")), /class="badge amber"[^>]*>.*PENDING REVIEW/);
  assert.match(
    html(createElement(StatusBadge, { status: "FAILED" })),
    /^<span data-slot="badge" data-variant="red" class="badge red" title="Status code: FAILED"><span class="badge-dot"><\/span>/,
  );
});

test("Panel goes through the card part and keeps its section, heading and classes", () => {
  const panel = withChildren(Panel, { title: "Synthetic panel", subtitle: "Two lines", className: "wide", action: createElement("button", null, "Act") }, "Body");
  assert.equal(
    panel,
    '<section data-slot="card" class="panel wide" data-size="default"><div data-slot="card-header" class="panel-heading"><div>' +
      '<h2 data-slot="card-title">Synthetic panel</h2><p data-slot="card-description">Two lines</p></div><button>Act</button></div>Body</section>',
  );
  assert.equal(withChildren(Panel, {}, "Only a body"), '<section data-slot="card" class="panel " data-size="default">Only a body</section>');
});

test("Field goes through the field part: the label names the control, the hint describes it, no extra group role", () => {
  const field = withChildren(Field, { label: "Synthetic name *", hint: "As on the invoice." }, createElement("input"));
  assert.match(field, /^<div data-slot="field" data-orientation="vertical" class="field">/);
  assert.doesNotMatch(field, /role="group"/);
  const id = field.match(/<label data-slot="field-label" for="([^"]+)">Synthetic name<span class="field-required" aria-hidden="true"> \*<\/span><\/label>/)?.[1];
  assert.ok(id, field);
  assert.ok(field.includes(`<input id="${id}" aria-describedby="${id}-hint"/>`), field);
  assert.ok(field.includes(`<small data-slot="field-description" id="${id}-hint">As on the invoice.</small>`), field);
});

test("Field can show an error: read out with the control, which is marked invalid", () => {
  const field = withChildren(Field, { label: "Amount", hint: "In RM.", error: "Enter an amount." }, createElement("input"));
  const id = field.match(/for="([^"]+)"/)?.[1];
  assert.ok(field.includes(`aria-describedby="${id}-hint ${id}-error"`), field);
  assert.match(field, /aria-invalid="true"/);
  assert.match(field, /<div role="alert" data-slot="field-error" class="text-sm font-normal text-danger" id="[^"]+-error">Enter an amount\.<\/div>/);
  assert.match(field, /data-invalid="true"/);
});

test("Modal renders the plain dialog markup on the server, as before", () => {
  const modal = withChildren(Modal, { title: "Synthetic dialog", onClose: () => {} }, createElement("p", null, "Body"));
  assert.match(modal, /^<dialog aria-label="Synthetic dialog"><div class="modal-heading"><h2>Synthetic dialog<\/h2><button type="button" class="icon-btn" aria-label="Close dialog">/);
  assert.match(modal, /<p>Body<\/p><\/dialog>$/);
});

test("the approval tick draws once and the working sign says what is running", () => {
  const tick = html(createElement(ApprovalTick));
  assert.match(tick, /data-slot="approval-tick"/);
  assert.match(tick, /<svg[^>]*aria-hidden="true"/);
  assert.match(tick, /starting:\[stroke-dashoffset:1\]/);
  assert.match(tick, /duration-\(--duration-base\)/);
  assert.match(tick, />Approved<\/span><\/span>$/);
  const sign = html(createElement(WorkingSign, { step: "Reading the invoice" }));
  assert.match(sign, /^<span role="status"/);
  assert.equal((sign.match(/animate-pulse/g) ?? []).length, 3);
  assert.match(sign, /motion-reduce:animate-none/);
  assert.match(sign.replace(/<[^>]+>/g, ""), /^Working: Reading the invoice$/);
});

test("no screen calls the browser's confirm() any more", () => {
  const offenders = files("src").filter((file) => /\b(window|globalThis)\.confirm\(/.test(readFileSync(file, "utf8")));
  assert.deepEqual(offenders, []);
});

test("the copied parts use the app's tokens only: no shadcn colour names, dark: variants or transition-all", () => {
  const shadcnNames = /\b(?:bg|text|border|ring|outline)-(?:primary|secondary|muted|accent|popover|card|background|foreground|destructive|input|ring|border)\b|\bdark:|\btransition-all\b|\banimate-(?:in|out)\b|\bcn-font-heading\b/;
  for (const file of files("src/components/ui")) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, shadcnNames, file);
    assert.match(text, /from "@\/lib\/utils"/, `${file} imports cn from @/lib/utils`);
  }
});

test("dialogs open in --duration-slow and close in --duration-base, with an 8 px rise", () => {
  for (const file of ["src/components/ui/dialog.tsx", "src/components/ui/alert-dialog.tsx"]) {
    const text = readFileSync(file, "utf8");
    assert.match(text, /duration-\(--duration-slow\)/, file);
    assert.match(text, /data-ending-style:duration-\(--duration-base\)/, file);
    assert.match(text, /data-starting-style:translate-y-\[calc\(-50%\+8px\)\]/, file);
    assert.match(text, /motion-reduce:transition-none/, file);
  }
  assert.match(readFileSync("src/components/common/ui/index.tsx", "utf8"), /data-starting-style:translate-y-2 data-starting-style:opacity-0/);
});

test("the new packages are pinned and only the official registry is configured", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.dependencies["@base-ui/react"], "1.9.0");
  assert.equal(pkg.dependencies["class-variance-authority"], "0.7.1");
  assert.equal(pkg.dependencies.cn, "0.5.2");
  for (const left of ["shadcn", "tw-animate-css", "radix-ui", "next-themes", "sonner", "clsx", "tailwind-merge"]) {
    assert.equal(pkg.dependencies[left] ?? pkg.devDependencies[left], undefined, `${left} is not added`);
  }
  const config = JSON.parse(readFileSync("components.json", "utf8"));
  assert.equal(config.style, "base-nova");
  assert.deepEqual(config.registries, {});
  assert.equal(config.aliases.utils, "@/lib/utils");
});
