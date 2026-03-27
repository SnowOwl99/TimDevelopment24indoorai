'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/useAuth'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { useTranslation } from 'react-i18next'

export default function LandingPage() {
  const router = useRouter()
  const { isAuthenticated, isLoading, handleLogin } = useAuth()
  const { t } = useTranslation()
  const [isDark, setIsDark] = useState(false)

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      router.push('/start')
    }
  }, [isAuthenticated, isLoading, router])

  // Check theme for logo
  useEffect(() => {
    const checkDarkMode = () => {
      setIsDark(document.documentElement.classList.contains('dark'))
    }

    checkDarkMode()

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
    <div className="min-h-screen bg-background flex items-center justify-center p-4 md:p-6 lg:p-8">
      {/* Dark mode toggle - top right */}
      <div className="absolute top-4 right-4 md:top-6 md:right-6 z-20">
        <ThemeToggle />
      </div>
      {/* Decorative background elements */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {/* Large circle decoration - top right */}
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-primary/5 blur-3xl" />
        {/* Medium circle decoration - bottom left */}
        <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-accent/5 blur-3xl" />
        {/* Small accent circles */}
        <div className="absolute top-1/4 left-1/4 w-32 h-32 rounded-full bg-accent/10 blur-2xl" />
        <div className="absolute bottom-1/4 right-1/4 w-40 h-40 rounded-full bg-primary/10 blur-2xl" />
      </div>

            {/* Main content */}
            <div className="relative z-10 w-full max-w-md">
              {/* Logo/Brand section */}
              <div className="text-center mb-8 md:mb-12">
                <div className="flex justify-center mb-6">
                  <Image
                    src={logoSrc}
                    alt={logoAlt}
                    width={200}
                    height={67}
                    className="h-16 md:h-20 w-auto object-contain"
                    priority
                  />
                </div>
              </div>

        {/* Welcome card */}
        <div className="bg-card border border-card-border rounded-lg shadow-lg p-6 md:p-8 hover-elevate transition-shadow">
          <div className="text-center space-y-6">
            {/* Welcome text */}
            <div className="space-y-3">
              <p className="text-base md:text-lg text-muted-foreground leading-relaxed">
                {t('landing.welcomePrefix', { defaultValue: 'Welcome to' })}{' '}
                <span className="font-semibold text-foreground">24indoor.ai</span>,{' '}
                {t('landing.welcomeMiddle', { defaultValue: 'the internal analytics and tooling app of' })}{' '}
                <span className="font-semibold text-foreground">24 Indoor</span>
              </p>
            </div>

            {/* Decorative divider */}
            <div className="flex items-center justify-center gap-4 py-4">
              <div className="h-px flex-1 bg-border" />
              <div className="w-2 h-2 rounded-full bg-accent" />
              <div className="h-px flex-1 bg-border" />
            </div>

            {/* Login button */}
            <button
              onClick={handleLogin}
              disabled={isLoading}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold py-3 px-6 rounded-lg shadow-md hover:shadow-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 hover-elevate active-elevate"
            >
              {isLoading ? (
                <>
                  <svg
                    className="animate-spin h-5 w-5"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  <span>{t('landing.signingIn', { defaultValue: 'Signing in...' })}</span>
                </>
              ) : (
                <>
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1"
                    />
                  </svg>
                  <span>{t('landing.signInMicrosoft', { defaultValue: 'Sign in with Microsoft' })}</span>
                </>
              )}
            </button>

            {/* Helper text */}
            <p className="text-xs text-muted-foreground pt-2">
              {t('landing.helperText', { defaultValue: 'Use your 24 Indoor Microsoft account to continue' })}
            </p>
          </div>
        </div>

        {/* Footer decoration */}
        <div className="mt-8 text-center space-y-4">
          <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <div className="w-1 h-1 rounded-full bg-accent" />
            <span>{t('landing.secureAuthentication', { defaultValue: 'Secure authentication' })}</span>
            <div className="w-1 h-1 rounded-full bg-accent" />
          </div>
          
          {/* Copyright and Legal Links */}
          <div className="flex flex-col items-center gap-2 text-xs text-muted-foreground">
            <p>
              © {new Date().getFullYear()} 24 Indoor.{' '}
              {t('landing.rightsReserved', { defaultValue: 'All rights reserved.' })}
            </p>
            <div className="flex items-center gap-4">
              <Link href="/terms" className="hover:text-foreground transition-colors underline-offset-4 hover:underline">
                {t('landing.termsOfService', { defaultValue: 'Terms of Service' })}
              </Link>
              <span>•</span>
              <Link href="/privacy" className="hover:text-foreground transition-colors underline-offset-4 hover:underline">
                {t('landing.privacyPolicy', { defaultValue: 'Privacy Policy' })}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
