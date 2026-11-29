import React, { useMemo, useState } from 'react'
import { sourceLines } from './upstream/src/data'

type DiffLine = { kind: 'same' | 'add' | 'remove', text: string, before?: number, after?: number }

export function lineDiff(before: string, after: string): DiffLine[] {
  const old = sourceLines(before), next = sourceLines(after)
  let start = 0, tail = 0
  while (start < old.length && start < next.length && old[start] === next[start]) start++
  while (tail < old.length - start && tail < next.length - start && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail++
  const a = old.slice(start, old.length - tail), b = next.slice(start, next.length - tail)
  const changes: DiffLine[] = old.slice(0, start).map((text, line) => ({ kind: 'same', text, before: line + 1, after: line + 1 }))
  const cols = b.length + 1
  // Bound the quadratic middle after stripping unchanged ends.
  const cells = (a.length + 1) * cols
  const lcs = cells <= 3_000_000 ? new Uint16Array(cells) : null
  if (lcs) for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * cols + j] = a[i] === b[j] ? 1 + lcs[(i + 1) * cols + j + 1] : Math.max(lcs[(i + 1) * cols + j], lcs[i * cols + j + 1])
    }
  }
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      changes.push({ kind: 'same', text: a[i], before: start + ++i, after: start + ++j })
    } else if (i < a.length && (j === b.length || !lcs || lcs[(i + 1) * cols + j] >= lcs[i * cols + j + 1])) {
      changes.push({ kind: 'remove', text: a[i], before: start + ++i })
    } else {
      changes.push({ kind: 'add', text: b[j], after: start + ++j })
    }
  }
  for (let offset = 0; offset < tail; offset++) {
    changes.push({ kind: 'same', text: old[old.length - tail + offset],
      before: old.length - tail + offset + 1, after: next.length - tail + offset + 1 })
  }
  return changes
}

export function diffContext(lines: DiffLine[], radius = 3) {
  const indices = new Set<number>()
  for (const [index, line] of lines.entries()) {
    if (line.kind === 'same') continue
    for (let nearby = Math.max(0, index - radius); nearby <= Math.min(lines.length - 1, index + radius); nearby++) indices.add(nearby)
  }
  return indices
}

export function DiffView({ before, after, header }: { before: string, after: string, header?: React.ReactNode }) {
  const [full, setFull] = useState(false)
  const lines = useMemo(() => lineDiff(before, after), [before, after])
  const context = useMemo(() => diffContext(lines), [lines])
  if (!context.size && !full) return <p className="dsh-diff-empty">技能说明无变化。</p>
  return <section className="dsh-diff">
    <div className="dsh-diff-bar">
      <div className="dsh-diff-bar-leading">{header || <span>技能说明变更</span>}</div>
      <button type="button" className="dsh-diff-toggle" aria-pressed={full} onClick={() => setFull(value => !value)}>{full ? '只看变更' : '查看完整对比'}</button>
    </div>
    <pre aria-label="技能说明变更">
      {lines.map((line, index) => (full || context.has(index)) ?
        <span className="dsh-diff-line" data-kind={line.kind} key={index}>
          <span aria-label="旧行号">{line.before}</span><span aria-label="新行号">{line.after}</span>
          <span>{line.kind === 'remove' ? '−' : line.kind === 'add' ? '+' : ' '}</span><span>{line.text}</span>
        </span> : (index === 0 || context.has(index - 1)) && <span className="dsh-diff-gap" key={index}>…</span>)}
    </pre>
  </section>
}
