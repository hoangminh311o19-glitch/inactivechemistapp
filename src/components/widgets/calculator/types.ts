export type AngleUnit = 'deg' | 'rad'
export type CalculatorMode = 'comp' | 'eqn_poly' | 'eqn_sys' | 'graph'
export type EqnSubTab = 'poly' | 'solve' | 'sys'

export const MEMORY_VARS = ['A', 'B', 'C', 'D', 'E', 'F', 'M'] as const
export type MemoryVar = (typeof MEMORY_VARS)[number]
export type MemoryMap = Record<MemoryVar, number>

export type EqnActiveField =
  | { tab: 'poly'; index: number }
  | { tab: 'solve'; field: 'lhs' | 'rhs' | 'guess' }
  | { tab: 'sys'; row: number; col: number } // col === sysSize means RHS b[row]

export type CalcErrorCode = 'SYNTAX_ERROR' | 'DOMAIN_ERROR' | 'OVERFLOW_ERROR'

export interface CalcError {
  code: CalcErrorCode
  message: string
}

export interface Rational {
  n: bigint
  d: bigint // always > 0n, reduced by gcd(|n|, d)
}

export type EvalResult =
  | {
      ok: true
      value: number
      formatted: string
      exact?: Rational
      exactLatex?: string
    }
  | {
      ok: false
      error: CalcError
    }

export type FuncName =
  | 'sin'
  | 'cos'
  | 'tan'
  | 'asin'
  | 'acos'
  | 'atan'
  | 'ln'
  | 'log'
  | 'abs'

export type ExprNode =
  | { kind: 'num'; value: string } // single character ('0'..'9' or '.') in editor AST; adjacent num nodes coalesce into one numeric literal
  | { kind: 'op'; value: '+' | '-' | '*' | '/' }
  | { kind: 'const'; value: 'pi' | 'e' | 'ans' | 'x' }
  | { kind: 'var'; name: MemoryVar }
  | { kind: 'paren'; open: '(' | ')' }
  | { kind: 'func'; name: FuncName; arg: ExprSequence }
  | { kind: 'frac'; num: ExprSequence; den: ExprSequence }
  | { kind: 'sqrt'; radicand: ExprSequence }
  | { kind: 'nroot'; index: ExprSequence; radicand: ExprSequence }
  | { kind: 'pow'; exp: ExprSequence } // attaches as superscript to preceding atom/group, or uses base if needed
  | { kind: 'logbase'; base: ExprSequence; arg: ExprSequence }
  | { kind: 'postfix'; value: '!' | '%' }
  | { kind: 'sci10'; exp: ExprSequence } // ×10^{exp}

export type ExprSequence = ExprNode[]

export type SlotField = 'num' | 'den' | 'radicand' | 'index' | 'exp' | 'base' | 'arg'

export interface CursorSegment {
  nodeIndex: number
  slot: SlotField
}

export interface CursorPath {
  segments: CursorSegment[]
  offset: number // 0..seq.length inside target sequence
}

export interface EditorState {
  seq: ExprSequence
  cursor: CursorPath
  /** Transient flag set true by insert_func and cleared on any other action to consume one redundant '(' typed after a function name. */
  justOpenedFunc?: boolean
}

export type EditorAction =
  | { type: 'insert_char'; char: string } // '0'-'9', '.'
  | { type: 'insert_op'; op: '+' | '-' | '*' | '/' }
  | { type: 'insert_const'; value: 'pi' | 'e' | 'ans' | 'x' }
  | { type: 'insert_var'; name: MemoryVar }
  | { type: 'insert_paren'; open: '(' | ')' }
  | { type: 'insert_func'; name: FuncName }
  | { type: 'insert_frac' }
  | { type: 'insert_sqrt' }
  | { type: 'insert_nroot' }
  | { type: 'insert_pow' }
  | { type: 'insert_square' }
  | { type: 'insert_reciprocal' }
  | { type: 'insert_logbase' }
  | { type: 'insert_sci10' }
  | { type: 'insert_postfix'; value: '!' | '%' }
  | { type: 'move_left' }
  | { type: 'move_right' }
  | { type: 'move_up' }
  | { type: 'move_down' }
  | { type: 'backspace' }
  | { type: 'clear' }
  | { type: 'set_seq'; seq: ExprSequence }
