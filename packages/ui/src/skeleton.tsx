import { cn } from "./utils"

/**
 * Skeleton component — animated loading placeholder matching the shape of the content it replaces.
 * Render inside a container that has the same dimensions as the expected content.
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  )
}

export { Skeleton }
