import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { writeComponentsIndex } from '../electron/main/components-indexer'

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

describe('components-indexer', () => {
  it('generates compact .uiflow/components-index.md from components, templates, tokens and components.css', async () => {
    const dir = await createTempDir('uiflow-idx-')
    await fs.mkdir(path.join(dir, 'components'), { recursive: true })
    await fs.mkdir(path.join(dir, 'templates'), { recursive: true })
    await fs.mkdir(path.join(dir, 'assets'), { recursive: true })

    await fs.writeFile(
      path.join(dir, 'components', 'sidebar.html'),
      `<!-- @desc Main navigation sidebar -->
<aside><h2>{{title|Admin}}</h2><a class="{{#if active=="tasks"}}on{{/if}}">Tasks</a></aside>`,
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'templates', 'web-shell.html'),
      `<!-- @desc Standard 1440px desktop shell -->
<title>Web Shell</title><meta name="uiflow:size" content="1440x900"><body></body>`,
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'assets', 'tokens.css'),
      `:root {\n  --color-primary: #0d99ff;\n  --font-sans: 'Inter', sans-serif;\n  --radius-md: 10px;\n}\n`,
      'utf8',
    )
    await fs.writeFile(
      path.join(dir, 'assets', 'components.css'),
      `.btn-primary { color: #fff; }\n.data-card { padding: 16px; }\n.badge-warn { color: orange; }\n`,
      'utf8',
    )

    const md = await writeComponentsIndex(dir)
    const disk = await fs.readFile(path.join(dir, '.uiflow', 'components-index.md'), 'utf8')

    expect(disk).toBe(md)
    expect(md).toContain('`components/sidebar.html`')
    expect(md).toContain('title="Admin"')
    expect(md).toContain('active')
    expect(md).toContain('Main navigation sidebar')
    expect(md).toContain('`templates/web-shell.html` (1440x900, desktop)')
    expect(md).toContain('`--color-primary`=#0d99ff')
    expect(md).toContain('`--font-sans`=')
    expect(md).toContain('`.btn-primary`')
    expect(md).toContain('`.data-card`')
  })
})
