import { describe, expect, it } from 'vitest'
import { dictionaries, translate } from '../src/i18n'
import type { TranslationKey } from '../src/i18n/ru'

describe('i18n dictionaries', () => {
  it('keeps ru and en keys strictly aligned', () => {
    const ruKeys = Object.keys(dictionaries.ru).sort()
    const enKeys = Object.keys(dictionaries.en).sort()
    expect(enKeys).toEqual(ruKeys)
  })

  it('has non-empty translations for every key', () => {
    for (const locale of ['ru', 'en'] as const) {
      for (const [key, value] of Object.entries(dictionaries[locale])) {
        expect(value.trim().length, `${locale}.${key} should not be empty`).toBeGreaterThan(0)
      }
    }
  })

  it('interpolates parameters cleanly', () => {
    const key: TranslationKey = 'status.electronReady'
    expect(translate('ru', key, { version: '34.3.0' })).toContain('34.3.0')
    expect(translate('en', key, { version: '34.3.0' })).toContain('34.3.0')
  })
})
