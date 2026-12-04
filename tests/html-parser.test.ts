import { describe, expect, it } from 'vitest'
import { detectDesignStatus, parseScreenHtml } from '../electron/main/html-parser'

describe('html-parser', () => {
  it('parses title, uiflow:size, and uiflow:device meta tags', () => {
    const html = `<!doctype html>
      <html>
        <head>
          <title>Главная &mdash; Кабинет &laquo;Обходчик&raquo;</title>
          <meta name="uiflow:size" content="390x844">
          <meta content="mobile" name="uiflow:device">
        </head>
        <body></body>
      </html>`

    const meta = parseScreenHtml(html, 'home.html')
    expect(meta).toEqual({
      title: 'Главная — Кабинет «Обходчик»',
      width: 390,
      height: 844,
      device: 'mobile',
    })
  })

  it('supports reversed meta attribute order and unicode multiplication sign', () => {
    const html = `<meta content="768×1024" name="uiflow:size"><title>Tablet View</title>`
    const meta = parseScreenHtml(html, 'dashboard.html')
    expect(meta).toEqual({
      title: 'Tablet View',
      width: 768,
      height: 1024,
      device: 'tablet',
    })
  })

  it('uses manifest hints when uiflow:size is absent and prefers HTML title', () => {
    const html = `<title>Web Equipment List</title><body></body>`
    const meta = parseScreenHtml(html, 'web-equipment-list.html', {
      title: 'Legacy Title',
      width: 1440,
      height: 920,
    })
    expect(meta).toEqual({
      title: 'Web Equipment List',
      width: 1440,
      height: 920,
      device: 'desktop',
    })
  })

  it('falls back to filename heuristics when neither meta nor manifest provides size', () => {
    const mobile = parseScreenHtml('<body></body>', 'mobile-login.html')
    expect(mobile).toEqual({
      title: 'Mobile login',
      width: 390,
      height: 844,
      device: 'mobile',
    })

    const desktop = parseScreenHtml('<body></body>', 'settings-overview.html')
    expect(desktop).toEqual({
      title: 'Settings overview',
      width: 1440,
      height: 900,
      device: 'desktop',
    })
  })

  it('detects DESIGN.md onboarding status accurately', () => {
    expect(detectDesignStatus(null)).toBe('missing')
    expect(detectDesignStatus('   ')).toBe('not-configured')
    expect(detectDesignStatus('# Design\nSTATUS: NOT_CONFIGURED\n')).toBe('not-configured')
    expect(detectDesignStatus('# Design\nSTATUS: READY\n')).toBe('ready')
  })
})
