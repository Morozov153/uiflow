import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { applyHtmlPatch, HtmlPatchService } from '../electron/main/html-patcher'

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

const SAMPLE_HTML = `<!doctype html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <title>Demo Screen</title>
  <link rel="stylesheet" href="../../assets/tokens.css">
  <style>
    .card { padding: 16px; }
  </style>
</head>
<body>
  <!-- Header comment preserved -->
  <header data-layer="Header" class="top">
    <h1 data-layer="Title">Привет мир</h1>
    <button data-layer="CTA" style="color: #111111; padding: 8px 12px">Войти</button>
  </header>
  <main data-layer="List" style="display: flex; gap: 12px">
    <section data-layer="Card A">Первый блок</section>
    <section data-layer="Card B">Второй блок</section>
    <section data-layer="Card C">Третий блок</section>
  </main>
</body>
</html>
`

describe('html-patcher', () => {
  it('patches element text cleanly while preserving surrounding formatting, comments and links', () => {
    // 0 = <header>, 0.0 = <h1>
    const res = applyHtmlPatch(SAMPLE_HTML, '0.0', { text: 'Новый заголовок <v2> & Co' })
    expect(res.changed).toBe(true)
    expect(res.html).toContain('<h1 data-layer="Title">Новый заголовок &lt;v2&gt; &amp; Co</h1>')
    expect(res.html).toContain('<!-- Header comment preserved -->')
    expect(res.html).toContain('<link rel="stylesheet" href="../../assets/tokens.css">')
  })

  it('merges inline styles cleanly without dropping existing properties or adding junk attributes', () => {
    // 0.1 = <button style="color: #111111; padding: 8px 12px">
    const res = applyHtmlPatch(SAMPLE_HTML, '0.1', {
      styles: {
        'background-color': 'var(--color-primary)',
        color: '#ffffff',
        'border-radius': '8px',
      },
    })
    expect(res.changed).toBe(true)
    expect(res.html).toContain(
      '<button data-layer="CTA" style="color: #ffffff; padding: 8px 12px; background-color: var(--color-primary); border-radius: 8px">Войти</button>',
    )
  })

  it('reorders sibling elements inside flex/grid containers and returns updated node path', () => {
    // 1 = <main>, 1.0 = Card A, 1.1 = Card B
    const res = applyHtmlPatch(SAMPLE_HTML, '1.1', { reorderDirection: 'up' })
    expect(res.changed).toBe(true)
    expect(res.nextPath).toBe('1.0')
    const idxB = res.html.indexOf('data-layer="Card B"')
    const idxA = res.html.indexOf('data-layer="Card A"')
    const idxC = res.html.indexOf('data-layer="Card C"')
    expect(idxB).toBeLessThan(idxA)
    expect(idxA).toBeLessThan(idxC)
  })

  it('deletes a target element cleanly', () => {
    const res = applyHtmlPatch(SAMPLE_HTML, '1.1', { deleted: true })
    expect(res.changed).toBe(true)
    expect(res.nextPath).toBeNull()
    expect(res.html).not.toContain('Card B')
    expect(res.html).toContain('Card A')
    expect(res.html).toContain('Card C')
  })

  it('persists edits to disk with internal-write marking and supports multi-step Undo / Redo', async () => {
    const dir = await createTempDir('uiflow-patch-')
    await fs.mkdir(path.join(dir, 'pages', 'page-1'), { recursive: true })
    const rel = 'pages/page-1/demo.html'
    const full = path.join(dir, rel)
    await fs.writeFile(full, SAMPLE_HTML, 'utf8')

    const markedPaths: string[] = []
    const service = new HtmlPatchService((p) => markedPaths.push(p))

    const edit1 = await service.patchElement(dir, rel, rel, '0.0', { text: 'Шаг 1' })
    expect(edit1.changed).toBe(true)
    expect(edit1.history).toEqual({ canUndo: true, canRedo: false })
    expect(markedPaths).toHaveLength(1)
    expect(await fs.readFile(full, 'utf8')).toContain('>Шаг 1<')

    const edit2 = await service.patchElement(dir, rel, rel, '0.0', { text: 'Шаг 2' })
    expect(edit2.changed).toBe(true)
    expect(await fs.readFile(full, 'utf8')).toContain('>Шаг 2<')

    const undo1 = await service.undo(dir, rel, rel)
    expect(undo1.applied).toBe(true)
    expect(undo1.history).toEqual({ canUndo: true, canRedo: true })
    expect(await fs.readFile(full, 'utf8')).toContain('>Шаг 1<')

    const undo2 = await service.undo(dir, rel, rel)
    expect(undo2.applied).toBe(true)
    expect(undo2.history).toEqual({ canUndo: false, canRedo: true })
    expect(await fs.readFile(full, 'utf8')).toBe(SAMPLE_HTML)

    const redo1 = await service.redo(dir, rel, rel)
    expect(redo1.applied).toBe(true)
    expect(await fs.readFile(full, 'utf8')).toContain('>Шаг 1<')
  })

  it('keeps sibling nodePath indices aligned after @include directives and refuses to patch @include itself', () => {
    const htmlWithInclude = `<!doctype html>
<html>
<body>
  <!-- @include ../../components/sidebar.html active="home" -->
  <main data-layer="Content">
    <h1>Заголовок после include</h1>
    <button>Сохранить</button>
  </main>
</body>
</html>`

    // Index 0 is the virtual @include slot -> patching it must be blocked
    const blocked = applyHtmlPatch(htmlWithInclude, '0', { text: 'Hack' })
    expect(blocked.changed).toBe(false)

    // Index 1 is <main>, 1.0 is <h1> (matches live DOM where @include resolves to 1 root element)
    const patched = applyHtmlPatch(htmlWithInclude, '1.0', { text: 'Обновлённый заголовок' })
    expect(patched.changed).toBe(true)
    expect(patched.html).toContain('<!-- @include ../../components/sidebar.html active="home" -->')
    expect(patched.html).toContain('<h1>Обновлённый заголовок</h1>')
  })
})
