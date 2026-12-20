// shadcn/ui base-nova `card` (UI-04), copied from the official registry and mapped onto the app's tokens.
// Two additions: `render` (Base UI's useRender) so a card can be a <section> or a heading, and `unstyled`, which
// leaves the look to a class passed in: the shared `Panel` still draws with the old `.panel` rules
// (docs/specs/UI-04.md says why).
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "@/lib/utils";

type PartProps = useRender.ComponentProps<"div"> & { unstyled?: boolean };

function part(slot: string, styles: string, { className, unstyled = false, render, ...props }: PartProps, extra?: object) {
  return {
    defaultTagName: "div" as const,
    props: mergeProps<"div">({ className: unstyled ? className : cn(styles, className) }, { ...extra, ...props }),
    render,
    state: { slot },
  };
}

function Card({ size = "default", ...props }: PartProps & { size?: "default" | "sm" }) {
  return useRender(
    part(
      "card",
      "group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-container border border-line bg-surface py-(--card-spacing) text-sm text-ink [--card-spacing:--spacing(4)] has-data-[slot=card-footer]:pb-0 has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(3)] data-[size=sm]:has-data-[slot=card-footer]:pb-0 *:[img:first-child]:rounded-t-container *:[img:last-child]:rounded-b-container",
      props,
      { "data-size": size },
    ),
  );
}

function CardHeader(props: PartProps) {
  return useRender(
    part(
      "card-header",
      "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-container px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
      props,
    ),
  );
}

function CardTitle(props: PartProps) {
  return useRender(part("card-title", "text-base leading-snug font-semibold text-ink group-data-[size=sm]/card:text-sm", props));
}

function CardDescription(props: PartProps) {
  return useRender(part("card-description", "text-sm text-ink-muted", props));
}

function CardAction(props: PartProps) {
  return useRender(part("card-action", "col-start-2 row-span-2 row-start-1 self-start justify-self-end", props));
}

function CardContent(props: PartProps) {
  return useRender(part("card-content", "px-(--card-spacing)", props));
}

function CardFooter(props: PartProps) {
  return useRender(
    part("card-footer", "flex items-center rounded-b-container border-t border-line bg-surface-inset p-(--card-spacing)", props),
  );
}

export { Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent };
