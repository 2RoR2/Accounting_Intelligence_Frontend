// shadcn/ui base-nova `badge` (UI-04), copied from the official registry and mapped onto the app's tokens, with the
// app's five status tones added as variants. `unstyled` leaves the look to a class passed in: the shared `Badge`
// still draws with the old `.badge` rules (docs/specs/UI-04.md says why).
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow] duration-(--duration-fast) focus-visible:border-focus focus-visible:shadow-focus has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-danger motion-reduce:transition-none [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-brand text-on-brand [a]:hover:bg-brand-hover",
        secondary: "bg-surface-inset text-ink [a]:hover:bg-line",
        destructive: "border-danger-line bg-danger-bg text-danger",
        outline: "border-line text-ink [a]:hover:bg-surface-inset",
        ghost: "text-ink hover:bg-surface-inset",
        link: "text-brand underline-offset-4 hover:underline",
        // The app's status tones (styles/finance.css): green = matched/paid/posted, red = clay, amber = waiting.
        green: "border-success-line bg-success-bg text-success",
        red: "border-clay-line bg-clay-bg text-clay",
        amber: "border-warn-line bg-warn-bg text-warn",
        ai: "border-ai-line bg-ai-bg text-ai",
        neutral: "border-neutral-line bg-neutral-bg text-neutral",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  unstyled = false,
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { unstyled?: boolean }) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: unstyled ? className : cn(badgeVariants({ variant }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge, badgeVariants };
