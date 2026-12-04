import fs from 'node:fs/promises'
import path from 'node:path'
import type { Locale, ProjectConfig } from '../../src/shared/types'
import { writeComponentsIndex } from './components-indexer'
import { getUiflowDir, writeLayout, writeProjectConfig } from './layout-store'

const IGNORED_EMPTY_ENTRIES = new Set([
  '.ds_store',
  'thumbs.db',
  'desktop.ini',
  '.git',
  '.gitignore',
])

export async function isDirectoryEffectivelyEmpty(rootPath: string): Promise<boolean> {
  const entries = await fs.readdir(rootPath)
  const meaningful = entries.filter((name) => !IGNORED_EMPTY_ENTRIES.has(name.toLowerCase()))
  return meaningful.length === 0
}

export function generateAgentsMd(locale: Locale): string {
  const replyRule =
    locale === 'ru'
      ? "Reply to the user in Russian (or match the user's chat language). Keep UI copy in the project's language."
      : "Reply to the user in English (or match the user's chat language). Keep UI copy in the project's language."

  return `# UIFlow Workspace — AI Agent Router

${replyRule}
This folder is a local **UIFlow** HTML mockup workspace. Screens in \`pages/<slug>/*.html\` live-reload on the canvas.

## 1. Startup Check (MANDATORY)
1. Inspect \`.uiflow/runtime.json\`. If missing, \`running !== true\`, or \`updatedAt\` is older than 30s -> politely tell the user to open UIFlow for live design-linter and auto-previews, then continue without blocking.
2. Inspect \`DESIGN.md\`:
   - IF \`STATUS: NOT_CONFIGURED\` (or missing/empty) AND user has an existing product/codebase -> MUST read \`.uiflow/guides/1-extract-from-code.md\` before creating any screen.
   - IF \`STATUS: NOT_CONFIGURED\` AND designing a new system from scratch -> MUST read \`.uiflow/guides/2-new-system-interview.md\` before creating any screen.
   - IF \`STATUS: READY\` -> skip onboarding; read \`.uiflow/components-index.md\` and \`.uiflow/guides/3-build-screen.md\`.

## 2. Hard Rules
- NEVER invent colors, fonts, or shadows outside \`assets/tokens.css\`. Always use \`var(--token)\`.
- NEVER duplicate recurring shell chrome (sidebar, topbar, nav) across screens — put shared chrome in \`components/*.html\` and embed via \`<!-- @include ../../components/<name>.html param="value" -->\`.
- NEVER edit \`.uiflow/layout.json\`, \`.uiflow/components-index.md\`, \`.uiflow/lint-report.md\`, or \`.uiflow/runtime.json\` manually.
- MUST include in every screen \`<head>\`: \`<title>\`, \`<meta name="uiflow:size" content="WxH">\`, \`<meta name="uiflow:device" content="desktop|mobile|tablet">\`, \`<link rel="stylesheet" href="../../assets/tokens.css">\`, and \`<link rel="stylesheet" href="../../assets/components.css">\`.
- MUST put semantic \`data-layer="Block Name"\` on key containers/controls and \`data-uiflow-link="./target.html"\` on interactive navigation targets.
- MUST keep Cyrillic/long-label width headroom (no clipped buttons/tabs/headings) and avoid emoji as UI icons.

## 3. Mandatory Self-Check Loop (when UIFlow is running)
After creating or editing any screen:
1. Wait ~1s for background audit.
2. Read \`.uiflow/lint-report.md\` — fix ALL reported \`[ERROR]\` items (and address relevant \`[WARN]\` items) before replying.
3. If your model supports vision, inspect \`.uiflow/previews/<screen-slug>.png\` to verify spacing, alignment, and visual hierarchy.
`
}

export function generateClaudeMd(locale: Locale): string {
  const replyLine =
    locale === 'ru'
      ? 'Reply to the user in Russian (or match chat language).'
      : 'Reply to the user in English (or match chat language).'

  return `# CLAUDE.md

MUST read and follow [AGENTS.md](./AGENTS.md) before any action in this folder. ${replyLine}
- Check \`.uiflow/runtime.json\` and \`DESIGN.md\` first.
- Follow the matching modular guide in \`.uiflow/guides/\` and use \`.uiflow/components-index.md\`.
- After every screen edit, inspect \`.uiflow/lint-report.md\` and \`.uiflow/previews/<screen-slug>.png\`.
- NEVER edit \`.uiflow/layout.json\`.
`
}

export function generateExtractFromCodeGuide(): string {
  return `# Guide 1: Extract Design System from Existing Codebase

Use this guide ONLY when \`DESIGN.md\` has \`STATUS: NOT_CONFIGURED\` and the user has an existing product/codebase.

## Step 1. Gather Source Context
- If the user has not provided the codebase path or style files yet, ask for the project root path (or theme/CSS/Tailwind/Flutter theme files and screenshots).
- Inspect the real theme, tokens, layout shell, typography, icon set, component styles, and key screens directly in the codebase.

## Step 2. Extract Concrete System Specs
Document exact values (NO invented colors or generic defaults):
1. **Palette:** canvas/page bg, card/surface bg, elevated surface, subtle border, strong border, primary text, muted text, brand primary + hover + soft tint, semantic success/warning/danger.
2. **Typography:** exact font families, heading/body/label/mono sizes, weights, line-heights.
3. **Geometry & Elevation:** border radii, spacing scale, shadow definitions, table/form density.
4. **Shell & Navigation:** sidebar width/items, topbar height/actions, mobile bottom bar/app bar, responsive breakpoints.
5. **Iconography & Controls:** icon library/style (stroke width, size), button heights/variants, badges, inputs, modals, empty states.

## Step 3. Populate UIFlow Design-System Files
1. Update \`DESIGN.md\` with the extracted specification and change status to \`STATUS: READY\`.
2. Populate \`assets/tokens.css\` with real CSS custom properties (\`:root { --... }\`).
3. Populate \`assets/components.css\` with reusable classes for buttons, inputs, cards, badges, tables, tabs, and shell layout.
4. Create master components in \`components/*.html\` (e.g., \`components/sidebar.html\`, \`components/topbar.html\`) using \`<!-- @desc ... -->\`, \`{{param|default}}\`, and \`{{#if active=="..."}}\`.
5. Create 1–2 base screen shells in \`templates/\` (e.g., \`templates/web-shell.html\`, \`templates/mobile-shell.html\`) that embed master components via \`<!-- @include ../../components/... -->\`.
6. Optionally create \`.uiflow/rules.json\` to customize lint checks (\`forbidEmojiInUi\`, \`allowPureWhiteBlack\`, \`minMobileTapTargetPx\`).

## Step 4. Confirm & Proceed
- Present a concise summary of the extracted design system (palette, font, shell, master components) to the user.
- Once confirmed (or if the user already asked for specific screens), follow \`.uiflow/guides/3-build-screen.md\`.
`
}

export function generateNewSystemInterviewGuide(): string {
  return `# Guide 2: New Design System Interview (From Scratch)

Use this guide ONLY when \`DESIGN.md\` has \`STATUS: NOT_CONFIGURED\` and the user is designing a new product from scratch.

## Step 1. Compact Interview (1–2 rounds max)
Use interactive multiple-choice questions if your IDE supports them; otherwise ask a short numbered list:
1. **Product & platform:** web admin / SaaS / mobile app / desktop / landing, and first 2–3 core screens?
2. **Visual mood:** minimal operational, soft modern, engineering/technical, high-contrast dark, editorial?
3. **Theme & palette:** light or dark primary theme, neutral tone, preferred brand accent?
4. **Typography & density:** preferred font family (or agent choice), compact data-dense vs spacious layout?
5. **References:** any favorite products/screenshots? If none, propose 2–3 concrete directions (palette + font + density) for quick selection.

## Step 2. Lock the Design System
After answers are received:
1. Fill \`DESIGN.md\` and set \`STATUS: READY\`.
2. Fill \`assets/tokens.css\` with a cohesive token palette (surfaces, borders, text, accent, semantic colors, typography, radii, shadows).
3. Fill \`assets/components.css\` with clean base classes for buttons, inputs, cards, badges, and navigation.
4. Extract recurring shell chrome into \`components/*.html\` and base layouts into \`templates/*.html\`.
5. Summarize the chosen direction briefly and proceed to \`.uiflow/guides/3-build-screen.md\`.
`
}

export function generateBuildScreenGuide(): string {
  return `# Guide 3: Build or Edit Screens (Design-System-First)

Use this guide whenever \`DESIGN.md\` has \`STATUS: READY\`.

## Step 1. Load Minimal Context
1. Read \`.uiflow/components-index.md\` (compact list of available master components, templates, CSS tokens, and reusable classes).
2. Read \`DESIGN.md\` only if you need detailed UX/pattern rules.

## Step 2. Author Clean HTML Screens
1. Place screens in \`pages/<page-slug>/<screen-name>.html\` (\`kebab-case\`).
2. Start from a matching shell in \`templates/\` whenever available.
3. Reuse master components via \`<!-- @include ../../components/<name>.html active="key" title="Title" -->\` — NEVER copy-paste sidebar/topbar chrome into every screen.
4. Set required \`<head>\` tags:
   - \`<title>Screen Title</title>\`
   - \`<meta name="uiflow:size" content="1440x900">\` (or \`390x844\`, \`768x1024\`)
   - \`<meta name="uiflow:device" content="desktop|mobile|tablet">\`
   - \`<link rel="stylesheet" href="../../assets/tokens.css">\`
   - \`<link rel="stylesheet" href="../../assets/components.css">\`
5. Use CSS variables from \`tokens.css\` and classes from \`components.css\`. Add \`data-layer="..."\` on key containers/controls and \`data-uiflow-link="./other.html"\` on navigation links.
6. Keep realistic domain data (no lorem ipsum), clean flexbox/grid flow, and width headroom for Cyrillic labels.

## Step 3. Self-Check & Self-Heal Loop
If \`.uiflow/runtime.json\` shows UIFlow is running:
1. Wait ~1s after saving HTML.
2. Read \`.uiflow/lint-report.md\`. Fix EVERY \`[ERROR]\` (token-color mismatches, overflow-clip, text-overlap, broken-assets) and check \`[WARN]\` items.
3. If vision is available, inspect \`.uiflow/previews/<screen-slug>.png\` to verify layout balance, alignment, and legibility before replying.
`
}

export function generateDesignMdTemplate(locale: Locale): string {
  if (locale === 'en') {
    return `# Design System

STATUS: NOT_CONFIGURED

> This design system has not been configured yet.
> AI agents MUST follow \`AGENTS.md\` and the appropriate guide in \`.uiflow/guides/\`, fill this document, \`assets/tokens.css\`, \`assets/components.css\`, \`components/\`, and \`templates/\`, then set \`STATUS: READY\`.

## Product & Audience
- TBD

## Visual Direction & Density
- TBD

## Colors & Surfaces
- TBD

## Typography
- TBD

## Components & Patterns
- TBD
`
  }

  return `# Дизайн-система проекта

STATUS: NOT_CONFIGURED

> Дизайн-система ещё не настроена.
> AI-агент должен выполнить протокол из \`AGENTS.md\` и соответствующего гайда в \`.uiflow/guides/\`, заполнить этот документ, \`assets/tokens.css\`, \`assets/components.css\`, \`components/\` и \`templates/\`, после чего сменить статус выше на \`STATUS: READY\`.

## Продукт и аудитория
- Не заполнено

## Визуальное направление и плотность
- Не заполнено

## Цвета и поверхности
- Не заполнено

## Типографика
- Не заполнено

## Компоненты и паттерны
- Не заполнено
`
}

export function generateTokensCssTemplate(): string {
  return `/* UIFlow Design Tokens — STATUS: NOT_CONFIGURED
 * AI agents should update these CSS custom properties after completing DESIGN.md onboarding.
 */

:root {
  /* Colors */
  --color-bg: #f8f9fa;
  --color-surface: #ffffff;
  --color-surface-subtle: #f1f3f5;
  --color-border: #e2e6ea;
  --color-text: #18181b;
  --color-text-muted: #64748b;
  --color-primary: #0d99ff;
  --color-primary-contrast: #ffffff;

  /* Typography */
  --font-sans: 'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'JetBrains Mono', 'Cascadia Code', Consolas, monospace;

  /* Radii */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;

  /* Shadows */
  --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.06);
  --shadow-md: 0 6px 20px rgba(15, 23, 42, 0.08);
}
`
}

export function generateComponentsCssTemplate(): string {
  return `/* UIFlow Reusable Component Styles
 * Populate with shared button, input, card, badge, table, and shell classes from your design system.
 */

*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: var(--color-bg);
  color: var(--color-text);
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
}

.uf-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
}

.uf-btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 36px;
  padding: 0 14px;
  border: none;
  border-radius: var(--radius-sm);
  background: var(--color-primary);
  color: var(--color-primary-contrast);
  font-weight: 500;
}
`
}

export async function writeAgentInstructions(rootPath: string, locale: Locale): Promise<void> {
  const guidesDir = path.join(getUiflowDir(rootPath), 'guides')
  await fs.mkdir(guidesDir, { recursive: true })

  await Promise.all([
    fs.writeFile(path.join(rootPath, 'AGENTS.md'), generateAgentsMd(locale), 'utf8'),
    fs.writeFile(path.join(rootPath, 'CLAUDE.md'), generateClaudeMd(locale), 'utf8'),
    fs.writeFile(
      path.join(guidesDir, '1-extract-from-code.md'),
      generateExtractFromCodeGuide(),
      'utf8',
    ),
    fs.writeFile(
      path.join(guidesDir, '2-new-system-interview.md'),
      generateNewSystemInterviewGuide(),
      'utf8',
    ),
    fs.writeFile(
      path.join(guidesDir, '3-build-screen.md'),
      generateBuildScreenGuide(),
      'utf8',
    ),
  ])
}

export async function initializeEmptyProject(rootPath: string, locale: Locale): Promise<void> {
  const defaultPageName = locale === 'en' ? 'Page 1' : 'Страница 1'

  await Promise.all([
    fs.mkdir(path.join(rootPath, 'pages', 'page-1'), { recursive: true }),
    fs.mkdir(path.join(rootPath, 'assets'), { recursive: true }),
    fs.mkdir(path.join(rootPath, 'components'), { recursive: true }),
    fs.mkdir(path.join(rootPath, 'templates'), { recursive: true }),
  ])

  const projectConfig: ProjectConfig = {
    schemaVersion: 1,
    pages: [{ slug: 'page-1', name: defaultPageName }],
  }

  await Promise.all([
    writeAgentInstructions(rootPath, locale),
    fs.writeFile(path.join(rootPath, 'DESIGN.md'), generateDesignMdTemplate(locale), 'utf8'),
    fs.writeFile(
      path.join(rootPath, 'assets', 'tokens.css'),
      generateTokensCssTemplate(),
      'utf8',
    ),
    fs.writeFile(
      path.join(rootPath, 'assets', 'components.css'),
      generateComponentsCssTemplate(),
      'utf8',
    ),
    writeProjectConfig(rootPath, projectConfig),
    writeLayout(rootPath, {}),
  ])

  await writeComponentsIndex(rootPath)
}
