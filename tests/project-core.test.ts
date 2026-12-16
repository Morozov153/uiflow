import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { generateAgentsMd } from '../electron/main/project-initializer'
import { ProjectManager, slugifyPageName } from '../electron/main/project-manager'
import { RuntimeHeartbeat } from '../electron/main/runtime-heartbeat'
import { SettingsStore } from '../electron/main/settings-store'
import { WorkspaceServer } from '../electron/main/workspace-server'
import { buildKickoffPrompt } from '../src/shared/kickoff-prompts'

const tempDirs: string[] = []

async function createTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function createTestProjectManager(): ProjectManager {
  return new ProjectManager({
    buildScreenUrl: (rel, id) => `http://127.0.0.1:9999/tok/${rel}?uiflowScreenId=${id}`,
    getServerBaseUrl: () => 'http://127.0.0.1:9999/tok',
    trashItem: async (fullPath) => {
      await fs.rm(fullPath, { recursive: true, force: true })
    },
  })
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    await fs.rm(dir, { recursive: true, force: true })
  }
})

describe('project initialization and AGENTS.md generator', () => {
  it('auto-initializes an empty folder with structure, AGENTS.md, CLAUDE.md, and DESIGN.md', async () => {
    const dir = await createTempDir('uiflow-empty-')
    const manager = createTestProjectManager()

    const state = await manager.openProject(dir, 'ru')

    expect(state.wasInitialized).toBe(true)
    expect(state.mode).toBe('pages')
    expect(state.hasAgentsMd).toBe(true)
    expect(state.hasDesignMd).toBe(true)
    expect(state.designStatus).toBe('not-configured')
    expect(state.pages).toHaveLength(1)
    expect(state.pages[0]).toMatchObject({
      slug: 'page-1',
      name: 'Страница 1',
      screenCount: 0,
    })

    const [agentsMd, claudeMd, designMd, tokensCss, componentsCss, guide1, guide2, guide3, indexMd] =
      await Promise.all([
        fs.readFile(path.join(dir, 'AGENTS.md'), 'utf8'),
        fs.readFile(path.join(dir, 'CLAUDE.md'), 'utf8'),
        fs.readFile(path.join(dir, 'DESIGN.md'), 'utf8'),
        fs.readFile(path.join(dir, 'assets', 'tokens.css'), 'utf8'),
        fs.readFile(path.join(dir, 'assets', 'components.css'), 'utf8'),
        fs.readFile(path.join(dir, '.uiflow', 'guides', '1-extract-from-code.md'), 'utf8'),
        fs.readFile(path.join(dir, '.uiflow', 'guides', '2-new-system-interview.md'), 'utf8'),
        fs.readFile(path.join(dir, '.uiflow', 'guides', '3-build-screen.md'), 'utf8'),
        fs.readFile(path.join(dir, '.uiflow', 'components-index.md'), 'utf8'),
      ])

    expect(agentsMd).toContain('Reply to the user in Russian')
    expect(agentsMd).toContain('.uiflow/runtime.json')
    expect(agentsMd).toContain('.uiflow/guides/1-extract-from-code.md')
    expect(agentsMd).toContain('.uiflow/guides/2-new-system-interview.md')
    expect(agentsMd).toContain('.uiflow/guides/3-build-screen.md')
    expect(agentsMd).toContain('.uiflow/lint-report.md')
    expect(agentsMd).toContain('<!-- @include')
    expect(claudeMd).toContain('AGENTS.md')
    expect(designMd).toContain('STATUS: NOT_CONFIGURED')
    expect(tokensCss).toContain(':root')
    expect(componentsCss).toContain('.uf-card')
    expect(guide1).toContain('STATUS: READY')
    expect(guide2).toContain('Compact Interview')
    expect(guide3).toContain('.uiflow/components-index.md')
    expect(indexMd).toContain('# UIFlow Design System Index')
  })

  it('generates compact English AGENTS.md router with reply language directive and kickoff prompts', async () => {
    const contentEn = generateAgentsMd('en')
    expect(contentEn).toContain('Reply to the user in English')
    expect(contentEn).toContain('STATUS: NOT_CONFIGURED')
    expect(contentEn).toContain('STATUS: READY')
    expect(contentEn.split('\n').length).toBeLessThan(85)

    const dir = await createTempDir('uiflow-runtime-')
    const hb = new RuntimeHeartbeat('1.0.0')
    await hb.start(dir, 60000)
    const runtimeRaw = await fs.readFile(path.join(dir, '.uiflow', 'runtime.json'), 'utf8')
    const runtime = JSON.parse(runtimeRaw)
    expect(runtime.running).toBe(true)
    expect(runtime.features.includes).toBe(true)
    await hb.stop()
    await expect(fs.access(path.join(dir, '.uiflow', 'runtime.json'))).rejects.toThrow()

    const prompt = buildKickoffPrompt({
      preset: 'existing',
      uiflowPath: 'B:\\mockups',
      sourceProjectPath: 'B:\\app',
      replyLocale: 'ru',
    })
    expect(prompt).toContain('B:\\mockups\\AGENTS.md')
    expect(prompt).toContain('B:\\app')
    expect(prompt).toContain('Russian')
  })
})

describe('legacy compatibility and page/screen operations', () => {
  it('opens legacy screens/ + manifest.json projects without modifying manifest.json', async () => {
    const dir = await createTempDir('uiflow-legacy-')
    await fs.mkdir(path.join(dir, 'screens'), { recursive: true })

    const manifestRaw = JSON.stringify(
      {
        project: 'LegacyDemo',
        screens: [
          {
            id: 'web-home',
            title: 'Web Home',
            width: 1440,
            height: 900,
            x: 60,
            y: 20,
            file: 'screens/web-home.html',
          },
          {
            id: 'mobile-hub',
            title: 'Mobile Hub',
            width: 390,
            height: 920,
            x: 1560,
            y: 40,
            file: 'screens/mobile-hub.html',
          },
        ],
      },
      null,
      2,
    )
    await fs.writeFile(path.join(dir, 'manifest.json'), manifestRaw, 'utf8')
    await fs.writeFile(
      path.join(dir, 'screens', 'web-home.html'),
      '<title>Web Home Screen</title><body></body>',
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'screens', 'mobile-hub.html'),
      '<title>Mobile Hub Screen</title><body></body>',
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'screens', 'extra-screen.html'),
      '<meta name="uiflow:size" content="800x600"><title>Extra</title>',
      'utf8',
    )

    const manager = createTestProjectManager()
    const state = await manager.openProject(dir, 'ru')

    expect(state.wasInitialized).toBe(false)
    expect(state.mode).toBe('screens-legacy')
    expect(state.name).toBe('LegacyDemo')
    expect(state.hasAgentsMd).toBe(false)
    expect(state.pages).toHaveLength(1)
    expect(state.pages[0].slug).toBe('screens')
    expect(state.screens).toHaveLength(3)
    expect(state.screens[0]).toMatchObject({
      id: 'screens/web-home.html',
      width: 1440,
      height: 900,
      device: 'desktop',
    })
    expect(state.layout['screens/web-home.html']).toEqual({ x: 60, y: 20 })
    expect(state.layout['screens/mobile-hub.html']).toEqual({ x: 1560, y: 40 })
    expect(state.layout['screens/extra-screen.html']).toBeDefined()

    const manifestAfter = await fs.readFile(path.join(dir, 'manifest.json'), 'utf8')
    expect(manifestAfter).toBe(manifestRaw)
  })

  it('creates, renames, and deletes pages with Cyrillic display names, and duplicates/deletes screens', async () => {
    const dir = await createTempDir('uiflow-ops-')
    const manager = createTestProjectManager()
    await manager.openProject(dir, 'ru')

    expect(slugifyPageName('Мобильное приложение')).toBe('mobilnoe-prilozhenie')

    let state = await manager.createPage('Мобильное приложение')
    expect(state.pages.map((p) => p.slug)).toEqual(['page-1', 'mobilnoe-prilozhenie'])
    expect(state.pages[1].name).toBe('Мобильное приложение')

    state = await manager.renamePage('mobilnoe-prilozhenie', 'Мобилка v2')
    expect(state.pages[1]).toMatchObject({
      slug: 'mobilnoe-prilozhenie',
      name: 'Мобилка v2',
    })

    const loginPath = path.join(dir, 'pages', 'mobilnoe-prilozhenie', 'login.html')
    await fs.writeFile(
      loginPath,
      '<title>Login</title><meta name="uiflow:size" content="390x844"><body></body>',
      'utf8',
    )
    state = (await manager.refreshActiveProject())!
    expect(state.screens).toHaveLength(1)

    state = await manager.duplicateScreen('pages/mobilnoe-prilozhenie/login.html')
    expect(state.screens).toHaveLength(2)
    expect(state.screens.some((s) => s.fileName === 'login-copy.html')).toBe(true)

    state = await manager.deleteScreens(['pages/mobilnoe-prilozhenie/login-copy.html'])
    expect(state.screens).toHaveLength(1)

    state = await manager.deletePage('mobilnoe-prilozhenie')
    expect(state.pages.map((p) => p.slug)).toEqual(['page-1'])
    expect(state.screens).toHaveLength(0)
  })
})

describe('SettingsStore and WorkspaceServer', () => {
  it('persists settings and deduplicates recent projects', async () => {
    const userData = await createTempDir('uiflow-settings-')
    const store = new SettingsStore(userData)

    const initial = await store.getSettings()
    expect(initial).toEqual({
      locale: 'ru',
      theme: 'dark',
      selectionStyle: 'windows',
      defaultExportScale: 2,
      enableDesignLinter: true,
      enableAutoPreviews: true,
      historyLimitPerScreen: 20,
    })

    await store.updateSettings({ theme: 'light', locale: 'en', selectionStyle: 'figma' })
    const reloaded = new SettingsStore(userData)
    expect(await reloaded.getSettings()).toMatchObject({
      theme: 'light',
      locale: 'en',
      selectionStyle: 'figma',
    })

    await reloaded.recordRecentProject({ path: path.join(userData, 'proj-a'), name: 'A', pageCount: 1, screenCount: 2 })
    await reloaded.recordRecentProject({ path: path.join(userData, 'proj-b'), name: 'B', pageCount: 2, screenCount: 5 })
    const list = await reloaded.recordRecentProject({ path: path.join(userData, 'proj-a'), name: 'A Updated', pageCount: 1, screenCount: 3 })

    expect(list).toHaveLength(2)
    expect(list[0].name).toBe('A Updated')
    expect(list[0].screenCount).toBe(3)

    // Rapid sequential/concurrent toggles (e.g. Design Linter off -> on -> off -> on) must never race
    const toggleResults = await Promise.all([
      reloaded.updateSettings({ enableDesignLinter: false }),
      reloaded.updateSettings({ enableDesignLinter: true }),
      reloaded.updateSettings({ enableDesignLinter: false }),
      reloaded.updateSettings({ enableDesignLinter: true }),
    ])
    expect(toggleResults[toggleResults.length - 1].enableDesignLinter).toBe(true)
    const afterToggles = new SettingsStore(userData)
    expect((await afterToggles.getSettings()).enableDesignLinter).toBe(true)
  })

  it('serves HTML with injected bridge script without modifying files on disk and blocks traversal', async () => {
    const dir = await createTempDir('uiflow-http-')
    const originalHtml = '<!doctype html><html><head><title>Demo</title></head><body><h1>Hello</h1></body></html>'
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })
    const filePath = path.join(dir, 'pages', 'page-1', 'demo.html')
    await fs.writeFile(filePath, originalHtml, 'utf8')

    const server = new WorkspaceServer()
    await server.start()
    try {
      const baseUrl = server.setRootPath(dir)
      const screenUrl = server.buildScreenUrl('pages/page-1/demo.html', 'pages/page-1/demo.html')

      const res = await fetch(screenUrl)
      expect(res.status).toBe(200)
      const body = await res.text()
      expect(body).toContain('data-uiflow-bridge="1"')
      expect(body).toContain('__uiflow__/bridge.js')

      // Disk file must remain completely untouched
      expect(await fs.readFile(filePath, 'utf8')).toBe(originalHtml)

      const rawRes = await fetch(`${baseUrl}/pages/page-1/demo.html?raw=1`)
      expect(await rawRes.text()).toBe(originalHtml)

      const bridgeRes = await fetch(`${baseUrl}/__uiflow__/bridge.js`)
      expect(bridgeRes.status).toBe(200)
      expect(await bridgeRes.text()).toContain('__UIFLOW_BRIDGE_INSTALLED__')

      const badTokenRes = await fetch(`${baseUrl.replace(/\/[^/]+$/, '/wrong-token')}/pages/page-1/demo.html`)
      expect(badTokenRes.status).toBe(403)

      const traversalRes = await fetch(`${baseUrl}/..%2F..%2Fpackage.json`)
      expect(traversalRes.status).toBe(403)
    } finally {
      await server.stop()
    }
  })

  it('persists multi-folder metadata and builds localized kickoff prompts', async () => {
    const dir = await createTempDir('uiflow-meta-')
    const pm = createTestProjectManager()
    await pm.openProject(dir, 'ru')

    const updated = await pm.updateProjectMeta({
      name: 'Pulse Studio',
      designSourceMode: 'existing',
      sourceFolders: ['B:\\src\\web', 'B:\\src\\mobile'],
      referenceFolders: ['D:\\refs\\minimal'],
      aiReplyLanguage: 'de',
    })

    expect(updated.name).toBe('Pulse Studio')
    expect(updated.designSourceMode).toBe('existing')
    expect(updated.sourceFolders).toEqual(['B:\\src\\web', 'B:\\src\\mobile'])
    expect(updated.referenceFolders).toEqual(['D:\\refs\\minimal'])
    expect(updated.aiReplyLanguage).toBe('de')

    // Ensure page creation preserves project metadata
    const withPage = await pm.createPage('Настройки')
    expect(withPage.name).toBe('Pulse Studio')
    expect(withPage.sourceFolders).toEqual(['B:\\src\\web', 'B:\\src\\mobile'])
    expect(withPage.aiReplyLanguage).toBe('de')

    const existingPrompt = buildKickoffPrompt({
      preset: 'existing',
      uiflowPath: dir,
      sourceFolders: updated.sourceFolders,
      replyLanguage: 'de',
    })
    expect(existingPrompt).toContain('Reply to me in German;')
    expect(existingPrompt).toContain('- "B:\\src\\web"')
    expect(existingPrompt).toContain('- "B:\\src\\mobile"')

    const scratchPrompt = buildKickoffPrompt({
      preset: 'new',
      uiflowPath: dir,
      referenceFolders: updated.referenceFolders,
      replyLanguage: 'ja',
    })
    expect(scratchPrompt).toContain('Reply to me in Japanese;')
    expect(scratchPrompt).toContain('- "D:\\refs\\minimal"')
  })

  it('persists pinned project ordering and recent entry edits across reloads', async () => {
    const userDataDir = await createTempDir('uiflow-settings-pin-')
    const store = new SettingsStore(userDataDir)

    await store.recordRecentProject({ path: 'B:\\proj\\alpha', name: 'Alpha' })
    await new Promise((r) => setTimeout(r, 15))
    await store.recordRecentProject({ path: 'B:\\proj\\beta', name: 'Beta' })
    await new Promise((r) => setTimeout(r, 15))
    await store.recordRecentProject({ path: 'B:\\proj\\gamma', name: 'Gamma' })

    // Default order: newest first (Gamma, Beta, Alpha)
    let list = await store.getRecentProjects()
    expect(list.map((p) => p.name)).toEqual(['Gamma', 'Beta', 'Alpha'])

    // Pin Alpha -> moves to the front
    list = await store.togglePinRecentProject('B:\\proj\\alpha')
    expect(list.map((p) => p.name)).toEqual(['Alpha', 'Gamma', 'Beta'])
    expect(list[0].pinned).toBe(true)

    // Opening Beta still keeps pinned Alpha first
    await new Promise((r) => setTimeout(r, 15))
    list = await store.recordRecentProject({ path: 'B:\\proj\\beta', name: 'Beta' })
    expect(list.map((p) => p.name)).toEqual(['Alpha', 'Beta', 'Gamma'])
    expect(list[0].pinned).toBe(true)

    // Editing Alpha's name and path preserves its pinned flag
    list = await store.updateRecentProjectEntry(
      'B:\\proj\\alpha',
      'B:\\proj\\alpha-v2',
      'Alpha Studio',
    )
    expect(list[0]).toMatchObject({
      path: 'B:\\proj\\alpha-v2',
      name: 'Alpha Studio',
      pinned: true,
    })

    // Fresh store instance reloads pinned order from disk
    const reloadedStore = new SettingsStore(userDataDir)
    const reloaded = await reloadedStore.getRecentProjects()
    expect(reloaded.map((p) => p.name)).toEqual(['Alpha Studio', 'Beta', 'Gamma'])
    expect(reloaded[0].pinned).toBe(true)

    // Unpin Alpha Studio -> falls back to recency order
    const unpinned = await reloadedStore.togglePinRecentProject('B:\\proj\\alpha-v2')
    expect(unpinned.find((p) => p.name === 'Alpha Studio')?.pinned).toBeFalsy()
    expect(unpinned[0].name).toBe('Beta')
  })

  it('reorders recent projects within pinned and unpinned groups without crossing the pin boundary', async () => {
    const userDataDir = await createTempDir('uiflow-settings-reorder-')
    const store = new SettingsStore(userDataDir)

    await store.recordRecentProject({ path: 'B:\\proj\\p1', name: 'P1' })
    await store.recordRecentProject({ path: 'B:\\proj\\p2', name: 'P2' })
    await store.recordRecentProject({ path: 'B:\\proj\\u1', name: 'U1' })
    await store.recordRecentProject({ path: 'B:\\proj\\u2', name: 'U2' })
    await store.togglePinRecentProject('B:\\proj\\p1')
    await store.togglePinRecentProject('B:\\proj\\p2')

    // Initial grouped order: [P2(pin), P1(pin), U2, U1]
    let list = await store.getRecentProjects()
    expect(list.map((p) => p.name)).toEqual(['P2', 'P1', 'U2', 'U1'])

    // Reorder inside each group and attempt to place U1 before P1 (must be blocked by pin barrier)
    list = await store.reorderRecentProjects([
      'B:\\proj\\u1',
      'B:\\proj\\p1',
      'B:\\proj\\p2',
      'B:\\proj\\u2',
    ])
    expect(list.map((p) => p.name)).toEqual(['P1', 'P2', 'U1', 'U2'])
    expect(list.slice(0, 2).every((p) => p.pinned)).toBe(true)
    expect(list.slice(2).every((p) => !p.pinned)).toBe(true)

    // Manual order persists across disk reload
    const reloaded = await new SettingsStore(userDataDir).getRecentProjects()
    expect(reloaded.map((p) => p.name)).toEqual(['P1', 'P2', 'U1', 'U2'])
  })

  it('preserves existing screen version stamps when creating or deleting another page', async () => {
    const dir = await createTempDir('uiflow-page-no-flicker-')
    const pm = createTestProjectManager()
    await pm.openProject(dir, 'ru')

    const screenFile = path.join(dir, 'pages', 'page-1', 'home.html')
    await fs.writeFile(
      screenFile,
      '<!doctype html><html><head><title>Home</title></head><body><h1>Hi</h1></body></html>',
      'utf8',
    )
    const initial = await pm.refreshActiveProject()
    expect(initial?.screens).toHaveLength(1)
    const screenId = initial!.screens[0].id

    const bumpedStamp = Date.now() + 5000
    pm.bumpScreenVersions([screenId], bumpedStamp)

    const afterCreate = await pm.createPage('Черновик')
    const createdSlug = afterCreate.pages.find((p) => p.name === 'Черновик')!.slug
    expect(afterCreate.screens.find((s) => s.id === screenId)?.updatedAt).toBe(bumpedStamp)

    const afterDelete = await pm.deletePage(createdSlug)
    expect(afterDelete.screens.find((s) => s.id === screenId)?.updatedAt).toBe(bumpedStamp)
  })

  it('isolates app renderer origin from workspace origin and sanitizes historyBase', async () => {
    const dir = await createTempDir('uiflow-sec-ws-')
    const distDir = await createTempDir('uiflow-sec-dist-')
    await fs.writeFile(path.join(distDir, 'index.html'), '<!doctype html><html><body>app</body></html>', 'utf8')
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })
    await fs.writeFile(
      path.join(dir, 'pages', 'page-1', 'screen.html'),
      '<!doctype html><html><head><title>S</title></head><body>ok</body></html>',
      'utf8',
    )

    const server = new WorkspaceServer()
    server.setAppDistDir(distDir)
    await server.start()
    try {
      server.setRootPath(dir)
      const appUrl = server.getAppEntryUrl({ theme: 'dark', locale: 'ru' })
      const screenUrl = server.buildScreenUrl('pages/page-1/screen.html', 'pages/page-1/screen.html')

      // Renderer shell and user mockups MUST live on distinct origins so sandboxed iframes cannot access window.parent.uiflow
      expect(new URL(appUrl).origin).not.toBe(new URL(screenUrl).origin)

      const appRes = await fetch(appUrl)
      expect(appRes.status).toBe(200)
      expect(await appRes.text()).toContain('<body>app</body>')

      // App server must reject workspace paths
      const crossPortUrl = screenUrl.replace(new URL(screenUrl).origin, new URL(appUrl).origin)
      expect((await fetch(crossPortUrl)).status).toBe(403)

      // Malicious historyBase with quotes / traversal must be ignored or safely escaped
      const injectedUrl = `${screenUrl}&raw=1&historyBase=${encodeURIComponent('../../evil"><script>x</script>/a.html')}`
      const injectedBody = await (await fetch(injectedUrl)).text()
      expect(injectedBody).not.toContain('<script>x</script>')
      expect(injectedBody).not.toContain('<base href=')
    } finally {
      await server.stop()
    }
  })

  it('prevents page creation or renaming in legacy screens/ projects', async () => {
    const dir = await createTempDir('uiflow-legacy-guard-')
    await fs.mkdir(path.join(dir, 'screens'), { recursive: true })
    await fs.writeFile(
      path.join(dir, 'screens', 'demo.html'),
      '<!doctype html><html><head><title>Demo</title></head><body>Hi</body></html>',
      'utf8',
    )
    const pm = createTestProjectManager()
    const state = await pm.openProject(dir, 'ru')
    expect(state.mode).toBe('screens-legacy')
    await expect(pm.createPage('New Page')).rejects.toThrow(/pages\//i)
    await expect(pm.renamePage('screens', 'Renamed')).rejects.toThrow(/pages\//i)
  })

  it('serves static workspace assets with ETag/304 while instantly returning fresh content after edits', async () => {
    const dir = await createTempDir('uiflow-etag-')
    const distDir = await createTempDir('uiflow-dist-cache-')
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true })
    await fs.mkdir(path.join(distDir, 'assets'), { recursive: true })
    const cssPath = path.join(dir, 'assets', 'tokens.css')
    await fs.writeFile(cssPath, ':root { --brand: #111111; }\n', 'utf8')
    await fs.writeFile(path.join(distDir, 'index.html'), '<html></html>', 'utf8')
    await fs.writeFile(path.join(distDir, 'assets', 'index-abc123.js'), 'console.log(1)', 'utf8')

    const server = new WorkspaceServer()
    server.setAppDistDir(distDir)
    await server.start()
    try {
      const baseUrl = server.setRootPath(dir)
      const cssUrl = `${baseUrl}/assets/tokens.css`

      const res1 = await fetch(cssUrl)
      expect(res1.status).toBe(200)
      expect(res1.headers.get('cache-control')).toBe('no-cache')
      const etag1 = res1.headers.get('etag')
      expect(etag1).toBeTruthy()
      expect(await res1.text()).toContain('#111111')

      // Revalidation with matching ETag returns 304 without body
      const res304 = await fetch(cssUrl, { headers: { 'If-None-Match': etag1! } })
      expect(res304.status).toBe(304)

      // Modify CSS on disk -> ETag changes and server returns fresh 200 OK
      await new Promise((r) => setTimeout(r, 25))
      await fs.writeFile(cssPath, ':root { --brand: #ff0055; --extra: 1; }\n', 'utf8')
      const res2 = await fetch(cssUrl, { headers: { 'If-None-Match': etag1! } })
      expect(res2.status).toBe(200)
      expect(res2.headers.get('etag')).not.toBe(etag1)
      expect(await res2.text()).toContain('#ff0055')

      // App hashed assets get immutable cache while index.html remains no-store
      const appIndexUrl = server.getAppEntryUrl()
      const appJsUrl = appIndexUrl.replace(/index\.html.*$/, 'assets/index-abc123.js')
      const appIndexRes = await fetch(appIndexUrl)
      expect(appIndexRes.headers.get('cache-control')).toBe('no-store')
      const appJsRes = await fetch(appJsUrl)
      expect(appJsRes.headers.get('cache-control')).toContain('immutable')
    } finally {
      await server.stop()
    }
  })
})
