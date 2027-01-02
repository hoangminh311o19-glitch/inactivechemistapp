import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import ReactDOMServer from 'react-dom/server'
import { loadUiModule, PROJECT_ROOT, CALC_DIR, walkFiles } from './helpers.mjs'

test('R1: store Prep <-> Teach mode switch preserves pages, scene elements, and calculator widget state', async () => {
  const { useAppStore } = await loadUiModule('store/useAppStore.ts')
  const store = useAppStore.getState()

  // Seed a drawing scene on current page
  const pageId = store.currentPageId
  const sentinelElement = {
    id: 'test-ink-stroke-1',
    type: 'freedraw',
    x: 100,
    y: 120,
    width: 80,
    height: 40,
    points: [
      [0, 0],
      [80, 40],
    ],
  }
  store.saveScene(pageId, { elements: [sentinelElement], files: {} })
  const pageCountBefore = useAppStore.getState().pages.length

  // Open calculator in Prep mode
  if (useAppStore.getState().mode !== 'prep') {
    useAppStore.getState().setMode('prep')
  }
  if (useAppStore.getState().widget !== 'calculator') {
    useAppStore.getState().toggleWidget('calculator')
  }
  assert.equal(useAppStore.getState().mode, 'prep')
  assert.equal(useAppStore.getState().widget, 'calculator')

  // Switch Prep -> Teach
  useAppStore.getState().toggleMode()
  assert.equal(useAppStore.getState().mode, 'teach')
  assert.equal(useAppStore.getState().widget, 'calculator')
  assert.equal(useAppStore.getState().currentPageId, pageId)
  assert.equal(useAppStore.getState().pages.length, pageCountBefore)
  const activePageTeach = useAppStore.getState().pages.find((p) => p.id === pageId)
  assert.equal(activePageTeach.scene.elements.length, 1)
  assert.equal(activePageTeach.scene.elements[0].id, 'test-ink-stroke-1')

  // Switch Teach -> Prep
  useAppStore.getState().toggleMode()
  assert.equal(useAppStore.getState().mode, 'prep')
  assert.equal(useAppStore.getState().widget, 'calculator')
  const activePagePrep = useAppStore.getState().pages.find((p) => p.id === pageId)
  assert.equal(activePagePrep.scene.elements[0].id, 'test-ink-stroke-1')

  // Close and re-open calculator
  useAppStore.getState().closeWidget()
  assert.equal(useAppStore.getState().widget, null)
  useAppStore.getState().toggleWidget('calculator')
  assert.equal(useAppStore.getState().widget, 'calculator')
})

test('R1: WidgetButtons renders calculator button in both light (Teach) and dark (Prep) variants', async () => {
  const wbMod = await loadUiModule('components/widgets/WidgetButtons.tsx')
  const WidgetButtons = wbMod.default

  const darkHtml = ReactDOMServer.renderToStaticMarkup(React.createElement(WidgetButtons, { variant: 'dark' }))
  const lightHtml = ReactDOMServer.renderToStaticMarkup(React.createElement(WidgetButtons, { variant: 'light' }))

  assert.match(darkHtml, /Máy tính/)
  assert.match(darkHtml, /Alt \+ M/)
  assert.match(lightHtml, /Alt \+ M/)
})

test('R1 & R5: CasioCalculatorModal SSR renders cleanly via react-dom/server and local katex', async () => {
  const modalMod = await loadUiModule('components/widgets/calculator/CasioCalculatorModal.tsx')
  const CasioCalculatorModal = modalMod.default

  const html = ReactDOMServer.renderToStaticMarkup(React.createElement(CasioCalculatorModal))
  assert.ok(html.length > 200, 'Expected non-trivial SSR output from CasioCalculatorModal')
  assert.match(html, /Máy tính CASIO/)
  assert.match(html, /Deg|Rad/)
  assert.match(html, /katex/)

  // Verify calculatorState exports snapshot getter and preserves session state across mode switches
  const stateMod = await loadUiModule('components/widgets/calculator/calculatorState.ts')
  assert.equal(typeof stateMod.getCalculatorState, 'function')
  const snapBefore = stateMod.getCalculatorState()
  assert.ok(snapBefore && typeof snapBefore === 'object')

  const { useAppStore } = await loadUiModule('store/useAppStore.ts')
  useAppStore.getState().toggleMode()
  useAppStore.getState().closeWidget()
  useAppStore.getState().toggleWidget('calculator')
  const snapAfter = stateMod.getCalculatorState()
  assert.equal(snapAfter.angleUnit, snapBefore.angleUnit)
  assert.equal(snapAfter.mode, snapBefore.mode)
})

test('R5: M1 pure engine modules contain zero React/DOM/KaTeX/boardApi dependencies', () => {
  const pureFiles = ['types.ts', 'naturalDisplay.ts', 'mathEngine.ts', 'solvers.ts', 'graphMath.ts']
  const forbiddenPatterns = [
    /from\s+['"]react['"]/,
    /from\s+['"]react-dom/,
    /from\s+['"]katex/,
    /boardApi/,
    /\bwindow\b/,
    /\bdocument\b/,
  ]

  for (const file of pureFiles) {
    const full = path.join(CALC_DIR, file)
    assert.ok(fs.existsSync(full), `Missing M1 file: ${full}`)
    const raw = fs.readFileSync(full, 'utf8')
    const codeOnly = raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
    for (const pat of forbiddenPatterns) {
      assert.equal(pat.test(codeOnly), false, `Pure module ${file} matched forbidden pattern ${pat}`)
    }
  }
})

test('R5: calculator sources and built dist/ bundle contain zero external CDN or network URLs', () => {
  const benignUrlAllow = /^https?:\/\/(?:www\.w3\.org\/|localhost[:/])/i
  const findExternalUrls = (content) => {
    const matches = content.match(/https?:\/\/[^\s"'`)<>\\]+/gi) ?? []
    return matches.filter((u) => !benignUrlAllow.test(u))
  }

  // 1. Scan all calculator source files
  const calcSources = walkFiles(CALC_DIR, ['.ts', '.tsx'])
  assert.ok(calcSources.length >= 10, `Expected >= 10 calculator source files, found ${calcSources.length}`)
  for (const file of calcSources) {
    const extUrls = findExternalUrls(fs.readFileSync(file, 'utf8'))
    assert.deepEqual(extUrls, [], `External URL found in ${path.relative(PROJECT_ROOT, file)}: ${extUrls.join(', ')}`)
  }

  // 2. Scan dist/ (produced by npm.cmd run build)
  const distDir = path.join(PROJECT_ROOT, 'dist')
  const distIndex = path.join(distDir, 'index.html')
  const distWidgets = path.join(distDir, 'widgets.html')
  assert.ok(fs.existsSync(distIndex), 'dist/index.html missing — run `npm.cmd run build` before `npm.cmd test`')
  assert.ok(fs.existsSync(distWidgets), 'dist/widgets.html missing — run `npm.cmd run build` before `npm.cmd test`')

  for (const htmlFile of [distIndex, distWidgets]) {
    const extUrls = findExternalUrls(fs.readFileSync(htmlFile, 'utf8'))
    assert.deepEqual(extUrls, [], `External URL found in ${path.relative(PROJECT_ROOT, htmlFile)}: ${extUrls.join(', ')}`)
  }

  const assetsDir = path.join(distDir, 'assets')
  const cssFiles = walkFiles(assetsDir, ['.css'])
  for (const cssFile of cssFiles) {
    const cssCodeOnly = fs.readFileSync(cssFile, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const extUrls = findExternalUrls(cssCodeOnly)
    assert.deepEqual(extUrls, [], `External URL found in CSS ${path.relative(PROJECT_ROOT, cssFile)}: ${extUrls.join(', ')}`)
  }

  const jsFiles = walkFiles(assetsDir, ['.js'])
  assert.ok(jsFiles.length > 0, 'Expected built JS assets under dist/assets/')
  const cdnPattern = /https?:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|esm\.sh|skypack\.dev|katex\.org)/i
  let foundCalcChunk = false
  for (const jsFile of jsFiles) {
    const base = path.basename(jsFile)
    const text = fs.readFileSync(jsFile, 'utf8')
    if (/^(?:CasioCalculatorModal|katex-|main-|src-)/.test(base)) {
      assert.equal(
        cdnPattern.test(text),
        false,
        `External CDN URL found in built asset ${path.relative(PROJECT_ROOT, jsFile)}`,
      )
      const extUrls = findExternalUrls(text).filter(
        (u) => !/^https?:\/\/(?:react\.dev|reactjs\.org|fb\.me|rolldown\.rs)\//i.test(u),
      )
      assert.deepEqual(
        extUrls,
        [],
        `External URL found in built chunk ${path.relative(PROJECT_ROOT, jsFile)}: ${extUrls.join(', ')}`,
      )
    }
    if (text.includes('Máy tính CASIO')) {
      foundCalcChunk = true
      const extUrls = findExternalUrls(text)
      assert.deepEqual(
        extUrls,
        [],
        `External URL found in built calculator chunk ${path.relative(PROJECT_ROOT, jsFile)}: ${extUrls.join(', ')}`,
      )
    }
  }
  assert.equal(foundCalcChunk, true, 'Expected built calculator JS chunk containing "Máy tính CASIO" in dist/assets/')
})

test('R6: standalone WebView2 bridge never emits spurious closed message on initial mount', async () => {
  const bridgeMod = await loadUiModule('widgets-entry.tsx')
  const { parseInitialWidgetSearch, shouldNotifyHostClosed } = bridgeMod

  assert.deepEqual(parseInitialWidgetSearch('?widget=calculator&standalone=1'), {
    initialWidget: 'calculator',
    isStandalone: true,
  })
  assert.deepEqual(parseInitialWidgetSearch(''), {
    initialWidget: null,
    isStandalone: false,
  })
  assert.deepEqual(parseInitialWidgetSearch('?widget=unknown'), {
    initialWidget: null,
    isStandalone: false,
  })

  // Initial mount states must NEVER notify host as closed
  assert.equal(shouldNotifyHostClosed(null, null), false)
  assert.equal(shouldNotifyHostClosed('calculator', 'calculator'), false)
  assert.equal(shouldNotifyHostClosed(null, 'calculator'), false)

  // Only a real active -> null transition notifies host to hide CalculatorWindow
  assert.equal(shouldNotifyHostClosed('calculator', null), true)
  assert.equal(shouldNotifyHostClosed('periodic', null), true)
})
