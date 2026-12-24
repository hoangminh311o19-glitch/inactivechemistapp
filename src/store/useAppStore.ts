import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { OrgGraph } from '../components/widgets/organicGraph'

export type Mode = 'prep' | 'teach'
export type Background = 'white' | 'chalkboard'
/** Widget đang mở (chỉ UI, không lưu). 'subscript' = tab gõ nhanh của ChemFormulaModal. */
export type WidgetId = 'periodic' | 'formula' | 'subscript' | 'organic' | 'stickers'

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

interface AppState {
  mode: Mode
  background: Background
  showFrame169: boolean
  pages: Page[]
  currentPageId: string
  widget: WidgetId | null
  geminiApiKey: string

  toggleWidget: (id: WidgetId) => void
  closeWidget: () => void
  setMode: (mode: Mode) => void
  toggleMode: () => void
  setBackground: (bg: Background) => void
  toggleBackground: () => void
  toggleFrame169: () => void
  setGeminiApiKey: (key: string) => void
  addPage: () => void
  addImportedPages: (items: { title: string; dataURL: string; width: number; height: number }[]) => void
  selectPage: (id: string) => void
  stepPage: (delta: 1 | -1) => void
  saveScene: (id: string, scene: PageScene) => void
  saveOrganicGraph: (pageId: string, item: SavedOrganicItem) => void
}

const newPage = (n: number): Page => ({
  id: crypto.randomUUID(),
  title: `Trang ${n}`,
  scene: { elements: [], files: {} },
})

const firstPage = newPage(1)

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      mode: 'prep',
      background: 'white',
      showFrame169: false,
      pages: [firstPage],
      currentPageId: firstPage.id,
      widget: null,
      geminiApiKey: '',

      toggleWidget: (id) => set({ widget: get().widget === id ? null : id }),
      closeWidget: () => set({ widget: null }),
      setMode: (mode) => set({ mode }),
      toggleMode: () => set({ mode: get().mode === 'prep' ? 'teach' : 'prep' }),
      setBackground: (background) => set({ background }),
      toggleBackground: () =>
        set({ background: get().background === 'white' ? 'chalkboard' : 'white' }),
      toggleFrame169: () => set({ showFrame169: !get().showFrame169 }),
      setGeminiApiKey: (geminiApiKey) => set({ geminiApiKey }),

      addPage: () => {
        const page = newPage(get().pages.length + 1)
        set({ pages: [...get().pages, page], currentPageId: page.id })
      },
      addImportedPages: (items) => {
        if (items.length === 0) return
        const created: Page[] = items.map((item) => {
          const fileId = crypto.randomUUID()
          const maxW = 920
          const scale = item.width > maxW ? maxW / item.width : 1
          const w = Math.round(item.width * scale)
          const h = Math.round(item.height * scale)
          const now = Date.now()
          const imgEl = {
            id: crypto.randomUUID(),
            type: 'image',
            x: 80,
            y: 40,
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
            locked: false,
            fileId,
            status: 'saved',
            scale: [1, 1],
          }
          return {
            id: crypto.randomUUID(),
            title: item.title,
            scene: {
              elements: [imgEl],
              files: {
                [fileId]: {
                  id: fileId,
                  dataURL: item.dataURL,
                  mimeType: 'image/png',
                  created: now,
                },
              },
            },
          }
        })
        set({ pages: [...get().pages, ...created], currentPageId: created[0].id })
      },
      selectPage: (currentPageId) => set({ currentPageId }),
      stepPage: (delta) => {
        const { pages, currentPageId } = get()
        const i = pages.findIndex((p) => p.id === currentPageId)
        const next = pages[i + delta]
        if (next) set({ currentPageId: next.id })
      },
      saveScene: (id, scene) =>
        set({ pages: get().pages.map((p) => (p.id === id ? { ...p, scene } : p)) }),
      saveOrganicGraph: (pageId, item) =>
        set({
          pages: get().pages.map((p) =>
            p.id === pageId
              ? { ...p, organicGraphs: [...(p.organicGraphs ?? []).slice(-19), item] }
              : p,
          ),
        }),
    }),
    {
      name: 'chem-teacher-store',
      // Chỉ lưu dữ liệu bài giảng + tùy chọn nền; mode luôn khởi động ở Prep.
      partialize: (s) => ({
        pages: s.pages,
        currentPageId: s.currentPageId,
        background: s.background,
        geminiApiKey: s.geminiApiKey,
      }),
    },
  ),
)
