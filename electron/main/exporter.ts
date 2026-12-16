import crypto from 'node:crypto'
import { BrowserWindow, clipboard, nativeImage, session } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import type {
  ExportProgressEvent,
  ExportScale,
  ExportZipOptions,
  LayerRect,
  Locale,
  ScreenInfo,
  SingleExportFormat,
} from '../../src/shared/types'
import { resolveHtmlIncludes } from './include-resolver'
import { buildPdfFromJpegPages, type PdfJpegPageInput } from './pdf-builder'
import {
  buildHandoffMarkdown,
  buildStandaloneHtml,
  createZipBuffer,
  extractCssTokens,
  makeSafeScreenFileSlug,
  type HandoffScreenSummary,
  type StandaloneHtmlCache,
  type ZipEntry,
} from './zip-builder'

// Adapted from reference export.mjs: serializes live rendered DOM into a hierarchical vector SVG
const DOM_TO_SVG_SCRIPT = `(function(W, H, matFontB64, idPrefix) {
  const PFX = idPrefix || '';
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function parseColor(str) {
    if (!str || str === 'none' || str === 'transparent') return null;
    const m = str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
    if (!m) return { color: str, opacity: 1 };
    const a = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (a <= 0.001) return null;
    const hex = '#' + [m[1], m[2], m[3]].map(v => Number(v).toString(16).padStart(2, '0')).join('');
    return { color: hex, opacity: a };
  }
  function num(v) { return Number(v).toFixed(2).replace(/\\.00$/, ''); }

  function classifyEl(el) {
    const tag = el.tagName.toUpperCase();
    if (tag === 'SVG') return 'svg';
    if (tag === 'BUTTON' || tag === 'A') return 'ctrl';
    if (el.children.length === 0 && (el.textContent || '').trim().length > 0) return 'text';
    return 'frame';
  }

  function isLayerNode(el) {
    if (el.dataset && el.dataset.layer) return true;
    const tag = el.tagName.toUpperCase();
    if (tag === 'SVG' || tag === 'BUTTON' || tag === 'HEADER' || tag === 'FOOTER' || tag === 'ASIDE' || tag === 'NAV' || tag === 'SECTION' || tag === 'TR' || tag === 'TH' || tag === 'TD') return true;
    if (el.children.length === 0 && (el.textContent || '').trim().length > 0 && !el.closest('svg')) return true;
    return false;
  }

  function layerNameFor(el) {
    if (el.dataset && el.dataset.layer) return el.dataset.layer;
    const tag = el.tagName.toUpperCase();
    if (tag === 'SVG') return 'Vector';
    const txt = (el.textContent || '').replace(/\\s+/g, ' ').trim();
    const short = txt.length > 30 ? txt.slice(0, 30) + '…' : txt;
    return short || tag.toLowerCase();
  }

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  let usesMaterialIcons = false;
  let clipId = 1;
  const defs = [];
  const body = [];

  const rootBg = parseColor(getComputedStyle(document.body).backgroundColor) || { color: '#FFFFFF', opacity: 1 };
  body.push('<rect x="0" y="0" width="' + W + '" height="' + H + '" fill="' + rootBg.color + '"/>');

  function emitSvgNode(svgEl, cs) {
    const r = svgEl.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) return '';
    const vbAttr = svgEl.getAttribute('viewBox');
    let vx = 0, vy = 0, vw = r.width, vh = r.height;
    if (vbAttr) {
      const parts = vbAttr.trim().split(/[\\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        [vx, vy, vw, vh] = parts;
      }
    }
    const s = Math.min(r.width / vw, r.height / vh);
    const ox = (r.width - vw * s) / 2;
    const oy = (r.height - vh * s) / 2;
    const curCol = (parseColor(cs.color) || { color: '#2D2D2D' }).color;
    const rootFill = svgEl.getAttribute('fill');
    const rootStroke = svgEl.getAttribute('stroke');
    const rootSw = svgEl.getAttribute('stroke-width');
    const rootLc = svgEl.getAttribute('stroke-linecap');
    const rootLj = svgEl.getAttribute('stroke-linejoin');
    const rootSr = svgEl.getAttribute('shape-rendering');

    function resolvePaint(val, fallback) {
      if (val === 'currentColor') return curCol;
      if (val === null || val === undefined) return fallback;
      return val;
    }

    const gAttrs = [
      'transform="translate(' + num(r.left + ox - vx * s) + ',' + num(r.top + oy - vy * s) + ') scale(' + num(s) + ',' + num(s) + ')"',
    ];
    if (rootFill) gAttrs.push('fill="' + esc(resolvePaint(rootFill, 'none')) + '"');
    if (rootStroke) gAttrs.push('stroke="' + esc(resolvePaint(rootStroke, 'none')) + '"');
    if (rootSw) gAttrs.push('stroke-width="' + esc(rootSw) + '"');
    if (rootLc) gAttrs.push('stroke-linecap="' + esc(rootLc) + '"');
    if (rootLj) gAttrs.push('stroke-linejoin="' + esc(rootLj) + '"');
    if (rootSr) gAttrs.push('shape-rendering="' + esc(rootSr) + '"');

    const inner = [];
    const shapes = svgEl.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon');
    for (const sh of shapes) {
      const tag = sh.tagName.toLowerCase();
      const attrs = [];
      for (const a of sh.attributes) {
        if (a.name === 'class' || a.name === 'style') continue;
        const val = a.value === 'currentColor' ? curCol : a.value;
        attrs.push(a.name + '="' + esc(val) + '"');
      }
      inner.push('<' + tag + ' ' + attrs.join(' ') + '/>');
    }
    return '<g data-layer="' + esc(layerNameFor(svgEl)) + '" data-kind="svg"><g ' + gAttrs.join(' ') + '>' + inner.join('') + '</g></g>';
  }

  function emitImgNode(imgEl, cs) {
    const r = imgEl.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) return '';
    let href = imgEl.getAttribute('src') || '';
    try {
      const nw = imgEl.naturalWidth || Math.round(r.width * 2);
      const nh = imgEl.naturalHeight || Math.round(r.height * 2);
      const maxDim = Math.max(r.width, r.height) <= 96 ? 256 : 1600;
      const scale = Math.min(1, maxDim / Math.max(nw, nh, 1));
      const cw = Math.max(1, Math.round(nw * scale));
      const ch = Math.max(1, Math.round(nh * scale));
      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgEl, 0, 0, cw, ch);
      const isPng = /\\.(png|webp)(\\?|$)/i.test(href) || /^data:image\\/png/i.test(href);
      href = isPng ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', maxDim > 256 ? 0.95 : 0.9);
    } catch (_) {}
    if (!href) return '';
    const rx = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.width / 2, r.height / 2);
    const par = cs.objectFit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice';
    let inner = '<image x="' + num(r.left) + '" y="' + num(r.top) + '" width="' + num(r.width) + '" height="' + num(r.height) + '" href="' + esc(href) + '" preserveAspectRatio="' + par + '"/>';
    if (rx > 0) {
      const cid = PFX + 'cp' + (clipId++);
      defs.push('<clipPath id="' + cid + '"><rect x="' + num(r.left) + '" y="' + num(r.top) + '" width="' + num(r.width) + '" height="' + num(r.height) + '" rx="' + num(rx) + '"/></clipPath>');
      inner = '<g clip-path="url(#' + cid + ')">' + inner + '</g>';
    }
    return '<g data-layer="' + esc(layerNameFor(imgEl)) + '" data-kind="image">' + inner + '</g>';
  }

  function truncateToWidth(text, maxW, fontStr, domWidth) {
    mctx.font = fontStr;
    const rawW = mctx.measureText(text).width;
    const ratio = domWidth && rawW > 0 ? Math.max(1, domWidth / rawW) : 1;
    const ell = '...';
    if (rawW * ratio <= maxW) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      const cand = text.slice(0, mid).trimEnd() + ell;
      if (mctx.measureText(cand).width * ratio <= maxW) lo = mid;
      else hi = mid - 1;
    }
    return lo > 0 ? text.slice(0, lo).trimEnd() + ell : ell;
  }

  function emitTextNode(node, parentEl, cs) {
    const raw = node.nodeValue;
    if (!raw || !raw.trim()) return '';
    const col = parseColor(cs.color);
    if (!col) return '';

    const isMi = cs.fontFamily.includes('MaterialIconsFlutter');
    if (isMi) usesMaterialIcons = true;

    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter(r => r.width > 0.2 && r.height > 0.2);
    if (!rects.length) return '';

    const pr = parentEl.getBoundingClientRect();
    const fontSize = parseFloat(cs.fontSize) || 14;
    const fontWeight = cs.fontWeight || '400';
    const fontFamily = cs.fontFamily.replace(/"/g, "'");
    const fontStr = fontWeight + ' ' + fontSize + 'px ' + cs.fontFamily;
    const ls = cs.letterSpacing && cs.letterSpacing !== 'normal' ? parseFloat(cs.letterSpacing) : 0;

    const lines = [];
    const isSingleLine = cs.whiteSpace === 'nowrap' || rects.length === 1 ||
      rects.every(rc => Math.abs(rc.top - rects[0].top) <= fontSize * 0.45);
    if (isSingleLine) {
      let text = raw.replace(/[ \\t\\r\\n]+/g, ' ');
      if (!isMi) text = text.replace(/^ +| +$/g, '');
      const padL = parseFloat(cs.paddingLeft) || 0;
      const padR = parseFloat(cs.paddingRight) || 0;
      const availW = pr.width - padL - padR;
      const fullDomW = Math.max(rects[0].width, parentEl.scrollWidth - padL - padR);
      const overflows = parentEl.scrollWidth > parentEl.clientWidth + 0.5 || fullDomW > availW + 0.5;
      if (!isMi && cs.textOverflow === 'ellipsis' && (cs.overflowX === 'hidden' || cs.overflow === 'hidden') && overflows && availW > 4) {
        text = truncateToWidth(text, availW - 2, fontStr, fullDomW);
      }
      lines.push({ text, rect: rects[0] });
    } else {
      let curText = '';
      let curRect = null;
      for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        const cr = document.createRange();
        cr.setStart(node, i);
        cr.setEnd(node, i + 1);
        const br = cr.getBoundingClientRect();
        if (br.width <= 0 && br.height <= 0) continue;
        if (!curRect) {
          curRect = { left: br.left, top: br.top, right: br.right, bottom: br.bottom };
          curText = ch;
        } else if (Math.abs(br.top - curRect.top) > fontSize * 0.45) {
          const tline = curText.replace(/^ +| +$/g, '');
          if (tline) lines.push({ text: tline, rect: { left: curRect.left, top: curRect.top, width: curRect.right - curRect.left, height: curRect.bottom - curRect.top } });
          curRect = { left: br.left, top: br.top, right: br.right, bottom: br.bottom };
          curText = ch;
        } else {
          curRect.right = Math.max(curRect.right, br.right);
          curRect.bottom = Math.max(curRect.bottom, br.bottom);
          curText += ch;
        }
      }
      const tlast = curText.replace(/^ +| +$/g, '');
      if (curRect && tlast) {
        lines.push({ text: tlast, rect: { left: curRect.left, top: curRect.top, width: curRect.right - curRect.left, height: curRect.bottom - curRect.top } });
      }
    }

    let out = '';
    for (const ln of lines) {
      const r = ln.rect;
      if (r.left >= W || r.top >= H || r.left + r.width <= 0 || r.top + r.height <= 0) continue;
      const y = r.top + r.height * 0.5;
      let attrs = 'x="' + num(r.left) + '" y="' + num(y) + '" dominant-baseline="central" font-family="' + esc(fontFamily) + '" font-size="' + num(fontSize) + '" font-weight="' + esc(fontWeight) + '" fill="' + col.color + '"';
      if (col.opacity < 0.999) attrs += ' fill-opacity="' + num(col.opacity) + '"';
      if (ls) attrs += ' letter-spacing="' + num(ls) + '"';
      if (ln.text.includes('\\u00a0')) attrs += ' xml:space="preserve"';
      out += '<text ' + attrs + '>' + esc(ln.text) + '</text>';
    }
    return out;
  }

  function walk(el) {
    if (el.nodeType !== 1) return '';
    const tag = el.tagName.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'META' || tag === 'TITLE' || tag === 'HEAD') return '';
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.001) return '';

    if (tag === 'SVG') return emitSvgNode(el, cs);
    if (tag === 'IMG') return emitImgNode(el, cs);

    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return '';
    if (r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H) return '';

    const parts = [];
    const bg = parseColor(cs.backgroundColor);
    const rx = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.width / 2, r.height / 2);

    const btw = parseFloat(cs.borderTopWidth) || 0;
    const brw = parseFloat(cs.borderRightWidth) || 0;
    const bbw = parseFloat(cs.borderBottomWidth) || 0;
    const blw = parseFloat(cs.borderLeftWidth) || 0;
    const btc = parseColor(cs.borderTopColor);
    const brc = parseColor(cs.borderRightColor);
    const bbc = parseColor(cs.borderBottomColor);
    const blc = parseColor(cs.borderLeftColor);

    const sameAll = btw > 0 && btw === brw && btw === bbw && btw === blw &&
      btc && brc && bbc && blc && btc.color === brc.color && btc.color === bbc.color && btc.color === blc.color;

    if (bg && tag !== 'BODY' && tag !== 'HTML') {
      const inset = sameAll ? Math.min(btw * 0.75, r.width / 3, r.height / 3) : 0;
      const fw = Math.max(0, r.width - inset * 2);
      const fh = Math.max(0, r.height - inset * 2);
      const frx = Math.max(0, rx - inset);
      let a = 'x="' + num(r.left + inset) + '" y="' + num(r.top + inset) + '" width="' + num(fw) + '" height="' + num(fh) + '" fill="' + bg.color + '"';
      if (bg.opacity < 0.999) a += ' fill-opacity="' + num(bg.opacity) + '"';
      if (frx > 0) a += ' rx="' + num(frx) + '"';
      parts.push('<rect ' + a + '/>');
    }

    const borderParts = [];
    if (sameAll) {
      const half = btw / 2;
      let a = 'x="' + num(r.left + half) + '" y="' + num(r.top + half) + '" width="' + num(Math.max(0, r.width - btw)) + '" height="' + num(Math.max(0, r.height - btw)) + '" fill="none" stroke="' + btc.color + '" stroke-width="' + num(btw) + '"';
      if (btc.opacity < 0.999) a += ' stroke-opacity="' + num(btc.opacity) + '"';
      if (rx > 0) a += ' rx="' + num(Math.max(0, rx - half)) + '"';
      borderParts.push('<rect ' + a + '/>');
    } else {
      if (btw > 0 && btc) borderParts.push('<line x1="' + num(r.left) + '" y1="' + num(r.top + btw / 2) + '" x2="' + num(r.right) + '" y2="' + num(r.top + btw / 2) + '" stroke="' + btc.color + '" stroke-width="' + num(btw) + '"/>');
      if (brw > 0 && brc) borderParts.push('<line x1="' + num(r.right - brw / 2) + '" y1="' + num(r.top) + '" x2="' + num(r.right - brw / 2) + '" y2="' + num(r.bottom) + '" stroke="' + brc.color + '" stroke-width="' + num(brw) + '"/>');
      if (bbw > 0 && bbc) borderParts.push('<line x1="' + num(r.left) + '" y1="' + num(r.bottom - bbw / 2) + '" x2="' + num(r.right) + '" y2="' + num(r.bottom - bbw / 2) + '" stroke="' + bbc.color + '" stroke-width="' + num(bbw) + '"/>');
      if (blw > 0 && blc) borderParts.push('<line x1="' + num(r.left + blw / 2) + '" y1="' + num(r.top) + '" x2="' + num(r.left + blw / 2) + '" y2="' + num(r.bottom) + '" stroke="' + blc.color + '" stroke-width="' + num(blw) + '"/>');
    }

    const childParts = [];
    for (const ch of el.childNodes) {
      if (ch.nodeType === 3) {
        const t = emitTextNode(ch, el, cs);
        if (t) childParts.push(t);
      } else if (ch.nodeType === 1) {
        const c = walk(ch);
        if (c) childParts.push(c);
      }
    }

    const needsClip = (cs.overflow === 'hidden' || cs.overflowX === 'hidden' || cs.overflowY === 'hidden' || cs.overflow === 'auto' || cs.overflowY === 'auto') && childParts.length > 0 && tag !== 'BODY' && tag !== 'HTML';
    if (needsClip) {
      const cid = PFX + 'cp' + (clipId++);
      const cl = r.left + blw;
      const ct = r.top + btw;
      const cw = Math.max(0, r.width - blw - brw);
      const ch = Math.max(0, r.height - btw - bbw);
      const crx = Math.max(0, rx - Math.max(btw, blw, brw, bbw));
      defs.push('<clipPath id="' + cid + '"><rect x="' + num(cl) + '" y="' + num(ct) + '" width="' + num(cw) + '" height="' + num(ch) + '"' + (crx > 0 ? ' rx="' + num(crx) + '"' : '') + '/></clipPath>');
      parts.push('<g clip-path="url(#' + cid + ')">' + childParts.join('') + '</g>');
    } else if (childParts.length) {
      parts.push(childParts.join(''));
    }
    if (borderParts.length) parts.push(borderParts.join(''));

    const op = parseFloat(cs.opacity);
    let joined = parts.join('');
    if (!joined) return '';
    if (op < 0.999) joined = '<g opacity="' + num(op) + '">' + joined + '</g>';

    if (tag !== 'BODY' && tag !== 'HTML' && isLayerNode(el)) {
      return '<g data-layer="' + esc(layerNameFor(el)) + '" data-kind="' + classifyEl(el) + '">' + joined + '</g>';
    }
    return joined;
  }

  const content = walk(document.body);
  let styleBlock = '';
  if (usesMaterialIcons && matFontB64) {
    styleBlock = '<style>@font-face{font-family:MaterialIconsFlutter;src:url("data:font/otf;base64,' + matFontB64 + '") format("opentype");}</style>';
  }
  const rootClipId = PFX + 'root-clip';
  return '<?xml version="1.0" encoding="UTF-8"?>\\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">' +
    '<defs><clipPath id="' + rootClipId + '"><rect x="0" y="0" width="' + W + '" height="' + H + '"/></clipPath>' + styleBlock + defs.join('') + '</defs>' +
    '<g clip-path="url(#' + rootClipId + ')">' + body.join('') + content + '</g></svg>';
})`

function toRawScreenUrl(screenUrl: string): string {
  const url = new URL(screenUrl)
  url.searchParams.set('raw', '1')
  return url.toString()
}

const EXPORT_PARTITION = 'uiflow-export'
const WARM_WINDOW_IDLE_MS = 30_000
const MAX_RENDER_CACHE_BYTES = 64 * 1024 * 1024

export class ExportCanceledError extends Error {
  constructor() {
    super('Export canceled')
    this.name = 'ExportCanceledError'
  }
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

function isLocalExportUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol === 'data:' || parsed.protocol === 'blob:' || parsed.protocol === 'about:') {
      return true
    }
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    )
  } catch {
    return false
  }
}

export class ScreenExporter {
  private exportFilterInstalled = false
  private warmWindow: BrowserWindow | null = null
  private warmNoopPaint = () => {}
  private warmIdleTimer: ReturnType<typeof setTimeout> | null = null
  private activeExtraWindows = new Set<BrowserWindow>()
  private renderCache = new Map<string, Buffer>()
  private renderCacheBytes = 0

  clearCache(): void {
    this.renderCache.clear()
    this.renderCacheBytes = 0
  }

  dispose(): void {
    if (this.warmIdleTimer) {
      clearTimeout(this.warmIdleTimer)
      this.warmIdleTimer = null
    }
    this.destroyWarmWindow()
    for (const extra of [...this.activeExtraWindows]) {
      this.activeExtraWindows.delete(extra)
      if (!extra.isDestroyed()) {
        extra.destroy()
      }
    }
    this.clearCache()
  }

  private getCachedBuffer(key: string): Buffer | null {
    const hit = this.renderCache.get(key)
    if (!hit) return null
    // Refresh LRU order
    this.renderCache.delete(key)
    this.renderCache.set(key, hit)
    return hit
  }

  private putCachedBuffer(key: string, buf: Buffer): void {
    if (buf.byteLength > MAX_RENDER_CACHE_BYTES / 2) return
    const prev = this.renderCache.get(key)
    if (prev) {
      this.renderCacheBytes -= prev.byteLength
      this.renderCache.delete(key)
    }
    while (this.renderCacheBytes + buf.byteLength > MAX_RENDER_CACHE_BYTES && this.renderCache.size > 0) {
      const oldestKey = this.renderCache.keys().next().value
      if (!oldestKey) break
      const oldest = this.renderCache.get(oldestKey)
      this.renderCache.delete(oldestKey)
      if (oldest) this.renderCacheBytes -= oldest.byteLength
    }
    this.renderCache.set(key, buf)
    this.renderCacheBytes += buf.byteLength
  }

  private async computeAssetsSignature(rootPath: string): Promise<string> {
    const assetsRoot = path.join(path.resolve(rootPath), 'assets')
    const hash = crypto.createHash('sha1')
    const walk = async (dir: string, depth: number): Promise<void> => {
      if (depth > 3) return
      let entries
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      entries.sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of entries) {
        const full = path.join(dir, entry.name)
        const rel = path.relative(assetsRoot, full).replace(/\\/g, '/')
        if (entry.isDirectory()) {
          await walk(full, depth + 1)
        } else if (entry.isFile()) {
          try {
            const st = await fs.stat(full)
            hash.update(`${rel}|${st.size}|${Math.round(st.mtimeMs)}\n`)
            if (/\.css$/i.test(entry.name) && st.size <= 512 * 1024) {
              const cssText = await fs.readFile(full, 'utf8')
              hash.update(cssText)
            }
          } catch {
            // skip disappearing asset
          }
        }
      }
    }
    await walk(assetsRoot, 0)
    return hash.digest('hex').slice(0, 16)
  }

  private async computeRenderCacheKey(
    rootPath: string,
    screen: ScreenInfo,
    assetsSig: string,
    params: { format: SingleExportFormat; scale: ExportScale; clip?: LayerRect | null },
    htmlCache?: StandaloneHtmlCache,
  ): Promise<string | null> {
    try {
      const fullHtmlPath = path.resolve(rootPath, screen.relativePath)
      const rawHtml = await fs.readFile(fullHtmlPath, 'utf8')
      const resolved = await resolveHtmlIncludes(rawHtml, fullHtmlPath, rootPath, {
        markIncludeRoots: false,
        fileCache: htmlCache?.files,
        realRootPath: htmlCache?.realRootPath,
      })
      const clipSig =
        params.clip && params.clip.width > 0 && params.clip.height > 0
          ? `${params.clip.x},${params.clip.y},${params.clip.width},${params.clip.height}`
          : 'full'
      const h = crypto.createHash('sha1')
      h.update(resolved.html)
      h.update(`|${assetsSig}|${screen.width}x${screen.height}|${params.format}|${params.scale}|${clipSig}`)
      return h.digest('hex')
    } catch {
      return null
    }
  }

  private ensureExportSessionFilter(): void {
    if (this.exportFilterInstalled) return
    this.exportFilterInstalled = true
    const exportSession = session.fromPartition(EXPORT_PARTITION)
    exportSession.webRequest.onBeforeRequest((details, callback) => {
      if (isLocalExportUrl(details.url)) {
        callback({})
      } else {
        // Cancel external network requests (Google Fonts, CDNs) so offline exports never hang
        callback({ cancel: true })
      }
    })
  }

  private async readOptionalMaterialFontBase64(rootPath: string): Promise<string> {
    const candidate = path.join(rootPath, 'assets', 'MaterialIcons-Regular.otf')
    try {
      const buf = await fs.readFile(candidate)
      return buf.toString('base64')
    } catch {
      return ''
    }
  }

  private createOffscreenWindow(width: number, height: number): BrowserWindow {
    this.ensureExportSessionFilter()
    const win = new BrowserWindow({
      width: Math.max(width, 320),
      height: Math.max(height, 320),
      show: false,
      frame: false,
      enableLargerThanScreen: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        partition: EXPORT_PARTITION,
        offscreen: true,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    })
    win.webContents.setFrameRate(60)
    return win
  }

  private acquireWarmWindow(width: number, height: number): BrowserWindow {
    if (this.warmIdleTimer) {
      clearTimeout(this.warmIdleTimer)
      this.warmIdleTimer = null
    }
    if (this.warmWindow && !this.warmWindow.isDestroyed()) {
      return this.warmWindow
    }
    const win = this.createOffscreenWindow(width, height)
    win.webContents.on('paint', this.warmNoopPaint)
    this.warmWindow = win
    return win
  }

  private scheduleWarmWindowIdle(): void {
    if (this.warmIdleTimer) clearTimeout(this.warmIdleTimer)
    this.warmIdleTimer = setTimeout(() => {
      this.warmIdleTimer = null
      this.destroyWarmWindow()
    }, WARM_WINDOW_IDLE_MS)
    this.warmIdleTimer.unref?.()
  }

  private destroyWarmWindow(): void {
    if (!this.warmWindow) return
    const current = this.warmWindow
    this.warmWindow = null
    try {
      current.webContents.removeListener('paint', this.warmNoopPaint)
    } catch {
      // ignore
    }
    if (!current.isDestroyed()) {
      current.destroy()
    }
  }

  private async withWarmOffscreenWindow<T>(
    width: number,
    height: number,
    fn: (win: BrowserWindow) => Promise<T>,
  ): Promise<T> {
    const win = this.acquireWarmWindow(width, height)
    try {
      return await fn(win)
    } finally {
      this.scheduleWarmWindowIdle()
    }
  }

  private async withTemporaryOffscreenWindow<T>(
    width: number,
    height: number,
    fn: (win: BrowserWindow) => Promise<T>,
  ): Promise<T> {
    const win = this.createOffscreenWindow(width, height)
    const noopPaint = () => {}
    win.webContents.on('paint', noopPaint)
    this.activeExtraWindows.add(win)
    try {
      return await fn(win)
    } finally {
      this.activeExtraWindows.delete(win)
      try {
        win.webContents.removeListener('paint', noopPaint)
      } catch {
        // ignore
      }
      if (!win.isDestroyed()) {
        win.destroy()
      }
    }
  }

  private async waitForFrameReady(win: BrowserWindow, settleMs = 20): Promise<void> {
    await win.webContents.executeJavaScript(
      `(async () => {
        if (document.fonts && document.fonts.ready) {
          await Promise.race([
            document.fonts.ready.catch(() => {}),
            new Promise((r) => setTimeout(r, 250)),
          ]);
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        await new Promise((r) => setTimeout(r, ${Math.max(0, settleMs)}));
      })()`,
    )
  }

  private async extractSvgFromLoadedWindow(
    win: BrowserWindow,
    screen: ScreenInfo,
    options: { clip?: LayerRect | null; matFontB64?: string },
  ): Promise<Buffer> {
    const pfx = `${makeSafeScreenFileSlug(screen).replace(/[^a-zA-Z0-9_-]/g, '')}-`
    let svgStr = String(
      await win.webContents.executeJavaScript(
        `${DOM_TO_SVG_SCRIPT}(${screen.width}, ${screen.height}, ${JSON.stringify(options.matFontB64 ?? '')}, ${JSON.stringify(pfx)})`,
      ),
    )

    if (options.clip && options.clip.width > 0 && options.clip.height > 0) {
      const cx = Number(options.clip.x).toFixed(2)
      const cy = Number(options.clip.y).toFixed(2)
      const cw = Number(options.clip.width).toFixed(2)
      const ch = Number(options.clip.height).toFixed(2)
      svgStr = svgStr
        .replace(
          /width="[^"]+" height="[^"]+" viewBox="[^"]+"/,
          `width="${cw}" height="${ch}" viewBox="${cx} ${cy} ${cw} ${ch}"`,
        )
        .replace(
          new RegExp(
            `<clipPath id="${pfx}root-clip"><rect x="0" y="0" width="[^"]+" height="[^"]+"\\/><\\/clipPath>`,
          ),
          `<clipPath id="${pfx}root-clip"><rect x="${cx}" y="${cy}" width="${cw}" height="${ch}"/></clipPath>`,
        )
    }
    return Buffer.from(svgStr, 'utf8')
  }

  private async captureRasterFromLoadedWindow(
    win: BrowserWindow,
    screen: ScreenInfo,
    options: { format: 'png' | 'jpg'; scale: ExportScale; clip?: LayerRect | null },
  ): Promise<Buffer> {
    const scale = options.scale
    const targetW = Math.max(1, Math.round(screen.width * scale))
    const targetH = Math.max(1, Math.round(screen.height * scale))
    const captureRect =
      options.clip && options.clip.width > 0 && options.clip.height > 0
        ? {
            x: Math.max(0, Math.round(options.clip.x * scale)),
            y: Math.max(0, Math.round(options.clip.y * scale)),
            width: Math.max(1, Math.min(targetW, Math.round(options.clip.width * scale))),
            height: Math.max(1, Math.min(targetH, Math.round(options.clip.height * scale))),
          }
        : {
            x: 0,
            y: 0,
            width: targetW,
            height: targetH,
          }

    const image = await win.webContents.capturePage(captureRect)
    const buf = options.format === 'jpg' ? image.toJPEG(94) : image.toPNG()
    await yieldEventLoop()
    return buf
  }

  private async captureInWindow(
    win: BrowserWindow,
    screen: ScreenInfo,
    options: {
      format: 'png' | 'jpg' | 'svg'
      scale: ExportScale
      clip?: LayerRect | null
      matFontB64?: string
    },
  ): Promise<Buffer> {
    const scale = options.format === 'svg' ? 1 : options.scale
    const targetW = Math.max(1, Math.round(screen.width * scale))
    const targetH = Math.max(1, Math.round(screen.height * scale))

    win.setContentSize(targetW, targetH)
    win.webContents.setZoomFactor(1)
    await Promise.race([
      win.loadURL(toRawScreenUrl(screen.url)).catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ])
    if (scale !== 1) {
      win.webContents.setZoomFactor(scale)
    }

    try {
      await this.waitForFrameReady(win, 20)
      if (options.format === 'svg') {
        return await this.extractSvgFromLoadedWindow(win, screen, options)
      }
      return await this.captureRasterFromLoadedWindow(win, screen, {
        format: options.format,
        scale,
        clip: options.clip,
      })
    } finally {
      if (!win.isDestroyed()) {
        win.webContents.setZoomFactor(1)
      }
    }
  }

  private async captureCombinedSvgAndPng(
    win: BrowserWindow,
    screen: ScreenInfo,
    options: {
      needSvg: boolean
      needPng: boolean
      pngScale: ExportScale
      matFontB64: string
    },
  ): Promise<{ svg?: Buffer; png?: Buffer }> {
    const out: { svg?: Buffer; png?: Buffer } = {}
    if (options.needSvg && options.needPng) {
      // Load URL once: extract vector SVG at 1x, then resize + zoom and capture PNG without reloading
      win.setContentSize(Math.max(1, screen.width), Math.max(1, screen.height))
      win.webContents.setZoomFactor(1)
      await Promise.race([
        win.loadURL(toRawScreenUrl(screen.url)).catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 2500)),
      ])
      try {
        await this.waitForFrameReady(win, 20)
        out.svg = await this.extractSvgFromLoadedWindow(win, screen, {
          matFontB64: options.matFontB64,
        })
        const targetW = Math.max(1, Math.round(screen.width * options.pngScale))
        const targetH = Math.max(1, Math.round(screen.height * options.pngScale))
        if (options.pngScale !== 1) {
          win.setContentSize(targetW, targetH)
          win.webContents.setZoomFactor(options.pngScale)
          await this.waitForFrameReady(win, 24)
        }
        out.png = await this.captureRasterFromLoadedWindow(win, screen, {
          format: 'png',
          scale: options.pngScale,
        })
      } finally {
        if (!win.isDestroyed()) {
          win.webContents.setZoomFactor(1)
        }
      }
      return out
    }

    if (options.needPng) {
      out.png = await this.captureInWindow(win, screen, {
        format: 'png',
        scale: options.pngScale,
      })
    } else if (options.needSvg) {
      out.svg = await this.captureInWindow(win, screen, {
        format: 'svg',
        scale: 1,
        matFontB64: options.matFontB64,
      })
    }
    return out
  }

  async renderSingle(
    rootPath: string,
    screen: ScreenInfo,
    options: {
      format: SingleExportFormat
      scale: ExportScale
      clip?: LayerRect | null
      signal?: AbortSignal
      onProgress?: (progress: ExportProgressEvent) => void
      progressKind?: 'single' | 'copy'
    },
  ): Promise<Buffer> {
    if (options.signal?.aborted) throw new ExportCanceledError()

    if (options.format === 'html') {
      options.onProgress?.({
        kind: options.progressKind ?? 'single',
        phase: 'rendering',
        current: 0,
        total: 1,
        screenTitle: screen.title,
        cached: false,
      })
      const standalone = await buildStandaloneHtml(rootPath, screen.relativePath, undefined, {
        inlineAssets: true,
      })
      if (options.signal?.aborted) throw new ExportCanceledError()
      options.onProgress?.({
        kind: options.progressKind ?? 'single',
        phase: 'rendering',
        current: 1,
        total: 1,
        screenTitle: screen.title,
        cached: false,
      })
      return standalone.html
    }

    if (options.format === 'pdf') {
      const jpeg = await this.renderSingle(rootPath, screen, {
        ...options,
        format: 'jpg',
      })
      if (options.signal?.aborted) throw new ExportCanceledError()
      const cssWidth =
        options.clip && options.clip.width > 0 ? options.clip.width : screen.width
      const cssHeight =
        options.clip && options.clip.height > 0 ? options.clip.height : screen.height
      return buildPdfFromJpegPages([{ jpeg, cssWidth, cssHeight }])
    }

    const renderFormat: 'png' | 'jpg' | 'svg' = options.format
    const scale = renderFormat === 'svg' ? 1 : options.scale
    const assetsSig = await this.computeAssetsSignature(rootPath)
    const cacheKey = await this.computeRenderCacheKey(rootPath, screen, assetsSig, {
      format: renderFormat,
      scale,
      clip: options.clip,
    })

    if (cacheKey) {
      const cached = this.getCachedBuffer(cacheKey)
      if (cached) {
        options.onProgress?.({
          kind: options.progressKind ?? 'single',
          phase: 'rendering',
          current: 1,
          total: 1,
          screenTitle: screen.title,
          cached: true,
        })
        return cached
      }
    }

    options.onProgress?.({
      kind: options.progressKind ?? 'single',
      phase: 'rendering',
      current: 0,
      total: 1,
      screenTitle: screen.title,
      cached: false,
    })

    const matFontB64 =
      renderFormat === 'svg' ? await this.readOptionalMaterialFontBase64(rootPath) : ''
    const buf = await this.withWarmOffscreenWindow(
      Math.round(screen.width * scale),
      Math.round(screen.height * scale),
      (win) =>
        this.captureInWindow(win, screen, {
          format: renderFormat,
          scale,
          clip: options.clip,
          matFontB64,
        }),
    )
    if (options.signal?.aborted) throw new ExportCanceledError()
    if (cacheKey) {
      this.putCachedBuffer(cacheKey, buf)
    }
    options.onProgress?.({
      kind: options.progressKind ?? 'single',
      phase: 'rendering',
      current: 1,
      total: 1,
      screenTitle: screen.title,
      cached: false,
    })
    return buf
  }

  private async renderManyScreens(params: {
    rootPath: string
    screens: ScreenInfo[]
    format: 'png' | 'jpg' | 'svg'
    scale: ExportScale
    signal?: AbortSignal
    onProgress?: (progress: ExportProgressEvent) => void
  }): Promise<Map<string, Buffer>> {
    const { rootPath, screens, format, scale, signal, onProgress } = params
    const total = screens.length
    const effectiveScale: ExportScale = format === 'svg' ? 1 : scale
    const resolvedRoot = path.resolve(rootPath)
    const realRootPath = await fs.realpath(resolvedRoot).catch(() => resolvedRoot)
    const htmlCache: StandaloneHtmlCache = { files: new Map(), realRootPath }

    const [matFontB64, assetsSig] = await Promise.all([
      format === 'svg' ? this.readOptionalMaterialFontBase64(rootPath) : Promise.resolve(''),
      this.computeAssetsSignature(rootPath),
    ])

    const resultMap = new Map<string, Buffer>()
    const pending: Array<{ screen: ScreenInfo; cacheKey: string | null }> = []
    let completedCount = 0

    for (const screen of screens) {
      if (signal?.aborted) throw new ExportCanceledError()
      const cacheKey = await this.computeRenderCacheKey(
        rootPath,
        screen,
        assetsSig,
        { format, scale: effectiveScale },
        htmlCache,
      )
      const hit = cacheKey ? this.getCachedBuffer(cacheKey) : null
      if (hit) {
        resultMap.set(screen.id, hit)
        completedCount += 1
        onProgress?.({
          kind: 'batch',
          phase: 'rendering',
          current: completedCount,
          total,
          screenTitle: screen.title,
          cached: true,
        })
      } else {
        pending.push({ screen, cacheKey })
      }
    }

    if (pending.length > 0) {
      let nextIndex = 0
      const runWorker = async (win: BrowserWindow): Promise<void> => {
        while (nextIndex < pending.length) {
          if (signal?.aborted) throw new ExportCanceledError()
          const task = pending[nextIndex]
          nextIndex += 1
          onProgress?.({
            kind: 'batch',
            phase: 'rendering',
            current: completedCount,
            total,
            screenTitle: task.screen.title,
            cached: false,
          })
          const buf = await this.captureInWindow(win, task.screen, {
            format,
            scale: effectiveScale,
            matFontB64,
          })
          if (signal?.aborted) throw new ExportCanceledError()
          if (task.cacheKey) this.putCachedBuffer(task.cacheKey, buf)
          resultMap.set(task.screen.id, buf)
          completedCount += 1
          onProgress?.({
            kind: 'batch',
            phase: 'rendering',
            current: completedCount,
            total,
            screenTitle: task.screen.title,
            cached: false,
          })
        }
      }

      const useTwoWorkers = pending.length >= 3 && effectiveScale < 3
      const firstScreen = pending[0].screen
      if (useTwoWorkers) {
        const secondScreen = pending[1].screen
        await this.withWarmOffscreenWindow(firstScreen.width, firstScreen.height, async (win1) => {
          await this.withTemporaryOffscreenWindow(
            secondScreen.width,
            secondScreen.height,
            async (win2) => {
              await Promise.all([runWorker(win1), runWorker(win2)])
            },
          )
        })
      } else {
        await this.withWarmOffscreenWindow(firstScreen.width, firstScreen.height, (win) =>
          runWorker(win),
        )
      }
    }

    return resultMap
  }

  async buildMultiPagePdf(params: {
    rootPath: string
    screens: ScreenInfo[]
    scale: ExportScale
    signal?: AbortSignal
    onProgress?: (progress: ExportProgressEvent) => void
  }): Promise<Buffer> {
    const { rootPath, screens, scale, signal, onProgress } = params
    const rendered = await this.renderManyScreens({
      rootPath,
      screens,
      format: 'jpg',
      scale,
      signal,
      onProgress,
    })
    if (signal?.aborted) throw new ExportCanceledError()
    onProgress?.({
      kind: 'batch',
      phase: 'packaging',
      current: screens.length,
      total: screens.length,
    })
    const pages: PdfJpegPageInput[] = []
    for (const screen of screens) {
      const jpeg = rendered.get(screen.id)
      if (!jpeg) continue
      pages.push({
        jpeg,
        cssWidth: screen.width,
        cssHeight: screen.height,
      })
    }
    await yieldEventLoop()
    if (signal?.aborted) throw new ExportCanceledError()
    return buildPdfFromJpegPages(pages)
  }

  async renderBatchFiles(params: {
    rootPath: string
    screens: ScreenInfo[]
    format: 'png' | 'jpg' | 'svg' | 'html'
    scale: ExportScale
    signal?: AbortSignal
    onProgress?: (progress: ExportProgressEvent) => void
  }): Promise<Array<{ fileName: string; data: Buffer }>> {
    const { rootPath, screens, format, scale, signal, onProgress } = params
    const total = screens.length
    const usedSlugs = new Set<string>()
    const getUniqueSlug = (screen: ScreenInfo) => {
      const base = makeSafeScreenFileSlug(screen)
      let slug = base
      let i = 2
      while (usedSlugs.has(slug.toLowerCase())) {
        slug = `${base}-${i}`
        i += 1
      }
      usedSlugs.add(slug.toLowerCase())
      return slug
    }

    if (format === 'html') {
      const resolvedRoot = path.resolve(rootPath)
      const realRootPath = await fs.realpath(resolvedRoot).catch(() => resolvedRoot)
      const htmlCache: StandaloneHtmlCache = { files: new Map(), realRootPath }
      const files: Array<{ fileName: string; data: Buffer }> = []
      for (let i = 0; i < screens.length; i += 1) {
        if (signal?.aborted) throw new ExportCanceledError()
        const screen = screens[i]
        const slug = getUniqueSlug(screen)
        const standalone = await buildStandaloneHtml(rootPath, screen.relativePath, htmlCache, {
          inlineAssets: true,
        })
        files.push({ fileName: `${slug}.html`, data: standalone.html })
        onProgress?.({
          kind: 'batch',
          phase: 'rendering',
          current: i + 1,
          total,
          screenTitle: screen.title,
          cached: false,
        })
      }
      return files
    }

    const rendered = await this.renderManyScreens({
      rootPath,
      screens,
      format,
      scale,
      signal,
      onProgress,
    })
    if (signal?.aborted) throw new ExportCanceledError()
    onProgress?.({
      kind: 'batch',
      phase: 'packaging',
      current: total,
      total,
    })

    const files: Array<{ fileName: string; data: Buffer }> = []
    for (const screen of screens) {
      const data = rendered.get(screen.id)
      if (!data) continue
      const slug = getUniqueSlug(screen)
      const fileName =
        format === 'svg' ? `${slug}.svg` : `${slug}@${scale}x.${format}`
      files.push({ fileName, data })
    }
    return files
  }

  async copyPngToClipboard(
    rootPath: string,
    screen: ScreenInfo,
    scale: ExportScale = 2,
    clip?: LayerRect | null,
    onProgress?: (progress: ExportProgressEvent) => void,
    signal?: AbortSignal,
  ): Promise<number> {
    const buffer = await this.renderSingle(rootPath, screen, {
      format: 'png',
      scale,
      clip,
      onProgress,
      signal,
      progressKind: 'copy',
    })
    const img = nativeImage.createFromBuffer(buffer)
    clipboard.writeImage(img)
    return buffer.byteLength
  }

  async buildHandoffZip(params: {
    rootPath: string
    projectName: string
    locale: Locale
    screens: ScreenInfo[]
    options: ExportZipOptions
    signal?: AbortSignal
    onProgress?: (progress: ExportProgressEvent) => void
  }): Promise<Buffer> {
    const { rootPath, projectName, locale, screens, options, signal, onProgress } = params
    const total = screens.length
    const entries: ZipEntry[] = []
    const collectedAssets = new Set<string>()
    const summaries: HandoffScreenSummary[] = []
    const usedSlugs = new Set<string>()

    const getUniqueSlug = (screen: ScreenInfo) => {
      const base = makeSafeScreenFileSlug(screen)
      let slug = base
      let i = 2
      while (usedSlugs.has(slug.toLowerCase())) {
        slug = `${base}-${i}`
        i += 1
      }
      usedSlugs.add(slug.toLowerCase())
      return slug
    }

    const needBrowser = options.includePng || options.includeSvg
    const resolvedRoot = path.resolve(rootPath)
    const realRootPath = await fs.realpath(resolvedRoot).catch(() => resolvedRoot)
    const htmlCache: StandaloneHtmlCache = { files: new Map(), realRootPath }

    const renderMap = new Map<string, { png?: Buffer; svg?: Buffer }>()
    let completedCount = 0

    if (needBrowser && screens.length > 0) {
      const [matFontB64, assetsSig] = await Promise.all([
        options.includeSvg ? this.readOptionalMaterialFontBase64(rootPath) : Promise.resolve(''),
        this.computeAssetsSignature(rootPath),
      ])

      interface RenderTask {
        screen: ScreenInfo
        needPng: boolean
        needSvg: boolean
        pngKey: string | null
        svgKey: string | null
      }

      const pendingTasks: RenderTask[] = []

      for (const screen of screens) {
        if (signal?.aborted) throw new ExportCanceledError()
        const rendered: { png?: Buffer; svg?: Buffer } = {}
        let needPng = options.includePng
        let needSvg = options.includeSvg
        let pngKey: string | null = null
        let svgKey: string | null = null

        if (needPng) {
          pngKey = await this.computeRenderCacheKey(
            rootPath,
            screen,
            assetsSig,
            { format: 'png', scale: options.pngScale },
            htmlCache,
          )
          const hit = pngKey ? this.getCachedBuffer(pngKey) : null
          if (hit) {
            rendered.png = hit
            needPng = false
          }
        }
        if (needSvg) {
          svgKey = await this.computeRenderCacheKey(
            rootPath,
            screen,
            assetsSig,
            { format: 'svg', scale: 1 },
            htmlCache,
          )
          const hit = svgKey ? this.getCachedBuffer(svgKey) : null
          if (hit) {
            rendered.svg = hit
            needSvg = false
          }
        }

        renderMap.set(screen.id, rendered)
        if (needPng || needSvg) {
          pendingTasks.push({ screen, needPng, needSvg, pngKey, svgKey })
        } else {
          completedCount += 1
          onProgress?.({
            kind: 'zip',
            phase: 'rendering',
            current: completedCount,
            total,
            screenTitle: screen.title,
            cached: true,
          })
        }
      }

      if (pendingTasks.length > 0) {
        let nextIndex = 0
        const runWorker = async (win: BrowserWindow): Promise<void> => {
          while (nextIndex < pendingTasks.length) {
            if (signal?.aborted) throw new ExportCanceledError()
            const task = pendingTasks[nextIndex]
            nextIndex += 1
            onProgress?.({
              kind: 'zip',
              phase: 'rendering',
              current: completedCount,
              total,
              screenTitle: task.screen.title,
              cached: false,
            })
            const captured = await this.captureCombinedSvgAndPng(win, task.screen, {
              needPng: task.needPng,
              needSvg: task.needSvg,
              pngScale: options.pngScale,
              matFontB64,
            })
            if (signal?.aborted) throw new ExportCanceledError()
            const existing = renderMap.get(task.screen.id) ?? {}
            if (captured.png) {
              existing.png = captured.png
              if (task.pngKey) this.putCachedBuffer(task.pngKey, captured.png)
            }
            if (captured.svg) {
              existing.svg = captured.svg
              if (task.svgKey) this.putCachedBuffer(task.svgKey, captured.svg)
            }
            renderMap.set(task.screen.id, existing)
            completedCount += 1
            onProgress?.({
              kind: 'zip',
              phase: 'rendering',
              current: completedCount,
              total,
              screenTitle: task.screen.title,
              cached: false,
            })
          }
        }

        const useTwoWorkers =
          pendingTasks.length >= 3 && !(options.includePng && options.pngScale >= 3)
        const firstScreen = pendingTasks[0].screen
        if (useTwoWorkers) {
          const secondScreen = pendingTasks[1].screen
          await this.withWarmOffscreenWindow(firstScreen.width, firstScreen.height, async (win1) => {
            await this.withTemporaryOffscreenWindow(
              secondScreen.width,
              secondScreen.height,
              async (win2) => {
                await Promise.all([runWorker(win1), runWorker(win2)])
              },
            )
          })
        } else {
          await this.withWarmOffscreenWindow(firstScreen.width, firstScreen.height, (win) =>
            runWorker(win),
          )
        }
      }
    }

    if (signal?.aborted) throw new ExportCanceledError()
    onProgress?.({
      kind: 'zip',
      phase: 'packaging',
      current: total,
      total,
    })

    const standaloneHtmlResults = options.includeHtml
      ? await Promise.all(
          screens.map((screen) => buildStandaloneHtml(rootPath, screen.relativePath, htmlCache)),
        )
      : []

    if (signal?.aborted) throw new ExportCanceledError()

    for (let idx = 0; idx < screens.length; idx += 1) {
      const screen = screens[idx]
      const slug = getUniqueSlug(screen)
      const files: string[] = []
      const rendered = renderMap.get(screen.id)

      if (options.includePng && rendered?.png) {
        const pngName = `${slug}@${options.pngScale}x.png`
        entries.push({ name: pngName, data: rendered.png })
        files.push(pngName)
      }

      if (options.includeHtml) {
        const standalone = standaloneHtmlResults[idx]
        if (standalone) {
          for (const asset of standalone.assetFiles) collectedAssets.add(asset)
          const htmlName = `${slug}.html`
          entries.push({ name: htmlName, data: standalone.html })
          files.push(htmlName)
        }
      }

      if (options.includeSvg && rendered?.svg) {
        const svgName = `${slug}.svg`
        entries.push({ name: svgName, data: rendered.svg })
        files.push(svgName)
      }

      summaries.push({ screen, slug, files })
    }

    const sortedAssets = [...collectedAssets].sort()
    const assetDataList = await Promise.all(
      sortedAssets.map(async (assetRel) => {
        const fullAssetPath = path.resolve(rootPath, 'assets', assetRel)
        try {
          const stat = await fs.stat(fullAssetPath)
          if (stat.isFile()) {
            const data = await fs.readFile(fullAssetPath)
            return { name: `assets/${assetRel}`, data }
          }
        } catch {
          // skip missing asset
        }
        return null
      }),
    )
    for (const item of assetDataList) {
      if (item) entries.push(item)
    }

    if (options.includeHandoffMd) {
      const tokens = await extractCssTokens(rootPath)
      const md = buildHandoffMarkdown({
        projectName,
        locale,
        screens: summaries,
        pngScale: options.pngScale,
        tokens,
        assetFiles: sortedAssets,
      })
      entries.push({ name: 'HANDOFF.md', data: md })
    }

    await yieldEventLoop()
    if (signal?.aborted) throw new ExportCanceledError()
    return createZipBuffer(entries)
  }
}
