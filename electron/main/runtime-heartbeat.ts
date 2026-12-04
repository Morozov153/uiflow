import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { getUiflowDir } from './layout-store'

export interface RuntimeStatusFile {
  running: boolean
  pid: number
  appVersion: string
  updatedAt: string
  features: {
    linter: boolean
    autoPreviews: boolean
    includes: boolean
  }
}

export class RuntimeHeartbeat {
  private rootPath: string | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private appVersion: string
  private features: RuntimeStatusFile['features']

  constructor(
    appVersion = '1.0.0',
    features: RuntimeStatusFile['features'] = {
      linter: true,
      autoPreviews: true,
      includes: true,
    },
  ) {
    this.appVersion = appVersion
    this.features = { ...features }
  }

  private getRuntimeFilePath(rootPath: string): string {
    return path.join(getUiflowDir(rootPath), 'runtime.json')
  }

  private buildPayload(): RuntimeStatusFile {
    return {
      running: true,
      pid: process.pid,
      appVersion: this.appVersion,
      updatedAt: new Date().toISOString(),
      features: { ...this.features },
    }
  }

  updateFeatures(patch: Partial<RuntimeStatusFile['features']>): void {
    this.features = { ...this.features, ...patch }
    if (this.rootPath) {
      void this.writeNow(this.rootPath)
    }
  }

  private async writeNow(rootPath: string): Promise<void> {
    const dir = getUiflowDir(rootPath)
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(
      this.getRuntimeFilePath(rootPath),
      JSON.stringify(this.buildPayload(), null, 2) + '\n',
      'utf8',
    )
  }

  async start(rootPath: string, intervalMs = 10000): Promise<void> {
    await this.stop()
    this.rootPath = path.resolve(rootPath)
    await this.writeNow(this.rootPath)
    this.timer = setInterval(() => {
      if (this.rootPath) {
        void this.writeNow(this.rootPath).catch(() => {})
      }
    }, intervalMs)
    this.timer.unref?.()
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    const target = this.rootPath
    this.rootPath = null
    if (!target) return
    try {
      await fs.unlink(this.getRuntimeFilePath(target))
    } catch {
      // ignore if already removed
    }
  }

  stopSync(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    const target = this.rootPath
    this.rootPath = null
    if (!target) return
    try {
      fsSync.unlinkSync(this.getRuntimeFilePath(target))
    } catch {
      // ignore if already removed
    }
  }
}
