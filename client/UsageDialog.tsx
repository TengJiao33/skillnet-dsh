import React, { useEffect, useId, useRef, useState } from 'react'
import { api } from './api'
import { DialogHeader } from './DialogHeader'

type Result = { total: number, graphed: number, evaluated: number, recorded: boolean,
  frequent: { id: string, name: string, count: number }[], unused: { id: string, name: string }[],
  pairs?: { id: string, source: string, target: string, explanation?: string }[] }

type BarStyle = React.CSSProperties & {
  '--bar-width': string
  '--bar-delay': string
}

// SSR / 无动画环境 / 系统减弱动效时直接跳过过渡，确保静态渲染和无障碍体验一致
function shouldSkipMotion(): boolean {
  return typeof window === 'undefined'
    || typeof requestAnimationFrame !== 'function'
    || (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
}

// 仪表盘数字平滑上扬（easeOutCubic，约 560ms，播完即止）
function useCountUp(target: number, duration = 560): number {
  const [value, setValue] = useState(() => (shouldSkipMotion() ? target : 0))

  useEffect(() => {
    if (shouldSkipMotion() || target <= 0 || duration <= 0) {
      setValue(target)
      return
    }
    let rafId = 0
    let start: number | null = null
    setValue(0)
    const tick = (now: number) => {
      if (start === null) start = now
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setValue(Math.round(target * eased))
      if (progress < 1) rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [target, duration])

  return value
}

function Dial({ value, max, label, sub, tone }: {
  value: number, max: number, label: string, sub: string, tone: 'emerald' | 'cyan' | 'indigo'
}) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0
  const percent = Math.round(ratio * 100)
  const displayPercent = useCountUp(percent)
  const radius = 26
  const circumference = 2 * Math.PI * radius
  const arc = circumference * 0.72
  const targetOffset = arc * (1 - ratio)
  const [ready, setReady] = useState(() => shouldSkipMotion())

  useEffect(() => {
    if (shouldSkipMotion()) {
      setReady(true)
      return
    }
    // 双帧 rAF 确保首帧先绘制空弧，再触发 CSS transition 平滑扫表
    let raf1 = 0
    let raf2 = 0
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setReady(true))
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
    }
  }, [])

  const offset = ready ? targetOffset : arc
  return <div className={`dsh-dial is-${tone}`} data-ready={ready ? 'true' : 'false'}>
    <div className="dsh-dial-ring" aria-hidden="true">
      <svg viewBox="0 0 68 64">
        <circle className="dsh-dial-ticks" cx="34" cy="34" r="30.5" strokeDasharray="1.4 5.2" transform="rotate(140 34 34)" />
        <circle className="dsh-dial-track" cx="34" cy="34" r={radius} strokeDasharray={`${arc} ${circumference}`} transform="rotate(140 34 34)" />
        <circle className="dsh-dial-fill" cx="34" cy="34" r={radius} strokeDasharray={`${arc} ${circumference}`} strokeDashoffset={offset} transform="rotate(140 34 34)" />
      </svg>
      <div className="dsh-dial-value"><strong>{displayPercent}</strong><span>%</span></div>
    </div>
    <span className="dsh-dial-label">{label}</span>
    <small className="dsh-dial-sub">{sub}</small>
  </div>
}

export function UsageOverview({ result, onSkill }: { result: Result,
  onSkill: (id: string) => void, onRelation?: (id: string) => void }) {
  const totalUses = result.frequent.reduce((sum, item) => sum + item.count, 0)
  const displayTotalUses = useCountUp(totalUses)
  const maxCount = Math.max(1, ...result.frequent.map(item => item.count))
  const activeCount = result.frequent.length
  return <div className="dsh-usage-overview">
    <p className="dsh-sr-only">共 {result.total} 个技能 · 已建图 {result.graphed} · 已评估 {result.evaluated}</p>
    <div className="dsh-telemetry-hero" aria-label="核心指标">
      <div className="dsh-telemetry-kpi">
        <span className="dsh-telemetry-eyebrow">近 30 天调用</span>
        <div className="dsh-telemetry-total"><strong>{displayTotalUses}</strong><span>次</span></div>
        <small>{result.total} 项技能 · 活跃 {activeCount} 项</small>
      </div>
      <div className="dsh-telemetry-dials">
        <Dial value={activeCount} max={result.total} label="活跃率" sub={`${activeCount}/${result.total}`} tone="emerald" />
        <Dial value={result.graphed} max={result.total} label="图谱" sub={`${result.graphed}/${result.total}`} tone="cyan" />
        <Dial value={result.evaluated} max={result.total} label="评估" sub={`${result.evaluated}/${result.total}`} tone="indigo" />
      </div>
    </div>
    <section className="dsh-usage-section">
      <header className="dsh-usage-section-head">
        <h3>调用分布</h3>
        <span>近 30 天</span>
      </header>
      {result.frequent.length ? <ul className="dsh-usage-bars">{result.frequent.map((item, index) => {
        const width = Math.max(10, Math.round((item.count / maxCount) * 100))
        const barStyle: BarStyle = {
          width: `${width}%`,
          '--bar-width': `${width}%`,
          '--bar-delay': `${Math.min(index, 8) * 45}ms`,
        }
        return <li key={item.id}>
          <button type="button" onClick={() => onSkill(item.id)}><span>{item.name}</span><small>近 30 天 {item.count} 次</small><span className="dsh-usage-track" aria-hidden="true"><i data-top={index === 0 || undefined} style={barStyle} /></span></button>
        </li>
      })}</ul> : <p className="dsh-usage-empty">{result.recorded ? '近 30 天无使用记录。' : '暂无使用记录。'}</p>}
    </section>
    {result.unused.length > 0 && <section className="dsh-usage-section">
      <header className="dsh-usage-section-head">
        <h3>尚未使用</h3>
        <span>{result.unused.length}</span>
      </header>
      <ul className="dsh-usage-chips">{result.unused.map(item => <li key={item.id}>
        <button type="button" onClick={() => onSkill(item.id)}>{item.name}</button>
      </li>)}</ul>
    </section>}
  </div>
}

export function UsageDialog({ libraryId, libraryName, onClose, onSkill, onRelation }: {
  libraryId: string, libraryName: string, onClose: () => void, onSkill: (id: string) => void, onRelation?: (id: string) => void
}) {
  const heading = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [result, setResult] = React.useState<Result | null>(null)
  const [error, setError] = React.useState('')
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    const controller = new AbortController()
    void api('usage-summary', { libraryId }, controller.signal).then(value => {
      if (!controller.signal.aborted) setResult(value)
    }).catch(cause => { if (!controller.signal.aborted) setError(cause.message) })
    return () => { controller.abort(); if (element?.open) element.close() }
  }, [libraryId])
  return <dialog ref={dialog} className="dsh-use-dialog dsh-usage-dialog" aria-labelledby={heading} onClose={onClose}>
    <DialogHeader id={heading} title="使用情况" subtitle={libraryName} onClose={() => dialog.current?.close()} />
    <div className="dsh-usage-dialog-body">
      {error ? <p role="alert">{error}</p> : result ? <UsageOverview result={result}
        onSkill={id => { onSkill(id); onClose() }} onRelation={id => { onRelation?.(id); onClose() }} /> : <p role="status">正在读取使用情况…</p>}
    </div>
  </dialog>
}
