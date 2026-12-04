import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildLintDomScript,
  checkContractMeta,
  computeContrastRatio,
  DEFAULT_LINT_RULES,
  findNearestColorToken,
  formatLintReportMarkdown,
  loadDesignTokenPalette,
  parseCssColorToRgba,
  shouldCheckTokenColors,
} from '../electron/main/design-linter'
import type { ProjectLintReport, ScreenInfo } from '../src/shared/types'

const tempDirs: string[] = []

async function createTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await fs.rm(dir, { recursive: true, force: true })
  }
})

describe('design-linter', () => {
  it('parses CSS color formats and matches the nearest token from tokens.css', async () => {
    const dir = await createTempDir('uiflow-lint-pal-')
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true })
    await fs.writeFile(
      path.join(dir, 'assets', 'tokens.css'),
      `:root {
        --color-primary: #6db33f;
        --color-bg: #f8f9fa;
        --color-text: #18181b;
        --font-sans: 'Inter', sans-serif;
      }`,
      'utf8',
    )

    const palette = await loadDesignTokenPalette(dir)
    expect(palette.colors.map((c) => c.name)).toEqual([
      '--color-primary',
      '--color-bg',
      '--color-text',
    ])
    expect(palette.fontFamilies).toContain('inter')

    const parsedShort = parseCssColorToRgba('#fff')
    const parsedRgb = parseCssColorToRgba('rgb(255, 255, 255)')
    expect(parsedShort).toEqual(parsedRgb)

    const offGreen = parseCssColorToRgba('#62a835')!
    const nearest = findNearestColorToken(offGreen, palette.colors)
    expect(nearest?.token.name).toBe('--color-primary')
    expect(nearest!.distance).toBeLessThan(40)
  })

  it('calculates WCAG 2.1 contrast ratios accurately', () => {
    const black = { r: 0, g: 0, b: 0 }
    const white = { r: 255, g: 255, b: 255 }
    const lightGray = { r: 184, g: 188, b: 194 }

    expect(computeContrastRatio(black, white)).toBe(21)
    expect(computeContrastRatio(lightGray, white)).toBeLessThan(3.0)
  })

  it('checks contract-meta and skips token-color when DESIGN.md is NOT_CONFIGURED', () => {
    expect(shouldCheckTokenColors('not-configured')).toBe(false)
    expect(shouldCheckTokenColors('ready')).toBe(true)

    const screen: ScreenInfo = {
      id: 'pages/page-1/raw.html',
      pageSlug: 'page-1',
      fileName: 'raw.html',
      relativePath: 'pages/page-1/raw.html',
      title: 'Raw',
      width: 1440,
      height: 900,
      device: 'desktop',
      url: 'http://127.0.0.1:9999/tok/pages/page-1/raw.html',
      updatedAt: 1,
    }

    const issues = checkContractMeta('<html><body><div>Hello</div></body></html>', screen, 'pages', [])
    expect(issues).toHaveLength(3)
    expect(issues.every((i) => i.rule === 'contract-meta')).toBe(true)
  })

  it('formats compact lint-report.md containing only screens with issues', () => {
    const report: ProjectLintReport = {
      updatedAt: '2026-12-04T12:00:00.000Z',
      totalScreens: 2,
      passedScreens: 1,
      errorCount: 1,
      warningCount: 1,
      isAuditing: false,
      byScreen: {
        'pages/page-1/ok.html': {
          screenId: 'pages/page-1/ok.html',
          relativePath: 'pages/page-1/ok.html',
          title: 'OK',
          errors: 0,
          warnings: 0,
          issues: [],
          auditedAt: 1,
        },
        'pages/page-1/bad.html': {
          screenId: 'pages/page-1/bad.html',
          relativePath: 'pages/page-1/bad.html',
          title: 'Bad',
          errors: 1,
          warnings: 1,
          issues: [
            {
              rule: 'token-color',
              severity: 'error',
              elementTag: 'button',
              elementLabel: 'Применить',
              message: 'background #2563eb is not in tokens.css -> use var(--color-primary) (#6db33f)',
            },
            {
              rule: 'contrast-wcag',
              severity: 'warning',
              elementTag: 'span',
              elementLabel: 'Подсказка',
              message: 'Low contrast 2.8:1 < 4.5:1 (#b8bcc2 on #ffffff)',
            },
          ],
          auditedAt: 2,
        },
      },
    }

    const md = formatLintReportMarkdown(report)
    expect(md).toContain('Passed: 1/2 | Issues: 1 errors, 1 warnings')
    expect(md).toContain('## pages/page-1/bad.html (1 errors, 1 warnings)')
    expect(md).toContain('[ERROR][token-color] button "Применить"')
    expect(md).toContain('[WARN][contrast-wcag] span "Подсказка"')
    expect(md).not.toContain('pages/page-1/ok.html')
  })

  it('builds syntactically valid DOM lint script with overlay layer, scrim and contrast tolerance checks', () => {
    const script = buildLintDomScript({
      screenWidth: 390,
      screenHeight: 844,
      device: 'mobile',
      checkTokenColors: true,
      palette: { colors: [], fontFamilies: ['inter'], usesGradients: false },
      rules: DEFAULT_LINT_RULES,
    })

    // Ensure generated script parses cleanly in V8 (catches regex escaping bugs)
    expect(() => new Function(`return (${script})`)).not.toThrow()
    expect(script).toContain('getLayerRoot')
    expect(script).toContain('minRatio - 0.05')
    expect(script).toContain('decorCharRe')
  })
})
