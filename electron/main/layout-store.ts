import fs from 'node:fs/promises'
import path from 'node:path'
import type { LayoutMap, ProjectConfig } from '../../src/shared/types'

export const UIFLOW_DIR_NAME = '.uiflow'
export const PROJECT_CONFIG_FILE = 'project.json'
export const LAYOUT_FILE = 'layout.json'

export interface LegacyManifestScreen {
  id: string
  title?: string
  width?: number
  height?: number
  x?: number
  y?: number
  file: string
}

export interface LegacyManifest {
  project?: string
  screens: LegacyManifestScreen[]
}

export function getUiflowDir(rootPath: string): string {
  return path.join(rootPath, UIFLOW_DIR_NAME)
}

export function getProjectConfigPath(rootPath: string): string {
  return path.join(getUiflowDir(rootPath), PROJECT_CONFIG_FILE)
}

export function getLayoutFilePath(rootPath: string): string {
  return path.join(getUiflowDir(rootPath), LAYOUT_FILE)
}

export async function readProjectConfig(rootPath: string): Promise<ProjectConfig | null> {
  try {
    const raw = await fs.readFile(getProjectConfigPath(rootPath), 'utf8')
    const parsed = JSON.parse(raw) as Partial<ProjectConfig>
    if (!Array.isArray(parsed.pages)) return null
    const pages = parsed.pages
      .filter(
        (entry): entry is { slug: string; name: string } =>
          Boolean(entry) &&
          typeof entry.slug === 'string' &&
          entry.slug.trim().length > 0 &&
          typeof entry.name === 'string' &&
          entry.name.trim().length > 0,
      )
      .map((entry) => ({ slug: entry.slug.trim(), name: entry.name.trim() }))
    const sanitizeFolders = (arr: unknown): string[] | undefined => {
      if (!Array.isArray(arr)) return undefined
      const cleaned = arr
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
      return [...new Set(cleaned)]
    }
    return {
      schemaVersion: 1,
      pages,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : undefined,
      designSourceMode:
        parsed.designSourceMode === 'existing' || parsed.designSourceMode === 'scratch'
          ? parsed.designSourceMode
          : undefined,
      sourceFolders: sanitizeFolders(parsed.sourceFolders),
      referenceFolders: sanitizeFolders(parsed.referenceFolders),
      aiReplyLanguage:
        typeof parsed.aiReplyLanguage === 'string' && parsed.aiReplyLanguage.trim()
          ? parsed.aiReplyLanguage.trim()
          : undefined,
    }
  } catch {
    return null
  }
}

export async function writeProjectConfig(rootPath: string, config: ProjectConfig): Promise<void> {
  const dir = getUiflowDir(rootPath)
  await fs.mkdir(dir, { recursive: true })
  const target = getProjectConfigPath(rootPath)
  await fs.writeFile(target, JSON.stringify(config, null, 2) + '\n', 'utf8')
}

export async function readLayout(rootPath: string): Promise<LayoutMap> {
  try {
    const raw = await fs.readFile(getLayoutFilePath(rootPath), 'utf8')
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const result: LayoutMap = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (!value || typeof value !== 'object') continue
      const candidate = value as { x?: unknown; y?: unknown }
      if (
        typeof candidate.x === 'number' &&
        Number.isFinite(candidate.x) &&
        typeof candidate.y === 'number' &&
        Number.isFinite(candidate.y)
      ) {
        result[key] = { x: Math.round(candidate.x), y: Math.round(candidate.y) }
      }
    }
    return result
  } catch {
    return {}
  }
}

export async function writeLayout(rootPath: string, layout: LayoutMap): Promise<void> {
  const dir = getUiflowDir(rootPath)
  await fs.mkdir(dir, { recursive: true })
  const target = getLayoutFilePath(rootPath)
  await fs.writeFile(target, JSON.stringify(layout, null, 2) + '\n', 'utf8')
}

export async function readLegacyManifest(rootPath: string): Promise<LegacyManifest | null> {
  try {
    const raw = await fs.readFile(path.join(rootPath, 'manifest.json'), 'utf8')
    const parsed = JSON.parse(raw) as Partial<LegacyManifest>
    if (!Array.isArray(parsed.screens)) return null
    const screens: LegacyManifestScreen[] = []
    for (const item of parsed.screens) {
      if (!item || typeof item !== 'object') continue
      const s = item as Partial<LegacyManifestScreen>
      if (typeof s.file !== 'string' || !s.file.trim()) continue
      screens.push({
        id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : s.file,
        title: typeof s.title === 'string' ? s.title : undefined,
        width: typeof s.width === 'number' ? s.width : undefined,
        height: typeof s.height === 'number' ? s.height : undefined,
        x: typeof s.x === 'number' ? s.x : undefined,
        y: typeof s.y === 'number' ? s.y : undefined,
        file: s.file.replace(/\\/g, '/'),
      })
    }
    return {
      project: typeof parsed.project === 'string' ? parsed.project : undefined,
      screens,
    }
  } catch {
    return null
  }
}
