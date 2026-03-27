'use client'

/**
 * User Menu - Profile dropdown
 */

import { useState, useRef, useEffect } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'

export function UserMenu() {
  const { user, handleLogout } = useAuth()
  const router = useRouter()
  const { i18n, t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const currentLanguage = i18n.language?.split('-')[0] || 'en'

  // Close menu when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  const userInitials = user?.name
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : user?.email
    ? user.email[0].toUpperCase()
    : 'U'

  const setLanguage = async (language: 'en' | 'nl' | 'de') => {
    await i18n.changeLanguage(language)
    if (typeof window !== 'undefined') {
      localStorage.setItem('pa.language', language)
    }
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        aria-label={t('userMenu.open', { defaultValue: 'User menu' })}
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-semibold">
          {userInitials}
        </div>
        {user?.name && (
          <span className="hidden md:inline-block max-w-[120px] truncate">
            {user.name}
          </span>
        )}
        <svg
          className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-56 rounded-lg border border-card-border bg-card shadow-lg z-50">
          <div className="p-2">
            {/* User info */}
            <div className="px-3 py-2 border-b border-border">
              <p className="text-sm font-semibold text-foreground truncate">
                {user?.name || 'User'}
              </p>
              <p className="text-xs text-muted-foreground truncate">
                {user?.email}
              </p>
            </div>

            {/* Menu items */}
            <div className="py-1">
              <button
                onClick={() => {
                  setIsOpen(false)
                  router.push('/profile')
                }}
                className="w-full text-left px-3 py-2 text-sm text-foreground hover:bg-accent hover:text-accent-foreground rounded-md transition-colors"
              >
                {t('userMenu.profile', { defaultValue: 'Profile' })}
              </button>
            </div>

            {/* Settings / language */}
            <div className="border-t border-border py-2">
              <p className="px-3 pb-1 text-xs font-medium text-muted-foreground uppercase tracking-wide">
                {t('userMenu.settings', { defaultValue: 'Settings' })}
              </p>
              <p className="px-3 pb-2 text-xs text-muted-foreground">
                {t('userMenu.languagePreference', { defaultValue: 'Language preference' })}
              </p>
              <div className="px-2 flex gap-1">
                {[
                  { key: 'en', label: t('languages.en', { defaultValue: 'English' }) },
                  { key: 'nl', label: t('languages.nl', { defaultValue: 'Nederlands' }) },
                  { key: 'de', label: t('languages.de', { defaultValue: 'Deutsch' }) },
                ].map((lang) => (
                  <button
                    key={lang.key}
                    onClick={() => setLanguage(lang.key as 'en' | 'nl' | 'de')}
                    className={`rounded-md px-2 py-1 text-xs transition-colors ${
                      currentLanguage === lang.key
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-foreground hover:bg-accent'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Logout */}
            <div className="border-t border-border pt-1">
              <button
                onClick={async () => {
                  setIsOpen(false)
                  await handleLogout()
                }}
                className="w-full text-left px-3 py-2 text-sm text-destructive hover:bg-destructive/10 rounded-md transition-colors"
              >
                {t('userMenu.signOut', { defaultValue: 'Sign out' })}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

