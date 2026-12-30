import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Delete } from 'lucide-react'
import type { ReactNode } from 'react'
import type { AngleUnit, EditorAction } from './types'

interface CasioKeypadProps {
  angleUnit: AngleUnit
  showExact: boolean
  onAction: (action: EditorAction) => void
  onEvaluate: () => void
  onToggleAngle: () => void
  onToggleExact: () => void
  equalsLabel?: string
  equalsTitle?: string
  compact?: boolean
}

interface KeyDef {
  label: ReactNode
  title: string
  variant?: 'num' | 'op' | 'fn' | 'danger' | 'accent' | 'nav'
  onPress: () => void
}

export default function CasioKeypad({
  angleUnit,
  showExact,
  onAction,
  onEvaluate,
  onToggleAngle,
  onToggleExact,
  equalsLabel,
  equalsTitle,
  compact = false,
}: CasioKeypadProps) {
  const preventFocusSteal = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault()
  }

  const keyCls = (variant: KeyDef['variant'] = 'fn') => {
    switch (variant) {
      case 'num':
        return 'bg-[#36413B] hover:bg-[#43514A] active:bg-[#2B3530] text-[#F5F3EE] border-[#4A5851] font-semibold text-sm'
      case 'op':
        return 'bg-[#2A332E] hover:bg-[#3A463F] active:bg-[#232B27] text-[#C8925A] border-[#46534C] font-semibold text-sm'
      case 'danger':
        return 'bg-[#B83227] hover:bg-[#99261D] active:bg-[#7F1F18] text-[#F5F3EE] border-[#99261D] font-semibold text-xs'
      case 'accent':
        return 'bg-[#4E9A6F] hover:bg-[#3F815B] active:bg-[#336A4B] text-[#F5F3EE] border-[#41845E] font-bold text-base'
      case 'nav':
        return 'bg-[#232B27] hover:bg-[#323D37] active:bg-[#1C231F] text-[#B9C0BC] hover:text-[#F5F3EE] border-[#3E4A44] text-xs'
      case 'fn':
      default:
        return 'bg-[#232B27] hover:bg-[#313B36] active:bg-[#1C231F] text-[#F5F3EE] border-[#3E4A44] text-[11px] font-medium'
    }
  }

  const navRow: KeyDef[] = [
    {
      label: <ArrowLeft size={14} />,
      title: 'Di chuyển con trỏ sang trái (←)',
      variant: 'nav',
      onPress: () => onAction({ type: 'move_left' }),
    },
    {
      label: <ArrowUp size={14} />,
      title: 'Di chuyển lên tử số / bậc căn (↑)',
      variant: 'nav',
      onPress: () => onAction({ type: 'move_up' }),
    },
    {
      label: <ArrowDown size={14} />,
      title: 'Di chuyển xuống mẫu số / cơ số (↓)',
      variant: 'nav',
      onPress: () => onAction({ type: 'move_down' }),
    },
    {
      label: <ArrowRight size={14} />,
      title: 'Di chuyển con trỏ sang phải (→)',
      variant: 'nav',
      onPress: () => onAction({ type: 'move_right' }),
    },
    {
      label: 'S⇔D',
      title: showExact ? 'Chuyển sang số thập phân' : 'Chuyển sang phân số chính xác',
      variant: 'op',
      onPress: onToggleExact,
    },
    {
      label: angleUnit === 'deg' ? 'Deg' : 'Rad',
      title: 'Đổi đơn vị góc Độ / Radian',
      variant: 'op',
      onPress: onToggleAngle,
    },
  ]

  const fnRows: KeyDef[][] = [
    [
      { label: '□/□', title: 'Phân số (phím \\)', onPress: () => onAction({ type: 'insert_frac' }) },
      { label: '√□', title: 'Căn bậc hai (sqrt)', onPress: () => onAction({ type: 'insert_sqrt' }) },
      { label: 'ⁿ√□', title: 'Căn bậc n', onPress: () => onAction({ type: 'insert_nroot' }) },
      { label: 'x²', title: 'Bình phương', onPress: () => onAction({ type: 'insert_square' }) },
      { label: 'x^□', title: 'Lũy thừa (phím ^)', onPress: () => onAction({ type: 'insert_pow' }) },
      { label: 'log_□', title: 'Logarit cơ số bất kỳ', onPress: () => onAction({ type: 'insert_logbase' }) },
    ],
    [
      { label: 'sin', title: 'sin(x)', onPress: () => onAction({ type: 'insert_func', name: 'sin' }) },
      { label: 'cos', title: 'cos(x)', onPress: () => onAction({ type: 'insert_func', name: 'cos' }) },
      { label: 'tan', title: 'tan(x)', onPress: () => onAction({ type: 'insert_func', name: 'tan' }) },
      { label: 'sin⁻¹', title: 'arcsin(x)', onPress: () => onAction({ type: 'insert_func', name: 'asin' }) },
      { label: 'cos⁻¹', title: 'arccos(x)', onPress: () => onAction({ type: 'insert_func', name: 'acos' }) },
      { label: 'tan⁻¹', title: 'arctan(x)', onPress: () => onAction({ type: 'insert_func', name: 'atan' }) },
    ],
    [
      { label: 'ln', title: 'Logarit tự nhiên ln(x)', onPress: () => onAction({ type: 'insert_func', name: 'ln' }) },
      { label: 'log', title: 'Logarit cơ số 10 log(x)', onPress: () => onAction({ type: 'insert_func', name: 'log' }) },
      { label: '|x|', title: 'Giá trị tuyệt đối |x|', onPress: () => onAction({ type: 'insert_func', name: 'abs' }) },
      { label: '(', title: 'Mở ngoặc (', onPress: () => onAction({ type: 'insert_paren', open: '(' }) },
      { label: ')', title: 'Đóng ngoặc )', onPress: () => onAction({ type: 'insert_paren', open: ')' }) },
      { label: 'x⁻¹', title: 'Nghịch đảo x⁻¹', onPress: () => onAction({ type: 'insert_reciprocal' }) },
    ],
    [
      { label: 'π', title: 'Hằng số Pi (pi)', onPress: () => onAction({ type: 'insert_const', value: 'pi' }) },
      { label: 'e', title: 'Hằng số Euler (e)', onPress: () => onAction({ type: 'insert_const', value: 'e' }) },
      { label: 'x', title: 'Biến x', onPress: () => onAction({ type: 'insert_const', value: 'x' }) },
      { label: 'x!', title: 'Giai thừa (!)', onPress: () => onAction({ type: 'insert_postfix', value: '!' }) },
      { label: '%', title: 'Phần trăm (%)', onPress: () => onAction({ type: 'insert_postfix', value: '%' }) },
      { label: '×10ⁿ', title: 'Nhân 10 mũ n', onPress: () => onAction({ type: 'insert_sci10' }) },
    ],
  ]

  const mainRows: KeyDef[][] = [
    [
      { label: '7', title: '7', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '7' }) },
      { label: '8', title: '8', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '8' }) },
      { label: '9', title: '9', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '9' }) },
      {
        label: (
          <span className="flex items-center gap-0.5">
            <Delete size={13} /> DEL
          </span>
        ),
        title: 'Xóa lùi 1 ký tự (Backspace)',
        variant: 'danger',
        onPress: () => onAction({ type: 'backspace' }),
      },
      {
        label: 'AC',
        title: 'Xóa toàn bộ biểu thức (Delete)',
        variant: 'danger',
        onPress: () => onAction({ type: 'clear' }),
      },
    ],
    [
      { label: '4', title: '4', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '4' }) },
      { label: '5', title: '5', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '5' }) },
      { label: '6', title: '6', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '6' }) },
      { label: '×', title: 'Phép nhân (*)', variant: 'op', onPress: () => onAction({ type: 'insert_op', op: '*' }) },
      { label: '÷', title: 'Phép chia (/)', variant: 'op', onPress: () => onAction({ type: 'insert_op', op: '/' }) },
    ],
    [
      { label: '1', title: '1', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '1' }) },
      { label: '2', title: '2', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '2' }) },
      { label: '3', title: '3', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '3' }) },
      { label: '+', title: 'Phép cộng (+)', variant: 'op', onPress: () => onAction({ type: 'insert_op', op: '+' }) },
      { label: '−', title: 'Phép trừ (-)', variant: 'op', onPress: () => onAction({ type: 'insert_op', op: '-' }) },
    ],
    [
      { label: '0', title: '0', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '0' }) },
      { label: '.', title: 'Dấu thập phân (.)', variant: 'num', onPress: () => onAction({ type: 'insert_char', char: '.' }) },
      { label: 'Ans', title: 'Kết quả phép tính trước (ans)', variant: 'op', onPress: () => onAction({ type: 'insert_const', value: 'ans' }) },
      { label: '×10^', title: 'Lũy thừa cơ số 10', variant: 'op', onPress: () => onAction({ type: 'insert_sci10' }) },
      { label: equalsLabel ?? '=', title: equalsTitle ?? 'Tính kết quả (Enter)', variant: 'accent', onPress: onEvaluate },
    ],
  ]

  const fnHeight = compact ? 'h-6' : 'h-7'
  const mainHeight = compact ? 'h-8' : 'h-9'

  return (
    <div className="space-y-1.5 select-none">
      {/* Navigation & Mode Row */}
      <div className="grid grid-cols-6 gap-1">
        {navRow.map((k, idx) => (
          <button
            key={idx}
            type="button"
            onMouseDown={preventFocusSteal}
            onClick={k.onPress}
            title={k.title}
            className={`flex ${fnHeight} items-center justify-center rounded-md border transition ${keyCls(k.variant)}`}
          >
            {k.label}
          </button>
        ))}
      </div>

      {/* Scientific Function Rows */}
      <div className="space-y-1">
        {fnRows.map((row, rIdx) => (
          <div key={rIdx} className="grid grid-cols-6 gap-1">
            {row.map((k, cIdx) => (
              <button
                key={cIdx}
                type="button"
                onMouseDown={preventFocusSteal}
                onClick={k.onPress}
                title={k.title}
                className={`flex ${fnHeight} items-center justify-center rounded-md border transition ${keyCls(k.variant)}`}
              >
                {k.label}
              </button>
            ))}
          </div>
        ))}
      </div>

      {/* Numeric & Main Operators */}
      <div className="space-y-1 pt-0.5">
        {mainRows.map((row, rIdx) => (
          <div key={rIdx} className="grid grid-cols-5 gap-1">
            {row.map((k, cIdx) => (
              <button
                key={cIdx}
                type="button"
                onMouseDown={preventFocusSteal}
                onClick={k.onPress}
                title={k.title}
                className={`flex ${mainHeight} items-center justify-center rounded-md border transition ${keyCls(k.variant)}`}
              >
                {k.label}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
