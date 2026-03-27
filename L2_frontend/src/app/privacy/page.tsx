'use client'

/**
 * Privacy Policy Page
 */

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslation } from 'react-i18next'

export default function PrivacyPage() {
  const router = useRouter()
  const { t } = useTranslation()

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 md:p-6 lg:p-8">
      <div className="max-w-4xl w-full">
        <div className="bg-card border border-card-border rounded-lg shadow-lg p-6 md:p-8">
          {/* Header */}
          <div className="mb-6">
            <button
              onClick={() => router.back()}
              className="text-muted-foreground hover:text-foreground mb-4 flex items-center gap-2 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              {t('common.back', { defaultValue: 'Back' })}
            </button>
            <h1 className="text-3xl font-bold text-foreground">
              {t('legal.privacy.title', { defaultValue: 'Privacy Policy' })}
            </h1>
            <p className="text-sm text-muted-foreground mt-2">
              {t('legal.lastUpdated', { defaultValue: 'Last updated' })}: {new Date().toLocaleDateString()}
            </p>
          </div>

          {/* Content */}
          <div className="prose prose-invert max-w-none space-y-6 text-muted-foreground">
            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">1. Information We Collect</h2>
              <p>
                24indoor.ai collects information that you provide directly to us, including:
              </p>
              <ul className="list-disc pl-6 mt-2 space-y-1">
                <li>Account information (name, email address, Microsoft account details)</li>
                <li>Usage data and analytics</li>
                <li>Authentication tokens and session information</li>
                <li>Any data you submit through the application</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">2. How We Use Your Information</h2>
              <p>We use the information we collect to:</p>
              <ul className="list-disc pl-6 mt-2 space-y-1">
                <li>Provide, maintain, and improve our services</li>
                <li>Authenticate and authorize your access to the application</li>
                <li>Send you technical notices and support messages</li>
                <li>Monitor and analyze usage patterns and trends</li>
                <li>Detect, prevent, and address technical issues</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">3. Data Storage and Security</h2>
              <p>
                We implement appropriate technical and organizational measures to protect your personal information against
                unauthorized access, alteration, disclosure, or destruction. Your data is stored securely and access is restricted
                to authorized personnel only.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">4. Microsoft Authentication</h2>
              <p>
                24indoor.ai uses Microsoft Entra ID (Azure AD) for authentication. When you sign in, Microsoft processes your
                authentication request according to their privacy policy. We receive only the information necessary to authenticate
                and authorize your access to the application.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">5. Data Sharing</h2>
              <p>
                We do not sell, trade, or otherwise transfer your personal information to third parties except:
              </p>
              <ul className="list-disc pl-6 mt-2 space-y-1">
                <li>When required by law or legal process</li>
                <li>To protect the rights, property, or safety of 24 Indoor, our users, or others</li>
                <li>With your explicit consent</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">6. Your Rights</h2>
              <p>You have the right to:</p>
              <ul className="list-disc pl-6 mt-2 space-y-1">
                <li>Access your personal information</li>
                <li>Request correction of inaccurate data</li>
                <li>Request deletion of your data (subject to legal and operational requirements)</li>
                <li>Object to processing of your data</li>
                <li>Request data portability</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">7. Cookies and Tracking</h2>
              <p>
                We use session cookies to maintain your authentication state and provide a secure experience. These cookies are
                essential for the application to function and are not used for tracking or advertising purposes.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">8. Data Retention</h2>
              <p>
                We retain your personal information for as long as necessary to provide our services and comply with legal obligations.
                When you request account deletion, we will delete or anonymize your data in accordance with applicable laws.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">9. Changes to This Policy</h2>
              <p>
                We may update this Privacy Policy from time to time. We will notify you of any changes by posting the new Privacy Policy
                on this page and updating the "Last updated" date.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-foreground mb-3">10. Contact Us</h2>
              <p>
                If you have any questions about this Privacy Policy or wish to exercise your rights, please contact your system
                administrator or the 24 Indoor IT department.
              </p>
            </section>
          </div>

          {/* Footer */}
          <div className="mt-8 pt-6 border-t border-border">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <Link
                href="/terms"
                className="text-sm text-muted-foreground hover:text-foreground transition-colors underline-offset-4 hover:underline"
              >
                {t('landing.termsOfService', { defaultValue: 'Terms of Service' })}
              </Link>
              <button
                onClick={() => router.push('/')}
                className="text-sm bg-primary text-primary-foreground px-4 py-2 rounded-lg hover:bg-primary/90 transition-colors"
              >
                {t('legal.returnHome', { defaultValue: 'Return to Home' })}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

