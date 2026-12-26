import { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  FileUp,
  FlaskConical,
  FolderInput,
  FolderUp,
  Loader2,
  Pencil,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { insertImage, insertLabwareImage } from '../canvas/boardApi'
import {
  BUILTIN_LABWARE,
  LABWARE_CATEGORIES,
  renderLabwareSvg,
  type LabwareCategory,
} from './labwareEngine'

interface ImportedLabwareItem {
  id: string
  name: string
  category: string
  mimeType: string
  width: number
  height: number
  dataURL: string
}

// Cache cấp module để mở lại bảng Dụng cụ tức thì (0 ms) thay vì render lại ~90 SVG & đọc lại ổ đĩa mỗi lần mở
const BUILTIN_PREVIEW_CACHE = new Map<string, string>()
let importedLabwareCache: { reshiki: ImportedLabwareItem[]; chemdraw: ImportedLabwareItem[] } | null = null

function getBuiltinPreview(def: (typeof BUILTIN_LABWARE)[number]): string {
  let cached = BUILTIN_PREVIEW_CACHE.get(def.id)
  if (!cached) {
    cached = renderLabwareSvg(def.defaultState, false).dataURL
    BUILTIN_PREVIEW_CACHE.set(def.id, cached)
  }
  return cached
}

const INITIAL_VISIBLE_COUNT = 24
const CARD_CONTAIN_STYLE = { contentVisibility: 'auto' as const, containIntrinsicSize: '120px 124px' }

/**
 * Thư viện Dụng cụ thí nghiệm kiểu ReShiki (Parametric SVG + Import thư mục) & Template ChemDraw (.ctp/.cdx/.svg/.png)
 * hỗ trợ phân nhóm theo mục rõ ràng, thu gọn/mở rộng, đổi tên mục/hình và chuyển hình sang mục khác.
 */
export default function LabwareLibrary() {
  const open = useAppStore((s) => s.widget === 'labware')
  const closeWidget = useAppStore((s) => s.closeWidget)

  const [tab, setTab] = useState<'reshiki' | 'chemdraw'>('reshiki')
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState<'all' | LabwareCategory | string>('all')
  const [reshikiImported, setReshikiImported] = useState<ImportedLabwareItem[]>(
    () => importedLabwareCache?.reshiki ?? [],
  )
  const [chemdrawItems, setChemdrawItems] = useState<ImportedLabwareItem[]>(
    () => importedLabwareCache?.chemdraw ?? [],
  )
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  // Reset số lượng hiển thị ban đầu khi đổi tab / mục / từ khóa để mở cực mượt không bị khựng DOM
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_COUNT)
  }, [tab, cat, search])

  // Quản lý thu gọn/mở rộng, đổi tên mục, xóa mục, và chuyển/đổi tên hình
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({})
  const [renamingCat, setRenamingCat] = useState<string | null>(null)
  const [catDraft, setCatDraft] = useState('')
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<string | null>(null)
  const [editingItem, setEditingItem] = useState<{
    id: string
    name: string
    category: string
    newCategory: string
  } | null>(null)

  useEffect(() => {
    if (!open || !window.desktop?.listLabware) return
    // Nếu đã có cache từ lần mở trước thì hiển thị ngay tức thì (không chặn đọc đĩa lặp lại)
    if (importedLabwareCache) return
    void window.desktop
      .listLabware()
      .then((res) => {
        const next = { reshiki: res.reshiki ?? [], chemdraw: res.chemdraw ?? [] }
        importedLabwareCache = next
        setReshikiImported(next.reshiki)
        setChemdrawItems(next.chemdraw)
      })
      .catch(() => {})
  }, [open])

  const reshikiExtraCategories = useMemo(() => {
    const s = new Set<string>()
    for (const it of reshikiImported) s.add(it.category)
    return Array.from(s)
  }, [reshikiImported])

  const chemdrawCategoryCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const it of chemdrawItems) {
      counts.set(it.category, (counts.get(it.category) ?? 0) + 1)
    }
    return Array.from(counts.entries())
  }, [chemdrawItems])

  if (!open) return null

  const q = search.trim().toLowerCase()

  const filteredBuiltin = BUILTIN_LABWARE.filter((def) => {
    if (cat !== 'all' && def.category !== cat) return false
    if (!q) return true
    return def.name.toLowerCase().includes(q) || def.enName.toLowerCase().includes(q)
  })

  const filteredReshikiImported = reshikiImported.filter((it) => {
    if (cat !== 'all' && it.category !== cat) return false
    if (!q) return true
    return it.name.toLowerCase().includes(q) || it.category.toLowerCase().includes(q)
  })

  const filteredChemdraw = chemdrawItems.filter((it) => {
    if (cat !== 'all' && it.category !== cat) return false
    if (!q) return true
    return it.name.toLowerCase().includes(q) || it.category.toLowerCase().includes(q)
  })

  const groupedChemdraw = (() => {
    const map = new Map<string, ImportedLabwareItem[]>()
    for (const it of filteredChemdraw) {
      const list = map.get(it.category) ?? []
      list.push(it)
      map.set(it.category, list)
    }
    return Array.from(map.entries())
  })()

  const handleImportReshikiFolder = async () => {
    if (!window.desktop?.importReshikiFolder) {
      setNotice('Tính năng Import thư mục cần chạy trong ứng dụng Electron Desktop.')
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const res = await window.desktop.importReshikiFolder()
      if (res.canceled) return
      const items = res.items ?? []
      setReshikiImported(items)
      importedLabwareCache = { reshiki: items, chemdraw: chemdrawItems }
      setNotice(`Đã nhập ${res.added ?? 0} dụng cụ vào thư viện offline.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleImportChemDraw = async () => {
    if (!window.desktop?.importChemDrawCtp) {
      setNotice('Tính năng Import Template .ctp cần chạy trong ứng dụng Electron Desktop.')
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const res = await window.desktop.importChemDrawCtp()
      if (res.canceled) return
      const items = res.items ?? []
      setChemdrawItems(items)
      importedLabwareCache = { reshiki: reshikiImported, chemdraw: items }
      setNotice(`Đã nhập ${res.added ?? 0} template ChemDraw (tự tách mục theo file).`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (pack: 'reshiki' | 'chemdraw', id: string) => {
    if (!window.desktop?.deleteLabwareItem) return
    const res = await window.desktop.deleteLabwareItem({ pack, id })
    if (pack === 'reshiki') {
      setReshikiImported(res.items)
      importedLabwareCache = { reshiki: res.items, chemdraw: chemdrawItems }
    } else {
      setChemdrawItems(res.items)
      importedLabwareCache = { reshiki: reshikiImported, chemdraw: res.items }
    }
  }

  const handleRenameCategory = async (oldCategory: string) => {
    const nextName = catDraft.trim()
    setRenamingCat(null)
    if (!nextName || nextName === oldCategory || !window.desktop?.renameTemplateCategory) return
    const res = await window.desktop.renameTemplateCategory({
      pack: 'chemdraw',
      oldCategory,
      newCategory: nextName,
    })
    setChemdrawItems(res.items)
    importedLabwareCache = { reshiki: reshikiImported, chemdraw: res.items }
    if (cat === oldCategory) setCat(nextName)
  }

  const handleDeleteCategory = async (category: string) => {
    setConfirmDeleteCat(null)
    if (!window.desktop?.deleteTemplateCategory) return
    const res = await window.desktop.deleteTemplateCategory({ pack: 'chemdraw', category })
    setChemdrawItems(res.items)
    importedLabwareCache = { reshiki: reshikiImported, chemdraw: res.items }
    if (cat === category) setCat('all')
    setNotice(`Đã xóa mục "${category}".`)
  }

  const handleSaveItemEdit = async () => {
    if (!editingItem || !window.desktop?.updateTemplateItem) {
      setEditingItem(null)
      return
    }
    const targetCat = editingItem.newCategory.trim() || editingItem.category
    const res = await window.desktop.updateTemplateItem({
      pack: 'chemdraw',
      id: editingItem.id,
      name: editingItem.name.trim() || undefined,
      category: targetCat,
    })
    setChemdrawItems(res.items)
    importedLabwareCache = { reshiki: reshikiImported, chemdraw: res.items }
    setEditingItem(null)
  }

  const renderChemDrawCard = (it: ImportedLabwareItem) => (
    <div
      key={it.id}
      style={CARD_CONTAIN_STYLE}
      className="group relative flex flex-col items-center rounded-xl border border-[#3E4A44] bg-[#232B27] p-2 text-center transition hover:border-[#C8925A]"
    >
      <button
        onClick={() => insertImage(it.dataURL, it.mimeType, it.width || 160, it.height || 160)}
        title={`Click để chèn "${it.name}" lên bảng`}
        className="flex w-full flex-col items-center"
      >
        <div className="flex h-20 w-full items-center justify-center rounded-lg bg-[#F5F3EE] p-1">
          <img
            src={it.dataURL}
            alt={it.name}
            loading="lazy"
            decoding="async"
            className="max-h-full max-w-full object-contain"
          />
        </div>
        <span className="mt-1.5 line-clamp-1 text-[11px] font-medium text-[#F5F3EE]">{it.name}</span>
      </button>

      {/* Thanh nút nhỏ khi di chuột: Chuyển mục / Đổi tên / Xóa */}
      <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-md bg-[#2D3732]/95 p-0.5 opacity-0 shadow-sm ring-1 ring-[#3E4A44] transition group-hover:opacity-100">
        <button
          type="button"
          onClick={() =>
            setEditingItem({ id: it.id, name: it.name, category: it.category, newCategory: '' })
          }
          title="Đổi tên / Chuyển sang mục khác"
          className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#C8925A]"
        >
          <FolderInput size={11} />
        </button>
        <button
          type="button"
          onClick={() => void handleDelete('chemdraw', it.id)}
          title="Xóa hình này"
          className="rounded p-1 text-[#B9C0BC] hover:bg-[#B83227]/30 hover:text-[#F5F3EE]"
        >
          <Trash2 size={11} />
        </button>
      </div>
    </div>
  )

  return (
    <aside className="fixed top-14 right-3 bottom-16 z-40 flex w-84 flex-col rounded-2xl border border-[#3E4A44] bg-[#2D3732] text-[#F5F3EE] shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#3E4A44] px-3.5 py-2.5">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <FlaskConical size={16} className="text-[#C8925A]" />
          Thư viện Dụng cụ &amp; Mẫu ChemDraw
        </span>
        <button
          onClick={closeWidget}
          title="Đóng (Esc)"
          className="rounded-md p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
        >
          <X size={16} />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 gap-1 border-b border-[#3E4A44] p-2 text-xs">
        <button
          onClick={() => {
            setTab('reshiki')
            setCat('all')
          }}
          className={`rounded-lg py-1.5 font-medium transition ${
            tab === 'reshiki'
              ? 'bg-[#B83227] text-[#F5F3EE] shadow-sm'
              : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
          }`}
        >
          Dụng cụ ReShiki ({BUILTIN_LABWARE.length + reshikiImported.length})
        </button>
        <button
          onClick={() => {
            setTab('chemdraw')
            setCat('all')
          }}
          className={`rounded-lg py-1.5 font-medium transition ${
            tab === 'chemdraw'
              ? 'bg-[#B83227] text-[#F5F3EE] shadow-sm'
              : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
          }`}
        >
          Mẫu ChemDraw ({chemdrawItems.length})
        </button>
      </div>

      {/* Search + Import button */}
      <div className="space-y-2 border-b border-[#3E4A44] px-3 py-2">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#B9C0BC]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'reshiki' ? 'Tìm cốc, bình cầu, buret, phễu chiết...' : 'Tìm tên hình hoặc tên mục .ctp...'}
            className="w-full rounded-lg border border-[#3E4A44] bg-[#232B27] py-1.5 pr-2.5 pl-8 text-xs text-[#F5F3EE] placeholder:text-[#B9C0BC]/70 outline-none focus:border-[#C8925A]"
          />
        </div>

        {tab === 'reshiki' ? (
          <button
            onClick={() => void handleImportReshikiFolder()}
            disabled={busy}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#B83227] px-2.5 py-1.5 text-xs font-medium text-[#F5F3EE] transition hover:bg-[#99261D] active:bg-[#7F1F18] disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <FolderUp size={14} />}
            Nhập thư mục ReShiki (.svg / .png)
          </button>
        ) : (
          <button
            onClick={() => void handleImportChemDraw()}
            disabled={busy}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#B83227] px-2.5 py-1.5 text-xs font-medium text-[#F5F3EE] transition hover:bg-[#99261D] active:bg-[#7F1F18] disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />}
            Nhập mẫu ChemDraw (.ctp / .cdx / .svg)
          </button>
        )}

        {notice && (
          <div className="flex items-center justify-between rounded-md border border-[#4E9A6F]/50 bg-[#4E9A6F]/20 px-2 py-1 text-[11px] text-[#F5F3EE]">
            <span className="truncate">{notice}</span>
            <button onClick={() => setNotice(null)} className="ml-1 opacity-70 hover:opacity-100">
              <X size={11} />
            </button>
          </div>
        )}
      </div>

      {/* Category pills */}
      <div className="flex flex-wrap gap-1 border-b border-[#3E4A44] px-3 py-1.5">
        {tab === 'reshiki' ? (
          <>
            {LABWARE_CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCat(c.id)}
                className={`rounded-full px-2 py-0.5 text-[11px] transition ${
                  cat === c.id
                    ? 'bg-[#B83227] font-medium text-[#F5F3EE]'
                    : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
                }`}
              >
                {c.label}
              </button>
            ))}
            {reshikiExtraCategories.map((ec) => (
              <button
                key={ec}
                onClick={() => setCat(ec)}
                className={`rounded-full px-2 py-0.5 text-[11px] transition ${
                  cat === ec
                    ? 'bg-[#B83227] font-medium text-[#F5F3EE]'
                    : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
                }`}
              >
                {ec}
              </button>
            ))}
          </>
        ) : (
          <>
            <button
              onClick={() => setCat('all')}
              className={`rounded-full px-2 py-0.5 text-[11px] transition ${
                cat === 'all'
                  ? 'bg-[#B83227] font-medium text-[#F5F3EE]'
                  : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
              }`}
            >
              Tất cả ({chemdrawItems.length})
            </button>
            {chemdrawCategoryCounts.map(([cc, count]) => (
              <button
                key={cc}
                onClick={() => setCat(cc)}
                className={`rounded-full px-2 py-0.5 text-[11px] transition ${
                  cat === cc
                    ? 'bg-[#B83227] font-medium text-[#F5F3EE]'
                    : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
                }`}
              >
                {cc} ({count})
              </button>
            ))}
          </>
        )}
      </div>

      {/* Content */}
      <div
        className="flex-1 overflow-y-auto p-2.5"
        onScroll={(e) => {
          const el = e.currentTarget
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 220) {
            const totalReshiki = filteredBuiltin.length + filteredReshikiImported.length
            if (tab === 'reshiki' && visibleCount < totalReshiki) {
              setVisibleCount((v) => Math.min(totalReshiki, v + 24))
            }
          }
        }}
      >
        {tab === 'reshiki' ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              {filteredBuiltin.slice(0, visibleCount).map((def) => (
                <button
                  key={def.id}
                  style={CARD_CONTAIN_STYLE}
                  onClick={() => insertLabwareImage({ ...def.defaultState })}
                  title={`${def.name} (${def.enName}) — Click để chèn, chọn trên bảng để chỉnh mực nước`}
                  className="group flex flex-col items-center rounded-xl border border-[#3E4A44] bg-[#232B27] p-2 text-center transition hover:border-[#C8925A] hover:bg-[#232B27]/80"
                >
                  <div className="flex h-20 w-full items-center justify-center rounded-lg bg-[#F5F3EE] p-1">
                    <img
                      src={getBuiltinPreview(def)}
                      alt={def.name}
                      loading="lazy"
                      decoding="async"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <span className="mt-1.5 line-clamp-1 text-[11px] font-medium text-[#F5F3EE]">{def.name}</span>
                  {def.supportsLiquid && (
                    <span className="text-[10px] text-[#C8925A]">Chỉnh mực nước động</span>
                  )}
                </button>
              ))}

              {visibleCount > filteredBuiltin.length &&
                filteredReshikiImported.slice(0, visibleCount - filteredBuiltin.length).map((it) => (
                  <div
                    key={it.id}
                    style={CARD_CONTAIN_STYLE}
                    className="group relative flex flex-col items-center rounded-xl border border-[#3E4A44] bg-[#232B27] p-2 text-center transition hover:border-[#C8925A]"
                  >
                    <button
                      onClick={() => insertImage(it.dataURL, it.mimeType, it.width || 150, it.height || 150)}
                      className="flex w-full flex-col items-center"
                    >
                      <div className="flex h-20 w-full items-center justify-center rounded-lg bg-[#F5F3EE] p-1">
                        <img
                          src={it.dataURL}
                          alt={it.name}
                          loading="lazy"
                          decoding="async"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <span className="mt-1.5 line-clamp-1 text-[11px] font-medium text-[#F5F3EE]">{it.name}</span>
                      <span className="text-[10px] text-[#B9C0BC]">{it.category}</span>
                    </button>
                    <button
                      onClick={() => void handleDelete('reshiki', it.id)}
                      title="Xóa khỏi thư viện"
                      className="absolute top-1.5 right-1.5 rounded bg-[#2D3732]/90 p-1 text-[#B9C0BC] opacity-0 shadow-sm hover:text-[#B83227] group-hover:opacity-100"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))}
            </div>
            {visibleCount < filteredBuiltin.length + filteredReshikiImported.length && (
              <button
                type="button"
                onClick={() =>
                  setVisibleCount((v) => Math.min(filteredBuiltin.length + filteredReshikiImported.length, v + 32))
                }
                className="mt-2.5 w-full rounded-lg border border-[#3E4A44] bg-[#232B27] py-1.5 text-xs font-medium text-[#C8925A] transition hover:bg-[#3E4A44]"
              >
                Hiển thị thêm ({filteredBuiltin.length + filteredReshikiImported.length - visibleCount} dụng cụ còn lại)
              </button>
            )}
          </>
        ) : filteredChemdraw.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center px-4 text-center text-xs text-[#B9C0BC]">
            <FileUp size={26} className="mb-2 opacity-50" />
            <p>Chưa có Template ChemDraw nào.</p>
            <p className="mt-1 text-[11px]">
              Mỗi file <code className="text-[#C8925A]">.ctp</code> / <code className="text-[#C8925A]">.cdx</code> /{' '}
              <code className="text-[#C8925A]">.cdxml</code> khi import sẽ tự động tách thành một mục riêng kèm từng hình độc lập.
            </p>
          </div>
        ) : cat === 'all' ? (
          /* Chế độ Tất cả: phân tách rõ từng mục có thể thu gọn/mở rộng, đổi tên mục, xóa cả mục */
          <div className="space-y-3">
            {groupedChemdraw.map(([groupName, groupItems]) => {
              const collapsed = Boolean(collapsedCats[groupName])
              return (
                <section key={groupName} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1 rounded-lg border border-[#3E4A44] bg-[#232B27] px-2 py-1 text-xs text-[#F5F3EE]">
                    {renamingCat === groupName ? (
                      <input
                        autoFocus
                        value={catDraft}
                        onChange={(e) => setCatDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleRenameCategory(groupName)
                          else if (e.key === 'Escape') setRenamingCat(null)
                        }}
                        onBlur={() => void handleRenameCategory(groupName)}
                        className="w-full rounded border border-[#C8925A] bg-[#2D3732] px-1.5 py-0.5 text-xs text-[#F5F3EE] outline-none"
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedCats((prev) => ({ ...prev, [groupName]: !prev[groupName] }))
                          }
                          className="flex min-w-0 flex-1 items-center gap-1 text-left font-semibold"
                        >
                          {collapsed ? <ChevronRight size={14} className="text-[#C8925A]" /> : <ChevronDown size={14} className="text-[#C8925A]" />}
                          <span className="truncate">{groupName}</span>
                          <span className="shrink-0 font-normal text-[#B9C0BC]">({groupItems.length})</span>
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingCat(groupName)
                              setCatDraft(groupName)
                              setConfirmDeleteCat(null)
                            }}
                            title="Đổi tên mục"
                            className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#C8925A]"
                          >
                            <Pencil size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteCat((prev) => (prev === groupName ? null : groupName))
                            }
                            title="Xóa cả mục này"
                            className="rounded p-1 text-[#B9C0BC] hover:bg-[#B83227]/30 hover:text-[#F5F3EE]"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {confirmDeleteCat === groupName && (
                    <div className="flex items-center justify-between gap-1 rounded-md border border-[#B83227]/60 bg-[#B83227]/20 px-2 py-1 text-[11px] text-[#F5F3EE]">
                      <span className="truncate">
                        Xóa cả mục "{groupName}" ({groupItems.length} hình)?
                      </span>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteCategory(groupName)}
                          className="rounded bg-[#B83227] px-1.5 py-0.5 text-[10px] font-medium text-[#F5F3EE] hover:bg-[#99261D]"
                        >
                          Xóa
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCat(null)}
                          className="rounded border border-[#3E4A44] bg-[#232B27] px-1.5 py-0.5 text-[10px] text-[#B9C0BC]"
                        >
                          Hủy
                        </button>
                      </div>
                    </div>
                  )}

                  {!collapsed && <div className="grid grid-cols-2 gap-2">{groupItems.map(renderChemDrawCard)}</div>}
                </section>
              )
            })}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-lg border border-[#3E4A44] bg-[#232B27] px-2 py-1 text-xs text-[#F5F3EE]">
              {renamingCat === cat ? (
                <input
                  autoFocus
                  value={catDraft}
                  onChange={(e) => setCatDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleRenameCategory(cat)
                    else if (e.key === 'Escape') setRenamingCat(null)
                  }}
                  onBlur={() => void handleRenameCategory(cat)}
                  className="w-full rounded border border-[#C8925A] bg-[#2D3732] px-1.5 py-0.5 text-xs text-[#F5F3EE] outline-none"
                />
              ) : (
                <>
                  <span className="truncate font-semibold">
                    {cat} ({filteredChemdraw.length})
                  </span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingCat(cat)
                        setCatDraft(cat)
                      }}
                      title="Đổi tên mục"
                      className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#C8925A]"
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCat((prev) => (prev === cat ? null : cat))}
                      title="Xóa cả mục"
                      className="rounded p-1 text-[#B9C0BC] hover:bg-[#B83227]/30 hover:text-[#F5F3EE]"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </>
              )}
            </div>
            {confirmDeleteCat === cat && (
              <div className="flex items-center justify-between gap-1 rounded-md border border-[#B83227]/60 bg-[#B83227]/20 px-2 py-1 text-[11px] text-[#F5F3EE]">
                <span className="truncate">Xóa cả mục "{cat}"?</span>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => void handleDeleteCategory(cat)}
                    className="rounded bg-[#B83227] px-1.5 py-0.5 text-[10px] font-medium text-[#F5F3EE]"
                  >
                    Xóa
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCat(null)}
                    className="rounded border border-[#3E4A44] bg-[#232B27] px-1.5 py-0.5 text-[10px] text-[#B9C0BC]"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">{filteredChemdraw.map(renderChemDrawCard)}</div>
          </div>
        )}
      </div>

      {/* Modal nhỏ: Đổi tên hình & Chuyển sang mục khác */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-xs rounded-xl border border-[#3E4A44] bg-[#2D3732] p-3.5 text-[#F5F3EE] shadow-2xl">
            <div className="mb-2.5 flex items-center justify-between border-b border-[#3E4A44] pb-1.5">
              <span className="text-xs font-semibold">Đổi tên / Chuyển mục hình</span>
              <button onClick={() => setEditingItem(null)} className="rounded p-0.5 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]">
                <X size={14} />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#B9C0BC]">Tên hình:</label>
                <input
                  value={editingItem.name}
                  onChange={(e) => setEditingItem((prev) => (prev ? { ...prev, name: e.target.value } : null))}
                  className="w-full rounded-md border border-[#3E4A44] bg-[#232B27] px-2 py-1 text-xs text-[#F5F3EE] outline-none focus:border-[#C8925A]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#B9C0BC]">Chọn mục có sẵn:</label>
                <select
                  value={editingItem.category}
                  onChange={(e) =>
                    setEditingItem((prev) => (prev ? { ...prev, category: e.target.value, newCategory: '' } : null))
                  }
                  className="w-full rounded-md border border-[#3E4A44] bg-[#232B27] px-2 py-1 text-xs text-[#F5F3EE] outline-none focus:border-[#C8925A]"
                >
                  {chemdrawCategoryCounts.map(([cc]) => (
                    <option key={cc} value={cc}>
                      {cc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#B9C0BC]">
                  Hoặc tạo mục mới (để trống nếu dùng mục trên):
                </label>
                <input
                  value={editingItem.newCategory}
                  onChange={(e) =>
                    setEditingItem((prev) => (prev ? { ...prev, newCategory: e.target.value } : null))
                  }
                  placeholder="Ví dụ: Dụng cụ điện phân, Vòng thơm..."
                  className="w-full rounded-md border border-[#3E4A44] bg-[#232B27] px-2 py-1 text-xs text-[#F5F3EE] placeholder:text-[#B9C0BC]/60 outline-none focus:border-[#C8925A]"
                />
              </div>
            </div>

            <div className="mt-3.5 flex justify-end gap-1.5 border-t border-[#3E4A44] pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-md border border-[#3E4A44] px-2.5 py-1 text-xs text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleSaveItemEdit()}
                className="rounded-md bg-[#B83227] px-3 py-1 text-xs font-medium text-[#F5F3EE] hover:bg-[#99261D]"
              >
                Lưu
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="border-t border-[#3E4A44] px-3 py-1.5 text-[10px] text-[#B9C0BC]">
        {tab === 'reshiki'
          ? 'Mẹo: Chọn dụng cụ ReShiki trên bảng để chỉnh Mực nước / Màu / Sủi bọt / Ngọn lửa.'
          : 'Mẹo: Di chuột lên hình để chuyển mục, đổi tên hoặc xóa. Click tiêu đề mục để thu gọn.'}
      </div>
    </aside>
  )
}
