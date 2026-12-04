import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { ScreenInfo, ScreenVersionEntry, VersionSource } from '../../src/shared/types'
import { getUiflowDir } from './layout-store'

interface StoredVersionIndex {
  lastVersion: number
  versions: ScreenVersionEntry[]
}

export function getSafeHistorySlug(screenId: string): string {
  const cleaned = screenId
    .replace(/\.html?$/i, '')
    .replace(/[\\/]+/g, '__')
    .replace(/[^a-zA-Z0-9а-яА-ЯёЁ._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return cleaned || 'screen'
}

export function getScreenHistoryDir(rootPath: string, screenId: string): string {
  return path.join(getUiflowDir(rootPath), 'history', getSafeHistorySlug(screenId))
}

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex')
}

export class VersionHistoryService {
  private readonly markInternalWrite?: (fullPath: string) => void
  private readonly screenQueues = new Map<string, Promise<unknown>>()

  constructor(markInternalWrite?: (fullPath: string) => void) {
    this.markInternalWrite = markInternalWrite
  }

  private enqueueScreen<T>(screenId: string, task: () => Promise<T>): Promise<T> {
    const prev = this.screenQueues.get(screenId) ?? Promise.resolve()
    const next = prev.then(task, task)
    const cleanup = next.then(
      () => undefined,
      () => undefined,
    )
    this.screenQueues.set(screenId, cleanup)
    void cleanup.finally(() => {
      if (this.screenQueues.get(screenId) === cleanup) {
        this.screenQueues.delete(screenId)
      }
    })
    return next
  }

  private async readIndex(historyDir: string): Promise<StoredVersionIndex> {
    try {
      const raw = await fs.readFile(path.join(historyDir, 'index.json'), 'utf8')
      const parsed = JSON.parse(raw) as Partial<StoredVersionIndex>
      const versions = Array.isArray(parsed.versions) ? parsed.versions : []
      const lastVersion =
        typeof parsed.lastVersion === 'number'
          ? parsed.lastVersion
          : versions.reduce((max, v) => Math.max(max, v.version), 0)
      return { lastVersion, versions }
    } catch {
      return { lastVersion: 0, versions: [] }
    }
  }

  private async writeIndex(historyDir: string, index: StoredVersionIndex): Promise<void> {
    await fs.mkdir(historyDir, { recursive: true })
    await fs.writeFile(
      path.join(historyDir, 'index.json'),
      JSON.stringify(index, null, 2) + '\n',
      'utf8',
    )
  }

  async listVersions(
    rootPath: string,
    screenId: string,
    urlBuilder?: {
      baseUrl: string
      screenRelativePath: string
    },
  ): Promise<ScreenVersionEntry[]> {
    const historyDir = getScreenHistoryDir(rootPath, screenId)
    const index = await this.readIndex(historyDir)
    const slug = getSafeHistorySlug(screenId)

    return index.versions.map((entry) => {
      const enriched: ScreenVersionEntry = { ...entry }
      if (urlBuilder?.baseUrl) {
        if (entry.thumbName) {
          enriched.thumbUrl = `${urlBuilder.baseUrl}/.uiflow/history/${encodeURIComponent(slug)}/${encodeURIComponent(entry.thumbName)}?v=${encodeURIComponent(entry.hash.slice(0, 8))}`
        }
        enriched.htmlUrl = `${urlBuilder.baseUrl}/.uiflow/history/${encodeURIComponent(slug)}/${encodeURIComponent(entry.fileName)}?raw=1&historyBase=${encodeURIComponent(urlBuilder.screenRelativePath)}&v=${encodeURIComponent(entry.hash.slice(0, 8))}`
      }
      return enriched
    })
  }

  async recordVersion(
    rootPath: string,
    screenId: string,
    htmlContent: string,
    source: VersionSource,
    options: { limit?: number; editorCoalesceMs?: number } = {},
  ): Promise<ScreenVersionEntry | null> {
    return this.enqueueScreen(screenId, () =>
      this.recordVersionUnlocked(rootPath, screenId, htmlContent, source, options),
    )
  }

  private async recordVersionUnlocked(
    rootPath: string,
    screenId: string,
    htmlContent: string,
    source: VersionSource,
    options: { limit?: number; editorCoalesceMs?: number } = {},
  ): Promise<ScreenVersionEntry | null> {
    const limit = options.limit ?? 20
    const editorCoalesceMs = options.editorCoalesceMs ?? 4000
    const historyDir = getScreenHistoryDir(rootPath, screenId)
    const index = await this.readIndex(historyDir)
    const hash = sha256(htmlContent)
    const latest = index.versions[index.versions.length - 1]

    if (latest && latest.hash === hash) {
      return latest
    }

    await fs.mkdir(historyDir, { recursive: true })

    // Coalesce rapid consecutive editor tweaks into the latest editor snapshot
    if (
      source === 'editor' &&
      latest &&
      latest.source === 'editor' &&
      Date.now() - Date.parse(latest.createdAt) < editorCoalesceMs
    ) {
      await fs.writeFile(path.join(historyDir, latest.fileName), htmlContent, 'utf8')
      latest.hash = hash
      latest.createdAt = new Date().toISOString()
      await this.writeIndex(historyDir, index)
      return latest
    }

    const nextVersion = index.lastVersion + 1
    const fileName = `v${nextVersion}.html`
    await fs.writeFile(path.join(historyDir, fileName), htmlContent, 'utf8')

    const entry: ScreenVersionEntry = {
      version: nextVersion,
      fileName,
      hash,
      createdAt: new Date().toISOString(),
      source,
    }

    index.lastVersion = nextVersion
    index.versions.push(entry)

    // Rotate oldest snapshots beyond configured limit
    while (index.versions.length > limit) {
      const removed = index.versions.shift()
      if (!removed) break
      await fs.unlink(path.join(historyDir, removed.fileName)).catch(() => {})
      if (removed.thumbName) {
        await fs.unlink(path.join(historyDir, removed.thumbName)).catch(() => {})
      }
    }

    await this.writeIndex(historyDir, index)
    return entry
  }

  async ensureInitialVersions(
    rootPath: string,
    screens: ScreenInfo[],
    limit = 20,
  ): Promise<void> {
    for (const screen of screens) {
      const historyDir = getScreenHistoryDir(rootPath, screen.id)
      const index = await this.readIndex(historyDir)
      if (index.versions.length > 0) continue
      try {
        const html = await fs.readFile(path.resolve(rootPath, screen.relativePath), 'utf8')
        await this.recordVersion(rootPath, screen.id, html, 'initial', { limit })
      } catch {
        // skip unreadable screen
      }
    }
  }

  async attachThumbnailToLatest(
    rootPath: string,
    screenId: string,
    previewPngPath: string,
    lintErrors?: number,
  ): Promise<void> {
    return this.enqueueScreen(screenId, async () => {
      const historyDir = getScreenHistoryDir(rootPath, screenId)
      const index = await this.readIndex(historyDir)
      const latest = index.versions[index.versions.length - 1]
      if (!latest) return

      const thumbName = `v${latest.version}.png`
      try {
        await fs.copyFile(previewPngPath, path.join(historyDir, thumbName))
        latest.thumbName = thumbName
        if (typeof lintErrors === 'number') {
          latest.lintErrors = lintErrors
        }
        await this.writeIndex(historyDir, index)
      } catch {
        // ignore if preview copy fails
      }
    })
  }

  async restoreVersion(
    rootPath: string,
    screenRelativePath: string,
    screenId: string,
    targetVersion: number,
    options: { limit?: number; baseUrl?: string } = {},
  ): Promise<ScreenVersionEntry[]> {
    return this.enqueueScreen(screenId, async () => {
      const historyDir = getScreenHistoryDir(rootPath, screenId)
      const index = await this.readIndex(historyDir)
      const target = index.versions.find((v) => v.version === targetVersion)
      if (!target) {
        throw new Error(`Version v${targetVersion} not found for ${screenId}`)
      }

      const html = await fs.readFile(path.join(historyDir, target.fileName), 'utf8')
      const fullScreenPath = path.resolve(rootPath, screenRelativePath)
      this.markInternalWrite?.(fullScreenPath)
      await fs.writeFile(fullScreenPath, html, 'utf8')

      await this.recordVersionUnlocked(rootPath, screenId, html, 'restore', {
        limit: options.limit ?? 20,
      })

      return this.listVersions(
        rootPath,
        screenId,
        options.baseUrl
          ? { baseUrl: options.baseUrl, screenRelativePath }
          : undefined,
      )
    })
  }
}
