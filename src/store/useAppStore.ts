import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { LabwareState } from '../components/widgets/labwareEngine'
import type { OrgGraph } from '../components/widgets/organicGraph'

export type Mode = 'prep' | 'teach'
export type Background = 'white' | 'chalkboard'
/** Widget đang mở (chỉ UI, không lưu). 'subscript' = tab gõ nhanh của ChemFormulaModal. */
export type WidgetId = 'periodic' | 'formula' | 'subscript' | 'organic' | 'stickers' | 'labware'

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

export interface Page {
  id: string
  title: string
  scene: PageScene
  /** Lịch sử đồ thị hữu cơ đã chèn lên trang (lưu để có thể mở sửa lại trực tiếp) */
  organicGraphs?: SavedOrganicItem[]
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
  showFrame169: boolean
  notebooks: Notebook[]
  activeNotebookId: string
  /** Mirror của notebook đang hoạt động để mọi component hiện có đọc trực tiếp không gây re-render lặp */
  pages: Page[]
  currentPageId: string
  widget: WidgetId | null
  selectedLabware: { elementId: string; state: LabwareState } | null
  geminiApiKey: string
  geminiModel: string

  toggleWidget: (id: WidgetId) => void
  closeWidget: () => void
  setSelectedLabware: (sel: { elementId: string; state: LabwareState } | null) => void
  setMode: (mode: Mode) => void
  toggleMode: () => void
  setBackground: (bg: Background) => void
  toggleBackground: () => void
  toggleFrame169: () => void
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
      kind?: 'header' | 'section' | 'question' | 'page'
      dataURL: string
      width: number
      height: number
      displayWidth?: number
      displayHeight?: number
      y?: number
    }[],
    pageTitle?: string,
  ) => void
  selectPage: (id: string) => void
  renamePage: (id: string, title: string) => void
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
      showFrame169: false,
      notebooks: [initialNotebook],
      activeNotebookId: initialNotebook.id,
      pages: initialNotebook.pages,
      currentPageId: initialNotebook.pages[0].id,
      widget: null,
      selectedLabware: null,
      geminiApiKey: '',
      geminiModel: 'gemini-4-carbon',

      toggleWidget: (id) => set({ widget: get().widget === id ? null : id }),
      closeWidget: () => set({ widget: null }),
      setSelectedLabware: (selectedLabware) => set({ selectedLabware }),
      setMode: (mode) => set({ mode }),
      toggleMode: () => set({ mode: get().mode === 'prep' ? 'teach' : 'prep' }),
      setBackground: (background) => set({ background }),
      toggleBackground: () =>
        set({ background: get().background === 'white' ? 'chalkboard' : 'white' }),
      toggleFrame169: () => set({ showFrame169: !get().showFrame169 }),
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

      addImportedPages: (items, pageTitle) => {
        if (items.length === 0) return
        const { notebooks, activeNotebookId } = get()
        const now = Date.now()
        const TARGET_W = 860
        const QUESTION_GAP = 140
        const HEADER_GAP = 20
        const elements: unknown[] = []
        const files: Record<string, unknown> = {}
        let cursorY = 0

        for (const item of items) {
          const fileId = crypto.randomUUID()
          const w = item.displayWidth ?? (item.width > TARGET_W ? TARGET_W : item.width)
          const h = Math.max(1, Math.round(item.height * (item.width > 0 ? w / item.width : 1)))
          // Không bao giờ để 2 ảnh chồng lấn nhau: y luôn >= cursorY (đáy ảnh trước + khoảng cách)
          const y = typeof item.y === 'number' ? Math.max(cursorY, item.y) : cursorY
          elements.push({
            id: crypto.randomUUID(),
            type: 'image',
            x: 0,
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
          const gapAfter = item.kind === 'header' || item.kind === 'section' ? HEADER_GAP : QUESTION_GAP
          cursorY = y + h + gapAfter
        }

        const singlePage: Page = {
          id: crypto.randomUUID(),
          title: pageTitle?.trim() || 'Đề PDF',
          scene: { elements, files },
        }

        const nextList = notebooks.map((nb) => {
          if (nb.id !== activeNotebookId) return nb
          const nextPages = [...nb.pages, singlePage]
          return { ...nb, pages: nextPages, activePageIndex: nextPages.length - 1, updatedAt: now }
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
      partialize: (s) => ({
        notebooks: s.notebooks,
        activeNotebookId: s.activeNotebookId,
        background: s.background,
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

        const synced = syncFromNotebooks(notebooks, activeNotebookId)
        return {
          ...current,
          background: p.background ?? current.background,
          geminiApiKey: typeof p.geminiApiKey === 'string' ? p.geminiApiKey : current.geminiApiKey,
          geminiModel: typeof p.geminiModel === 'string' && p.geminiModel.trim() ? p.geminiModel : 'gemini-4-carbon',
          ...synced,
        }
      },
    },
  ),
)
