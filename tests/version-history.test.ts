import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { getScreenHistoryDir, VersionHistoryService } from '../electron/main/version-history'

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

describe('version-history', () => {
  it('records versions with SHA-256 deduplication, rotates beyond limit and restores without losing branches', async () => {
    const dir = await createTempDir('uiflow-hist-')
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })
    const rel = 'pages/page-1/home.html'
    const full = path.join(dir, rel)
    await fs.writeFile(full, '<body>v1</body>', 'utf8')

    const marked: string[] = []
    const svc = new VersionHistoryService((p) => marked.push(p))

    const v1 = await svc.recordVersion(dir, rel, '<body>v1</body>', 'initial', { limit: 3 })
    expect(v1?.version).toBe(1)

    // Identical content must be deduplicated
    const dup = await svc.recordVersion(dir, rel, '<body>v1</body>', 'ai', { limit: 3 })
    expect(dup?.version).toBe(1)

    const v2 = await svc.recordVersion(dir, rel, '<body>v2</body>', 'ai', { limit: 3 })
    expect(v2?.version).toBe(2)

    const v3 = await svc.recordVersion(dir, rel, '<body>v3</body>', 'ai', { limit: 3 })
    expect(v3?.version).toBe(3)

    // Restore v2 -> writes v2 to disk and adds v4 (rotating v1 away because limit=3)
    const afterRestore = await svc.restoreVersion(dir, rel, rel, 2, { limit: 3 })
    expect(marked).toHaveLength(1)
    expect(await fs.readFile(full, 'utf8')).toBe('<body>v2</body>')
    expect(afterRestore.map((e) => e.version)).toEqual([2, 3, 4])
    expect(afterRestore[afterRestore.length - 1].source).toBe('restore')

    // v1.html should have been cleaned up by rotation
    const histDir = getScreenHistoryDir(dir, rel)
    await expect(fs.access(path.join(histDir, 'v1.html'))).rejects.toThrow()

    // Can move forward again by restoring v3
    const forward = await svc.restoreVersion(dir, rel, rel, 3, { limit: 3 })
    expect(await fs.readFile(full, 'utf8')).toBe('<body>v3</body>')
    expect(forward[forward.length - 1].version).toBe(5)
  })

  it('coalesces rapid consecutive editor snapshots into a single version', async () => {
    const dir = await createTempDir('uiflow-hist-ed-')
    const rel = 'pages/page-1/card.html'
    const svc = new VersionHistoryService()

    await svc.recordVersion(dir, rel, '<body>init</body>', 'initial')
    const e1 = await svc.recordVersion(dir, rel, '<body>step-1</body>', 'editor', {
      editorCoalesceMs: 10000,
    })
    const e2 = await svc.recordVersion(dir, rel, '<body>step-2</body>', 'editor', {
      editorCoalesceMs: 10000,
    })

    expect(e1?.version).toBe(2)
    expect(e2?.version).toBe(2)

    const list = await svc.listVersions(dir, rel)
    expect(list).toHaveLength(2)
  })
})
