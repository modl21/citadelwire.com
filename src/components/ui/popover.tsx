import * as React from "react"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import * as DialogPrimitive from "@radix-ui/react-dialog"

import { cn } from "@/lib/utils"

const DEFAULT_COLLISION_PADDING = { top: 20, right: 16, bottom: 24, left: 16 }

/**
 * Detect iOS Home Screen standalone PWAs (including foldable iPhones unfolded
 * in landscape). iOS WebClip standalone windows have a WebKit viewport/coordinate
 * bug where Floating UI's `position: fixed; transform: translate(x, y)` poppers
 * get clipped off-screen after unfolding/rotating, whereas pure-CSS centered
 * dialogs (`left: 50%; top: 50%`) always render cleanly inside safe areas.
 */
function isIosStandalonePwa(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false
  const nav = navigator as Navigator & { standalone?: boolean }
  const isStandalone =
    nav.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches
  const isAppleTouch =
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  return isStandalone && isAppleTouch
}

const PopoverStandaloneContext = React.createContext(false)

function Popover({
  children,
  ...props
}: React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Root>) {
  const standalone = isIosStandalonePwa()
  if (standalone) {
    return (
      <PopoverStandaloneContext.Provider value={true}>
        <DialogPrimitive.Root
          open={props.open}
          defaultOpen={props.defaultOpen}
          onOpenChange={props.onOpenChange}
          modal={true}
        >
          {children}
        </DialogPrimitive.Root>
      </PopoverStandaloneContext.Provider>
    )
  }

  return (
    <PopoverStandaloneContext.Provider value={false}>
      <PopoverPrimitive.Root {...props}>{children}</PopoverPrimitive.Root>
    </PopoverStandaloneContext.Provider>
  )
}

const PopoverTrigger = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Trigger>
>((props, ref) => {
  const standalone = React.useContext(PopoverStandaloneContext)
  if (standalone) {
    return <DialogPrimitive.Trigger ref={ref} {...props} />
  }
  return <PopoverPrimitive.Trigger ref={ref} {...props} />
})
PopoverTrigger.displayName = PopoverPrimitive.Trigger.displayName

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(
  (
    {
      className,
      align = "center",
      side = "bottom",
      sideOffset = 6,
      collisionPadding = DEFAULT_COLLISION_PADDING,
      sticky = "always",
      alignOffset,
      arrowPadding,
      avoidCollisions,
      collisionBoundary,
      hideWhenDetached,
      updatePositionStrategy,
      children,
      onOpenAutoFocus,
      ...props
    },
    ref,
  ) => {
    const standalone = React.useContext(PopoverStandaloneContext)

    if (standalone) {
      return (
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[100] bg-black/55 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content
            ref={ref}
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              onOpenAutoFocus?.(event)
            }}
            className={cn(
              "fixed left-1/2 top-1/2 z-[101] -translate-x-1/2 -translate-y-1/2 w-72 max-w-[calc(100vw-2rem-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px))] max-h-[calc(100dvh-3rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto overscroll-contain rounded-xl border bg-popover p-4 text-popover-foreground shadow-2xl outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
              className,
            )}
            {...props}
          >
            <DialogPrimitive.Title className="sr-only">Details</DialogPrimitive.Title>
            {children}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      )
    }

    return (
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          ref={ref}
          align={align}
          side={side}
          sideOffset={sideOffset}
          collisionPadding={collisionPadding}
          sticky={sticky}
          alignOffset={alignOffset}
          arrowPadding={arrowPadding}
          avoidCollisions={avoidCollisions}
          collisionBoundary={collisionBoundary}
          hideWhenDetached={hideWhenDetached}
          updatePositionStrategy={updatePositionStrategy}
          onOpenAutoFocus={onOpenAutoFocus}
          className={cn(
            "z-[100] w-72 max-w-[calc(var(--radix-popover-content-available-width,100vw)-16px)] max-h-[calc(var(--radix-popover-content-available-height,80dvh)-16px)] overflow-y-auto overscroll-contain rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
            className,
          )}
          {...props}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    )
  },
)
PopoverContent.displayName = PopoverPrimitive.Content.displayName

export { Popover, PopoverTrigger, PopoverContent }
