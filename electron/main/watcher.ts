import chokidar, { type FSWatcher } from 'chokidar'
import path from 'node:path'

export type RawWatchChange =
  | { kind: 'screen-modified'; relativePath: string }
  | { kind: 'structure-changed'; reason: 'screens' | 'pages' | 'assets' | 'components' | 'docs' }

function normalizeKey(fullPath: string): string {
  const resolved = path.resolve(fullPath)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

export class ProjectWatcher {
  private watcher: FSWatcher | null = null
  private rootPath: string | null = null
  private readonly internalWrites = new Map<string, number>()
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private pendingScreenMods = new Set<string>()
  private pendingStructureReason: 'screens' | 'pages' | 'assets' | 'components' | 'docs' | null = null
  private onBatchCallback: ((changes: RawWatchChange[]) => void) | null = null

  markInternalWrite(fullPath: string, ttlMs = 1500): void {
    this.internalWrites.set(normalizeKey(fullPath), Date.now() + ttlMs)
  }

  private isInternalWrite(fullPath: string): boolean {
    const now = Date.now()
    const key = normalizeKey(fullPath)
    for (const [entryKey, expiresAt] of this.internalWrites.entries()) {
      if (expiresAt < now) {
        this.internalWrites.delete(entryKey)
        continue
      }
      if (key === entryKey || key.startsWith(entryKey + path.sep)) {
        return true
      }
    }
    return false
  }

  async watch(rootPath: string, onBatch: (changes: RawWatchChange[]) => void): Promise<void> {
    await this.stop()
    this.rootPath = path.resolve(rootPath)
    this.onBatchCallback = onBatch

    this.watcher = chokidar.watch(this.rootPath, {
      ignoreInitial: true,
      persistent: true,
      depth: 4,
      awaitWriteFinish: {
        stabilityThreshold: 100,
        pollInterval: 35,
      },
      ignored: (targetPath: string) => {
        const normalized = targetPath.replace(/\\/g, '/').toLowerCase()
        return (
          normalized.includes('/node_modules/') ||
          normalized.endsWith('/node_modules') ||
          normalized.includes('/.git/') ||
          normalized.endsWith('/.git') ||
          normalized.includes('/.uiflow/') ||
          normalized.endsWith('/.uiflow')
        )
      },
    })

    const handleEvent = (eventName: string, filePath: string) => {
      if (!this.rootPath) return
      if (this.isInternalWrite(filePath)) return

      const relative = path.relative(this.rootPath, filePath).replace(/\\/g, '/')
      if (!relative || relative.startsWith('..')) return
      const lower = relative.toLowerCase()

      if (eventName === 'addDir' || eventName === 'unlinkDir') {
        if (lower.startsWith('pages/') || lower === 'pages' || lower === 'screens') {
          this.enqueueStructure('pages')
        }
        return
      }

      if (lower.startsWith('components/') || lower === 'components' || lower.startsWith('templates/') || lower === 'templates') {
        this.enqueueStructure('components')
        return
      }

      if (lower.startsWith('assets/') || /\.(css|js|mjs|svg)$/i.test(lower)) {
        this.enqueueStructure('assets')
        return
      }

      if (
        lower === 'agents.md' ||
        lower === 'claude.md' ||
        lower === 'design.md' ||
        lower === 'manifest.json'
      ) {
        this.enqueueStructure('docs')
        return
      }

      if (/\.html?$/i.test(lower)) {
        if (eventName === 'change') {
          this.pendingScreenMods.add(relative)
          this.scheduleFlush()
        } else {
          this.enqueueStructure('screens')
        }
      }
    }

    this.watcher
      .on('add', (p) => handleEvent('add', p))
      .on('change', (p) => handleEvent('change', p))
      .on('unlink', (p) => handleEvent('unlink', p))
      .on('addDir', (p) => handleEvent('addDir', p))
      .on('unlinkDir', (p) => handleEvent('unlinkDir', p))
  }

  private enqueueStructure(reason: 'screens' | 'pages' | 'assets' | 'components' | 'docs'): void {
    const priority: Record<'screens' | 'pages' | 'assets' | 'components' | 'docs', number> = {
      pages: 5,
      screens: 4,
      components: 3,
      assets: 2,
      docs: 1,
    }
    if (
      !this.pendingStructureReason ||
      priority[reason] > priority[this.pendingStructureReason]
    ) {
      this.pendingStructureReason = reason
    }
    this.scheduleFlush()
  }

  private scheduleFlush(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      const batch: RawWatchChange[] = []
      if (this.pendingStructureReason) {
        batch.push({ kind: 'structure-changed', reason: this.pendingStructureReason })
        this.pendingStructureReason = null
        this.pendingScreenMods.clear()
      } else {
        for (const relativePath of this.pendingScreenMods) {
          batch.push({ kind: 'screen-modified', relativePath })
        }
        this.pendingScreenMods.clear()
      }
      if (batch.length > 0) {
        this.onBatchCallback?.(batch)
      }
    }, 110)
  }

  async stop(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    this.pendingScreenMods.clear()
    this.pendingStructureReason = null
    this.internalWrites.clear()
    this.rootPath = null
    if (this.watcher) {
      const current = this.watcher
      this.watcher = null
      await current.close()
    }
  }
}
