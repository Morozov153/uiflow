import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { Locale } from '../shared/types'
import { en } from './en'
import { ru, type TranslationDictionary, type TranslationKey } from './ru'

export const dictionaries: Record<Locale, TranslationDictionary> = { ru, en }

export type TranslationParams = Record<string, string | number>

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const template = dictionaries[locale][key] ?? dictionaries.ru[key] ?? key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    const value = params[token]
    return value === undefined ? match : String(value)
  })
}

interface I18nContextValue {
  locale: Locale
  setLocale: (locale: Locale) => void
  t: (key: TranslationKey, params?: TranslationParams) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

interface I18nProviderProps {
  initialLocale?: Locale
  onLocaleChange?: (locale: Locale) => void
  children: React.ReactNode
}

export function I18nProvider({
  initialLocale = 'ru',
  onLocaleChange,
  children,
}: I18nProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale)

  useEffect(() => {
    document.documentElement.setAttribute('lang', locale)
  }, [locale])

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next)
      onLocaleChange?.(next)
    },
    [onLocaleChange],
  )

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(locale, key, params),
    [locale],
  )

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider')
  }
  return ctx
}

export type { TranslationKey }
