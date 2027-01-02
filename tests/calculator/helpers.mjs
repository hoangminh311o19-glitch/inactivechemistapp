import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const PROJECT_ROOT = path.resolve(__dirname, '../..')
export const CALC_DIR = path.join(PROJECT_ROOT, 'src/components/widgets/calculator')

const pureJiti = createJiti(import.meta.url, {
  moduleCache: true,
})

let uiJitiInstance = null

export function installBrowserShim() {
  const storageMap = new Map()
  const localStorageShim = {
    getItem: (k) => (storageMap.has(String(k)) ? storageMap.get(String(k)) : null),
    setItem: (k, v) => {
      storageMap.set(String(k), String(v))
    },
    removeItem: (k) => {
      storageMap.delete(String(k))
    },
    clear: () => {
      storageMap.clear()
    },
    get length() {
      return storageMap.size
    },
    key: (i) => Array.from(storageMap.keys())[i] ?? null,
  }

  if (typeof globalThis.window === 'undefined') {
    Object.defineProperty(globalThis, 'localStorage', {
      value: localStorageShim,
      configurable: true,
      writable: true,
    })
    globalThis.window = {
      innerWidth: 1280,
      innerHeight: 800,
      localStorage: localStorageShim,
      addEventListener: () => {},
      removeEventListener: () => {},
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      requestAnimationFrame: (cb) => setTimeout(cb, 0),
      cancelAnimationFrame: (id) => clearTimeout(id),
    }
  } else {
    if (!globalThis.window.localStorage) globalThis.window.localStorage = localStorageShim
    if (!globalThis.window.addEventListener) globalThis.window.addEventListener = () => {}
    if (!globalThis.window.removeEventListener) globalThis.window.removeEventListener = () => {}
  }

  if (typeof globalThis.document === 'undefined') {
    globalThis.document = {
      activeElement: null,
      createElement: () => ({
        style: {},
        setAttribute: () => {},
        appendChild: () => {},
        remove: () => {},
        getBoundingClientRect: () => ({ width: 100, height: 40 }),
        getContext: () => null,
      }),
      head: { appendChild: () => {} },
      body: { appendChild: () => {} },
      fonts: { ready: Promise.resolve() },
      querySelector: () => null,
      querySelectorAll: () => [],
    }
  }

  if (typeof globalThis.requestAnimationFrame === 'undefined') {
    globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0)
    globalThis.cancelAnimationFrame = (id) => clearTimeout(id)
  }
}

function getUiJiti() {
  if (uiJitiInstance) return uiJitiInstance
  installBrowserShim()

  const boardApiStub = {
    setBoardApi: () => {},
    inkColor: () => '#1e1e1e',
    getViewport: () => ({ scrollX: 0, scrollY: 0, zoom: 1, width: 1280, height: 800 }),
    insertText: () => true,
    insertImage: () => true,
    insertImageAt: () => 'stub-file-id',
    insertLabwareImage: () => 'stub-element-id',
    updateLabwareElement: () => true,
    setBoardStrokeColor: () => true,
    setBoardFillColor: () => true,
    centerViewportOnRect: () => true,
    activateBoardTool: () => true,
    applyPenPreset: () => true,
    resetBoardCanvas: () => true,
    getActiveStrokeStyle: () => ({
      strokeColor: '#1e1e1e',
      strokeWidth: 0.5,
      opacity: 100,
      strokeStyle: 'solid',
    }),
    commitDirectFreedrawStroke: () => true,
    isBoardTextEditing: () => false,
    isBoardEditingOrSelected: () => false,
    undoBoard: () => true,
    redoBoard: () => true,
    scrollBoardBy: () => true,
    setBoardScroll: () => true,
    setBoardViewport: () => true,
    selectAllBoardElements: () => true,
    focusPageCenter: () => true,
    initBoardHistory: () => {},
    recordBoardHistory: () => {},
  }

  const katexImageStub = {
    ensureKatexStyle: () => {},
    toTex: (input) => (input.includes('\\') ? input : `\\ce{${input}}`),
    renderHtml: (tex) => `<span>${tex}</span>`,
    renderFormulaImage: async () => ({
      dataURL: 'data:image/png;base64,iVBORw0KGgo=',
      mimeType: 'image/png',
      width: 120,
      height: 48,
    }),
  }

  uiJitiInstance = createJiti(import.meta.url, {
    moduleCache: true,
    jsx: { runtime: 'automatic' },
    virtualModules: {
      'katex/dist/katex.min.css': {},
      'katex/dist/katex.min.css?inline': '',
      './index.css': {},
      '../canvas/boardApi': boardApiStub,
      '../../canvas/boardApi': boardApiStub,
      '../../../components/canvas/boardApi': boardApiStub,
      '../katexImage': katexImageStub,
      './katexImage': katexImageStub,
      '@excalidraw/excalidraw': {
        CaptureUpdateAction: { IMMEDIATELY: 'IMMEDIATELY', NEVER: 'NEVER' },
        convertToExcalidrawElements: (els) => els,
      },
      '@excalidraw/excalidraw/types': {},
    },
  })
  return uiJitiInstance
}

/**
 * Load a pure Milestone 1 engine module (no React/DOM/CSS stubs).
 * @param {string} fileName e.g. 'mathEngine.ts'
 */
export async function loadPureModule(fileName) {
  const fullPath = path.join(CALC_DIR, fileName)
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing pure calculator module: ${fullPath}`)
  }
  return pureJiti.import(fullPath)
}

/**
 * Load a UI or store module relative to `src/` with Node SSR & stub support.
 * @param {string} relFromSrc e.g. 'store/useAppStore.ts' or 'components/widgets/calculator/CasioCalculatorModal.tsx'
 */
export async function loadUiModule(relFromSrc) {
  const fullPath = path.join(PROJECT_ROOT, 'src', relFromSrc)
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing UI/store module: ${fullPath}`)
  }
  return getUiJiti().import(fullPath)
}

export function assertApprox(actual, expected, tol = 1e-9, label = '') {
  assert.equal(typeof actual, 'number', `${label} expected number, got ${typeof actual}`)
  assert.ok(Number.isFinite(actual), `${label} expected finite number, got ${actual}`)
  const diff = Math.abs(actual - expected)
  assert.ok(
    diff <= tol,
    `${label} expected ${expected} ± ${tol}, got ${actual} (diff=${diff})`,
  )
}

export function dispatchActions(applyEditorAction, initialState, actions) {
  let state = initialState
  for (const action of actions) {
    state = applyEditorAction(state, action)
    assertCursorValid(state)
  }
  return state
}

export function assertCursorValid(state) {
  assert.ok(state && Array.isArray(state.seq), 'EditorState.seq must be an array')
  assert.ok(state.cursor && Array.isArray(state.cursor.segments), 'EditorState.cursor.segments must be an array')
  let seq = state.seq
  for (const seg of state.cursor.segments) {
    assert.ok(
      Number.isInteger(seg.nodeIndex) && seg.nodeIndex >= 0 && seg.nodeIndex < seq.length,
      `Cursor segment nodeIndex ${seg.nodeIndex} out of bounds [0, ${seq.length})`,
    )
    const node = seq[seg.nodeIndex]
    assert.ok(node && typeof node === 'object', 'Target cursor node missing')
    const nextSeq = node[seg.slot]
    assert.ok(
      Array.isArray(nextSeq),
      `Cursor slot "${seg.slot}" is not an ExprSequence on node kind "${node.kind}"`,
    )
    seq = nextSeq
  }
  assert.ok(
    Number.isInteger(state.cursor.offset) &&
      state.cursor.offset >= 0 &&
      state.cursor.offset <= seq.length,
    `Cursor offset ${state.cursor.offset} out of bounds [0, ${seq.length}]`,
  )
}

export function walkFiles(dir, exts) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts))
    } else if (!exts || exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}
