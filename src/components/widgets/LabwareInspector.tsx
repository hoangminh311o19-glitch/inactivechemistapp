import { Droplets, Flame, Lock, Sparkles, ToggleLeft, ToggleRight, X } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { updateLabwareElement } from '../canvas/boardApi'
import {
  ELECTRODE_PRESETS,
  getLabwareDef,
  SOLUTION_COLORS,
  type LabwareState,
} from './labwareEngine'

/**
 * Thanh thuộc tính nổi (Labware Inspector) hiện ra khi chọn 1 dụng cụ parametric ReShiki trên Excalidraw.
 * Cho phép chỉnh thời gian thực: mực nước (0–100%), màu dung dịch, bọt khí, ngọn lửa, nút đậy, chất liệu điện cực.
 */
export default function LabwareInspector() {
  const selected = useAppStore((s) => s.selectedLabware)
  const setSelectedLabware = useAppStore((s) => s.setSelectedLabware)
  const dark = useAppStore((s) => s.background === 'chalkboard')

  if (!selected) return null
  const def = getLabwareDef(selected.state.itemId)
  if (!def) return null

  const applyPatch = (patch: Partial<LabwareState>) => {
    const nextState: LabwareState = { ...selected.state, ...patch }
    setSelectedLabware({ elementId: selected.elementId, state: nextState })
    updateLabwareElement(selected.elementId, nextState)
  }

  return (
    <div
      className={`fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center gap-3 rounded-2xl border px-3.5 py-2 shadow-2xl backdrop-blur ${
        dark
          ? 'border-slate-700 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      }`}
    >
      <div className="flex items-center gap-1.5 border-r border-slate-200/70 pr-2.5 text-xs font-semibold">
        <Droplets size={14} className="text-indigo-500" />
        <span>{def.name}</span>
      </div>

      {/* Thanh trượt Mực nước / Pít-tông xy-lanh / Độ căng bóng 0% -> 100% */}
      {def.supportsLiquid && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-[11px] opacity-75">{def.sliderLabel ?? 'Mực nước'}:</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={selected.state.liquidLevel}
            onChange={(e) => applyPatch({ liquidLevel: Number(e.target.value) })}
            className="h-1.5 w-24 cursor-pointer accent-indigo-600"
          />
          <span className="w-8 text-right font-mono text-[11px] font-semibold">
            {selected.state.liquidLevel}%
          </span>
        </div>
      )}

      {/* Bảng chọn màu dung dịch */}
      {def.supportsLiquid && (
        <div className="flex items-center gap-1 border-l border-slate-200/70 pl-2.5">
          {SOLUTION_COLORS.map((c) => (
            <button
              key={c.color}
              type="button"
              title={c.name}
              onClick={() => applyPatch({ liquidColor: c.color })}
              style={{ backgroundColor: c.color }}
              className={`h-4 w-4 rounded-full border transition ${
                selected.state.liquidColor.toLowerCase() === c.color.toLowerCase()
                  ? 'scale-110 border-indigo-600 ring-2 ring-indigo-300'
                  : 'border-slate-400/60 hover:scale-110'
              }`}
            />
          ))}
          <input
            type="color"
            title="Chọn màu dung dịch tùy ý"
            value={selected.state.liquidColor}
            onChange={(e) => applyPatch({ liquidColor: e.target.value })}
            className="ml-0.5 h-5 w-5 cursor-pointer rounded border border-slate-300 bg-transparent p-0"
          />
        </div>
      )}

      {/* Trạng thái: Sủi bọt khí */}
      {def.supportsBubbles && (
        <button
          type="button"
          onClick={() => applyPatch({ hasBubbles: !selected.state.hasBubbles })}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
            selected.state.hasBubbles
              ? 'bg-sky-500 text-white'
              : dark
                ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <Sparkles size={12} /> Sủi bọt
        </button>
      )}

      {/* Trạng thái: Ngọn lửa đèn cồn */}
      {def.supportsFlame && (
        <button
          type="button"
          onClick={() => applyPatch({ hasFlame: !selected.state.hasFlame })}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
            selected.state.hasFlame
              ? 'bg-orange-500 text-white'
              : dark
                ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <Flame size={12} /> {selected.state.hasFlame ? 'Đang cháy' : 'Tắt lửa'}
        </button>
      )}

      {/* Trạng thái: Khóa thủy tinh / Van (Đóng / Mở) */}
      {def.supportsValve && (
        <button
          type="button"
          onClick={() => applyPatch({ isValveOpen: !(selected.state.isValveOpen !== false) })}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
            selected.state.isValveOpen !== false
              ? 'bg-emerald-600 text-white'
              : 'bg-red-600 text-white'
          }`}
        >
          {selected.state.isValveOpen !== false ? <ToggleRight size={13} /> : <ToggleLeft size={13} />}
          {selected.state.isValveOpen !== false ? 'Khóa: Mở' : 'Khóa: Đóng'}
        </button>
      )}

      {/* Trạng thái: Nút cao su / Nắp đậy */}
      {def.supportsStopper && (
        <button
          type="button"
          onClick={() => applyPatch({ hasStopper: !selected.state.hasStopper })}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
            selected.state.hasStopper
              ? 'bg-slate-700 text-white'
              : dark
                ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <Lock size={12} /> {selected.state.hasStopper ? 'Có nút đậy' : 'Mở nắp'}
        </button>
      )}

      {/* Trạng thái: Chất liệu điện cực (Cu / Zn / Pt / C) */}
      {def.supportsElectrode && (
        <div className="flex items-center gap-1 text-xs">
          <span className="text-[11px] opacity-75">Điện cực:</span>
          {ELECTRODE_PRESETS.map((ep) => (
            <button
              key={ep.label}
              type="button"
              title={ep.name}
              onClick={() => applyPatch({ electrodeLabel: ep.label })}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                (selected.state.electrodeLabel ?? 'Cu') === ep.label
                  ? 'bg-indigo-600 text-white'
                  : dark
                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {ep.label}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => setSelectedLabware(null)}
        title="Ẩn thanh thuộc tính"
        className="rounded p-1 opacity-60 hover:bg-slate-200/60 hover:opacity-100"
      >
        <X size={13} />
      </button>
    </div>
  )
}
