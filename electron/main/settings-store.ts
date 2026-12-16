import fs from 'node:fs/promises'
import path from 'node:path'
import type {
  AppSettings,
  ExportScale,
  HistoryLimit,
  Locale,
  RecentProject,
  SelectionStyle,
  ThemeMode,
} from '../../src/shared/types'

const SETTINGS_FILE_NAME = 'uiflow-settings.json'
const MAX_RECENT_PROJECTS = 12

export const DEFAULT_SETTINGS: AppSettings = {
  locale: 'ru',
  theme: 'dark',
  selectionStyle: 'windows',
  defaultExportScale: 2,
  enableDesignLinter: true,
  enableAutoPreviews: true,
  historyLimitPerScreen: 20,
}

interface PersistedData {
  settings: AppSettings
  recentProjects: RecentProject[]
}

function normalizePathKey(folderPath: string): string {
  const resolved = path.resolve(folderPath)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function sanitizeSettings(raw: Partial<AppSettings> | undefined): AppSettings {
  const locale: Locale = raw?.locale === 'en' ? 'en' : 'ru'
  const theme: ThemeMode = raw?.theme === 'light' ? 'light' : 'dark'
  const selectionStyle: SelectionStyle = raw?.selectionStyle === 'figma' ? 'figma' : 'windows'
  const scaleRaw = raw?.defaultExportScale
  const defaultExportScale: ExportScale =
    scaleRaw === 1 || scaleRaw === 2 || scaleRaw === 3 ? scaleRaw : 2
  const enableDesignLinter =
    typeof raw?.enableDesignLinter === 'boolean' ? raw.enableDesignLinter : true
  const enableAutoPreviews =
    typeof raw?.enableAutoPreviews === 'boolean' ? raw.enableAutoPreviews : true
  const histRaw = raw?.historyLimitPerScreen
  const historyLimitPerScreen: HistoryLimit =
    histRaw === 10 || histRaw === 20 || histRaw === 50 ? histRaw : 20
  return {
    locale,
    theme,
    selectionStyle,
    defaultExportScale,
    enableDesignLinter,
    enableAutoPreviews,
    historyLimitPerScreen,
  }
}

function groupRecentProjects(list: RecentProject[]): RecentProject[] {
  const pinned: RecentProject[] = []
  const unpinned: RecentProject[] = []
  for (const item of list) {
    if (item.pinned) {
      pinned.push(item)
    } else {
      unpinned.push(item)
    }
  }
  return [...pinned, ...unpinned]
}

function insertByRecency(list: RecentProject[], item: RecentProject): RecentProject[] {
  const itemTime = Date.parse(item.lastOpenedAt) || 0
  const insertIdx = list.findIndex((existing) => (Date.parse(existing.lastOpenedAt) || 0) <= itemTime)
  if (insertIdx === -1) {
    return [...list, item]
  }
  return [...list.slice(0, insertIdx), item, ...list.slice(insertIdx)]
}

function sanitizeRecentProjects(raw: unknown): RecentProject[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const result: RecentProject[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const candidate = item as Partial<RecentProject>
    if (typeof candidate.path !== 'string' || !candidate.path.trim()) continue
    const key = normalizePathKey(candidate.path)
    if (seen.has(key)) continue
    seen.add(key)
    result.push({
      path: path.resolve(candidate.path),
      name:
        typeof candidate.name === 'string' && candidate.name.trim()
          ? candidate.name.trim()
          : path.basename(candidate.path),
      lastOpenedAt:
        typeof candidate.lastOpenedAt === 'string'
          ? candidate.lastOpenedAt
          : new Date().toISOString(),
      pinned: candidate.pinned === true ? true : undefined,
      pageCount: typeof candidate.pageCount === 'number' ? candidate.pageCount : undefined,
      screenCount: typeof candidate.screenCount === 'number' ? candidate.screenCount : undefined,
    })
    if (result.length >= MAX_RECENT_PROJECTS) break
  }
  return groupRecentProjects(result)
}

export class SettingsStore {
  private readonly filePath: string
  private cache: PersistedData | null = null
  private writeSeq = 0
  private opQueue: Promise<unknown> = Promise.resolve()

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, SETTINGS_FILE_NAME)
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.opQueue.then(fn, fn)
    this.opQueue = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }

  private async load(): Promise<PersistedData> {
    if (this.cache) return this.cache
    try {
      const content = await fs.readFile(this.filePath, 'utf8')
      const parsed = JSON.parse(content) as Partial<PersistedData>
      this.cache = {
        settings: sanitizeSettings(parsed.settings),
        recentProjects: sanitizeRecentProjects(parsed.recentProjects),
      }
    } catch {
      this.cache = {
        settings: { ...DEFAULT_SETTINGS },
        recentProjects: [],
      }
    }
    return this.cache
  }

  private async save(data: PersistedData): Promise<void> {
    this.cache = data
    await fs.mkdir(path.dirname(this.filePath), { recursive: true })
    const serialized = JSON.stringify(data, null, 2)
    this.writeSeq += 1
    const tmpPath = `${this.filePath}.${process.pid}.${this.writeSeq}.tmp`
    await fs.writeFile(tmpPath, serialized, 'utf8')
    try {
      await fs.rename(tmpPath, this.filePath)
    } catch {
      await fs.writeFile(this.filePath, serialized, 'utf8')
      await fs.unlink(tmpPath).catch(() => {})
    }
  }

  async getSettings(): Promise<AppSettings> {
    return this.enqueue(async () => {
      const data = await this.load()
      return { ...data.settings }
    })
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    return this.enqueue(async () => {
      const data = await this.load()
      const nextSettings = sanitizeSettings({ ...data.settings, ...patch })
      await this.save({ ...data, settings: nextSettings })
      return { ...nextSettings }
    })
  }

  async getRecentProjects(): Promise<RecentProject[]> {
    return this.enqueue(async () => {
      const data = await this.load()
      return data.recentProjects.map((entry) => ({ ...entry }))
    })
  }

  async recordRecentProject(entry: Omit<RecentProject, 'lastOpenedAt'>): Promise<RecentProject[]> {
    return this.enqueue(async () => {
      const data = await this.load()
      const resolvedPath = path.resolve(entry.path)
      const targetKey = normalizePathKey(resolvedPath)
      const existing = data.recentProjects.find(
        (item) => normalizePathKey(item.path) === targetKey,
      )
      const filtered = data.recentProjects.filter(
        (item) => normalizePathKey(item.path) !== targetKey,
      )
      const isPinned =
        typeof entry.pinned === 'boolean' ? entry.pinned : Boolean(existing?.pinned)
      const nextItem: RecentProject = {
        path: resolvedPath,
        name: entry.name || path.basename(resolvedPath),
        lastOpenedAt: new Date().toISOString(),
        pinned: isPinned ? true : undefined,
        pageCount: entry.pageCount ?? existing?.pageCount,
        screenCount: entry.screenCount ?? existing?.screenCount,
      }
      const pinned = filtered.filter((item) => Boolean(item.pinned))
      const unpinned = filtered.filter((item) => !item.pinned)
      const nextList = (
        isPinned ? [nextItem, ...pinned, ...unpinned] : [...pinned, nextItem, ...unpinned]
      ).slice(0, MAX_RECENT_PROJECTS)
      await this.save({ ...data, recentProjects: nextList })
      return nextList.map((item) => ({ ...item }))
    })
  }

  async togglePinRecentProject(projectPath: string): Promise<RecentProject[]> {
    return this.enqueue(async () => {
      const data = await this.load()
      const targetKey = normalizePathKey(projectPath)
      const target = data.recentProjects.find((item) => normalizePathKey(item.path) === targetKey)
      if (!target) {
        return data.recentProjects.map((item) => ({ ...item }))
      }
      const remaining = data.recentProjects.filter(
        (item) => normalizePathKey(item.path) !== targetKey,
      )
      const pinned = remaining.filter((item) => Boolean(item.pinned))
      const unpinned = remaining.filter((item) => !item.pinned)
      const toggled: RecentProject = {
        ...target,
        pinned: target.pinned ? undefined : true,
      }
      const nextList = toggled.pinned
        ? [toggled, ...pinned, ...unpinned]
        : [...pinned, ...insertByRecency(unpinned, toggled)]
      await this.save({ ...data, recentProjects: nextList })
      return nextList.map((item) => ({ ...item }))
    })
  }

  async reorderRecentProjects(orderedPaths: string[]): Promise<RecentProject[]> {
    return this.enqueue(async () => {
      const data = await this.load()
      if (orderedPaths.length === 0 || data.recentProjects.length <= 1) {
        return data.recentProjects.map((item) => ({ ...item }))
      }
      const orderIndex = new Map<string, number>()
      orderedPaths.forEach((p, idx) => {
        const key = normalizePathKey(p)
        if (!orderIndex.has(key)) {
          orderIndex.set(key, idx)
        }
      })

      const reorderGroup = (group: RecentProject[]): RecentProject[] =>
        group
          .map((item, originalIdx) => ({
            item,
            originalIdx,
            desiredIdx: orderIndex.get(normalizePathKey(item.path)) ?? Number.MAX_SAFE_INTEGER,
          }))
          .sort((a, b) => {
            if (a.desiredIdx !== b.desiredIdx) return a.desiredIdx - b.desiredIdx
            return a.originalIdx - b.originalIdx
          })
          .map((entry) => entry.item)

      const pinned = data.recentProjects.filter((item) => Boolean(item.pinned))
      const unpinned = data.recentProjects.filter((item) => !item.pinned)
      const nextList = [...reorderGroup(pinned), ...reorderGroup(unpinned)]
      await this.save({ ...data, recentProjects: nextList })
      return nextList.map((item) => ({ ...item }))
    })
  }

  async updateRecentProjectEntry(
    oldProjectPath: string,
    nextProjectPath: string,
    nextName: string,
  ): Promise<RecentProject[]> {
    return this.enqueue(async () => {
      const data = await this.load()
      const oldKey = normalizePathKey(oldProjectPath)
      const resolvedNext = path.resolve(nextProjectPath)
      const nextKey = normalizePathKey(resolvedNext)
      const existingIdx = data.recentProjects.findIndex(
        (item) => normalizePathKey(item.path) === oldKey,
      )
      const existing = existingIdx >= 0 ? data.recentProjects[existingIdx] : undefined
      const updatedItem: RecentProject = {
        path: resolvedNext,
        name: nextName.trim() || path.basename(resolvedNext),
        lastOpenedAt: existing?.lastOpenedAt ?? new Date().toISOString(),
        pinned: existing?.pinned ? true : undefined,
        pageCount: existing?.pageCount,
        screenCount: existing?.screenCount,
      }
      let nextList: RecentProject[]
      if (existingIdx >= 0) {
        nextList = []
        for (let i = 0; i < data.recentProjects.length; i += 1) {
          if (i === existingIdx) {
            nextList.push(updatedItem)
            continue
          }
          const item = data.recentProjects[i]
          if (normalizePathKey(item.path) === nextKey) continue
          nextList.push(item)
        }
        nextList = groupRecentProjects(nextList).slice(0, MAX_RECENT_PROJECTS)
      } else {
        const filtered = data.recentProjects.filter(
          (item) => normalizePathKey(item.path) !== nextKey,
        )
        const pinned = filtered.filter((item) => Boolean(item.pinned))
        const unpinned = filtered.filter((item) => !item.pinned)
        nextList = [...pinned, updatedItem, ...unpinned].slice(0, MAX_RECENT_PROJECTS)
      }
      await this.save({ ...data, recentProjects: nextList })
      return nextList.map((item) => ({ ...item }))
    })
  }

  async removeRecentProject(projectPath: string): Promise<RecentProject[]> {
    return this.enqueue(async () => {
      const data = await this.load()
      const targetKey = normalizePathKey(projectPath)
      const nextList = data.recentProjects.filter(
        (item) => normalizePathKey(item.path) !== targetKey,
      )
      await this.save({ ...data, recentProjects: nextList })
      return nextList.map((item) => ({ ...item }))
    })
  }
}
