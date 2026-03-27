'use client'

import * as React from "react"
import { cn } from "@/lib/utils"

interface AccordionContextValue {
  value: string | string[]
  onValueChange: (value: string) => void
  type: "single" | "multiple"
}

const AccordionContext = React.createContext<AccordionContextValue | null>(null)
const AccordionItemContext = React.createContext<{ value: string } | null>(null)

interface AccordionProps {
  type?: "single" | "multiple"
  defaultValue?: string | string[]
  value?: string | string[]
  onValueChange?: (value: string | string[]) => void
  children: React.ReactNode
  className?: string
}

export function Accordion({
  type = "single",
  defaultValue,
  value: controlledValue,
  onValueChange,
  children,
  className,
}: AccordionProps) {
  const [internalValue, setInternalValue] = React.useState<string | string[]>(
    defaultValue || (type === "multiple" ? [] : "")
  )
  const isControlled = controlledValue !== undefined
  const value = isControlled ? controlledValue : internalValue

  const handleValueChange = React.useCallback(
    (itemValue: string) => {
      if (type === "single") {
        const newValue = value === itemValue ? "" : itemValue
        if (!isControlled) setInternalValue(newValue)
        onValueChange?.(newValue as string & string[])
      } else {
        const currentArray = Array.isArray(value) ? value : []
        const newValue = currentArray.includes(itemValue)
          ? currentArray.filter((v) => v !== itemValue)
          : [...currentArray, itemValue]
        if (!isControlled) setInternalValue(newValue)
        onValueChange?.(newValue as string & string[])
      }
    },
    [type, value, isControlled, onValueChange]
  )

  return (
    <AccordionContext.Provider value={{ value, onValueChange: handleValueChange, type }}>
      <div className={cn("space-y-1", className)}>{children}</div>
    </AccordionContext.Provider>
  )
}

interface AccordionItemProps {
  value: string
  children: React.ReactNode
  className?: string
}

export function AccordionItem({ value, children, className }: AccordionItemProps) {
  return (
    <AccordionItemContext.Provider value={{ value }}>
      <div className={cn("border-b border-border", className)} data-value={value}>
        {children}
      </div>
    </AccordionItemContext.Provider>
  )
}
AccordionItem.displayName = "AccordionItem"

interface AccordionTriggerProps {
  children: React.ReactNode
  className?: string
}

export function AccordionTrigger({ children, className }: AccordionTriggerProps) {
  const context = React.useContext(AccordionContext)
  if (!context) throw new Error("AccordionTrigger must be used within Accordion")

  const item = React.useContext(AccordionItemContext)
  if (!item) throw new Error("AccordionTrigger must be used within AccordionItem")

  const isOpen = Array.isArray(context.value)
    ? context.value.includes(item.value)
    : context.value === item.value

  return (
    <button
      type="button"
      onClick={() => context.onValueChange(item.value)}
      className={cn(
        "flex flex-1 items-center justify-between py-4 font-medium transition-all hover:underline",
        className
      )}
      aria-expanded={isOpen}
    >
      {children}
      <svg
        className={cn("h-4 w-4 shrink-0 transition-transform duration-200", isOpen && "rotate-180")}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
      </svg>
    </button>
  )
}
AccordionTrigger.displayName = "AccordionTrigger"

interface AccordionContentProps {
  children: React.ReactNode
  className?: string
}

export function AccordionContent({ children, className }: AccordionContentProps) {
  const context = React.useContext(AccordionContext)
  if (!context) throw new Error("AccordionContent must be used within Accordion")

  const item = React.useContext(AccordionItemContext)
  if (!item) throw new Error("AccordionContent must be used within AccordionItem")

  const isOpen = Array.isArray(context.value)
    ? context.value.includes(item.value)
    : context.value === item.value

  if (!isOpen) return null

  return (
    <div className={cn("text-sm animate-in fade-in-0 slide-in-from-top-1 duration-200 pb-4 pt-0", className)}>
      {children}
    </div>
  )
}
AccordionContent.displayName = "AccordionContent"

