import fs from 'node:fs/promises'
import path from 'node:path'
import type {
  DesignStatus,
  LintIssue,
  LintRuleId,
  ProjectLintReport,
  ProjectMode,
  ScreenInfo,
} from '../../src/shared/types'
import { getUiflowDir } from './layout-store'
import { extractCssTokens } from './zip-builder'

export interface RgbaColor {
  r: number
  g: number
  b: number
  a: number
}

export interface PaletteColorToken {
  name: string
  hex: string
  r: number
  g: number
  b: number
  a: number
}

export interface DesignTokenPalette {
  colors: PaletteColorToken[]
  fontFamilies: string[]
  usesGradients: boolean
}

export interface LintRulesConfig {
  allowPureWhiteBlack: boolean
  forbidEmojiInUi: boolean
  minMobileTapTargetPx: number
  maxPreviewLongSide: number
  disabledRules: LintRuleId[]
}

export const DEFAULT_LINT_RULES: LintRulesConfig = {
  allowPureWhiteBlack: true,
  forbidEmojiInUi: true,
  minMobileTapTargetPx: 36,
  maxPreviewLongSide: 1024,
  disabledRules: [],
}

const NAMED_COLORS: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  transparent: 'transparent',
}

export function parseCssColorToRgba(raw: string | null | undefined): RgbaColor | null {
  if (!raw) return null
  const trimmed = raw.trim().toLowerCase()
  if (!trimmed || trimmed === 'none' || trimmed === 'transparent') {
    return { r: 0, g: 0, b: 0, a: 0 }
  }
  const normalized = NAMED_COLORS[trimmed] ?? trimmed
  if (normalized === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }

  if (normalized.startsWith('#')) {
    const hex = normalized.slice(1)
    if (hex.length === 3) {
      const r = Number.parseInt(hex[0] + hex[0], 16)
      const g = Number.parseInt(hex[1] + hex[1], 16)
      const b = Number.parseInt(hex[2] + hex[2], 16)
      if ([r, g, b].every(Number.isFinite)) return { r, g, b, a: 1 }
    } else if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16)
      const g = Number.parseInt(hex.slice(2, 4), 16)
      const b = Number.parseInt(hex.slice(4, 6), 16)
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1
      if ([r, g, b, a].every(Number.isFinite)) return { r, g, b, a }
    }
    return null
  }

  const rgbMatch =
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(
      normalized,
    )
  if (rgbMatch) {
    const r = Math.round(Number(rgbMatch[1]))
    const g = Math.round(Number(rgbMatch[2]))
    const b = Math.round(Number(rgbMatch[3]))
    let a = 1
    if (rgbMatch[4] !== undefined) {
      a = rgbMatch[4].endsWith('%')
        ? Number.parseFloat(rgbMatch[4]) / 100
        : Number.parseFloat(rgbMatch[4])
    }
    if ([r, g, b, a].every(Number.isFinite)) {
      return {
        r: Math.max(0, Math.min(255, r)),
        g: Math.max(0, Math.min(255, g)),
        b: Math.max(0, Math.min(255, b)),
        a: Math.max(0, Math.min(1, a)),
      }
    }
  }
  return null
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  )
}

export function colorDistanceRgb(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
): number {
  const dr = a.r - b.r
  const dg = a.g - b.g
  const db = a.b - b.b
  // Redmean perceptual weighting
  const rMean = (a.r + b.r) / 2
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db,
  )
}

export function findNearestColorToken(
  color: { r: number; g: number; b: number },
  palette: PaletteColorToken[],
): { token: PaletteColorToken; distance: number } | null {
  let best: PaletteColorToken | null = null
  let bestDist = Infinity
  for (const tok of palette) {
    const dist = colorDistanceRgb(color, tok)
    if (dist < bestDist) {
      bestDist = dist
      best = tok
    }
  }
  return best ? { token: best, distance: bestDist } : null
}

function channelLuminance(c: number): number {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

export function computeContrastRatio(
  fg: { r: number; g: number; b: number },
  bg: { r: number; g: number; b: number },
): number {
  const l1 =
    0.2126 * channelLuminance(fg.r) +
    0.7152 * channelLuminance(fg.g) +
    0.0722 * channelLuminance(fg.b)
  const l2 =
    0.2126 * channelLuminance(bg.r) +
    0.7152 * channelLuminance(bg.g) +
    0.0722 * channelLuminance(bg.b)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2))
}

export async function loadLintRules(rootPath: string): Promise<LintRulesConfig> {
  try {
    const raw = await fs.readFile(path.join(getUiflowDir(rootPath), 'rules.json'), 'utf8')
    const parsed = JSON.parse(raw) as Partial<LintRulesConfig>
    return {
      allowPureWhiteBlack:
        typeof parsed.allowPureWhiteBlack === 'boolean'
          ? parsed.allowPureWhiteBlack
          : DEFAULT_LINT_RULES.allowPureWhiteBlack,
      forbidEmojiInUi:
        typeof parsed.forbidEmojiInUi === 'boolean'
          ? parsed.forbidEmojiInUi
          : DEFAULT_LINT_RULES.forbidEmojiInUi,
      minMobileTapTargetPx:
        typeof parsed.minMobileTapTargetPx === 'number' && parsed.minMobileTapTargetPx >= 24
          ? parsed.minMobileTapTargetPx
          : DEFAULT_LINT_RULES.minMobileTapTargetPx,
      maxPreviewLongSide:
        typeof parsed.maxPreviewLongSide === 'number' && parsed.maxPreviewLongSide >= 480
          ? parsed.maxPreviewLongSide
          : DEFAULT_LINT_RULES.maxPreviewLongSide,
      disabledRules: Array.isArray(parsed.disabledRules)
        ? (parsed.disabledRules as LintRuleId[])
        : [],
    }
  } catch {
    return { ...DEFAULT_LINT_RULES, disabledRules: [] }
  }
}

export async function loadDesignTokenPalette(rootPath: string): Promise<DesignTokenPalette> {
  const tokens = await extractCssTokens(rootPath)
  const colors: PaletteColorToken[] = []
  const fontSet = new Set<string>()
  let usesGradients = false

  for (const tok of tokens) {
    const lowerVal = tok.value.toLowerCase()
    if (lowerVal.includes('gradient(')) {
      usesGradients = true
    }
    const parsed = parseCssColorToRgba(tok.value)
    if (parsed && parsed.a > 0.001) {
      colors.push({
        name: tok.name,
        hex: rgbToHex(parsed.r, parsed.g, parsed.b),
        r: parsed.r,
        g: parsed.g,
        b: parsed.b,
        a: parsed.a,
      })
    } else if (tok.name.toLowerCase().includes('font')) {
      for (const family of tok.value.split(',')) {
        const cleaned = family.trim().replace(/^['"]|['"]$/g, '').toLowerCase()
        if (cleaned) fontSet.add(cleaned)
      }
    }
  }

  return {
    colors,
    fontFamilies: [...fontSet],
    usesGradients,
  }
}

export function checkContractMeta(
  rawHtml: string,
  _screen: ScreenInfo,
  mode: ProjectMode,
  disabledRules: LintRuleId[],
): LintIssue[] {
  if (disabledRules.includes('contract-meta')) return []
  const issues: LintIssue[] = []

  if (mode === 'pages' && !/<meta\b[^>]*name\s*=\s*["']uiflow:size["']/i.test(rawHtml)) {
    issues.push({
      rule: 'contract-meta',
      severity: 'warning',
      message: 'Missing <meta name="uiflow:size" content="WxH"> in <head>',
      suggestion: 'Add <meta name="uiflow:size" content="1440x900">',
    })
  }

  if (!/tokens[^"']*\.css/i.test(rawHtml) && !/var\(--/i.test(rawHtml)) {
    issues.push({
      rule: 'contract-meta',
      severity: 'warning',
      message: 'Screen does not reference assets/tokens.css or CSS custom properties',
      suggestion: 'Link <link rel="stylesheet" href="../../assets/tokens.css">',
    })
  }

  if (!/\bdata-layer\s*=/i.test(rawHtml)) {
    issues.push({
      rule: 'contract-meta',
      severity: 'warning',
      message: 'No data-layer attributes found on screen',
      suggestion: 'Add data-layer="Block Name" on key containers and controls',
    })
  }

  return issues
}

export function getSafePreviewFileName(screenId: string): string {
  const base = screenId
    .replace(/\.html?$/i, '')
    .replace(/[\\/]+/g, '__')
    .replace(/[^a-zA-Z0-9а-яА-ЯёЁ._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${base || 'screen'}.png`
}

export interface DomLintScriptConfig {
  screenWidth: number
  screenHeight: number
  device: ScreenInfo['device']
  checkTokenColors: boolean
  palette: DesignTokenPalette
  rules: LintRulesConfig
}

export function buildLintDomScript(config: DomLintScriptConfig): string {
  const serialized = JSON.stringify(config)
  return `((cfg) => {
    const disabled = new Set(cfg.rules.disabledRules || []);
    const issues = [];
    const seenKeys = new Set();
    const MAX_ISSUES = 25;

    function pushIssue(issue) {
      if (issues.length >= MAX_ISSUES) return;
      const key = issue.rule + '|' + (issue.nodePath || '') + '|' + issue.message;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      issues.push(issue);
    }

    function getPathForElement(el) {
      if (!el || !document.body || el === document.body) return '';
      const indices = [];
      let current = el;
      while (current && current !== document.body && current.parentElement) {
        const parent = current.parentElement;
        const idx = Array.prototype.indexOf.call(parent.children, current);
        if (idx < 0) return '';
        indices.unshift(idx);
        current = parent;
      }
      return current === document.body ? indices.join('.') : '';
    }

    function getLabel(el) {
      const dl = el.getAttribute('data-layer');
      if (dl && dl.trim()) return dl.trim();
      const txt = (el.textContent || '').replace(/\\s+/g, ' ').trim();
      if (txt) return txt.length > 28 ? txt.slice(0, 28) + '…' : txt;
      return el.tagName.toLowerCase();
    }

    function parseRgb(str) {
      if (!str || str === 'transparent' || str === 'none') return null;
      const m = str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/i);
      if (!m) return null;
      const a = m[4] === undefined ? 1 : parseFloat(m[4]);
      if (a <= 0.01) return null;
      return { r: +m[1], g: +m[2], b: +m[3], a };
    }

    function toHex(c) {
      return '#' + [c.r, c.g, c.b].map(v => v.toString(16).padStart(2, '0')).join('');
    }

    function colorDist(a, b) {
      const dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b;
      const rm = (a.r + b.r) / 2;
      return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
    }

    function nearestToken(rgb) {
      let best = null, bestD = Infinity;
      for (const tok of cfg.palette.colors) {
        const d = colorDist(rgb, tok);
        if (d < bestD) { bestD = d; best = tok; }
      }
      return best ? { tok: best, dist: bestD } : null;
    }

    function isAllowedColor(rgb) {
      if (cfg.rules.allowPureWhiteBlack) {
        if ((rgb.r >= 252 && rgb.g >= 252 && rgb.b >= 252) || (rgb.r <= 3 && rgb.g <= 3 && rgb.b <= 3)) {
          return true;
        }
        if (rgb.a < 0.85) {
          const spread = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
          if (spread <= 12 && ((rgb.r <= 45 && rgb.g <= 45 && rgb.b <= 45) || (rgb.r >= 230 && rgb.g >= 230 && rgb.b >= 230))) {
            return true;
          }
        }
      }
      for (const tok of cfg.palette.colors) {
        if (colorDist(rgb, tok) <= 9) return true;
      }
      return false;
    }

    function lum(c) {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    }

    function contrast(fg, bg) {
      const l1 = 0.2126 * lum(fg.r) + 0.7152 * lum(fg.g) + 0.0722 * lum(fg.b);
      const l2 = 0.2126 * lum(bg.r) + 0.7152 * lum(bg.g) + 0.0722 * lum(bg.b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    function resolveEffectiveBg(el) {
      let cur = el;
      let layers = [];
      while (cur && cur.nodeType === 1) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg) {
          layers.push(bg);
          if (bg.a >= 0.99) break;
        }
        cur = cur.parentElement;
      }
      let out = { r: 255, g: 255, b: 255 };
      for (let i = layers.length - 1; i >= 0; i--) {
        const c = layers[i];
        out = {
          r: Math.round(c.r * c.a + out.r * (1 - c.a)),
          g: Math.round(c.g * c.a + out.g * (1 - c.a)),
          b: Math.round(c.b * c.a + out.b * (1 - c.a)),
        };
      }
      return out;
    }

    function getDirectText(el) {
      let s = '';
      for (const ch of el.childNodes) {
        if (ch.nodeType === 3) s += ch.nodeValue || '';
      }
      return s.replace(/\\s+/g, ' ').trim();
    }

    const allowedFonts = new Set(cfg.palette.fontFamilies || []);
    const genericFonts = new Set(['sans-serif', 'serif', 'monospace', 'system-ui', '-apple-system', 'blinkmacsystemfont', 'segoe ui', 'segoe ui variable', 'roboto', 'arial', 'helvetica', 'inter', 'materialiconsflutter', 'material icons']);
    if (document.fonts) {
      for (const f of document.fonts) {
        if (f.family) allowedFonts.add(f.family.replace(/^['"]|['"]$/g, '').toLowerCase());
      }
    }

    const emojiRe = /[\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}]/u;
    const decorCharRe = /^[›‹»«•·|\\/\\-—–×+✓✔✕✖…]$/;
    const textBoxes = [];
    const allEls = document.body ? document.body.querySelectorAll('*') : [];

    function getLayerRoot(el) {
      let cur = el;
      while (cur && cur !== document.body && cur.nodeType === 1) {
        const st = getComputedStyle(cur);
        const role = cur.getAttribute('role');
        if (role === 'dialog' || cur.getAttribute('aria-modal') === 'true') return cur;
        if (st.position === 'fixed') return cur;
        if (st.position === 'absolute') {
          const zi = parseInt(st.zIndex, 10);
          if (!Number.isNaN(zi) && zi > 0) return cur;
          const cr = cur.getBoundingClientRect();
          if (cr.width >= cfg.screenWidth * 0.6 && cr.height >= cfg.screenHeight * 0.25) return cur;
        }
        cur = cur.parentElement;
      }
      return document.body;
    }

    for (const el of allEls) {
      const tag = el.tagName.toUpperCase();
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'META' || tag === 'NOSCRIPT') continue;
      if (el.closest('svg') && tag !== 'SVG') continue;

      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue;

      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;

      const rect = { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
      const nodePath = getPathForElement(el);
      const label = getLabel(el);
      const directText = getDirectText(el);
      const isIconFont = (cs.fontFamily || '').toLowerCase().includes('materialicons');

      // 1. broken-assets
      if (!disabled.has('broken-assets') && tag === 'IMG') {
        if (!el.complete || el.naturalWidth === 0) {
          pushIssue({
            rule: 'broken-assets',
            severity: 'error',
            nodePath,
            elementTag: 'img',
            elementLabel: label,
            rect,
            message: 'Broken image asset: src="' + (el.getAttribute('src') || '') + '" failed to load',
          });
        }
      }

      // 2. token-color
      if (!disabled.has('token-color') && cfg.checkTokenColors && cfg.palette.colors.length > 0 && tag !== 'SVG' && tag !== 'IMG') {
        const checks = [];
        const bg = parseRgb(cs.backgroundColor);
        if (bg) checks.push(['background', bg]);
        if (directText) {
          const fg = parseRgb(cs.color);
          if (fg) checks.push(['color', fg]);
        }
        if (parseFloat(cs.borderTopWidth) > 0) {
          const bc = parseRgb(cs.borderTopColor);
          if (bc) checks.push(['border', bc]);
        }
        for (const [prop, rgb] of checks) {
          if (!isAllowedColor(rgb)) {
            const near = nearestToken(rgb);
            const hex = toHex(rgb);
            const sug = near ? 'use var(' + near.tok.name + ') (' + near.tok.hex + ')' : 'use a token from tokens.css';
            pushIssue({
              rule: 'token-color',
              severity: 'error',
              nodePath,
              elementTag: tag.toLowerCase(),
              elementLabel: label,
              rect,
              message: prop + ' ' + hex + ' is not in tokens.css -> ' + sug,
              suggestion: sug,
            });
          }
        }
      }

      // 3. token-font
      if (!disabled.has('token-font') && cfg.checkTokenColors && allowedFonts.size > 0 && directText && !isIconFont) {
        const primaryFont = (cs.fontFamily || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '').toLowerCase();
        if (primaryFont && !allowedFonts.has(primaryFont) && !genericFonts.has(primaryFont)) {
          pushIssue({
            rule: 'token-font',
            severity: 'warning',
            nodePath,
            elementTag: tag.toLowerCase(),
            elementLabel: label,
            rect,
            message: 'Font "' + primaryFont + '" is not declared in tokens.css',
          });
        }
      }

      // 4. overflow-clip
      if (!disabled.has('overflow-clip')) {
        if (
          directText &&
          !isIconFont &&
          (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.overflow === 'hidden') &&
          cs.textOverflow !== 'ellipsis' &&
          el.scrollWidth > el.clientWidth + 3
        ) {
          const diff = Math.round(el.scrollWidth - el.clientWidth);
          pushIssue({
            rule: 'overflow-clip',
            severity: 'error',
            nodePath,
            elementTag: tag.toLowerCase(),
            elementLabel: label,
            rect,
            message: 'Text clipped by ' + diff + 'px (scrollWidth ' + el.scrollWidth + ' > clientWidth ' + el.clientWidth + ')',
          });
        } else if (r.right > cfg.screenWidth + 4 && r.left < cfg.screenWidth && cs.position !== 'fixed') {
          const parentOv = el.parentElement ? getComputedStyle(el.parentElement).overflowX : '';
          if (parentOv !== 'auto' && parentOv !== 'scroll' && parentOv !== 'hidden') {
            pushIssue({
              rule: 'overflow-clip',
              severity: 'error',
              nodePath,
              elementTag: tag.toLowerCase(),
              elementLabel: label,
              rect,
              message: 'Element extends ' + Math.round(r.right - cfg.screenWidth) + 'px past frame right edge (' + cfg.screenWidth + 'px)',
            });
          }
        }
      }

      // 5. contrast-wcag
      if (!disabled.has('contrast-wcag') && directText && !isIconFont && !decorCharRe.test(directText)) {
        const fg = parseRgb(cs.color);
        if (fg) {
          const bg = resolveEffectiveBg(el);
          const effectiveFg = fg.a < 0.99
            ? { r: Math.round(fg.r * fg.a + bg.r * (1 - fg.a)), g: Math.round(fg.g * fg.a + bg.g * (1 - fg.a)), b: Math.round(fg.b * fg.a + bg.b * (1 - fg.a)) }
            : fg;
          const ratio = contrast(effectiveFg, bg);
          const fSize = parseFloat(cs.fontSize) || 14;
          const fWeight = parseInt(cs.fontWeight, 10) || 400;
          const isLarge = fSize >= 24 || (fSize >= 18.66 && fWeight >= 700);
          const minRatio = isLarge ? 3.0 : 4.5;
          if (ratio < minRatio - 0.05) {
            pushIssue({
              rule: 'contrast-wcag',
              severity: 'warning',
              nodePath,
              elementTag: tag.toLowerCase(),
              elementLabel: label,
              rect,
              message: 'Low contrast ' + ratio.toFixed(1) + ':1 < ' + minRatio + ':1 (' + toHex(effectiveFg) + ' on ' + toHex(bg) + ')',
            });
          }
        }
      }

      // 6. anti-slop
      if (!disabled.has('anti-slop')) {
        if (directText && /lorem\\s+ipsum/i.test(directText)) {
          pushIssue({
            rule: 'anti-slop',
            severity: 'warning',
            nodePath,
            elementTag: tag.toLowerCase(),
            elementLabel: label,
            rect,
            message: 'Placeholder "Lorem ipsum" text detected — use realistic domain copy',
          });
        }
        if (cfg.rules.forbidEmojiInUi && directText && !isIconFont && emojiRe.test(directText)) {
          pushIssue({
            rule: 'anti-slop',
            severity: 'warning',
            nodePath,
            elementTag: tag.toLowerCase(),
            elementLabel: label,
            rect,
            message: 'Emoji detected in UI text — replace with a clean SVG icon',
          });
        }
        if (cfg.device === 'mobile' && (tag === 'BUTTON' || tag === 'A') && r.height > 0 && r.height < cfg.rules.minMobileTapTargetPx) {
          pushIssue({
            rule: 'anti-slop',
            severity: 'warning',
            nodePath,
            elementTag: tag.toLowerCase(),
            elementLabel: label,
            rect,
            message: 'Mobile tap target height ' + Math.round(r.height) + 'px < ' + cfg.rules.minMobileTapTargetPx + 'px minimum',
          });
        }
        if (!cfg.palette.usesGradients && cs.backgroundImage && cs.backgroundImage.includes('linear-gradient')) {
          pushIssue({
            rule: 'anti-slop',
            severity: 'warning',
            nodePath,
            elementTag: tag.toLowerCase(),
            elementLabel: label,
            rect,
            message: 'Decorative linear-gradient used outside tokens.css palette',
          });
        }
      }

      // Collect leaf text boxes for overlap check
      if (!disabled.has('text-overlap') && directText && !isIconFont && !decorCharRe.test(directText) && el.children.length === 0 && r.width > 4 && r.height > 4) {
        const z = parseInt(cs.zIndex, 10) || 0;
        textBoxes.push({ el, nodePath, label, tag: tag.toLowerCase(), rect, pos: cs.position, z, layerRoot: getLayerRoot(el) });
      }
    }

    // 7. text-overlap
    if (!disabled.has('text-overlap') && textBoxes.length > 1) {
      const limit = Math.min(textBoxes.length, 160);
      for (let i = 0; i < limit; i++) {
        const a = textBoxes[i];
        if (a.pos === 'fixed' || a.z >= 20) continue;
        for (let j = i + 1; j < limit; j++) {
          const b = textBoxes[j];
          if (b.pos === 'fixed' || b.z >= 20) continue;
          if (a.layerRoot !== b.layerRoot) continue;
          const x1 = Math.max(a.rect.x, b.rect.x);
          const y1 = Math.max(a.rect.y, b.rect.y);
          const x2 = Math.min(a.rect.x + a.rect.width, b.rect.x + b.rect.width);
          const y2 = Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height);
          const ix = Math.max(0, x2 - x1);
          const iy = Math.max(0, y2 - y1);
          if (ix <= 2 || iy <= 2) continue;
          const interArea = ix * iy;
          const minArea = Math.min(a.rect.width * a.rect.height, b.rect.width * b.rect.height);
          if (minArea > 0 && interArea / minArea > 0.15) {
            const hit = document.elementFromPoint(x1 + ix / 2, y1 + iy / 2);
            if (hit && hit !== a.el && hit !== b.el && !a.el.contains(hit) && !b.el.contains(hit)) {
              const hitContainsA = hit.contains(a.el);
              const hitContainsB = hit.contains(b.el);
              if (hitContainsA !== hitContainsB) continue;
            }
            pushIssue({
              rule: 'text-overlap',
              severity: 'error',
              nodePath: b.nodePath,
              elementTag: b.tag,
              elementLabel: b.label,
              rect: b.rect,
              message: 'Text "' + b.label + '" overlaps "' + a.label + '"',
            });
          }
        }
      }
    }

    return issues;
  })(${serialized})`
}

export function formatLintReportMarkdown(report: ProjectLintReport): string {
  const lines: string[] = [
    '# UIFlow Design Lint Report',
    `Updated: ${report.updatedAt} | Passed: ${report.passedScreens}/${report.totalScreens} | Issues: ${report.errorCount} errors, ${report.warningCount} warnings`,
  ]

  const problematic = Object.values(report.byScreen)
    .filter((entry) => entry.issues.length > 0)
    .sort((a, b) => b.errors - a.errors || a.relativePath.localeCompare(b.relativePath))

  if (problematic.length === 0) {
    lines.push('', 'All audited screens passed with 0 errors and 0 warnings.')
    return lines.join('\n') + '\n'
  }

  for (const screen of problematic) {
    lines.push(
      '',
      `## ${screen.relativePath} (${screen.errors} errors, ${screen.warnings} warnings)`,
    )
    for (const issue of screen.issues) {
      const level = issue.severity === 'error' ? 'ERROR' : 'WARN'
      const target = issue.elementLabel
        ? `${issue.elementTag ?? 'el'} "${issue.elementLabel}"`
        : (issue.elementTag ?? 'screen')
      lines.push(`- [${level}][${issue.rule}] ${target}: ${issue.message}`)
    }
  }

  return lines.join('\n') + '\n'
}

export function shouldCheckTokenColors(designStatus: DesignStatus): boolean {
  return designStatus !== 'not-configured'
}
