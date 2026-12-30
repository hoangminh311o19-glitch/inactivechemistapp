import type {
  CursorPath,
  CursorSegment,
  EditorAction,
  EditorState,
  ExprNode,
  ExprSequence,
  SlotField,
} from './types'

const CURSOR_LATEX = '\\color{#B83227}{\\vert}'

function cloneNode(node: ExprNode): ExprNode {
  switch (node.kind) {
    case 'num':
    case 'op':
    case 'const':
    case 'var':
    case 'paren':
    case 'postfix':
      return { ...node }
    case 'func':
      return { kind: 'func', name: node.name, arg: cloneSeq(node.arg) }
    case 'frac':
      return { kind: 'frac', num: cloneSeq(node.num), den: cloneSeq(node.den) }
    case 'sqrt':
      return { kind: 'sqrt', radicand: cloneSeq(node.radicand) }
    case 'nroot':
      return { kind: 'nroot', index: cloneSeq(node.index), radicand: cloneSeq(node.radicand) }
    case 'pow':
      return { kind: 'pow', exp: cloneSeq(node.exp) }
    case 'logbase':
      return { kind: 'logbase', base: cloneSeq(node.base), arg: cloneSeq(node.arg) }
    case 'sci10':
      return { kind: 'sci10', exp: cloneSeq(node.exp) }
  }
}

export function cloneSeq(seq: ExprSequence): ExprSequence {
  return seq.map(cloneNode)
}

function getSlotOrder(node: ExprNode): SlotField[] {
  switch (node.kind) {
    case 'frac':
      return ['num', 'den']
    case 'nroot':
      return ['index', 'radicand']
    case 'logbase':
      return ['base', 'arg']
    case 'sqrt':
      return ['radicand']
    case 'pow':
    case 'sci10':
      return ['exp']
    case 'func':
      return ['arg']
    default:
      return []
  }
}

function getNodeSlot(node: ExprNode, slot: SlotField): ExprSequence | null {
  switch (node.kind) {
    case 'frac':
      if (slot === 'num') return node.num
      if (slot === 'den') return node.den
      return null
    case 'nroot':
      if (slot === 'index') return node.index
      if (slot === 'radicand') return node.radicand
      return null
    case 'logbase':
      if (slot === 'base') return node.base
      if (slot === 'arg') return node.arg
      return null
    case 'sqrt':
      return slot === 'radicand' ? node.radicand : null
    case 'pow':
    case 'sci10':
      return slot === 'exp' ? node.exp : null
    case 'func':
      return slot === 'arg' ? node.arg : null
    default:
      return null
  }
}

function setNodeSlot(node: ExprNode, slot: SlotField, next: ExprSequence): void {
  switch (node.kind) {
    case 'frac':
      if (slot === 'num') node.num = next
      else if (slot === 'den') node.den = next
      break
    case 'nroot':
      if (slot === 'index') node.index = next
      else if (slot === 'radicand') node.radicand = next
      break
    case 'logbase':
      if (slot === 'base') node.base = next
      else if (slot === 'arg') node.arg = next
      break
    case 'sqrt':
      if (slot === 'radicand') node.radicand = next
      break
    case 'pow':
    case 'sci10':
      if (slot === 'exp') node.exp = next
      break
    case 'func':
      if (slot === 'arg') node.arg = next
      break
  }
}

function isContainerNode(node: ExprNode): boolean {
  return getSlotOrder(node).length > 0
}

function areAllSlotsEmpty(node: ExprNode): boolean {
  const slots = getSlotOrder(node)
  return slots.every((s) => (getNodeSlot(node, s)?.length ?? 0) === 0)
}

function resolveSequenceAndParent(
  root: ExprSequence,
  segments: CursorSegment[],
): { seq: ExprSequence; parentNode: ExprNode | null; parentSeq: ExprSequence | null } {
  let seq = root
  let parentNode: ExprNode | null = null
  let parentSeq: ExprSequence | null = null

  for (const seg of segments) {
    const node = seq[seg.nodeIndex]
    if (!node) break
    const slotSeq = getNodeSlot(node, seg.slot)
    if (!slotSeq) break
    parentSeq = seq
    parentNode = node
    seq = slotSeq
  }

  return { seq, parentNode, parentSeq }
}

function sanitizeCursor(root: ExprSequence, cursor: CursorPath): CursorPath {
  let seq = root
  const validSegments: CursorSegment[] = []

  for (const seg of cursor.segments) {
    if (seg.nodeIndex < 0 || seg.nodeIndex >= seq.length) break
    const node = seq[seg.nodeIndex]
    const nextSeq = getNodeSlot(node, seg.slot)
    if (!nextSeq) break
    validSegments.push({ nodeIndex: seg.nodeIndex, slot: seg.slot })
    seq = nextSeq
  }

  const offset = Math.max(0, Math.min(cursor.offset, seq.length))
  return { segments: validSegments, offset }
}

/** Normalize any multi-character num node into single-character num nodes. */
function normalizeNumNodes(seq: ExprSequence): ExprSequence {
  const out: ExprSequence = []
  for (const node of seq) {
    if (node.kind === 'num') {
      for (const ch of node.value) {
        if ((ch >= '0' && ch <= '9') || ch === '.') {
          out.push({ kind: 'num', value: ch })
        }
      }
    } else if (node.kind === 'func') {
      out.push({ kind: 'func', name: node.name, arg: normalizeNumNodes(node.arg) })
    } else if (node.kind === 'frac') {
      out.push({
        kind: 'frac',
        num: normalizeNumNodes(node.num),
        den: normalizeNumNodes(node.den),
      })
    } else if (node.kind === 'sqrt') {
      out.push({ kind: 'sqrt', radicand: normalizeNumNodes(node.radicand) })
    } else if (node.kind === 'nroot') {
      out.push({
        kind: 'nroot',
        index: normalizeNumNodes(node.index),
        radicand: normalizeNumNodes(node.radicand),
      })
    } else if (node.kind === 'pow') {
      out.push({ kind: 'pow', exp: normalizeNumNodes(node.exp) })
    } else if (node.kind === 'logbase') {
      out.push({
        kind: 'logbase',
        base: normalizeNumNodes(node.base),
        arg: normalizeNumNodes(node.arg),
      })
    } else if (node.kind === 'sci10') {
      out.push({ kind: 'sci10', exp: normalizeNumNodes(node.exp) })
    } else {
      out.push(cloneNode(node))
    }
  }
  return out
}

/**
 * Scan backward from `offset` across the immediately preceding contiguous term
 * (coalesced num sequence, const, sqrt/nroot/func/frac/logbase/sci10, or balanced (...) group),
 * plus any trailing pow/postfix modifiers attached to it.
 */
function findPrecedingTermStart(seq: ExprSequence, offset: number): number | null {
  if (offset <= 0) return null
  let idx = offset - 1

  // Include trailing postfix / pow / sci10 nodes attached to the base term
  while (
    idx >= 0 &&
    (seq[idx].kind === 'pow' || seq[idx].kind === 'postfix' || seq[idx].kind === 'sci10')
  ) {
    if (idx === 0) {
      // Orphan trailing pow/postfix/sci10 without base
      return null
    }
    idx--
  }

  if (idx < 0) return null
  const anchor = seq[idx]

  if (anchor.kind === 'op') {
    return null
  }

  if (anchor.kind === 'paren') {
    if (anchor.open === '(') return null
    let depth = 1
    let j = idx - 1
    while (j >= 0 && depth > 0) {
      const n = seq[j]
      if (n.kind === 'paren') {
        if (n.open === ')') depth++
        else depth--
      }
      if (depth === 0) return j
      j--
    }
    return null
  }

  if (anchor.kind === 'num') {
    let start = idx
    while (start > 0 && seq[start - 1].kind === 'num') {
      start--
    }
    return start
  }

  // const, func, frac, sqrt, nroot, logbase, sci10
  return idx
}

function hasUnclosedOpenParen(seq: ExprSequence, upToOffset: number): boolean {
  let depth = 0
  for (let i = 0; i < upToOffset && i < seq.length; i++) {
    const n = seq[i]
    if (n.kind === 'paren') {
      if (n.open === '(') depth++
      else if (depth > 0) depth--
    }
  }
  return depth > 0
}

export function createEmptyEditor(): EditorState {
  return {
    seq: [],
    cursor: { segments: [], offset: 0 },
    justOpenedFunc: false,
  }
}

export function applyEditorAction(state: EditorState, action: EditorAction): EditorState {
  if (action.type === 'clear') {
    return createEmptyEditor()
  }

  if (action.type === 'set_seq') {
    const normalized = normalizeNumNodes(action.seq)
    return {
      seq: normalized,
      cursor: { segments: [], offset: normalized.length },
      justOpenedFunc: false,
    }
  }

  const root = cloneSeq(state.seq)
  const cursor = sanitizeCursor(root, state.cursor)
  const { seq, parentNode, parentSeq } = resolveSequenceAndParent(root, cursor.segments)
  const { offset, segments } = cursor

  const makeState = (
    nextSegments: CursorSegment[],
    nextOffset: number,
    justOpenedFunc = false,
  ): EditorState => ({
    seq: root,
    cursor: sanitizeCursor(root, { segments: nextSegments, offset: nextOffset }),
    justOpenedFunc,
  })

  switch (action.type) {
    case 'insert_char': {
      const ch = action.char
      if (!((ch >= '0' && ch <= '9') || ch === '.')) {
        return makeState(segments, offset, false)
      }
      seq.splice(offset, 0, { kind: 'num', value: ch })
      return makeState(segments, offset + 1, false)
    }

    case 'insert_op': {
      seq.splice(offset, 0, { kind: 'op', value: action.op })
      return makeState(segments, offset + 1, false)
    }

    case 'insert_const': {
      seq.splice(offset, 0, { kind: 'const', value: action.value })
      return makeState(segments, offset + 1, false)
    }

    case 'insert_var': {
      seq.splice(offset, 0, { kind: 'var', name: action.name })
      return makeState(segments, offset + 1, false)
    }

    case 'insert_paren': {
      if (action.open === '(' && state.justOpenedFunc) {
        return makeState(segments, offset, false)
      }

      if (
        action.open === ')' &&
        segments.length > 0 &&
        parentNode?.kind === 'func' &&
        segments[segments.length - 1].slot === 'arg' &&
        !hasUnclosedOpenParen(seq, offset)
      ) {
        const lastSeg = segments[segments.length - 1]
        return makeState(segments.slice(0, -1), lastSeg.nodeIndex + 1, false)
      }

      seq.splice(offset, 0, { kind: 'paren', open: action.open })
      return makeState(segments, offset + 1, false)
    }

    case 'insert_func': {
      const node: ExprNode = { kind: 'func', name: action.name, arg: [] }
      seq.splice(offset, 0, node)
      return makeState([...segments, { nodeIndex: offset, slot: 'arg' }], 0, true)
    }

    case 'insert_frac': {
      const termStart = findPrecedingTermStart(seq, offset)
      if (termStart !== null) {
        const numNodes = seq.splice(termStart, offset - termStart)
        const fracNode: ExprNode = { kind: 'frac', num: numNodes, den: [] }
        seq.splice(termStart, 0, fracNode)
        return makeState([...segments, { nodeIndex: termStart, slot: 'den' }], 0, false)
      }
      const fracNode: ExprNode = { kind: 'frac', num: [], den: [] }
      seq.splice(offset, 0, fracNode)
      return makeState([...segments, { nodeIndex: offset, slot: 'num' }], 0, false)
    }

    case 'insert_sqrt': {
      const node: ExprNode = { kind: 'sqrt', radicand: [] }
      seq.splice(offset, 0, node)
      return makeState([...segments, { nodeIndex: offset, slot: 'radicand' }], 0, false)
    }

    case 'insert_nroot': {
      const node: ExprNode = { kind: 'nroot', index: [], radicand: [] }
      seq.splice(offset, 0, node)
      return makeState([...segments, { nodeIndex: offset, slot: 'index' }], 0, false)
    }

    case 'insert_pow': {
      let insertOffset = offset
      const prev = insertOffset > 0 ? seq[insertOffset - 1] : null
      if (prev && (prev.kind === 'pow' || prev.kind === 'sci10')) {
        const termStart = findPrecedingTermStart(seq, insertOffset)
        if (termStart !== null) {
          seq.splice(termStart, 0, { kind: 'paren', open: '(' })
          seq.splice(insertOffset + 1, 0, { kind: 'paren', open: ')' })
          insertOffset += 2
        }
      }
      const node: ExprNode = { kind: 'pow', exp: [] }
      seq.splice(insertOffset, 0, node)
      return makeState([...segments, { nodeIndex: insertOffset, slot: 'exp' }], 0, false)
    }

    case 'insert_square': {
      let insertOffset = offset
      const prev = insertOffset > 0 ? seq[insertOffset - 1] : null
      if (prev && (prev.kind === 'pow' || prev.kind === 'sci10')) {
        const termStart = findPrecedingTermStart(seq, insertOffset)
        if (termStart !== null) {
          seq.splice(termStart, 0, { kind: 'paren', open: '(' })
          seq.splice(insertOffset + 1, 0, { kind: 'paren', open: ')' })
          insertOffset += 2
        }
      }
      const node: ExprNode = { kind: 'pow', exp: [{ kind: 'num', value: '2' }] }
      seq.splice(insertOffset, 0, node)
      return makeState(segments, insertOffset + 1, false)
    }

    case 'insert_reciprocal': {
      let insertOffset = offset
      const prev = insertOffset > 0 ? seq[insertOffset - 1] : null
      if (prev && (prev.kind === 'pow' || prev.kind === 'sci10')) {
        const termStart = findPrecedingTermStart(seq, insertOffset)
        if (termStart !== null) {
          seq.splice(termStart, 0, { kind: 'paren', open: '(' })
          seq.splice(insertOffset + 1, 0, { kind: 'paren', open: ')' })
          insertOffset += 2
        }
      }
      const node: ExprNode = {
        kind: 'pow',
        exp: [
          { kind: 'op', value: '-' },
          { kind: 'num', value: '1' },
        ],
      }
      seq.splice(insertOffset, 0, node)
      return makeState(segments, insertOffset + 1, false)
    }

    case 'insert_logbase': {
      const node: ExprNode = { kind: 'logbase', base: [], arg: [] }
      seq.splice(offset, 0, node)
      return makeState([...segments, { nodeIndex: offset, slot: 'base' }], 0, false)
    }

    case 'insert_sci10': {
      const node: ExprNode = { kind: 'sci10', exp: [] }
      seq.splice(offset, 0, node)
      return makeState([...segments, { nodeIndex: offset, slot: 'exp' }], 0, false)
    }

    case 'insert_postfix': {
      seq.splice(offset, 0, { kind: 'postfix', value: action.value })
      return makeState(segments, offset + 1, false)
    }

    case 'move_right': {
      if (offset < seq.length) {
        const nextNode = seq[offset]
        if (isContainerNode(nextNode)) {
          const firstSlot = getSlotOrder(nextNode)[0]
          return makeState([...segments, { nodeIndex: offset, slot: firstSlot }], 0, false)
        }
        return makeState(segments, offset + 1, false)
      }
      if (segments.length > 0 && parentNode) {
        const lastSeg = segments[segments.length - 1]
        const order = getSlotOrder(parentNode)
        const slotIdx = order.indexOf(lastSeg.slot)
        if (slotIdx >= 0 && slotIdx + 1 < order.length) {
          const nextSlot = order[slotIdx + 1]
          return makeState(
            [...segments.slice(0, -1), { nodeIndex: lastSeg.nodeIndex, slot: nextSlot }],
            0,
            false,
          )
        }
        return makeState(segments.slice(0, -1), lastSeg.nodeIndex + 1, false)
      }
      return makeState(segments, offset, false)
    }

    case 'move_left': {
      if (offset > 0) {
        const prevNode = seq[offset - 1]
        if (isContainerNode(prevNode)) {
          const order = getSlotOrder(prevNode)
          const lastSlot = order[order.length - 1]
          const slotSeq = getNodeSlot(prevNode, lastSlot) ?? []
          return makeState(
            [...segments, { nodeIndex: offset - 1, slot: lastSlot }],
            slotSeq.length,
            false,
          )
        }
        return makeState(segments, offset - 1, false)
      }
      if (segments.length > 0 && parentNode) {
        const lastSeg = segments[segments.length - 1]
        const order = getSlotOrder(parentNode)
        const slotIdx = order.indexOf(lastSeg.slot)
        if (slotIdx > 0) {
          const prevSlot = order[slotIdx - 1]
          const prevSlotSeq = getNodeSlot(parentNode, prevSlot) ?? []
          return makeState(
            [...segments.slice(0, -1), { nodeIndex: lastSeg.nodeIndex, slot: prevSlot }],
            prevSlotSeq.length,
            false,
          )
        }
        return makeState(segments.slice(0, -1), lastSeg.nodeIndex, false)
      }
      return makeState(segments, offset, false)
    }

    case 'move_up': {
      for (let i = segments.length - 1; i >= 0; i--) {
        const prefix = segments.slice(0, i)
        const seg = segments[i]
        const ownerSeq = resolveSequenceAndParent(root, prefix).seq
        const owner = ownerSeq[seg.nodeIndex]
        if (!owner) continue
        if (owner.kind === 'frac' && seg.slot === 'den') {
          const targetLen = owner.num.length
          return makeState(
            [...prefix, { nodeIndex: seg.nodeIndex, slot: 'num' }],
            Math.min(offset, targetLen),
            false,
          )
        }
        if (owner.kind === 'nroot' && seg.slot === 'radicand') {
          const targetLen = owner.index.length
          return makeState(
            [...prefix, { nodeIndex: seg.nodeIndex, slot: 'index' }],
            Math.min(offset, targetLen),
            false,
          )
        }
        if (owner.kind === 'logbase' && seg.slot === 'base') {
          const targetLen = owner.arg.length
          return makeState(
            [...prefix, { nodeIndex: seg.nodeIndex, slot: 'arg' }],
            Math.min(offset, targetLen),
            false,
          )
        }
      }
      return makeState(segments, offset, false)
    }

    case 'move_down': {
      for (let i = segments.length - 1; i >= 0; i--) {
        const prefix = segments.slice(0, i)
        const seg = segments[i]
        const ownerSeq = resolveSequenceAndParent(root, prefix).seq
        const owner = ownerSeq[seg.nodeIndex]
        if (!owner) continue
        if (owner.kind === 'frac' && seg.slot === 'num') {
          const targetLen = owner.den.length
          return makeState(
            [...prefix, { nodeIndex: seg.nodeIndex, slot: 'den' }],
            Math.min(offset, targetLen),
            false,
          )
        }
        if (owner.kind === 'nroot' && seg.slot === 'index') {
          const targetLen = owner.radicand.length
          return makeState(
            [...prefix, { nodeIndex: seg.nodeIndex, slot: 'radicand' }],
            Math.min(offset, targetLen),
            false,
          )
        }
        if (owner.kind === 'logbase' && seg.slot === 'arg') {
          const targetLen = owner.base.length
          return makeState(
            [...prefix, { nodeIndex: seg.nodeIndex, slot: 'base' }],
            Math.min(offset, targetLen),
            false,
          )
        }
      }
      return makeState(segments, offset, false)
    }

    case 'backspace': {
      if (offset > 0) {
        const prevNode = seq[offset - 1]
        if (isContainerNode(prevNode)) {
          if (areAllSlotsEmpty(prevNode)) {
            seq.splice(offset - 1, 1)
            return makeState(segments, offset - 1, false)
          }
          const order = getSlotOrder(prevNode)
          for (let s = order.length - 1; s >= 0; s--) {
            const slotSeq = getNodeSlot(prevNode, order[s]) ?? []
            if (slotSeq.length > 0 || s === 0) {
              return makeState(
                [...segments, { nodeIndex: offset - 1, slot: order[s] }],
                slotSeq.length,
                false,
              )
            }
          }
        }
        seq.splice(offset - 1, 1)
        return makeState(segments, offset - 1, false)
      }

      // offset === 0 inside a slot
      if (segments.length > 0 && parentNode && parentSeq) {
        const lastSeg = segments[segments.length - 1]
        const order = getSlotOrder(parentNode)
        const slotIdx = order.indexOf(lastSeg.slot)

        // Unwrap frac back into num when backspacing at den[0] with empty den
        if (
          parentNode.kind === 'frac' &&
          lastSeg.slot === 'den' &&
          parentNode.den.length === 0
        ) {
          const unwrapped = parentNode.num
          parentSeq.splice(lastSeg.nodeIndex, 1, ...unwrapped)
          return makeState(segments.slice(0, -1), lastSeg.nodeIndex + unwrapped.length, false)
        }

        // If container is completely empty, delete it
        if (areAllSlotsEmpty(parentNode)) {
          parentSeq.splice(lastSeg.nodeIndex, 1)
          return makeState(segments.slice(0, -1), lastSeg.nodeIndex, false)
        }

        // If in a subsequent slot, step back to the end of the previous slot
        if (slotIdx > 0) {
          const prevSlot = order[slotIdx - 1]
          const prevSlotSeq = getNodeSlot(parentNode, prevSlot) ?? []
          return makeState(
            [...segments.slice(0, -1), { nodeIndex: lastSeg.nodeIndex, slot: prevSlot }],
            prevSlotSeq.length,
            false,
          )
        }

        // In first slot at offset 0 with non-empty content: unwrap first slot or exit to parent
        const firstSlotSeq = getNodeSlot(parentNode, order[0]) ?? []
        if (order.length === 1) {
          parentSeq.splice(lastSeg.nodeIndex, 1, ...firstSlotSeq)
          return makeState(segments.slice(0, -1), lastSeg.nodeIndex, false)
        }
        // For multi-slot (frac.num, nroot.index, logbase.base), exit to before node
        setNodeSlot(parentNode, order[0], firstSlotSeq)
        return makeState(segments.slice(0, -1), lastSeg.nodeIndex, false)
      }

      return makeState(segments, offset, false)
    }
  }
}

function isCursorAtPath(
  cursor: CursorPath | null | undefined,
  currentPath: CursorSegment[],
): number | null {
  if (!cursor) return null
  if (cursor.segments.length !== currentPath.length) return null
  for (let i = 0; i < currentPath.length; i++) {
    if (
      cursor.segments[i].nodeIndex !== currentPath[i].nodeIndex ||
      cursor.segments[i].slot !== currentPath[i].slot
    ) {
      return null
    }
  }
  return cursor.offset
}

function renderFuncLatex(name: ExprNode & { kind: 'func' }, inner: string): string {
  switch (name.name) {
    case 'sin':
      return `\\sin\\left(${inner}\\right)`
    case 'cos':
      return `\\cos\\left(${inner}\\right)`
    case 'tan':
      return `\\tan\\left(${inner}\\right)`
    case 'asin':
      return `\\sin^{-1}\\left(${inner}\\right)`
    case 'acos':
      return `\\cos^{-1}\\left(${inner}\\right)`
    case 'atan':
      return `\\tan^{-1}\\left(${inner}\\right)`
    case 'ln':
      return `\\ln\\left(${inner}\\right)`
    case 'log':
      return `\\log\\left(${inner}\\right)`
    case 'abs':
      return `\\left|${inner}\\right|`
  }
}

function renderSlotLatex(
  slotSeq: ExprSequence,
  path: CursorSegment[],
  cursor: CursorPath | null | undefined,
  showCursor: boolean,
): string {
  const cursorOffset = showCursor ? isCursorAtPath(cursor, path) : null
  if (slotSeq.length === 0) {
    return cursorOffset === 0 ? CURSOR_LATEX : '\\square'
  }
  return renderSeqLatex(slotSeq, path, cursor, showCursor)
}

function renderSeqLatex(
  seq: ExprSequence,
  path: CursorSegment[],
  cursor: CursorPath | null | undefined,
  showCursor: boolean,
): string {
  const cursorOffset = showCursor ? isCursorAtPath(cursor, path) : null

  if (seq.length === 0) {
    return cursorOffset === 0 ? CURSOR_LATEX : '\\square'
  }

  const parts: string[] = []
  const parenStartStack: number[] = []
  let termStartPartIdx = 0
  let i = 0

  while (i < seq.length) {
    if (cursorOffset === i) {
      parts.push(CURSOR_LATEX)
    }

    const node = seq[i]

    if (node.kind === 'num') {
      // Coalesce adjacent single-char num nodes while honoring cursor between digits
      termStartPartIdx = parts.length
      let digits = node.value
      while (i + 1 < seq.length && seq[i + 1].kind === 'num') {
        i++
        if (cursorOffset === i) {
          digits += CURSOR_LATEX
        }
        digits += (seq[i] as { kind: 'num'; value: string }).value
      }
      parts.push(digits)
      i++
      continue
    }

    switch (node.kind) {
      case 'op': {
        if (node.value === '+') parts.push('+')
        else if (node.value === '-') parts.push('-')
        else if (node.value === '*') parts.push('\\times ')
        else parts.push('\\div ')
        termStartPartIdx = parts.length
        break
      }
      case 'const': {
        termStartPartIdx = parts.length
        if (node.value === 'pi') parts.push('\\pi ')
        else if (node.value === 'e') parts.push('e')
        else if (node.value === 'ans') parts.push('\\text{Ans}')
        else parts.push('x')
        break
      }
      case 'var': {
        termStartPartIdx = parts.length
        parts.push(node.name)
        break
      }
      case 'paren': {
        if (node.open === '(') {
          parenStartStack.push(parts.length)
          parts.push('(')
          termStartPartIdx = parts.length
        } else {
          parts.push(')')
          termStartPartIdx = parenStartStack.pop() ?? 0
        }
        break
      }
      case 'postfix': {
        parts.push(node.value === '%' ? '\\%' : '!')
        break
      }
      case 'func': {
        termStartPartIdx = parts.length
        const inner = renderSlotLatex(node.arg, [...path, { nodeIndex: i, slot: 'arg' }], cursor, showCursor)
        parts.push(renderFuncLatex(node, inner))
        break
      }
      case 'frac': {
        termStartPartIdx = parts.length
        const numLatex = renderSlotLatex(node.num, [...path, { nodeIndex: i, slot: 'num' }], cursor, showCursor)
        const denLatex = renderSlotLatex(node.den, [...path, { nodeIndex: i, slot: 'den' }], cursor, showCursor)
        parts.push(`\\frac{${numLatex}}{${denLatex}}`)
        break
      }
      case 'sqrt': {
        termStartPartIdx = parts.length
        const radLatex = renderSlotLatex(
          node.radicand,
          [...path, { nodeIndex: i, slot: 'radicand' }],
          cursor,
          showCursor,
        )
        parts.push(`\\sqrt{${radLatex}}`)
        break
      }
      case 'nroot': {
        termStartPartIdx = parts.length
        const idxLatex = renderSlotLatex(node.index, [...path, { nodeIndex: i, slot: 'index' }], cursor, showCursor)
        const radLatex = renderSlotLatex(
          node.radicand,
          [...path, { nodeIndex: i, slot: 'radicand' }],
          cursor,
          showCursor,
        )
        parts.push(`\\sqrt[${idxLatex}]{${radLatex}}`)
        break
      }
      case 'pow': {
        const expLatex = renderSlotLatex(node.exp, [...path, { nodeIndex: i, slot: 'exp' }], cursor, showCursor)
        const prev = i > 0 ? seq[i - 1] : null
        if (!prev || prev.kind === 'op' || (prev.kind === 'paren' && prev.open === '(')) {
          termStartPartIdx = parts.length
          parts.push(`\\square^{${expLatex}}`)
        } else if (prev.kind === 'pow' || prev.kind === 'sci10') {
          const grouped = parts.splice(termStartPartIdx).join('')
          parts.push(`{${grouped}}^{${expLatex}}`)
        } else {
          parts.push(`^{${expLatex}}`)
        }
        break
      }
      case 'logbase': {
        termStartPartIdx = parts.length
        const baseLatex = renderSlotLatex(node.base, [...path, { nodeIndex: i, slot: 'base' }], cursor, showCursor)
        const argLatex = renderSlotLatex(node.arg, [...path, { nodeIndex: i, slot: 'arg' }], cursor, showCursor)
        parts.push(`\\log_{${baseLatex}}\\left(${argLatex}\\right)`)
        break
      }
      case 'sci10': {
        const expLatex = renderSlotLatex(node.exp, [...path, { nodeIndex: i, slot: 'exp' }], cursor, showCursor)
        parts.push(`\\times 10^{${expLatex}}`)
        break
      }
    }
    i++
  }

  if (cursorOffset === seq.length) {
    parts.push(CURSOR_LATEX)
  }

  return parts.join('')
}

export function exprToLatex(
  seq: ExprSequence,
  cursor?: CursorPath | null,
  options?: { showCursor?: boolean },
): string {
  const showCursor = options?.showCursor ?? Boolean(cursor)
  if (seq.length === 0 && !showCursor) {
    return ''
  }
  return renderSeqLatex(seq, [], cursor, showCursor)
}

export function exprToPlainText(seq: ExprSequence): string {
  const out: string[] = []
  let i = 0
  while (i < seq.length) {
    const node = seq[i]
    if (node.kind === 'num') {
      let digits = node.value
      while (i + 1 < seq.length && seq[i + 1].kind === 'num') {
        i++
        digits += (seq[i] as { kind: 'num'; value: string }).value
      }
      out.push(digits)
      i++
      continue
    }
    switch (node.kind) {
      case 'op':
        out.push(node.value)
        break
      case 'const':
        out.push(node.value)
        break
      case 'var':
        out.push(node.name)
        break
      case 'paren':
        out.push(node.open)
        break
      case 'postfix':
        out.push(node.value)
        break
      case 'func':
        out.push(`${node.name}(${exprToPlainText(node.arg)})`)
        break
      case 'frac':
        out.push(`((${exprToPlainText(node.num)})/(${exprToPlainText(node.den)}))`)
        break
      case 'sqrt':
        out.push(`sqrt(${exprToPlainText(node.radicand)})`)
        break
      case 'nroot':
        out.push(`nroot(${exprToPlainText(node.index)}, ${exprToPlainText(node.radicand)})`)
        break
      case 'pow':
        out.push(`^(${exprToPlainText(node.exp)})`)
        break
      case 'logbase':
        out.push(`logbase(${exprToPlainText(node.base)}, ${exprToPlainText(node.arg)})`)
        break
      case 'sci10':
        out.push(`*10^(${exprToPlainText(node.exp)})`)
        break
    }
    i++
  }
  return out.join('')
}

const KEYBOARD_COMMANDS: Record<string, EditorAction> = {
  sin: { type: 'insert_func', name: 'sin' },
  cos: { type: 'insert_func', name: 'cos' },
  tan: { type: 'insert_func', name: 'tan' },
  asin: { type: 'insert_func', name: 'asin' },
  acos: { type: 'insert_func', name: 'acos' },
  atan: { type: 'insert_func', name: 'atan' },
  ln: { type: 'insert_func', name: 'ln' },
  log: { type: 'insert_func', name: 'log' },
  abs: { type: 'insert_func', name: 'abs' },
  sqrt: { type: 'insert_sqrt' },
  pi: { type: 'insert_const', value: 'pi' },
  ans: { type: 'insert_const', value: 'ans' },
}

export function classifyKeyboardBuffer(
  buffer: string,
): { matchedAction?: EditorAction; keepPrefix: boolean } {
  const normalized = buffer.toLowerCase()
  if (!normalized) return { keepPrefix: false }

  const exact = KEYBOARD_COMMANDS[normalized]
  if (exact) {
    return { matchedAction: exact, keepPrefix: false }
  }

  const hasPrefix = Object.keys(KEYBOARD_COMMANDS).some((cmd) => cmd.startsWith(normalized))
  return { keepPrefix: hasPrefix }
}
