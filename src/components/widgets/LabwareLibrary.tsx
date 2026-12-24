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

/**
 * Thư viện Dụng cụ thí nghiệm kiểu ReShiki (Parametric SVG + Import thư mục) & Template ChemDraw (.ctp/.cdx/.svg/.png)
 * hỗ trợ phân nhóm theo mục rõ ràng, thu gọn/mở rộng, đổi tên mục/hình và chuyển hình sang mục khác.
 */
export default function LabwareLibrary() {
  const open = useAppStore((s) => s.widget === 'labware')
  const closeWidget = useAppStore((s) => s.closeWidget)
  const background = useAppStore((s) => s.background)
  const dark = background === 'chalkboard'

  const [tab, setTab] = useState<'reshiki' | 'chemdraw'>('reshiki')
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState<'all' | LabwareCategory | string>('all')
  const [reshikiImported, setReshikiImported] = useState<ImportedLabwareItem[]>([])
  const [chemdrawItems, setChemdrawItems] = useState<ImportedLabwareItem[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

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
    void window.desktop
      .listLabware()
      .then((res) => {
        setReshikiImported(res.reshiki ?? [])
        setChemdrawItems(res.chemdraw ?? [])
      })
      .catch(() => {})
  }, [open])

  const builtinPreviews = useMemo(
    () =>
      BUILTIN_LABWARE.map((def) => ({
        def,
        preview: renderLabwareSvg(def.defaultState, false).dataURL,
      })),
    [],
  )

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

  const filteredBuiltin = builtinPreviews.filter(({ def }) => {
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
      setReshikiImported(res.items ?? [])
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
      setChemdrawItems(res.items ?? [])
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
    if (pack === 'reshiki') setReshikiImported(res.items)
    else setChemdrawItems(res.items)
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
    if (cat === oldCategory) setCat(nextName)
  }

  const handleDeleteCategory = async (category: string) => {
    setConfirmDeleteCat(null)
    if (!window.desktop?.deleteTemplateCategory) return
    const res = await window.desktop.deleteTemplateCategory({ pack: 'chemdraw', category })
    setChemdrawItems(res.items)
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
    setEditingItem(null)
  }

  const renderChemDrawCard = (it: ImportedLabwareItem) => (
    <div
      key={it.id}
      className={`group relative flex flex-col items-center rounded-xl border p-2 text-center transition ${
        dark
          ? 'border-slate-700 bg-slate-800/70 hover:border-indigo-400'
          : 'border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/30'
      }`}
    >
      <button
        onClick={() => insertImage(it.dataURL, it.mimeType, it.width || 160, it.height || 160)}
        title={`Click để chèn "${it.name}" lên bảng`}
        className="flex w-full flex-col items-center"
      >
        <div className="flex h-20 w-full items-center justify-center rounded-lg bg-white p-1">
          <img src={it.dataURL} alt={it.name} className="max-h-full max-w-full object-contain" />
        </div>
        <span className="mt-1.5 line-clamp-1 text-[11px] font-medium">{it.name}</span>
      </button>

      {/* Thanh nút nhỏ khi di chuột: Chuyển mục / Đổi tên / Xóa */}
      <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-md bg-white/95 p-0.5 opacity-0 shadow-sm ring-1 ring-slate-200 transition group-hover:opacity-100">
        <button
          type="button"
          onClick={() =>
            setEditingItem({ id: it.id, name: it.name, category: it.category, newCategory: '' })
          }
          title="Đổi tên / Chuyển sang mục khác"
          className="rounded p-1 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
        >
          <FolderInput size={11} />
        </button>
        <button
          type="button"
          onClick={() => void handleDelete('chemdraw', it.id)}
          title="Xóa hình này"
          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
        >
          <Trash2 size={11} />
        </button>
      </div>
    </div>
  )

  return (
    <aside
      className={`fixed top-14 right-3 bottom-16 z-40 flex w-84 flex-col rounded-2xl border shadow-2xl ${
        dark
          ? 'border-slate-700 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      } backdrop-blur`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200/70 px-3.5 py-2.5 dark:border-slate-700">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <FlaskConical size={16} className="text-indigo-500" />
          Thư viện Dụng cụ &amp; Template
        </span>
        <button
          onClick={closeWidget}
          title="Đóng (Esc)"
          className="rounded-md p-1 opacity-70 hover:bg-slate-200/60 hover:opacity-100"
        >
          <X size={16} />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 gap-1 border-b border-slate-200/70 p-2 text-xs">
        <button
          onClick={() => {
            setTab('reshiki')
            setCat('all')
          }}
          className={`rounded-lg py-1.5 font-medium transition ${
            tab === 'reshiki'
              ? 'bg-indigo-600 text-white shadow-sm'
              : dark
                ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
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
              ? 'bg-indigo-600 text-white shadow-sm'
              : dark
                ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          Template ChemDraw ({chemdrawItems.length})
        </button>
      </div>

      {/* Search + Import button */}
      <div className="space-y-2 border-b border-slate-200/70 px-3 py-2">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'reshiki' ? 'Tìm cốc, bình cầu, buret, phễu chiết...' : 'Tìm tên hình hoặc tên mục .ctp...'}
            className={`w-full rounded-lg border py-1.5 pr-2.5 pl-8 text-xs outline-none focus:border-indigo-500 ${
              dark ? 'border-slate-700 bg-slate-800 text-slate-100' : 'border-slate-300 bg-white text-slate-800'
            }`}
          />
        </div>

        {tab === 'reshiki' ? (
          <button
            onClick={() => void handleImportReshikiFolder()}
            disabled={busy}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <FolderUp size={14} />}
            Import thư mục ReShiki (.svg / .png)
          </button>
        ) : (
          <button
            onClick={() => void handleImportChemDraw()}
            disabled={busy}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />}
            Import Template ChemDraw (.ctp / .cdx / .svg)
          </button>
        )}

        {notice && (
          <div className="flex items-center justify-between rounded-md bg-emerald-50 px-2 py-1 text-[11px] text-emerald-700">
            <span className="truncate">{notice}</span>
            <button onClick={() => setNotice(null)} className="ml-1 opacity-60 hover:opacity-100">
              <X size={11} />
            </button>
          </div>
        )}
      </div>

      {/* Category pills */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200/70 px-3 py-1.5">
        {tab === 'reshiki' ? (
          <>
            {LABWARE_CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCat(c.id)}
                className={`rounded-full px-2 py-0.5 text-[11px] transition ${
                  cat === c.id
                    ? 'bg-indigo-600 font-medium text-white'
                    : dark
                      ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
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
                    ? 'bg-indigo-600 font-medium text-white'
                    : dark
                      ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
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
                  ? 'bg-indigo-600 font-medium text-white'
                  : dark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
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
                    ? 'bg-indigo-600 font-medium text-white'
                    : dark
                      ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cc} ({count})
              </button>
            ))}
          </>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {tab === 'reshiki' ? (
          <div className="grid grid-cols-2 gap-2">
            {filteredBuiltin.map(({ def, preview }) => (
              <button
                key={def.id}
                onClick={() => insertLabwareImage({ ...def.defaultState })}
                title={`${def.name} (${def.enName}) — Click để chèn, chọn trên bảng để chỉnh mực nước`}
                className={`group flex flex-col items-center rounded-xl border p-2 text-center transition ${
                  dark
                    ? 'border-slate-700 bg-slate-800/70 hover:border-indigo-400 hover:bg-slate-800'
                    : 'border-slate-200 bg-white hover:border-indigo-400 hover:bg-indigo-50/40'
                }`}
              >
                <div className="flex h-20 w-full items-center justify-center rounded-lg bg-white/90 p-1">
                  <img src={preview} alt={def.name} className="max-h-full max-w-full object-contain" />
                </div>
                <span className="mt-1.5 line-clamp-1 text-[11px] font-medium">{def.name}</span>
                {def.supportsLiquid && (
                  <span className="text-[10px] text-indigo-500">Chỉnh mực nước động</span>
                )}
              </button>
            ))}

            {filteredReshikiImported.map((it) => (
              <div
                key={it.id}
                className={`group relative flex flex-col items-center rounded-xl border p-2 text-center transition ${
                  dark
                    ? 'border-slate-700 bg-slate-800/70 hover:border-indigo-400'
                    : 'border-slate-200 bg-white hover:border-indigo-400'
                }`}
              >
                <button
                  onClick={() => insertImage(it.dataURL, it.mimeType, it.width || 150, it.height || 150)}
                  className="flex w-full flex-col items-center"
                >
                  <div className="flex h-20 w-full items-center justify-center rounded-lg bg-white p-1">
                    <img src={it.dataURL} alt={it.name} className="max-h-full max-w-full object-contain" />
                  </div>
                  <span className="mt-1.5 line-clamp-1 text-[11px] font-medium">{it.name}</span>
                  <span className="text-[10px] text-slate-400">{it.category}</span>
                </button>
                <button
                  onClick={() => void handleDelete('reshiki', it.id)}
                  title="Xóa khỏi thư viện"
                  className="absolute top-1.5 right-1.5 rounded bg-white/90 p-1 text-slate-400 opacity-0 shadow-sm hover:text-red-600 group-hover:opacity-100"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>
        ) : filteredChemdraw.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center px-4 text-center text-xs text-slate-400">
            <FileUp size={26} className="mb-2 opacity-50" />
            <p>Chưa có Template ChemDraw nào.</p>
            <p className="mt-1 text-[11px]">
              Mỗi file <code>.ctp</code> / <code>.cdx</code> / <code>.cdxml</code> khi import sẽ tự động tách thành
              một mục riêng kèm từng hình độc lập.
            </p>
          </div>
        ) : cat === 'all' ? (
          /* Chế độ Tất cả: phân tách rõ từng mục có thể thu gọn/mở rộng, đổi tên mục, xóa cả mục */
          <div className="space-y-3">
            {groupedChemdraw.map(([groupName, groupItems]) => {
              const collapsed = Boolean(collapsedCats[groupName])
              return (
                <section key={groupName} className="space-y-1.5">
                  <div
                    className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-xs ${
                      dark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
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
                        className="w-full rounded border border-indigo-400 bg-white px-1.5 py-0.5 text-xs text-slate-800 outline-none"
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
                          {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                          <span className="truncate">{groupName}</span>
                          <span className="shrink-0 font-normal opacity-65">({groupItems.length})</span>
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
                            className="rounded p-1 opacity-70 hover:bg-white/70 hover:text-indigo-600 hover:opacity-100"
                          >
                            <Pencil size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteCat((prev) => (prev === groupName ? null : groupName))
                            }
                            title="Xóa cả mục này"
                            className="rounded p-1 opacity-70 hover:bg-red-100 hover:text-red-600 hover:opacity-100"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {confirmDeleteCat === groupName && (
                    <div className="flex items-center justify-between gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] text-red-700">
                      <span className="truncate">
                        Xóa cả mục "{groupName}" ({groupItems.length} hình)?
                      </span>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteCategory(groupName)}
                          className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-red-700"
                        >
                          Xóa
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCat(null)}
                          className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600"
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
            <div className="flex items-center justify-between rounded-lg bg-slate-100 px-2 py-1 text-xs text-slate-700">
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
                  className="w-full rounded border border-indigo-400 bg-white px-1.5 py-0.5 text-xs outline-none"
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
                      className="rounded p-1 hover:bg-white hover:text-indigo-600"
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCat((prev) => (prev === cat ? null : cat))}
                      title="Xóa cả mục"
                      className="rounded p-1 hover:bg-red-100 hover:text-red-600"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </>
              )}
            </div>
            {confirmDeleteCat === cat && (
              <div className="flex items-center justify-between gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] text-red-700">
                <span className="truncate">Xóa cả mục "{cat}"?</span>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => void handleDeleteCategory(cat)}
                    className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-medium text-white"
                  >
                    Xóa
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCat(null)}
                    className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xs rounded-xl border border-slate-200 bg-white p-3.5 text-slate-800 shadow-2xl">
            <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-1.5">
              <span className="text-xs font-semibold">Đổi tên / Chuyển mục hình</span>
              <button onClick={() => setEditingItem(null)} className="rounded p-0.5 hover:bg-slate-100">
                <X size={14} />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Tên hình:</label>
                <input
                  value={editingItem.name}
                  onChange={(e) => setEditingItem((prev) => (prev ? { ...prev, name: e.target.value } : null))}
                  className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Chọn mục có sẵn:</label>
                <select
                  value={editingItem.category}
                  onChange={(e) =>
                    setEditingItem((prev) => (prev ? { ...prev, category: e.target.value, newCategory: '' } : null))
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs outline-none focus:border-indigo-500"
                >
                  {chemdrawCategoryCounts.map(([cc]) => (
                    <option key={cc} value={cc}>
                      {cc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">
                  Hoặc tạo mục mới (để trống nếu dùng mục trên):
                </label>
                <input
                  value={editingItem.newCategory}
                  onChange={(e) =>
                    setEditingItem((prev) => (prev ? { ...prev, newCategory: e.target.value } : null))
                  }
                  placeholder="Ví dụ: Dụng cụ điện phân, Vòng thơm..."
                  className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="mt-3.5 flex justify-end gap-1.5 border-t border-slate-100 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleSaveItemEdit()}
                className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Lưu
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="border-t border-slate-200/70 px-3 py-1.5 text-[10px] text-slate-400">
        {tab === 'reshiki'
          ? 'Mẹo: Chọn dụng cụ ReShiki trên bảng để chỉnh Mực nước / Màu / Sủi bọt / Ngọn lửa.'
          : 'Mẹo: Di chuột lên hình để chuyển mục, đổi tên hoặc xóa. Click tiêu đề mục để thu gọn.'}
      </div>
    </aside>
  )
}
