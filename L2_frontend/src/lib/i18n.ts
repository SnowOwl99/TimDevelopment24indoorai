import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'

import enCommon from '../locales/en/common.json'
import nlCommon from '../locales/nl/common.json'
import deCommon from '../locales/de/common.json'

const resources = {
  en: { translation: enCommon },
  nl: { translation: nlCommon },
  de: { translation: deCommon },
}

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    lng: typeof window !== 'undefined' ? localStorage.getItem('pa.language') || 'en' : 'en',
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'pa.language',
      caches: ['localStorage'],
    },
    react: {
      useSuspense: false,
    },
  })

export default i18n

