import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { LabwareState } from '../components/widgets/labwareEngine'
import type { OrgGraph } from '../components/widgets/organicGraph'
import { idbStorage } from './idbStorage'

export type Mode = 'prep' | 'teach'
export type Background = 'white' | 'chalkboard'
export type PagePattern = 'none' | 'ruled' | 'grid' | 'hex'
/** Widget đang mở (chỉ UI, không lưu). */
export type WidgetId = 'periodic' | 'formula' | 'organic' | 'labware' | 'calculator'
export type AppAction = 'import-pdf' | 'ocr-word' | 'overwrite-pdf' | 'export-pdf' | 'settings'

export interface PenPreset {
  id: string
  name: string
  kind: 'pen' | 'highlighter'
  color: string
  strokeWidth: number
  opacity: number
  strokeStyle: 'solid' | 'dashed' | 'dotted'
  autoInk?: boolean
  isCustom?: boolean
}

export const DEFAULT_PEN_PRESETS: PenPreset[] = [
  {
    id: 'pen-ink',
    name: 'Bút mực chính',
    kind: 'pen',
    color: '#18181b',
    strokeWidth: 0.5,
    opacity: 100,
    strokeStyle: 'solid',
    autoInk: true,
  },
  {
    id: 'pen-red',
    name: 'Bút đỏ nhấn',
    kind: 'pen',
    color: '#B83227',
    strokeWidth: 0.5,
    opacity: 100,
    strokeStyle: 'solid',
  },
  {
    id: 'pen-blue',
    name: 'Bút xanh dương',
    kind: 'pen',
    color: '#1D4ED8',
    strokeWidth: 0.5,
    opacity: 100,
    strokeStyle: 'solid',
  },
  {
    id: 'pen-green',
    name: 'Bút xanh lá',
    kind: 'pen',
    color: '#15803D',
    strokeWidth: 0.5,
    opacity: 100,
    strokeStyle: 'solid',
  },
  {
    id: 'hl-yellow',
    name: 'Dạ quang vàng',
    kind: 'highlighter',
    color: '#facc15',
    strokeWidth: 3.5,
    opacity: 42,
    strokeStyle: 'solid',
  },
  {
    id: 'hl-green',
    name: 'Dạ quang xanh neon',
    kind: 'highlighter',
    color: '#4ade80',
    strokeWidth: 3.5,
    opacity: 42,
    strokeStyle: 'solid',
  },
  {
    id: 'hl-pink',
    name: 'Dạ quang hồng',
    kind: 'highlighter',
    color: '#f472b6',
    strokeWidth: 3.5,
    opacity: 42,
    strokeStyle: 'solid',
  },
  {
    id: 'hl-orange',
    name: 'Dạ quang cam',
    kind: 'highlighter',
    color: '#fb923c',
    strokeWidth: 3.5,
    opacity: 42,
    strokeStyle: 'solid',
  },
]

/** Scene Excalidraw lưu dạng JSON thô (elements + files). */
export interface PageScene {
  elements: readonly unknown[]
  files: Record<string, unknown>
}

export interface SavedOrganicItem {
  id: string
  fileId: string
  graph: OrgGraph
  createdAt: number
}

export interface SourcePdfPageMeta {
  pageIndex: number
  elementId: string
  x: number
  y: number
  width: number
  height: number
}

export interface Page {
  id: string
  title: string
  scene: PageScene
  /** Lịch sử đồ thị hữu cơ đã chèn lên trang (lưu để có thể mở sửa lại trực tiếp) */
  organicGraphs?: SavedOrganicItem[]
  /** Đường dẫn file PDF gốc (nếu trang được import từ PDF) */
  sourcePdfPath?: string
  /** True nếu import PDF có chèn khoảng trắng giữa các câu; false nếu giữ nguyên bản trang gốc */
  hasWhiteMargin?: boolean
  /** True nếu import PDF ở chế độ Full Resolution (khóa gọn viết/vẽ trong các trang A4, không mở rộng bảng xung quanh) */
  fullResolution?: boolean
  /** Tọa độ từng trang PDF gốc trên scene Excalidraw (dùng để lưu đè nét vẽ đúng tọa độ lên PDF gốc) */
  sourcePdfPages?: SourcePdfPageMeta[]
  /** Kiểu dòng kẻ của trang: không kẻ / kẻ ngang / ô li vuông / lục giác đều hữu cơ */
  pattern?: PagePattern
  /** Cờ kích hoạt tự động căn giữa viewport vào trang 1 ngay khi vừa import PDF */
  needsAutoCenter?: boolean
}

export interface Notebook {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  pages: Page[]
  activePageIndex: number
}

interface AppState {
  mode: Mode
  background: Background
  customBoardBg: string | null
  showFrame169: boolean
  sidebarCollapsed: boolean
  teachBarsHidden: boolean
  profileName: string
  profileSubtitle: string
  profileAvatar: string | null
  notebooks: Notebook[]
  activeNotebookId: string
  /** Mirror của notebook đang hoạt động để mọi component hiện có đọc trực tiếp không gây re-render lặp */
  pages: Page[]
  currentPageId: string
  widget: WidgetId | null
  selectedLabware: { elementId: string; state: LabwareState } | null
  pendingAction: { type: AppAction; ts: number } | null
  activeBoardTool: string
  penPresets: PenPreset[]
  activePenId: string
  geminiApiKey: string
  geminiModel: string

  toggleWidget: (id: WidgetId) => void
  closeWidget: () => void
  setSelectedLabware: (sel: { elementId: string; state: LabwareState } | null) => void
  triggerAppAction: (type: AppAction) => void
  clearAppAction: () => void
  setActiveBoardTool: (tool: string) => void
  setActivePenId: (id: string) => void
  addPenPreset: (pen: Omit<PenPreset, 'id'>) => string
  updatePenPreset: (id: string, patch: Partial<PenPreset>) => void
  deletePenPreset: (id: string) => void
  resetPenPresets: () => void
  setMode: (mode: Mode) => void
  toggleMode: () => void
  setBackground: (bg: Background) => void
  toggleBackground: () => void
  setCustomBoardBg: (hex: string | null) => void
  toggleFrame169: () => void
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleTeachBarsHidden: () => void
  setTeachBarsHidden: (hidden: boolean) => void
  setProfile: (patch: { profileName?: string; profileSubtitle?: string; profileAvatar?: string | null }) => void
  resetProfile: () => void
  setGeminiApiKey: (key: string) => void
  setGeminiModel: (model: string) => void

  // Quản lý Notebook (Sổ tay)
  createNotebook: (name?: string) => void
  selectNotebook: (id: string) => void
  renameNotebook: (id: string, name: string) => void
  deleteNotebook: (id: string) => void

  // Quản lý Trang trong Notebook hiện tại
  addPage: () => void
  addImportedPages: (
    items: {
      title: string
      kind?: 'header' | 'section' | 'question' | 'continuation' | 'page'
      pageNumber?: number
      dataURL: string
      width: number
      height: number
      displayWidth?: number
      displayHeight?: number
      y?: number
    }[],
    pageTitle?: string,
    pdfMeta?: { sourcePdfPath?: string; hasWhiteMargin: boolean; fullResolution?: boolean },
  ) => void
  clearAutoCenter: (pageId: string) => void
  selectPage: (id: string) => void
  renamePage: (id: string, title: string) => void
  setPagePattern: (id: string, pattern: PagePattern) => void
  deletePage: (id: string) => void
  stepPage: (delta: 1 | -1) => void
  saveScene: (id: string, scene: PageScene) => void
  saveOrganicGraph: (pageId: string, item: SavedOrganicItem) => void
}

const newPage = (n: number): Page => ({
  id: crypto.randomUUID(),
  title: `Trang ${n}`,
  scene: { elements: [], files: {} },
})

const createDefaultNotebook = (name = 'Sổ tay mặc định', existingPages?: Page[], activeIdx = 0): Notebook => {
  const now = Date.now()
  const pages = existingPages && existingPages.length > 0 ? existingPages : [newPage(1)]
  const clamped = Math.max(0, Math.min(activeIdx, pages.length - 1))
  return {
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    pages,
    activePageIndex: clamped,
  }
}

const initialNotebook = createDefaultNotebook()

/** Helper cập nhật notebook đang hoạt động và đồng bộ `pages` + `currentPageId` trong cùng 1 set(). */
function syncFromNotebooks(notebooks: Notebook[], activeNotebookId: string) {
  const safeList = notebooks.length > 0 ? notebooks : [createDefaultNotebook()]
  const active = safeList.find((nb) => nb.id === activeNotebookId) ?? safeList[0]
  const safePages = active.pages.length > 0 ? active.pages : [newPage(1)]
  const safeIdx = Math.max(0, Math.min(active.activePageIndex, safePages.length - 1))
  const fixedActive =
    active.pages === safePages && active.activePageIndex === safeIdx
      ? active
      : { ...active, pages: safePages, activePageIndex: safeIdx }
  const finalList =
    fixedActive === active ? safeList : safeList.map((nb) => (nb.id === active.id ? fixedActive : nb))
  return {
    notebooks: finalList,
    activeNotebookId: fixedActive.id,
    pages: fixedActive.pages,
    currentPageId: fixedActive.pages[fixedActive.activePageIndex].id,
  }
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      mode: 'prep',
      background: 'white',
      customBoardBg: null,
      showFrame169: false,
      sidebarCollapsed: false,
      teachBarsHidden: false,
      profileName: 'Inactive Chemist',
      profileSubtitle: 'Chalkboard Chemistry Lab',
      profileAvatar: null,
      notebooks: [initialNotebook],
      activeNotebookId: initialNotebook.id,
      pages: initialNotebook.pages,
      currentPageId: initialNotebook.pages[0].id,
      widget: null,
      selectedLabware: null,
      pendingAction: null,
      activeBoardTool: 'selection',
      penPresets: DEFAULT_PEN_PRESETS,
      activePenId: DEFAULT_PEN_PRESETS[0].id,
      geminiApiKey: '',
      geminiModel: 'gemini-4-carbon',

      toggleWidget: (id) => set({ widget: get().widget === id ? null : id }),
      closeWidget: () => set({ widget: null }),
      setSelectedLabware: (selectedLabware) => set({ selectedLabware }),
      triggerAppAction: (type) => set({ pendingAction: { type, ts: Date.now() } }),
      clearAppAction: () => set({ pendingAction: null }),
      setActiveBoardTool: (activeBoardTool) => set({ activeBoardTool }),
      setActivePenId: (activePenId) => set({ activePenId }),
      addPenPreset: (pen) => {
        const id = `pen-${crypto.randomUUID().slice(0, 8)}`
        const created: PenPreset = { ...pen, id, isCustom: true }
        set({ penPresets: [...get().penPresets, created], activePenId: id })
        return id
      },
      updatePenPreset: (id, patch) => {
        set({
          penPresets: get().penPresets.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })
      },
      deletePenPreset: (id) => {
        const cur = get().penPresets
        if (cur.length <= 1) return
        const next = cur.filter((p) => p.id !== id)
        set({
          penPresets: next,
          activePenId: get().activePenId === id ? next[0].id : get().activePenId,
        })
      },
      resetPenPresets: () => {
        set({ penPresets: DEFAULT_PEN_PRESETS, activePenId: DEFAULT_PEN_PRESETS[0].id })
      },
      setMode: (mode) => set({ mode }),
      toggleMode: () => set({ mode: get().mode === 'prep' ? 'teach' : 'prep' }),
      setBackground: (background) => set({ background, customBoardBg: null }),
      toggleBackground: () =>
        set({ background: get().background === 'white' ? 'chalkboard' : 'white', customBoardBg: null }),
      setCustomBoardBg: (customBoardBg) => set({ customBoardBg }),
      toggleFrame169: () => set({ showFrame169: !get().showFrame169 }),
      toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleTeachBarsHidden: () => set({ teachBarsHidden: !get().teachBarsHidden }),
      setTeachBarsHidden: (teachBarsHidden) => set({ teachBarsHidden }),
      setProfile: (patch) => set(patch),
      resetProfile: () =>
        set({
          profileName: 'Inactive Chemist',
          profileSubtitle: 'Chalkboard Chemistry Lab',
          profileAvatar: null,
        }),
      setGeminiApiKey: (geminiApiKey) => set({ geminiApiKey }),
      setGeminiModel: (geminiModel) => set({ geminiModel }),

      createNotebook: (name) => {
        const { notebooks } = get()
        const nbName = name?.trim() || `Sổ tay ${notebooks.length + 1}`
        const created = createDefaultNotebook(nbName)
        set(syncFromNotebooks([...notebooks, created], created.id))
      },

      selectNotebook: (id) => {
        const { notebooks } = get()
        if (!notebooks.some((nb) => nb.id === id)) return
        set(syncFromNotebooks(notebooks, id))
      },

      renameNotebook: (id, name) => {
        const clean = name.trim()
        if (!clean) return
        const now = Date.now()
        set({
          notebooks: get().notebooks.map((nb) =>
            nb.id === id ? { ...nb, name: clean, updatedAt: now } : nb,
          ),
        })
      },

      deleteNotebook: (id) => {
        const { notebooks, activeNotebookId } = get()
        if (notebooks.length <= 1) {
          // Không xóa mất sổ tay cuối cùng -> làm mới thành 1 trang trắng an toàn
          const resetNb = createDefaultNotebook(notebooks[0]?.name || 'Sổ tay mặc định')
          set(syncFromNotebooks([resetNb], resetNb.id))
          return
        }
        const idx = notebooks.findIndex((nb) => nb.id === id)
        if (idx < 0) return
        const nextList = notebooks.filter((nb) => nb.id !== id)
        const nextActiveId =
          activeNotebookId === id ? nextList[Math.min(idx, nextList.length - 1)].id : activeNotebookId
        set(syncFromNotebooks(nextList, nextActiveId))
      },

      addPage: () => {
        const { notebooks, activeNotebookId } = get()
        const now = Date.now()
        const nextList = notebooks.map((nb) => {
          if (nb.id !== activeNotebookId) return nb
          const page = newPage(nb.pages.length + 1)
          const nextPages = [...nb.pages, page]
          return { ...nb, pages: nextPages, activePageIndex: nextPages.length - 1, updatedAt: now }
        })
        set(syncFromNotebooks(nextList, activeNotebookId))
      },

      addImportedPages: (items, pageTitle, pdfMeta) => {
        if (items.length === 0) return
        const { notebooks, activeNotebookId } = get()
        const now = Date.now()
        const TARGET_W = 860
        const fullResolution = Boolean(pdfMeta?.fullResolution)
        const hasWhiteMargin = fullResolution ? false : pdfMeta ? pdfMeta.hasWhiteMargin : true
        const QUESTION_GAP = hasWhiteMargin ? 140 : fullResolution ? 18 : 12
        const HEADER_GAP = hasWhiteMargin ? 20 : fullResolution ? 18 : 12
        const elements: unknown[] = []
        const files: Record<string, unknown> = {}
        const sourcePdfPages: SourcePdfPageMeta[] = []
        let cursorY = 0

        // Tính chiều rộng chuẩn lớn nhất để căn trục thẳng hàng tất cả các trang/khối theo tâm chung
        const widths = items.map((item) => item.displayWidth ?? (item.width > TARGET_W ? TARGET_W : item.width))
        const maxW = Math.max(...widths, 1)

        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx]
          const fileId = crypto.randomUUID()
          const elementId = crypto.randomUUID()
          const w = widths[idx]
          const h = Math.max(1, Math.round(item.height * (item.width > 0 ? w / item.width : 1)))
          const x = Math.round((maxW - w) / 2)
          // Không bao giờ để 2 ảnh chồng lấn nhau: y luôn >= cursorY (đáy ảnh trước + khoảng cách)
          const y = hasWhiteMargin && typeof item.y === 'number' ? Math.max(cursorY, item.y) : cursorY
          elements.push({
            id: elementId,
            type: 'image',
            x,
            y,
            width: w,
            height: h,
            angle: 0,
            strokeColor: 'transparent',
            backgroundColor: 'transparent',
            fillStyle: 'solid',
            strokeWidth: 1,
            strokeStyle: 'solid',
            roughness: 0,
            opacity: 100,
            groupIds: [],
            frameId: null,
            roundness: null,
            seed: Math.floor(Math.random() * 1e9),
            version: 1,
            versionNonce: Math.floor(Math.random() * 1e9),
            isDeleted: false,
            boundElements: null,
            updated: now,
            link: null,
            locked: true,
            fileId,
            status: 'saved',
            scale: [1, 1],
          })
          files[fileId] = {
            id: fileId,
            dataURL: item.dataURL,
            mimeType: 'image/png',
            created: now,
          }
          if (!hasWhiteMargin && pdfMeta?.sourcePdfPath) {
            sourcePdfPages.push({
              pageIndex: Math.max(0, (item.pageNumber ?? idx + 1) - 1),
              elementId,
              x,
              y,
              width: w,
              height: h,
            })
          }
          const nextItem = items[idx + 1]
          const gapAfter =
            nextItem?.kind === 'continuation'
              ? 0
              : item.kind === 'header' || item.kind === 'section'
                ? HEADER_GAP
                : QUESTION_GAP
          cursorY = y + h + gapAfter
        }

        const singlePage: Page = {
          id: crypto.randomUUID(),
          title: pageTitle?.trim() || 'Đề PDF',
          scene: { elements, files },
          sourcePdfPath: pdfMeta?.sourcePdfPath,
          hasWhiteMargin,
          fullResolution,
          sourcePdfPages: sourcePdfPages.length > 0 ? sourcePdfPages : undefined,
          needsAutoCenter: true,
        }

        const nextList = notebooks.map((nb) => {
          if (nb.id !== activeNotebookId) return nb
          const nextPages = [...nb.pages, singlePage]
          return { ...nb, pages: nextPages, activePageIndex: nextPages.length - 1, updatedAt: now }
        })
        set(syncFromNotebooks(nextList, activeNotebookId))
      },

      clearAutoCenter: (pageId) => {
        const { notebooks, activeNotebookId } = get()
        const nextList = notebooks.map((nb) => {
          if (!nb.pages.some((p) => p.id === pageId)) return nb
          return {
            ...nb,
            pages: nb.pages.map((p) => (p.id === pageId ? { ...p, needsAutoCenter: false } : p)),
          }
        })
        set(syncFromNotebooks(nextList, activeNotebookId))
      },

      selectPage: (pageId) => {
        const { notebooks, activeNotebookId } = get()
        const nextList = notebooks.map((nb) => {
          if (nb.id !== activeNotebookId) return nb
          const idx = nb.pages.findIndex((p) => p.id === pageId)
          return idx >= 0 ? { ...nb, activePageIndex: idx } : nb
        })
        set(syncFromNotebooks(nextList, activeNotebookId))
      },

      renamePage: (pageId, title) => {
        const clean = title.trim()
        if (!clean) return
        const { notebooks, activeNotebookId } = get()
        const now = Date.now()
        const nextList = notebooks.map((nb) => {
          if (nb.id !== activeNotebookId) return nb
          return {
            ...nb,
            updatedAt: now,
            pages: nb.pages.map((p) => (p.id === pageId ? { ...p, title: clean } : p)),
          }
        })
        set(syncFromNotebooks(nextList, activeNotebookId))
      },

      setPagePattern: (pageId, pattern) => {
        const { notebooks, activeNotebookId } = get()
        const now = Date.now()
        const nextList = notebooks.map((nb) => {
          if (!nb.pages.some((p) => p.id === pageId)) return nb
          return {
            ...nb,
            updatedAt: now,
            pages: nb.pages.map((p) => (p.id === pageId ? { ...p, pattern } : p)),
          }
        })
        set(syncFromNotebooks(nextList, activeNotebookId))
      },

      deletePage: (pageId) => {
        const { notebooks, activeNotebookId } = get()
        const now = Date.now()
        const nextList = notebooks.map((nb) => {
          if (nb.id !== activeNotebookId) return nb
          if (nb.pages.length <= 1) {
            // Không xóa trang duy nhất -> tạo trang trống mới để bảng luôn hoạt động an toàn
            return { ...nb, pages: [newPage(1)], activePageIndex: 0, updatedAt: now }
          }
          const delIdx = nb.pages.findIndex((p) => p.id === pageId)
          if (delIdx < 0) return nb
          const nextPages = nb.pages.filter((p) => p.id !== pageId)
          let nextIdx = nb.activePageIndex
          if (delIdx < nextIdx) nextIdx -= 1
          else if (nextIdx >= nextPages.length) nextIdx = nextPages.length - 1
          return { ...nb, pages: nextPages, activePageIndex: Math.max(0, nextIdx), updatedAt: now }
        })
        set(syncFromNotebooks(nextList, activeNotebookId))
      },

      stepPage: (delta) => {
        const { notebooks, activeNotebookId } = get()
        const active = notebooks.find((nb) => nb.id === activeNotebookId)
        if (!active) return
        const nextIdx = active.activePageIndex + delta
        if (nextIdx < 0 || nextIdx >= active.pages.length) return
        const nextList = notebooks.map((nb) =>
          nb.id === activeNotebookId ? { ...nb, activePageIndex: nextIdx } : nb,
        )
        set(syncFromNotebooks(nextList, activeNotebookId))
      },

      saveScene: (id, scene) => {
        const { notebooks, activeNotebookId } = get()
        const now = Date.now()
        const nextList = notebooks.map((nb) => {
          if (!nb.pages.some((p) => p.id === id)) return nb
          return {
            ...nb,
            updatedAt: now,
            pages: nb.pages.map((p) => (p.id === id ? { ...p, scene } : p)),
          }
        })
        set(syncFromNotebooks(nextList, activeNotebookId))
      },

      saveOrganicGraph: (pageId, item) => {
        const { notebooks, activeNotebookId } = get()
        const now = Date.now()
        const nextList = notebooks.map((nb) => {
          if (!nb.pages.some((p) => p.id === pageId)) return nb
          return {
            ...nb,
            updatedAt: now,
            pages: nb.pages.map((p) =>
              p.id === pageId
                ? { ...p, organicGraphs: [...(p.organicGraphs ?? []).slice(-19), item] }
                : p,
            ),
          }
        })
        set(syncFromNotebooks(nextList, activeNotebookId))
      },
    }),
    {
      name: 'chem-teacher-store',
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({
        notebooks: s.notebooks,
        activeNotebookId: s.activeNotebookId,
        mode: s.mode,
        background: s.background,
        customBoardBg: s.customBoardBg,
        showFrame169: s.showFrame169,
        sidebarCollapsed: s.sidebarCollapsed,
        penPresets: s.penPresets,
        activePenId: s.activePenId,
        profileName: s.profileName,
        profileSubtitle: s.profileSubtitle,
        profileAvatar: s.profileAvatar,
        geminiApiKey: s.geminiApiKey,
        geminiModel: s.geminiModel,
      }),
      // Tự động migrate dữ liệu localStorage cũ (chỉ có `pages` & `currentPageId`) sang cấu trúc `notebooks`
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AppState>
        let notebooks = Array.isArray(p.notebooks) && p.notebooks.length > 0 ? p.notebooks : null
        let activeNotebookId = p.activeNotebookId ?? ''

        if (!notebooks) {
          const legacyPages = Array.isArray(p.pages) && p.pages.length > 0 ? p.pages : current.pages
          const legacyIdx = p.currentPageId
            ? Math.max(0, legacyPages.findIndex((pg) => pg.id === p.currentPageId))
            : 0
          const migrated = createDefaultNotebook('Sổ tay mặc định', legacyPages, legacyIdx)
          notebooks = [migrated]
          activeNotebookId = migrated.id
        }

        const rawPens =
          Array.isArray(p.penPresets) && p.penPresets.length > 0 ? p.penPresets : DEFAULT_PEN_PRESETS
        // Tự nâng cấp preset mặc định cũ (2px/6px quá dày) sang nét siêu mảnh kiểu Edge (0.5px/3.5px)
        const penPresets = rawPens.map((pen) => {
          if (!pen.isCustom && pen.kind === 'pen' && pen.strokeWidth === 2) {
            return { ...pen, strokeWidth: 0.5 }
          }
          if (!pen.isCustom && pen.kind === 'highlighter' && pen.strokeWidth === 6) {
            return { ...pen, strokeWidth: 3.5, opacity: 42 }
          }
          return pen
        })
        const activePenId =
          typeof p.activePenId === 'string' && penPresets.some((x) => x.id === p.activePenId)
            ? p.activePenId
            : penPresets[0].id

        const synced = syncFromNotebooks(notebooks, activeNotebookId)
        return {
          ...current,
          mode: p.mode === 'teach' ? 'teach' : 'prep',
          background: p.background ?? current.background,
          customBoardBg: typeof p.customBoardBg === 'string' ? p.customBoardBg : null,
          showFrame169: Boolean(p.showFrame169),
          sidebarCollapsed: Boolean(p.sidebarCollapsed),
          penPresets,
          activePenId,
          profileName: typeof p.profileName === 'string' && p.profileName.trim() ? p.profileName : 'Inactive Chemist',
          profileSubtitle:
            typeof p.profileSubtitle === 'string' ? p.profileSubtitle : 'Chalkboard Chemistry Lab',
          profileAvatar: typeof p.profileAvatar === 'string' ? p.profileAvatar : null,
          geminiApiKey: typeof p.geminiApiKey === 'string' ? p.geminiApiKey : current.geminiApiKey,
          geminiModel: typeof p.geminiModel === 'string' && p.geminiModel.trim() ? p.geminiModel : 'gemini-4-carbon',
          ...synced,
        }
      },
    },
  ),
)
