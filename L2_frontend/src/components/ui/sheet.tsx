'use client'

import * as React from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface SheetProps {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}

export function Sheet({ open, onOpenChange, children }: SheetProps) {
  React.useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange?.(false)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onOpenChange])

  if (!open) return null
  return <>{children}</>
}

export function SheetOverlay({
  className,
  onClick,
}: {
  className?: string
  onClick?: () => void
}) {
  return (
    <div
      className={cn('fixed inset-0 z-50 bg-black/50 animate-in fade-in-0', className)}
      onClick={onClick}
      aria-hidden
    />
  )
}

type SheetSide = 'left' | 'right' | 'top' | 'bottom'

const sideStyles: Record<SheetSide, string> = {
  right: 'inset-y-0 right-0 border-l translate-x-0 slide-in-from-right',
  left: 'inset-y-0 left-0 border-r translate-x-0 slide-in-from-left',
  top: 'inset-x-0 top-0 border-b translate-y-0 slide-in-from-top',
  bottom: 'inset-x-0 bottom-0 border-t translate-y-0 slide-in-from-bottom',
}

interface SheetContentProps {
  children: React.ReactNode
  side?: SheetSide
  className?: string
  onClose?: () => void
}

export function SheetContent({
  children,
  side = 'right',
  className,
  onClose,
}: SheetContentProps) {
  return (
    <>
      <SheetOverlay onClick={onClose} />
      <div
        className={cn(
          'fixed z-50 flex flex-col gap-4 bg-background p-6 shadow-lg transition-transform duration-300',
          sideStyles[side],
          side === 'right' || side === 'left' ? 'h-full w-3/4 sm:max-w-2xl' : 'w-full',
          className
        )}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          >
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </button>
        )}
        {children}
      </div>
    </>
  )
}

export function SheetHeader({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('flex flex-col space-y-2', className)}>
      {children}
    </div>
  )
}

export function SheetTitle({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <h2 className={cn('text-lg font-semibold text-foreground', className)}>
      {children}
    </h2>
  )
}

export function SheetDescription({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <p className={cn('text-sm text-muted-foreground', className)}>
      {children}
    </p>
  )
}
