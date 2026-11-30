import React, { useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, Check, ChevronRight, Gauge, Loader2, PauseCircle } from 'lucide-react'
import { DialogHeader } from './DialogHeader'

export interface BuildProgressDetail {
  stage: 'planning' | 'profiles' | 'vectors' | 'relations' | 'publishing' | 'completed' | 'failed' | 'killed'
  totalSkills: number
  profilesDone: number
  profilesCached: number
  profilesGenerated: number
  profilesFailed: number
  vectorsTotal?: number
  vectorsDone?: number
  vectorsCached?: number
  candidatePairs?: number
  relationsTotal?: number
  relationsDone?: number
  relationsCached?: number
  relationsJudged?: number
  relationsPending?: number
  currentSkill?: string
  concurrency?: number
  maxConcurrency?: number
  rateLimitWaitSec?: number
  elapsedSeconds?: number
  note?: string
}

const stageLabels: Record<string, string> = {
  planning: '检查变更',
  profiles: '理解技能',
  vectors: '分析关联',
  relations: '复核关系',
  publishing: '发布图谱',
  completed: '已完成',
  failed: '已中止',
  killed: '已取消',
}

const stepOrder = [
  ['profiles', '理解技能'],
  ['vectors', '分析关联'],
  ['relations', '复核关系'],
  ['publishing', '发布图谱'],
] as const

export function formatBuildDuration(seconds?: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return ''
  const total = Math.round(seconds)
  if (total < 60) return `${total} 秒`
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  if (minutes < 60) return rest ? `${minutes} 分 ${rest} 秒` : `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  const remMin = minutes % 60
  return remMin ? `${hours} 小时 ${remMin} 分` : `${hours} 小时`
}

export function resolveTaskDurationSeconds(task: any): number | undefined {
  if (typeof task?.durationSeconds === 'number' && Number.isFinite(task.durationSeconds)) return task.durationSeconds
  if (typeof task?.result?.seconds?.total === 'number' && Number.isFinite(task.result.seconds.total)) return task.result.seconds.total
  if (typeof task?.progressDetail?.elapsedSeconds === 'number' && Number.isFinite(task.progressDetail.elapsedSeconds)) return task.progressDetail.elapsedSeconds
  if (task?.startedAt && task?.finishedAt) {
    const diff = (Date.parse(task.finishedAt) - Date.parse(task.startedAt)) / 1000
    if (Number.isFinite(diff) && diff >= 0) return diff
  }
  return undefined
}

export function buildProgressPercent(detail?: BuildProgressDetail | null): number {
  if (!detail) return 4
  if (detail.stage === 'completed') return 100
  if (detail.stage === 'publishing') return 97
  if (detail.stage === 'planning') return 5
  const totalSkills = Math.max(0, detail.totalSkills || 0)
  if (detail.stage === 'profiles') {
    if (!totalSkills) return 10
    return Math.min(50, Math.max(6, Math.round(6 + (detail.profilesDone / totalSkills) * 44)))
  }
  if (detail.stage === 'vectors') {
    const vt = detail.vectorsTotal || totalSkills || 1
    const vd = detail.vectorsDone || 0
    return Math.min(62, Math.max(52, Math.round(52 + (vd / vt) * 10)))
  }
  if (detail.stage === 'relations') {
    const rt = detail.relationsTotal || 0
    const rd = detail.relationsDone || 0
    if (!rt) return 75
    return Math.min(95, Math.max(64, Math.round(64 + (rd / rt) * 31)))
  }
  // failed / killed: estimate where it stopped
  if (detail.relationsTotal && detail.relationsDone) {
    return Math.min(95, Math.round(64 + (detail.relationsDone / detail.relationsTotal) * 31))
  }
  if (totalSkills && detail.profilesDone) {
    return Math.min(50, Math.round(6 + (detail.profilesDone / totalSkills) * 44))
  }
  return 0
}

export function summarizeBuildTask(task: any): { durationText: string, progressText: string, cachedProfiles: number, cachedRelations: number } {
  const duration = resolveTaskDurationSeconds(task)
  const durationText = duration !== undefined ? formatBuildDuration(duration) : ''
  const detail: BuildProgressDetail | undefined = task?.progressDetail
  if (task?.status === 'completed' && task?.result) {
    const skills = task.result.skill_count ?? detail?.totalSkills ?? 0
    const compose = task.result.relation_counts?.compose_with ?? 0
    const similar = task.result.relation_counts?.similar_to ?? 0
    return {
      durationText,
      progressText: `${skills} 个技能，可组合 ${compose}，相似 ${similar}`,
      cachedProfiles: detail?.profilesDone ?? skills,
      cachedRelations: detail?.relationsDone ?? 0,
    }
  }
  const cachedProfiles = detail ? (detail.profilesCached || 0) + (detail.profilesGenerated || 0) : 0
  const cachedRelations = detail ? (detail.relationsCached || 0) + (detail.relationsJudged || 0) : 0
  if (detail) {
    const parts: string[] = []
    if (detail.totalSkills > 0) parts.push(`已理解 ${detail.profilesDone}/${detail.totalSkills}`)
    if ((detail.relationsTotal || 0) > 0) parts.push(`关系 ${detail.relationsDone || 0}/${detail.relationsTotal}`)
    if (cachedProfiles > 0 || cachedRelations > 0) parts.push('进度已保存')
    return { durationText, progressText: parts.join('，') || detail.note || '', cachedProfiles, cachedRelations }
  }
  return { durationText, progressText: task?.progress || '', cachedProfiles: 0, cachedRelations: 0 }
}

function useLiveElapsed(startedAt?: string, fallback?: number, active = true) {
  const compute = () => {
    if (startedAt) {
      const diff = (Date.now() - Date.parse(startedAt)) / 1000
      if (Number.isFinite(diff) && diff >= 0) return diff
    }
    return fallback ?? 0
  }
  const [seconds, setSeconds] = useState(compute)
  useEffect(() => {
    setSeconds(compute())
    if (!active) return
    const timer = setInterval(() => setSeconds(compute()), 1000)
    return () => clearInterval(timer)
  }, [startedAt, fallback, active])
  return seconds
}

function stageCountText(detail?: BuildProgressDetail | null): string {
  if (!detail) return ''
  if (detail.stage === 'profiles' && detail.totalSkills > 0) return `${detail.profilesDone}/${detail.totalSkills}`
  if (detail.stage === 'vectors' && (detail.vectorsTotal || detail.totalSkills)) return `${detail.vectorsDone || 0}/${detail.vectorsTotal || detail.totalSkills}`
  if (detail.stage === 'relations' && (detail.relationsTotal || 0) > 0) return `${detail.relationsDone || 0}/${detail.relationsTotal}`
  return ''
}

export function BuildProgressBar({ task, stopping, onExpand, onCancel }: {
  task: any, stopping?: boolean, onExpand: () => void, onCancel: () => void
}) {
  const detail: BuildProgressDetail | undefined = task?.progressDetail
  const elapsed = useLiveElapsed(task?.startedAt, detail?.elapsedSeconds, true)
  const percent = buildProgressPercent(detail)
  const stageText = detail ? (stageLabels[detail.stage] || '正在建图') : (task?.progress || '正在准备建图')
  const countText = stageCountText(detail)
  const rateWait = detail?.rateLimitWaitSec && detail.rateLimitWaitSec > 0 ? Math.ceil(detail.rateLimitWaitSec) : 0
  const cancelling = Boolean(stopping || task?.status === 'stopping')
  return <div className="dsh-build-strip" role="status" aria-live="polite">
    <button type="button" className="dsh-build-strip-main" onClick={onExpand} title="展开查看实时建图进度">
      <Loader2 size={15} strokeWidth={2} className="dsh-progress-icon" aria-hidden="true" />
      <span className="dsh-build-strip-stage">{cancelling ? '正在取消建图…' : stageText}</span>
      {countText && <span className="dsh-build-strip-count">{countText}</span>}
      {detail?.currentSkill && !cancelling && <code className="dsh-build-strip-skill">{detail.currentSkill}</code>}
      <span className="dsh-build-strip-track" aria-hidden="true"><span style={{ width: `${percent}%` }} /></span>
      <span className="dsh-build-strip-pct">{percent}%</span>
      {detail?.concurrency && <span className="dsh-build-strip-chip">{detail.concurrency} 并发</span>}
      {rateWait > 0 && <span className="dsh-build-strip-warn">稍候继续 {rateWait}s</span>}
      <span className="dsh-build-strip-time">{formatBuildDuration(elapsed)}</span>
      <span className="dsh-build-strip-detail">详情<ChevronRight size={13} strokeWidth={1.8} aria-hidden="true" /></span>
    </button>
    <button type="button" className="dsh-build-strip-cancel" disabled={cancelling} onClick={onCancel}>取消</button>
  </div>
}

export function BuildProgressDialog({ open, libraryName, task, stopping, onClose, onCancel }: {
  open: boolean, libraryName: string, task: any, stopping?: boolean, onClose: () => void, onCancel: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const detail: BuildProgressDetail | undefined = task?.progressDetail
  const elapsed = useLiveElapsed(task?.startedAt, detail?.elapsedSeconds, open)
  const percent = buildProgressPercent(detail)
  const activeIndex = stepOrder.findIndex(([key]) => key === detail?.stage)
  const cancelling = Boolean(stopping || task?.status === 'stopping')
  const rateWait = detail?.rateLimitWaitSec && detail.rateLimitWaitSec > 0 ? Math.ceil(detail.rateLimitWaitSec) : 0

  useEffect(() => {
    if (!open) return
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [open])

  if (!open || !task) return null
  return <dialog ref={dialog} className="dsh-use-dialog dsh-build-dialog" aria-labelledby={headingId}
    onClose={event => { if (open && !event.currentTarget.open) onClose() }}>
    <DialogHeader id={headingId} title="建图进度" subtitle={`技能库「${libraryName}」`} closeLabel="收起建图进度" onClose={() => dialog.current?.close()} />
    <div className="dsh-build-steps" aria-label="建图阶段">
      {stepOrder.map(([key, label], index) => {
        const done = activeIndex > index || detail?.stage === 'completed'
        const current = activeIndex === index || (activeIndex === -1 && index === 0)
        return <div className="dsh-build-step" key={key} data-state={done ? 'done' : current ? 'current' : 'pending'}>
          <span className="dsh-build-step-dot" aria-hidden="true">{done ? <Check size={11} strokeWidth={2.4} /> : index + 1}</span>
          <span>{label}</span>
        </div>
      })}
    </div>
    <div className="dsh-build-meter">
      <div className="dsh-build-meter-head">
        <strong>{cancelling ? '正在安全取消，已完成的进度会自动保留' : (detail ? stageLabels[detail.stage] : task.progress || '正在准备建图')}</strong>
        <span>{percent}%</span>
      </div>
      <div className="dsh-build-meter-track" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ width: `${percent}%` }} />
      </div>
      <div className="dsh-build-meter-meta">
        <span>已用时 {formatBuildDuration(elapsed)}</span>
        {detail?.currentSkill && <span>当前处理 <code>{detail.currentSkill}</code></span>}
      </div>
    </div>
    <div className="dsh-build-metrics">
      <div className="dsh-build-metric">
        <span className="dsh-build-metric-label">技能理解</span>
        <strong>{detail ? `${detail.profilesDone}/${detail.totalSkills || 0}` : '准备中'}</strong>
        <small>{detail ? `复用已保存 ${detail.profilesCached}，新分析 ${detail.profilesGenerated}${detail.profilesFailed ? `，待补 ${detail.profilesFailed}` : ''}` : '等待开始'}</small>
      </div>
      <div className="dsh-build-metric">
        <span className="dsh-build-metric-label">关系复核</span>
        <strong>{detail?.relationsTotal ? `${detail.relationsDone || 0}/${detail.relationsTotal}` : detail?.candidatePairs !== undefined ? `0/${detail.candidatePairs}` : '待分析'}</strong>
        <small>{detail?.relationsTotal ? `已保存 ${detail.relationsCached || 0}，新判断 ${detail.relationsJudged || 0}` : '关联分析完成后进入'}</small>
      </div>
      <div className="dsh-build-metric">
        <span className="dsh-build-metric-label"><Gauge size={13} strokeWidth={1.8} aria-hidden="true" />并发速度</span>
        <strong>{detail?.concurrency ? `${detail.concurrency}${detail.maxConcurrency ? ` / ${detail.maxConcurrency}` : ''}` : '自动'}</strong>
        <small>{rateWait > 0 ? `服务繁忙，${rateWait} 秒后继续` : '按接口响应自动调速'}</small>
      </div>
    </div>
    {rateWait > 0 && <p className="dsh-build-notice is-warn" role="status">
      <AlertTriangle size={15} strokeWidth={1.9} aria-hidden="true" />
      <span>{detail?.note || `模型服务暂时繁忙，已自动降速并在 ${rateWait} 秒后继续，已完成进度已自动保存。`}</span>
    </p>}
    {!rateWait && detail?.note && <p className="dsh-build-notice" role="status"><span>{detail.note}</span></p>}
    <p className="dsh-build-cache-hint"><PauseCircle size={14} strokeWidth={1.8} aria-hidden="true" />进度会自动保存，随时可取消，下次建图接着跑。</p>
    <footer className="dsh-row">
      <button type="button" className="dsh-workbench-action" onClick={() => dialog.current?.close()}>收起继续浏览</button>
      <button type="button" className="dsh-danger-button" disabled={cancelling} onClick={onCancel}>{cancelling ? '正在取消…' : '取消建图'}</button>
    </footer>
  </dialog>
}
