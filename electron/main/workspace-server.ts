import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { resolveHtmlIncludes } from './include-resolver'

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
}

const BRIDGE_SCRIPT_SOURCE = `(() => {
  if (window.__UIFLOW_BRIDGE_INSTALLED__) return;
  window.__UIFLOW_BRIDGE_INSTALLED__ = true;

  const params = new URLSearchParams(window.location.search);
  const screenId = params.get('uiflowScreenId') || '';
  let previewMode = params.get('uiflowPreview') === '1';

  const SEMANTIC_TAGS = new Set([
    'HEADER', 'NAV', 'MAIN', 'ASIDE', 'SECTION', 'ARTICLE', 'FOOTER',
    'FORM', 'TABLE', 'BUTTON', 'A', 'H1', 'H2', 'H3', 'H4', 'IMG', 'SVG', 'DIALOG'
  ]);

  function getElementLabel(el) {
    const explicit = el.getAttribute('data-layer');
    if (explicit && explicit.trim()) return explicit.trim();
    const aria = el.getAttribute('aria-label');
    if (aria && aria.trim()) return aria.trim();
    if (el.id) return '#' + el.id;
    const tag = el.tagName.toLowerCase();
    const text = (el.textContent || '').replace(/\\s+/g, ' ').trim();
    if ((tag === 'button' || tag === 'a' || /^h[1-4]$/.test(tag)) && text) {
      return text.length > 36 ? text.slice(0, 36) + '…' : text;
    }
    return tag;
  }

  function isVisibleElement(el) {
    if (el.getAttribute('data-uiflow-hidden') === '1') return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  }

  function getElementByPath(nodePath) {
    if (!nodePath || !document.body) return null;
    const parts = String(nodePath).split('.').map((p) => Number.parseInt(p, 10));
    let current = document.body;
    for (let i = 0; i < parts.length; i += 1) {
      const idx = parts[i];
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.children.length) return null;
      current = current.children[idx];
    }
    return current;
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

  function measureRect(el) {
    const rect = el.getBoundingClientRect();
    return {
      x: Math.round(rect.left),
      y: Math.round(rect.top),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  }

  function getIncludeSource(el) {
    const inc = el.closest('[data-uiflow-include]');
    return inc ? (inc.getAttribute('data-uiflow-include') || undefined) : undefined;
  }

  function buildLayerTree(root, pathPrefix, depth) {
    if (!root || depth > 8) return [];
    const nodes = [];
    const children = root.children;
    for (let i = 0; i < children.length; i += 1) {
      const el = children[i];
      if (!(el instanceof HTMLElement || el instanceof SVGElement)) continue;
      if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK') continue;
      const nodePath = pathPrefix ? pathPrefix + '.' + i : String(i);
      const hasExplicitLayer = el.hasAttribute('data-layer') || el.hasAttribute('data-uiflow-include');
      const isSemantic = SEMANTIC_TAGS.has(el.tagName);
      const childNodes = buildLayerTree(el, nodePath, depth + 1);
      if (hasExplicitLayer || isSemantic || childNodes.length > 0) {
        if (hasExplicitLayer || isSemantic) {
          const text = (el.textContent || '').replace(/\\s+/g, ' ').trim();
          const fromInclude = getIncludeSource(el);
          nodes.push({
            path: nodePath,
            tag: el.tagName.toLowerCase(),
            label: getElementLabel(el),
            explicit: hasExplicitLayer,
            visible: isVisibleElement(el),
            fromInclude,
            rect: measureRect(el),
            textPreview: text ? text.slice(0, 80) : undefined,
            children: childNodes,
          });
        } else {
          for (let j = 0; j < childNodes.length; j += 1) {
            nodes.push(childNodes[j]);
          }
        }
      }
    }
    return nodes;
  }

  function postToParent(payload) {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ source: 'uiflow-bridge', screenId, ...payload }, '*');
    }
  }

  let sendLayersTimer = null;

  function sendLayers() {
    if (sendLayersTimer) {
      clearTimeout(sendLayersTimer);
      sendLayersTimer = null;
    }
    const tree = buildLayerTree(document.body, '', 0);
    postToParent({ type: 'layers', layers: tree });
  }

  function scheduleSendLayers(delayMs) {
    if (sendLayersTimer) clearTimeout(sendLayersTimer);
    sendLayersTimer = setTimeout(() => {
      sendLayersTimer = null;
      sendLayers();
    }, delayMs);
  }

  function rgbToHex(raw) {
    if (!raw || raw === 'transparent' || raw === 'none') return 'transparent';
    if (raw.startsWith('#')) return raw.toLowerCase();
    const m = raw.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/i);
    if (!m) return raw;
    if (m[4] !== undefined && parseFloat(m[4]) <= 0.001) return 'transparent';
    return '#' + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('');
  }

  function isElementTextEditable(el) {
    if (!(el instanceof HTMLElement)) return false;
    const tag = el.tagName.toUpperCase();
    if (tag === 'IMG' || tag === 'SVG' || tag === 'INPUT' || tag === 'HR' || tag === 'BR') return false;
    if (el.children.length === 0) return true;
    return false;
  }

  function readElementStyles(el, nodePath) {
    const cs = window.getComputedStyle(el);
    const parent = el.parentElement;
    const parentCs = parent ? window.getComputedStyle(parent) : null;
    const parentDisplay = parentCs ? parentCs.display : '';
    const siblingIndex = parent ? Array.prototype.indexOf.call(parent.children, el) : 0;
    const siblingCount = parent ? parent.children.length : 1;
    const canReorder =
      (parentDisplay.includes('flex') || parentDisplay.includes('grid')) && siblingCount > 1;
    const editable = isElementTextEditable(el);

    return {
      path: nodePath,
      tag: el.tagName.toLowerCase(),
      label: getElementLabel(el),
      fromInclude: getIncludeSource(el),
      rect: measureRect(el),
      visible: isVisibleElement(el),
      textContent: editable ? (el.textContent || '') : '',
      isTextEditable: editable,
      fontFamily: cs.fontFamily || '',
      fontSize: String(Math.round(parseFloat(cs.fontSize) || 14)),
      fontWeight: cs.fontWeight || '400',
      lineHeight: cs.lineHeight === 'normal' ? 'normal' : String(Number(parseFloat(cs.lineHeight).toFixed(1))),
      textAlign: cs.textAlign || 'left',
      color: rgbToHex(cs.color),
      backgroundColor: rgbToHex(cs.backgroundColor),
      borderRadius: String(Math.round(parseFloat(cs.borderTopLeftRadius) || 0)),
      borderWidth: String(Math.round(parseFloat(cs.borderTopWidth) || 0)),
      borderColor: rgbToHex(cs.borderTopColor),
      padding: cs.padding || '0px',
      gap: cs.gap === 'normal' ? '0px' : (cs.gap || '0px'),
      opacity: String(Math.round((parseFloat(cs.opacity) || 1) * 100)),
      display: cs.display || 'block',
      parentDisplay,
      siblingIndex,
      siblingCount,
      canReorder,
    };
  }

  let activeInlineEditEl = null;

  function startInlineTextEdit(el, nodePath) {
    if (!(el instanceof HTMLElement) || !isElementTextEditable(el)) return;
    if (activeInlineEditEl && activeInlineEditEl !== el) {
      activeInlineEditEl.blur();
    }
    const originalText = el.textContent || '';
    activeInlineEditEl = el;
    el.setAttribute('contenteditable', 'true');
    el.style.outline = '2px solid #0d99ff';
    el.style.outlineOffset = '2px';
    el.focus();

    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }

    let finished = false;
    function finish(commit) {
      if (finished) return;
      finished = true;
      el.removeAttribute('contenteditable');
      el.style.outline = '';
      el.style.outlineOffset = '';
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('keydown', onKeyDown);
      if (activeInlineEditEl === el) activeInlineEditEl = null;
      if (commit) {
        const nextText = el.textContent || '';
        postToParent({
          type: 'inline-edit-commit',
          path: nodePath,
          text: nextText,
          styles: readElementStyles(el, nodePath),
        });
        sendLayers();
      } else {
        el.textContent = originalText;
        postToParent({ type: 'inline-edit-cancel', path: nodePath });
      }
    }

    function onBlur() {
      finish(true);
    }

    function onKeyDown(ev) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        finish(false);
      } else if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        finish(true);
      }
    }

    el.addEventListener('blur', onBlur);
    el.addEventListener('keydown', onKeyDown);
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || msg.target !== 'uiflow-bridge') return;
    if (msg.type === 'set-preview-mode') {
      previewMode = Boolean(msg.enabled);
    } else if (msg.type === 'get-layers') {
      sendLayers();
    } else if (msg.type === 'get-element-styles') {
      const el = getElementByPath(msg.path);
      if (el) {
        postToParent({ type: 'element-styles', styles: readElementStyles(el, msg.path) });
      }
    } else if (msg.type === 'start-inline-edit') {
      const el = getElementByPath(msg.path);
      if (el) startInlineTextEdit(el, msg.path);
    } else if (msg.type === 'preview-patch') {
      const el = getElementByPath(msg.path);
      if (!el || !(el instanceof HTMLElement || el instanceof SVGElement)) return;
      const patch = msg.patch || {};
      if (patch.deleted) {
        el.remove();
        sendLayers();
        return;
      }
      if (patch.reorderDirection && el.parentElement) {
        const parent = el.parentElement;
        if (patch.reorderDirection === 'up' && el.previousElementSibling) {
          parent.insertBefore(el, el.previousElementSibling);
        } else if (patch.reorderDirection === 'down' && el.nextElementSibling) {
          parent.insertBefore(el.nextElementSibling, el);
        }
        const nextPath = getPathForElement(el);
        postToParent({ type: 'element-styles', styles: readElementStyles(el, nextPath) });
        sendLayers();
        return;
      }
      if (typeof patch.text === 'string' && isElementTextEditable(el)) {
        el.textContent = patch.text;
      }
      if (patch.styles && typeof patch.styles === 'object') {
        for (const [prop, val] of Object.entries(patch.styles)) {
          if (typeof val === 'string') {
            el.style.setProperty(prop, val);
          }
        }
      }
      if (typeof patch.visible === 'boolean') {
        if (!patch.visible) {
          if (el.getAttribute('data-uiflow-hidden') !== '1') {
            el.setAttribute('data-uiflow-prev-display', el.style.display || '');
          }
          el.setAttribute('data-uiflow-hidden', '1');
          el.style.display = 'none';
        } else {
          const prev = el.getAttribute('data-uiflow-prev-display') || '';
          el.removeAttribute('data-uiflow-hidden');
          el.removeAttribute('data-uiflow-prev-display');
          el.style.display = prev;
        }
      }
      postToParent({ type: 'element-styles', styles: readElementStyles(el, msg.path) });
      if (typeof patch.visible === 'boolean') {
        sendLayers();
      } else {
        scheduleSendLayers(200);
      }
    } else if (msg.type === 'hit-test') {
      const raw = document.elementFromPoint(Number(msg.x) || 0, Number(msg.y) || 0);
      let candidate = raw instanceof Element ? raw : null;
      if (candidate && candidate.closest('svg') && candidate.tagName.toLowerCase() !== 'svg') {
        candidate = candidate.closest('svg');
      }
      if (candidate && !msg.deep) {
        const layerAncestor = candidate.closest('[data-layer]');
        if (layerAncestor) candidate = layerAncestor;
      }
      if (!candidate || candidate === document.body || candidate === document.documentElement) {
        postToParent({ type: 'hit-result', requestId: msg.requestId, layer: null });
        return;
      }
      const nodePath = getPathForElement(candidate);
      if (!nodePath) {
        postToParent({ type: 'hit-result', requestId: msg.requestId, layer: null });
        return;
      }
      postToParent({
        type: 'hit-result',
        requestId: msg.requestId,
        layer: {
          screenId,
          path: nodePath,
          tag: candidate.tagName.toLowerCase(),
          label: getElementLabel(candidate),
          fromInclude: getIncludeSource(candidate),
          visible: isVisibleElement(candidate),
          rect: measureRect(candidate),
        },
      });
    } else if (msg.type === 'toggle-visibility') {
      const el = getElementByPath(msg.path);
      if (el instanceof HTMLElement || el instanceof SVGElement) {
        const shouldShow = Boolean(msg.visible);
        if (!shouldShow) {
          if (el.getAttribute('data-uiflow-hidden') !== '1') {
            el.setAttribute('data-uiflow-prev-display', el.style.display || '');
          }
          el.setAttribute('data-uiflow-hidden', '1');
          el.style.display = 'none';
        } else {
          const prev = el.getAttribute('data-uiflow-prev-display') || '';
          el.removeAttribute('data-uiflow-hidden');
          el.removeAttribute('data-uiflow-prev-display');
          el.style.display = prev;
        }
        sendLayers();
      }
    } else if (msg.type === 'get-layer-rect') {
      const el = getElementByPath(msg.path);
      if (el) {
        postToParent({
          type: 'layer-rect',
          path: msg.path,
          rect: measureRect(el),
          visible: isVisibleElement(el),
        });
      }
    }
  });

  document.addEventListener('click', (event) => {
    if (!previewMode) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const linkEl = target.closest('[data-uiflow-link], a[href]');
    if (!linkEl) return;
    const href = linkEl.getAttribute('data-uiflow-link') || linkEl.getAttribute('href');
    if (!href || href.startsWith('#') || /^https?:\\/\\//i.test(href) || href.startsWith('mailto:')) {
      return;
    }
    event.preventDefault();
    postToParent({ type: 'navigate', href });
  }, true);

  function notifyReady() {
    postToParent({
      type: 'ready',
      title: document.title || '',
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
    });
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(notifyReady, 0);
  } else {
    window.addEventListener('DOMContentLoaded', notifyReady, { once: true });
  }
})();
`

export function injectBridgeScript(html: string, bridgeScriptUrl: string): string {
  const scriptTag = `<script src="${bridgeScriptUrl}" data-uiflow-bridge="1"></script>`
  const bodyCloseIndex = html.toLowerCase().lastIndexOf('</body>')
  if (bodyCloseIndex !== -1) {
    return `${html.slice(0, bodyCloseIndex)}${scriptTag}\n${html.slice(bodyCloseIndex)}`
  }
  const htmlCloseIndex = html.toLowerCase().lastIndexOf('</html>')
  if (htmlCloseIndex !== -1) {
    return `${html.slice(0, htmlCloseIndex)}${scriptTag}\n${html.slice(htmlCloseIndex)}`
  }
  return `${html}\n${scriptTag}`
}

function isPathInsideRoot(rootPath: string, candidatePath: string): boolean {
  const relative = path.relative(rootPath, candidatePath)
  if (!relative) return true
  return !relative.startsWith('..') && !path.isAbsolute(relative)
}

async function isRealPathInsideRoot(
  rootPath: string,
  candidatePath: string,
  cachedRealRoot?: string | null,
): Promise<boolean> {
  if (!isPathInsideRoot(rootPath, candidatePath)) return false
  try {
    const realRoot = cachedRealRoot ?? (await fs.realpath(rootPath))
    const realCandidate = await fs.realpath(candidatePath)
    return isPathInsideRoot(realRoot, realCandidate)
  } catch {
    return false
  }
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export class WorkspaceServer {
  private server: http.Server | null = null
  private appServer: http.Server | null = null
  private port = 0
  private appPort = 0
  private rootPath: string | null = null
  private realRootPath: string | null = null
  private appDistDir: string | null = null
  private realAppDistDir: string | null = null
  private token = crypto.randomBytes(16).toString('hex')
  private readonly appToken = crypto.randomBytes(16).toString('hex')

  setAppDistDir(distDir: string | null): void {
    this.appDistDir = distDir ? path.resolve(distDir) : null
    this.realAppDistDir = null
  }

  getAppEntryUrl(params?: { theme?: string; locale?: string }): string {
    if (!this.appPort) return ''
    const query = new URLSearchParams()
    if (params?.theme) query.set('theme', params.theme)
    if (params?.locale) query.set('locale', params.locale)
    const qs = query.toString()
    return `http://127.0.0.1:${this.appPort}/__uiflow_app__/${this.appToken}/index.html${qs ? `?${qs}` : ''}`
  }

  async start(): Promise<void> {
    if (!this.server) {
      this.server = http.createServer((req, res) => {
        void this.handleWorkspaceRequest(req, res)
      })
      this.port = await new Promise<number>((resolve, reject) => {
        this.server!.once('error', reject)
        this.server!.listen(0, '127.0.0.1', () => {
          const address = this.server!.address() as AddressInfo | null
          if (!address) {
            reject(new Error('Failed to bind workspace HTTP server'))
            return
          }
          resolve(address.port)
        })
      })
    }

    if (!this.appServer) {
      this.appServer = http.createServer((req, res) => {
        void this.handleAppRequest(req, res)
      })
      this.appPort = await new Promise<number>((resolve, reject) => {
        this.appServer!.once('error', reject)
        this.appServer!.listen(0, '127.0.0.1', () => {
          const address = this.appServer!.address() as AddressInfo | null
          if (!address) {
            reject(new Error('Failed to bind app HTTP server'))
            return
          }
          resolve(address.port)
        })
      })
    }
  }

  setRootPath(rootPath: string | null): string {
    this.rootPath = rootPath ? path.resolve(rootPath) : null
    this.realRootPath = null
    this.token = crypto.randomBytes(16).toString('hex')
    return this.getBaseUrl()
  }

  private async getRealRootPath(): Promise<string | null> {
    if (!this.rootPath) return null
    if (this.realRootPath) return this.realRootPath
    this.realRootPath = await fs.realpath(this.rootPath).catch(() => this.rootPath)
    return this.realRootPath
  }

  private async getRealAppDistDir(): Promise<string | null> {
    if (!this.appDistDir) return null
    if (this.realAppDistDir) return this.realAppDistDir
    this.realAppDistDir = await fs.realpath(this.appDistDir).catch(() => this.appDistDir)
    return this.realAppDistDir
  }

  getBaseUrl(): string {
    if (!this.port) return ''
    return `http://127.0.0.1:${this.port}/${this.token}`
  }

  buildScreenUrl(relativePath: string, screenId: string): string {
    const encodedPath = relativePath
      .replace(/\\/g, '/')
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/')
    return `${this.getBaseUrl()}/${encodedPath}?uiflowScreenId=${encodeURIComponent(screenId)}`
  }

  async stop(): Promise<void> {
    const servers: http.Server[] = []
    if (this.server) {
      servers.push(this.server)
      this.server = null
      this.port = 0
    }
    if (this.appServer) {
      servers.push(this.appServer)
      this.appServer = null
      this.appPort = 0
    }
    await Promise.all(
      servers.map(
        (srv) =>
          new Promise<void>((resolve) => {
            srv.close(() => resolve())
          }),
      ),
    )
  }

  /**
   * Dedicated loopback origin for the privileged Electron renderer bundle.
   * Separated by port from workspace artboards so user HTML scripts can never
   * access window.parent.uiflow even with allow-scripts allow-same-origin.
   */
  private async handleAppRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(405)
      res.end('Method Not Allowed')
      return
    }

    const parsedUrl = new URL(req.url, `http://127.0.0.1:${this.appPort || 80}`)
    const appPrefix = `/__uiflow_app__/${this.appToken}/`
    if (!parsedUrl.pathname.startsWith(appPrefix)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    if (!this.appDistDir) {
      res.writeHead(404)
      res.end('Renderer bundle not configured')
      return
    }

    const appRel = parsedUrl.pathname.slice(appPrefix.length) || 'index.html'
    let decodedAppRel: string
    try {
      decodedAppRel = appRel
        .split('/')
        .map((segment) => decodeURIComponent(segment))
        .join(path.sep)
    } catch {
      res.writeHead(400)
      res.end('Bad Request')
      return
    }

    const appTarget = path.resolve(this.appDistDir, decodedAppRel)
    if (!isPathInsideRoot(this.appDistDir, appTarget)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    try {
      const stat = await fs.stat(appTarget)
      if (!stat.isFile()) {
        res.writeHead(404)
        res.end('Not Found')
        return
      }
      const cachedRealAppRoot = await this.getRealAppDistDir()
      if (!(await isRealPathInsideRoot(this.appDistDir, appTarget, cachedRealAppRoot))) {
        res.writeHead(403)
        res.end('Forbidden')
        return
      }
      const ext = path.extname(appTarget).toLowerCase()
      const contentType = MIME_TYPES[ext] ?? 'application/octet-stream'
      const isHashedAsset = appRel.startsWith('assets/')
      const data = await fs.readFile(appTarget)
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': data.byteLength,
        'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-store',
      })
      res.end(req.method === 'HEAD' ? undefined : data)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      res.writeHead(code === 'ENOENT' ? 404 : 500)
      res.end(code === 'ENOENT' ? 'Not Found' : 'Internal Server Error')
    }
  }

  private async handleWorkspaceRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(405)
      res.end('Method Not Allowed')
      return
    }

    const parsedUrl = new URL(req.url, `http://127.0.0.1:${this.port || 80}`)

    const expectedPrefix = `/${this.token}/`
    if (!parsedUrl.pathname.startsWith(expectedPrefix)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }

    const relativeUrlPath = parsedUrl.pathname.slice(expectedPrefix.length)

    if (relativeUrlPath === '__uiflow__/bridge.js') {
      res.writeHead(200, {
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
        Expires: '0',
      })
      res.end(req.method === 'HEAD' ? undefined : BRIDGE_SCRIPT_SOURCE)
      return
    }

    if (!this.rootPath) {
      res.writeHead(404)
      res.end('No active workspace')
      return
    }

    let decodedRelative: string
    try {
      decodedRelative = relativeUrlPath
        .split('/')
        .map((segment) => decodeURIComponent(segment))
        .join(path.sep)
    } catch {
      res.writeHead(400)
      res.end('Bad Request')
      return
    }

    const targetPath = path.resolve(this.rootPath, decodedRelative)
    if (!isPathInsideRoot(this.rootPath, targetPath)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }

    try {
      const stat = await fs.stat(targetPath)
      if (!stat.isFile()) {
        res.writeHead(404)
        res.end('Not Found')
        return
      }
      const cachedRealRoot = await this.getRealRootPath()
      if (!(await isRealPathInsideRoot(this.rootPath, targetPath, cachedRealRoot))) {
        res.writeHead(403)
        res.end('Forbidden')
        return
      }

      const ext = path.extname(targetPath).toLowerCase()
      const contentType = MIME_TYPES[ext] ?? 'application/octet-stream'
      const isRaw = parsedUrl.searchParams.get('raw') === '1'

      if (ext === '.html' || ext === '.htm') {
        const rawHtml = await fs.readFile(targetPath, 'utf8')
        const rawHistoryBase = parsedUrl.searchParams.get('historyBase')
        let safeHistoryBase: string | null = null
        let includeSourcePath = targetPath

        if (rawHistoryBase) {
          const candidateHistoryPath = path.resolve(this.rootPath, rawHistoryBase)
          if (isPathInsideRoot(this.rootPath, candidateHistoryPath)) {
            safeHistoryBase = path
              .relative(this.rootPath, candidateHistoryPath)
              .replace(/\\/g, '/')
            includeSourcePath = candidateHistoryPath
          }
        }

        const resolved = await resolveHtmlIncludes(rawHtml, includeSourcePath, this.rootPath, {
          markIncludeRoots: !isRaw,
          realRootPath: cachedRealRoot ?? undefined,
        })
        let finalHtml = resolved.html
        if (safeHistoryBase) {
          const origDir = path.posix.dirname(safeHistoryBase)
          const encodedDir =
            origDir && origDir !== '.'
              ? origDir
                  .split('/')
                  .filter(Boolean)
                  .map((seg) => encodeURIComponent(seg))
                  .join('/')
              : ''
          const baseHref = encodedDir ? `/${this.token}/${encodedDir}/` : `/${this.token}/`
          const baseTag = `<base href="${escapeHtmlAttr(baseHref)}">`
          if (/<head\b[^>]*>/i.test(finalHtml)) {
            finalHtml = finalHtml.replace(/<head\b[^>]*>/i, (m) => `${m}\n${baseTag}`)
          } else {
            finalHtml = `${baseTag}\n${finalHtml}`
          }
        }
        if (!isRaw) {
          finalHtml = injectBridgeScript(finalHtml, `/${this.token}/__uiflow__/bridge.js`)
        }
        const body = Buffer.from(finalHtml, 'utf8')
        res.writeHead(200, {
          'Content-Type': contentType,
          'Content-Length': body.byteLength,
          'Cache-Control': 'no-store, no-cache, must-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        })
        res.end(req.method === 'HEAD' ? undefined : body)
        return
      }

      // Use ETag + no-cache so Chromium revalidates on reload (instant live-reload when CSS/images change)
      // while skipping disk reads and payload transfer via 304 for unchanged fonts, CSS, and images.
      const etag = `W/"${stat.size}-${Math.round(stat.mtimeMs)}"`
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, {
          'Cache-Control': 'no-cache',
          ETag: etag,
        })
        res.end()
        return
      }

      const data = await fs.readFile(targetPath)
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': data.byteLength,
        'Cache-Control': 'no-cache',
        ETag: etag,
      })
      res.end(req.method === 'HEAD' ? undefined : data)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      res.writeHead(code === 'ENOENT' ? 404 : 500)
      res.end(code === 'ENOENT' ? 'Not Found' : 'Internal Server Error')
    }
  }
}
