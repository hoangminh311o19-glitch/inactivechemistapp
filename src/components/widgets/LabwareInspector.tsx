import { Droplets, Flame, Lock, RotateCcw, Sparkles, ToggleLeft, ToggleRight, X } from 'lucide-react'
import { useAppStore } from '../../store/useAppStore'
import { updateLabwareElement } from '../canvas/boardApi'
import {
  ELECTRODE_PRESETS,
  getLabwareDef,
  SOLUTION_COLORS,
  type LabwareState,
} from './labwareEngine'

/**
 * Thanh thuộc tính nổi (Labware Inspector) theo theme Inactive Chemist (#2D3732 / #C8925A / #B83227).
 */
export default function LabwareInspector() {
  const selected = useAppStore((s) => s.selectedLabware)
  const setSelectedLabware = useAppStore((s) => s.setSelectedLabware)

  if (!selected) return null
  const def = getLabwareDef(selected.state.itemId)
  if (!def) return null

  const applyPatch = (patch: Partial<LabwareState>) => {
    const nextState: LabwareState = { ...selected.state, ...patch }
    setSelectedLabware({ elementId: selected.elementId, state: nextState })
    updateLabwareElement(selected.elementId, nextState)
  }

  return (
    <div className="fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center gap-3 rounded-2xl border border-[#3E4A44] bg-[#2D3732]/95 px-3.5 py-2 text-[#F5F3EE] shadow-2xl backdrop-blur">
      <div className="flex items-center gap-1.5 border-r border-[#3E4A44] pr-2.5 text-xs font-semibold">
        <Droplets size={14} className="text-[#C8925A]" />
        <span>{def.name}</span>
      </div>

      {/* Thanh trượt Mực nước / Pít-tông / Độ căng / Nhiệt độ */}
      {def.supportsLiquid && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-[11px] text-[#B9C0BC]">{def.sliderLabel ?? 'Mực nước'}:</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={selected.state.liquidLevel}
            onChange={(e) => applyPatch({ liquidLevel: Number(e.target.value) })}
            className="h-1.5 w-24 cursor-pointer accent-[#C8925A]"
          />
          <span className="w-8 text-right font-mono text-[11px] font-semibold text-[#C8925A]">
            {selected.state.liquidLevel}%
          </span>
        </div>
      )}

      {/* Bảng chọn màu dung dịch / kết tủa / khí (Full Color Palette + Hex Picker + Reset) */}
      {def.supportsLiquid && (
        <div className="flex flex-wrap items-center gap-1 border-l border-[#3E4A44] pl-2.5">
          {SOLUTION_COLORS.map((c) => (
            <button
              key={c.color}
              type="button"
              title={c.name}
              onClick={() => applyPatch({ liquidColor: c.color })}
              style={{ backgroundColor: c.color }}
              className={`h-4 w-4 rounded-full border transition ${
                selected.state.liquidColor.toLowerCase() === c.color.toLowerCase()
                  ? 'scale-110 border-[#F5F3EE] ring-2 ring-[#C8925A]'
                  : 'border-[#3E4A44] hover:scale-110'
              }`}
            />
          ))}
          <input
            type="color"
            title="Chọn mã màu tùy ý (Hex Picker)"
            value={selected.state.liquidColor}
            onChange={(e) => applyPatch({ liquidColor: e.target.value })}
            className="ml-0.5 h-5 w-5 cursor-pointer rounded border border-[#3E4A44] bg-transparent p-0"
          />
          <button
            type="button"
            title={`Đặt lại màu mặc định (${def.defaultState.liquidColor})`}
            onClick={() => applyPatch({ liquidColor: def.defaultState.liquidColor })}
            className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
          >
            <RotateCcw size={12} />
          </button>
        </div>
      )}

      {/* Sủi bọt khí */}
      {def.supportsBubbles && (
        <button
          type="button"
          onClick={() => applyPatch({ hasBubbles: !selected.state.hasBubbles })}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
            selected.state.hasBubbles
              ? 'bg-[#C8925A] text-[#232B27]'
              : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
          }`}
        >
          <Sparkles size={12} /> Sủi bọt
        </button>
      )}

      {/* Ngọn lửa / Gia nhiệt */}
      {def.supportsFlame && (
        <button
          type="button"
          onClick={() => applyPatch({ hasFlame: !selected.state.hasFlame })}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
            selected.state.hasFlame
              ? 'bg-[#B83227] text-[#F5F3EE]'
              : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
          }`}
        >
          <Flame size={12} /> {selected.state.hasFlame ? 'Đang bật' : 'Đã tắt'}
        </button>
      )}

      {/* Khóa thủy tinh / Van */}
      {def.supportsValve && (
        <button
          type="button"
          onClick={() => applyPatch({ isValveOpen: !(selected.state.isValveOpen !== false) })}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
            selected.state.isValveOpen !== false
              ? 'bg-[#4E9A6F] text-[#F5F3EE]'
              : 'bg-[#B83227] text-[#F5F3EE]'
          }`}
        >
          {selected.state.isValveOpen !== false ? <ToggleRight size={13} /> : <ToggleLeft size={13} />}
          {selected.state.isValveOpen !== false ? 'Khóa: Mở' : 'Khóa: Đóng'}
        </button>
      )}

      {/* Nút cao su / Nắp đậy */}
      {def.supportsStopper && (
        <button
          type="button"
          onClick={() => applyPatch({ hasStopper: !selected.state.hasStopper })}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
            selected.state.hasStopper
              ? 'bg-[#C8925A] text-[#232B27]'
              : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
          }`}
        >
          <Lock size={12} /> {selected.state.hasStopper ? 'Có nút đậy' : 'Mở nắp'}
        </button>
      )}

      {/* Điện cực */}
      {def.supportsElectrode && (
        <div className="flex items-center gap-1 text-xs">
          <span className="text-[11px] text-[#B9C0BC]">Điện cực:</span>
          {ELECTRODE_PRESETS.map((ep) => (
            <button
              key={ep.label}
              type="button"
              title={ep.name}
              onClick={() => applyPatch({ electrodeLabel: ep.label })}
              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                (selected.state.electrodeLabel ?? 'Cu') === ep.label
                  ? 'bg-[#B83227] text-[#F5F3EE]'
                  : 'bg-[#232B27] text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]'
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
        className="rounded p-1 text-[#B9C0BC] hover:bg-[#3E4A44] hover:text-[#F5F3EE]"
      >
        <X size={13} />
      </button>
    </div>
  )
}
