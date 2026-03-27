'use client'

/**
 * Header component - Top navigation bar
 */

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { UserMenu } from './UserMenu'
import { HamburgerMenu } from './HamburgerMenu'

export function Header() {
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    // Check if dark mode is active by checking the document class
    const checkDarkMode = () => {
      setIsDark(document.documentElement.classList.contains('dark'))
    }

    // Check on mount
    checkDarkMode()

    // Watch for class changes
    const observer = new MutationObserver(checkDarkMode)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })

    return () => observer.disconnect()
  }, [])

  // Use white logo for dark mode, dark logo for light mode
  const logoSrc = isDark ? '/24INDOOR LOGO WIT.png' : '/24INDOOR LOGO 1.png'
  const logoAlt = '24Indoor Logo'

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/60">
      <div className="flex h-14 items-center justify-between w-full px-4 md:px-6">
        {/* Left side - Logo and Hamburger Menu */}
        <div className="flex items-center gap-3 flex-shrink-0">
          <HamburgerMenu />
          <div className="flex items-center">
            <Image
              src={logoSrc}
              alt={logoAlt}
              width={120}
              height={40}
              className="h-8 w-auto object-contain"
              priority
            />
          </div>
        </div>

        {/* Right side - Actions (stuck to the right edge) */}
        <div className="flex items-center gap-2 flex-shrink-0">
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  )
}

