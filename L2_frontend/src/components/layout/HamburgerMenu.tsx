'use client'

/**
 * Hamburger Menu Button - Toggles the sidebar
 */

import { useSidebar } from '@/contexts/SidebarContext'

export function HamburgerMenu() {
  const { toggle, isOpen } = useSidebar()

  return (
    <button
      onClick={toggle}
      className="inline-flex items-center justify-center rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
      aria-label={isOpen ? 'Close sidebar' : 'Open sidebar'}
    >
      <svg
        className="h-5 w-5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4 6h16M4 12h16M4 18h16"
        />
      </svg>
    </button>
  )
}

