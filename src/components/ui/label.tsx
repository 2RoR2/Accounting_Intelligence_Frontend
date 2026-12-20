"use client";
// shadcn/ui base-nova `label` (UI-04), copied from the official registry and mapped onto the app's tokens.
// `unstyled` leaves the look to a class passed in (the shared `Field` keeps the old `.field label` rules).
import * as React from "react";
import { cn } from "@/lib/utils";

function Label({ className, unstyled = false, ...props }: React.ComponentProps<"label"> & { unstyled?: boolean }) {
  return (
    <label
      data-slot="label"
      className={
        unstyled
          ? className
          : cn(
              "flex items-center gap-2 text-sm leading-none font-medium text-ink select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
              className,
            )
      }
      {...props}
    />
  );
}

export { Label };
