import type { Locale } from './types'

export type KickoffPreset = 'existing' | 'new' | 'ready'

export interface AiLanguageOption {
  code: string
  labelRu: string
  labelEn: string
  englishName: string
  searchAliases: string
}

export const AI_LANGUAGES: AiLanguageOption[] = [
  { code: 'ru', labelRu: 'Русский', labelEn: 'Russian (Русский)', englishName: 'Russian', searchAliases: 'ru russian русский' },
  { code: 'en', labelRu: 'English', labelEn: 'English', englishName: 'English', searchAliases: 'en english английский' },
  { code: 'de', labelRu: 'Deutsch', labelEn: 'Deutsch (German)', englishName: 'German', searchAliases: 'de german deutsch немецкий' },
  { code: 'fr', labelRu: 'Français', labelEn: 'Français (French)', englishName: 'French', searchAliases: 'fr french francais французский' },
  { code: 'es', labelRu: 'Español', labelEn: 'Español (Spanish)', englishName: 'Spanish', searchAliases: 'es spanish espanol испанский' },
  { code: 'it', labelRu: 'Italiano', labelEn: 'Italiano (Italian)', englishName: 'Italian', searchAliases: 'it italian italiano итальянский' },
  { code: 'pt', labelRu: 'Português', labelEn: 'Português (Portuguese)', englishName: 'Portuguese', searchAliases: 'pt portuguese portugues португальский' },
  { code: 'pl', labelRu: 'Polski', labelEn: 'Polski (Polish)', englishName: 'Polish', searchAliases: 'pl polish polski польский' },
  { code: 'tr', labelRu: 'Türkçe', labelEn: 'Türkçe (Turkish)', englishName: 'Turkish', searchAliases: 'tr turkish turkce турецкий' },
  { code: 'uk', labelRu: 'Українська', labelEn: 'Ukrainian (Українська)', englishName: 'Ukrainian', searchAliases: 'uk ukrainian украинский' },
  { code: 'zh', labelRu: '中文 (Китайский)', labelEn: '中文 (Chinese)', englishName: 'Chinese', searchAliases: 'zh chinese mandarin китайский 中文' },
  { code: 'ja', labelRu: '日本語 (Японский)', labelEn: '日本語 (Japanese)', englishName: 'Japanese', searchAliases: 'ja japanese японский 日本語' },
  { code: 'ko', labelRu: '한국어 (Корейский)', labelEn: '한국어 (Korean)', englishName: 'Korean', searchAliases: 'ko korean корейский 한국어' },
  { code: 'nl', labelRu: 'Nederlands', labelEn: 'Nederlands (Dutch)', englishName: 'Dutch', searchAliases: 'nl dutch nederlands голландский нидерландский' },
  { code: 'cs', labelRu: 'Čeština', labelEn: 'Čeština (Czech)', englishName: 'Czech', searchAliases: 'cs czech чешский' },
  { code: 'ar', labelRu: 'العربية (Арабский)', labelEn: 'Arabic (العربية)', englishName: 'Arabic', searchAliases: 'ar arabic арабский' },
]

export function findAiLanguage(code: string | undefined): AiLanguageOption {
  const normalized = (code || 'ru').toLowerCase()
  return AI_LANGUAGES.find((lang) => lang.code === normalized) ?? AI_LANGUAGES[0]
}

export interface KickoffPromptOptions {
  preset: KickoffPreset
  uiflowPath: string
  sourceProjectPath?: string
  sourceFolders?: string[]
  referenceFolders?: string[]
  replyLocale?: Locale
  replyLanguage?: string
}

export function buildKickoffPrompt({
  preset,
  uiflowPath,
  sourceProjectPath,
  sourceFolders,
  referenceFolders,
  replyLocale = 'ru',
  replyLanguage,
}: KickoffPromptOptions): string {
  const lang = findAiLanguage(replyLanguage ?? replyLocale)
  const replyDir = `Reply to me in ${lang.englishName}; keep UI copy in the product language.`

  const cleanUiflow = uiflowPath.trim()
  const cleanSources = [
    ...(sourceFolders ?? []),
    ...(sourceProjectPath ? [sourceProjectPath] : []),
  ]
    .map((p) => p.trim())
    .filter(Boolean)
  const uniqueSources = [...new Set(cleanSources)]

  const uniqueRefs = [...new Set((referenceFolders ?? []).map((p) => p.trim()).filter(Boolean))]

  if (preset === 'existing') {
    const sourceLines =
      uniqueSources.length > 0
        ? [
            'Source product folders (read-only):',
            ...uniqueSources.map((folder) => `- "${folder}"`),
          ]
        : [
            'Source product codebase: current workspace (or ask me for the folder path if not open here)',
          ]

    return [
      `UIFlow workspace: "${cleanUiflow}"`,
      ...sourceLines,
      replyDir,
      `1. Read "${cleanUiflow}\\AGENTS.md" and "${cleanUiflow}\\.uiflow\\guides\\1-extract-from-code.md".`,
      '2. Analyze the existing codebase design system (colors, fonts, spacing, radii, shadows, icons, layout shell, components).',
      '3. Populate DESIGN.md (STATUS: READY), assets/tokens.css, assets/components.css, reusable components/*.html (@include), and templates/*.html inside the UIFlow workspace.',
      '4. Show me a short summary of the extracted design system and wait for confirmation (or ask which screens to build first).',
    ].join('\n')
  }

  if (preset === 'new') {
    const refLines =
      uniqueRefs.length > 0
        ? [
            'Reference folders (examples & visual inspiration):',
            ...uniqueRefs.map((folder) => `- "${folder}"`),
          ]
        : []

    return [
      `UIFlow workspace: "${cleanUiflow}"`,
      ...refLines,
      replyDir,
      `1. Read "${cleanUiflow}\\AGENTS.md" and "${cleanUiflow}\\.uiflow\\guides\\2-new-system-interview.md".`,
      uniqueRefs.length > 0
        ? '2. Inspect the attached reference folders first, then run the compact design-system interview (1-2 rounds) before generating screens.'
        : '2. Run the compact design-system interview (1-2 rounds) before generating screens.',
      '3. Fill DESIGN.md (STATUS: READY), assets/tokens.css, assets/components.css, components/*.html, and templates/*.html, then start building screens.',
    ].join('\n')
  }

  const placeholder =
    lang.code === 'ru'
      ? '[Опиши нужный экран или правку здесь]'
      : '[Describe the screen or change you need here]'

  return [
    `UIFlow workspace: "${cleanUiflow}"`,
    replyDir,
    `Read "${cleanUiflow}\\AGENTS.md", "${cleanUiflow}\\.uiflow\\components-index.md", and "${cleanUiflow}\\.uiflow\\guides\\3-build-screen.md".`,
    `After saving HTML, verify "${cleanUiflow}\\.uiflow\\lint-report.md" and "${cleanUiflow}\\.uiflow\\previews\\" and fix all errors.`,
    '',
    `Task: ${placeholder}`,
  ].join('\n')
}
