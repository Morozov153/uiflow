import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveHtmlIncludes } from '../electron/main/include-resolver'
import { buildStandaloneHtml } from '../electron/main/zip-builder'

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

describe('include-resolver', () => {
  it('resolves @include directives with escaped params, defaults, raw HTML and conditionals', async () => {
    const dir = await createTempDir('uiflow-inc-')
    await fs.mkdir(path.join(dir, 'components'), { recursive: true })
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })

    await fs.writeFile(
      path.join(dir, 'components', 'sidebar.html'),
      `<aside data-layer="Sidebar">
  <h2>{{title|Без названия}}</h2>
  {{#if subtitle}}<p>{{subtitle}}</p>{{/if}}
  <a class="nav {{#if active=="tasks"}}is-active{{/if}}">Задачи</a>
  <div class="slot">{{{badge}}}</div>
</aside>`,
      'utf8',
    )

    const screenPath = path.join(dir, 'pages', 'page-1', 'tasks.html')
    const screenHtml = `<!doctype html><html><body>
<!-- @include ../../components/sidebar.html active="tasks" title="A & <B>" badge="<span>3</span>" -->
<main>Content</main>
</body></html>`

    const resolved = await resolveHtmlIncludes(screenHtml, screenPath, dir, {
      markIncludeRoots: true,
    })

    expect(resolved.errors).toEqual([])
    expect(resolved.includedFiles).toEqual(['components/sidebar.html'])
    expect(resolved.html).toContain('data-uiflow-include="components/sidebar.html"')
    expect(resolved.html).toContain('<h2>A &amp; &lt;B&gt;</h2>')
    expect(resolved.html).not.toContain('<p>')
    expect(resolved.html).toContain('class="nav is-active"')
    expect(resolved.html).toContain('<div class="slot"><span>3</span></div>')
  })

  it('wraps multi-root fragments in a single display:contents container when markIncludeRoots is true', async () => {
    const dir = await createTempDir('uiflow-inc-multi-')
    await fs.mkdir(path.join(dir, 'components'), { recursive: true })
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })

    await fs.writeFile(
      path.join(dir, 'components', 'header-pair.html'),
      `<header>Top</header><nav>Sub</nav>`,
      'utf8',
    )

    const screenPath = path.join(dir, 'pages', 'page-1', 'home.html')
    const res = await resolveHtmlIncludes(
      '<body><!-- @include ../../components/header-pair.html --><main>Body</main></body>',
      screenPath,
      dir,
      { markIncludeRoots: true },
    )

    expect(res.html).toContain(
      '<div data-uiflow-include="components/header-pair.html" style="display: contents"><header>Top</header><nav>Sub</nav></div>',
    )
  })

  it('supports nested includes, blocks cycles and blocks path traversal outside root', async () => {
    const dir = await createTempDir('uiflow-inc-safe-')
    await fs.mkdir(path.join(dir, 'components'), { recursive: true })
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })

    await fs.writeFile(
      path.join(dir, 'components', 'a.html'),
      `<div>A<!-- @include ./b.html --></div>`,
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'components', 'b.html'),
      `<span>B<!-- @include ./a.html --></span>`,
      'utf8',
    )

    const screenPath = path.join(dir, 'pages', 'page-1', 'cycle.html')
    const res = await resolveHtmlIncludes(
      `<body>
<!-- @include ../../components/a.html -->
<!-- @include ../../../../../../etc/passwd -->
</body>`,
      screenPath,
      dir,
      { markIncludeRoots: false },
    )

    expect(res.includedFiles).toEqual(['components/a.html', 'components/b.html'])
    expect(res.errors.some((e) => e.includes('Circular @include'))).toBe(true)
    expect(res.errors.some((e) => e.includes('outside project root'))).toBe(true)
  })

  it('expands @include cleanly inside buildStandaloneHtml and collects component assets', async () => {
    const dir = await createTempDir('uiflow-inc-zip-')
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true })
    await fs.mkdir(path.join(dir, 'components'), { recursive: true })
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })

    await fs.writeFile(path.join(dir, 'assets', 'tokens.css'), ':root { --primary: #0d99ff; }\n', 'utf8')
    await fs.writeFile(
      path.join(dir, 'components', 'topbar.html'),
      '<header><img src="../../assets/brand.png"><span>{{title}}</span></header>',
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'pages', 'page-1', 'index.html'),
      '<html><head><link rel="stylesheet" href="../../assets/tokens.css"></head><body><!-- @include ../../components/topbar.html title="Dashboard" --></body></html>',
      'utf8',
    )

    const standalone = await buildStandaloneHtml(dir, 'pages/page-1/index.html')
    const out = standalone.html.toString('utf8')

    expect(out).not.toContain('@include')
    expect(out).not.toContain('data-uiflow-include')
    expect(out).toContain('<header><img src="./assets/brand.png"><span>Dashboard</span></header>')
    expect(out).toContain('--primary: #0d99ff')
    expect(standalone.assetFiles).toEqual(['brand.png'])
  })
})
