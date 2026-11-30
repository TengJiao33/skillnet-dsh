import React, { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertCircle, ArrowUpRight, BarChart3, Check, History, ListChecks, Loader2, Share2, SlidersHorizontal, X } from 'lucide-react'
import { DialogHeader } from './DialogHeader'
import App from './upstream/src/App'
import type { WorkbenchContext } from './upstream/src/App'
import { api, ApiError } from './api'
import { BuildProgressBar, BuildProgressDialog, buildProgressPercent } from './BuildProgress'
import { RoutingSwitch } from './RoutingSwitch'
import { EmbeddingSetupDialog } from './EmbeddingSetupDialog'
import type { EmbeddingSetupMode } from './EmbeddingSetupDialog'
import { embeddingSummary, settingsUpdated } from './embeddingPresets'
import type { EmbeddingSummary } from './embeddingPresets'
import { Select } from './Select'
import { useFeatures } from './features'
import { useHostLocale } from './i18n'
import { UsageDialog } from './UsageDialog'
import { ModelChoice, TaskList } from './operations'
import type { ModelTarget } from './operations'
import type { RouteDraft, SkillDraft, SkillDraftTarget } from './chatDraft'
import { useInstallationManagement, RemoveInstalledSkill, RemovedInstallations, InstallationManagementDialog, TrackInstalledSkillUpdate } from './installationManagement'

type UseSelection = { kind: 'skill', sourcePath: string, skillId: string, libraryName: string, name: string } |
  { kind: 'route', id: string, names: string[], pickSkill: (id: string) => void } |
  { kind: 'compose', libraryId: string, ids: string[], names: string[] } |
  { kind: 'prompt', name: string, source: string }
type DraftBlock = { actualPath?: string, skillId?: string, preview?: any }
type SkillAvailability = { status: 'available' | 'unavailable', actualPath?: string, message?: string, modelInvocable: boolean, userInvocable: boolean,
  loadMode?: 'native' | 'direct', libraryName?: string }

function ConversationDraftDialog({ selection, onClose, onUseSkill, onRouteDraft }: { selection: UseSelection, onClose: () => void,
  onUseSkill: (selection: SkillDraft) => void, onRouteDraft: (selection: RouteDraft) => void }) {
  useHostLocale()
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef(false)
  const [sessions, setSessions] = useState<any[]>([])
  const [sessionId, setSessionId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [blocked, setBlocked] = useState<DraftBlock | null>(null)
  const [availability, setAvailability] = useState<SkillAvailability | null>(null)
  const [checkingStatus, setCheckingStatus] = useState(false)
  const [availabilityError, setAvailabilityError] = useState('')
  const [changes, setChanges] = useState('')
  const isRoute = selection.kind === 'route'
  const refresh = async (signal?: AbortSignal) => {
    setLoading(true); setError('')
    try {
      const contexts = await api('model-context', {}, signal)
      if (signal?.aborted) return
      setSessions(contexts.sessions)
      setSessionId(value => contexts.sessions.some((item: any) => item.sessionId === value) ? value : (contexts.sessions[0]?.sessionId || ''))
    } catch (e: any) { if (!signal?.aborted) setError(e.message) }
    finally { if (!signal?.aborted) setLoading(false) }
  }
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => { controller.abort(); if (element?.open) element.close() }
  }, [])
  useEffect(() => {
    if (selection.kind !== 'skill' || !sessionId) return
    const controller = new AbortController()
    setCheckingStatus(true); setAvailability(null); setAvailabilityError('')
    void api('skill-status', { sourcePath: selection.sourcePath, skillId: selection.skillId, sessionId }, controller.signal)
      .then(value => { if (!controller.signal.aborted) setAvailability(value) })
      .catch(cause => { if (!controller.signal.aborted) setAvailabilityError(cause.message) })
      .finally(() => { if (!controller.signal.aborted) setCheckingStatus(false) })
    return () => controller.abort()
  }, [selection, sessionId])
  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending.current || !sessionId) return
    pending.current = true; setBusy(true); setError(''); setBlocked(null)
    try {
      if (selection.kind === 'prompt') {
        const prompt = ['请继续修改以下技能草稿。', changes.trim(), '', selection.source].join('\n')
        onRouteDraft({ sessionId, prompt })
        onClose()
        return
      }
      const value = selection.kind === 'route'
        ? await api('route-draft', { id: selection.id, sessionId, preview: false })
        : selection.kind === 'compose' ? await api('compose-draft', { libraryId: selection.libraryId, skillIds: selection.ids, sessionId })
          : await api('skill-draft', { sourcePath: selection.sourcePath, skillId: selection.skillId, sessionId })
      if (!value?.ready) { setBlocked(value); setError(value?.message || '暂时无法添加到目标对话。'); return }
      if (selection.kind !== 'skill') onRouteDraft(value)
      else onUseSkill(value)
      onClose()
    } catch (e: any) { setError(e.message) }
    finally { pending.current = false; setBusy(false) }
  }
  return <dialog className="dsh-use-dialog" ref={dialog} aria-labelledby="dsh-use-heading" onClose={onClose} onCancel={event => { if (pending.current) event.preventDefault() }}>
    <form onSubmit={event => void submit(event)}>
      <DialogHeader id="dsh-use-heading" title={selection.kind === 'prompt' ? '在对话中继续修改' : isRoute ? '添加任务到对话草稿' : '添加技能到对话'} disabled={busy} onClose={() => dialog.current?.close()} />
      <h3 className="dsh-use-skills">{'names' in selection ? selection.names.join(selection.kind === 'compose' ? ' → ' : '、') : selection.name}</h3>
      <div className="dsh-destination">
        <div className="dsh-destination-header">
          <span>目标对话</span>
          <button type="button" className="dsh-destination-refresh" disabled={loading || busy} onClick={() => void refresh()}>刷新</button>
        </div>
        {loading ? <p className="dsh-destination-empty" role="status">正在读取已打开的对话…</p>
          : sessions.length ? <div className="dsh-session-list" role="radiogroup" aria-label="目标对话">
            {sessions.map(item => {
              const active = item.sessionId === sessionId
              return <button type="button" role="radio" aria-checked={active} key={item.sessionId} className="dsh-session-option"
                disabled={busy} onClick={() => { setSessionId(item.sessionId); setBlocked(null); setError('') }}>
                <span className="dsh-session-title">{item.title}</span>
                {active && <Check size={15} strokeWidth={2} aria-hidden="true" />}
              </button>
            })}
          </div>
          : <p className="dsh-destination-empty" role="status">请先在 DSH 左侧点击或新建一个对话，然后点右上角「刷新」。</p>}
      </div>
      {selection.kind === 'prompt' ? <label className="dsh-draft-editor">修改说明<textarea value={changes} rows={3} onChange={event => setChanges(event.target.value)} /></label>
        : !(availability?.status === 'available' && availability.loadMode === 'direct' && availability.userInvocable && selection.kind === 'skill') &&
          <p>{isRoute ? '把原任务和推荐技能追加到已有输入，编辑后由你发送。' : '保留对话中已有的输入，添加技能后可继续编辑再发送。'}</p>}
      {!error && !isRoute && sessionId && <>
        {checkingStatus && <p role="status">正在检查对话可用性…</p>}
        {availabilityError && <p role="alert">{availabilityError}</p>}
        {availability?.status === 'available' && (availability.loadMode === 'direct' && availability.userInvocable && selection.kind === 'skill'
          ? <p role="status">{`保留对话已有输入，将直接从「${availability.libraryName || selection.libraryName}」追加此技能，无需复制到个人库。`}</p>
          : <p role="status">添加到草稿{availability.userInvocable ? '可用' : '受限'} · 助手直接调用{availability.modelInvocable ? '可用' : '受限'}</p>)}
        {availability?.status === 'unavailable' && <>
          <p role="status">{availability.message || '此技能在目标对话中不可用。'}</p>
          {availability.actualPath && <p className="dsh-path">当前生效路径 <code>{availability.actualPath}</code></p>}
        </>}
      </>}
      {error && <p role="alert">{error}</p>}
      {blocked?.actualPath && <p className="dsh-path">当前生效路径 <code>{blocked.actualPath}</code></p>}
      {selection.kind === 'route' && blocked?.skillId && <button type="button" onClick={() => { selection.pickSkill(blocked.skillId!); onClose() }}>查看受阻技能</button>}
      {selection.kind === 'skill' && blocked?.preview && <button type="button" onClick={() => {
        const conversation: SkillDraftTarget = { sourcePath: selection.sourcePath, skillId: selection.skillId, libraryName: selection.libraryName, sessionId, sessionTitle: sessions.find(item => item.sessionId === sessionId)?.title || '目标对话' }
        window.dispatchEvent(new CustomEvent('skillnet-preview', { detail: { ...blocked.preview, conversation } }))
        dialog.current?.close()
      }}>预览并安装到个人技能库</button>}
      <footer className="dsh-row"><button type="button" disabled={busy} onClick={() => dialog.current?.close()}>取消</button><button type="submit" className="primary-button" disabled={!sessionId || loading || busy}>{busy ? '正在添加…' : isRoute || selection.kind === 'prompt' ? '添加到对话草稿' : '添加到对话'}</button></footer>
    </form>
  </dialog>
}

type WorkbenchAction = 'analyze' | 'evaluate' | 'route' | 'evaluate-batch'
const jobKey = (context: WorkbenchContext, action: WorkbenchAction) => JSON.stringify([context.library?.sourcePath, action, action === 'evaluate' ? context.selectedSkill?.id : ''])

function ModelOperationDialog({ context, target, disabled, onClose, onConfirm }: { context: WorkbenchContext, target: ModelTarget, disabled: boolean, onClose: () => void, onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef(false)
  const [model, setModel] = useState(target.modelSource === 'sdk' ? '独立 API（高级）' : target.sessionId ? '所选 DSH 对话的模型' : 'DSH 默认模型')
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    const controller = new AbortController()
    if (target.modelSource !== 'sdk') void api('model-context', {}, controller.signal).then(contexts => {
      if (controller.signal.aborted) return
      const session = target.sessionId ? contexts.sessions.find((item: any) => item.sessionId === target.sessionId) : null
      const selection = target.sessionId ? session?.selection : contexts.default
      const source = target.sessionId ? session?.title || '所选 DSH 对话' : 'DSH 默认模型'
      setModel(selection?.model ? `${source} / ${selection.model}` : source)
    }).catch(() => {})
    return () => { controller.abort(); if (element?.open) element.close() }
  }, [target.modelSource, target.sessionId])
  return <dialog className="dsh-use-dialog dsh-graph-dialog dsh-evaluate-dialog" ref={dialog} aria-labelledby="dsh-graph-heading" aria-describedby="dsh-graph-description" onClose={onClose}>
    <div className="dsh-graph-confirm">
      <DialogHeader id="dsh-graph-heading" title="确认评估技能" onClose={() => dialog.current?.close()} />
      <p id="dsh-graph-description">将评估技能 <strong>{context.selectedSkill?.name}</strong> 的安全性、完整性、可执行性、可维护性和成本意识。</p>
      <dl className="dsh-graph-summary">
        <div><dt>使用模型</dt><dd>{model}</dd></div>
      </dl>
      <p className="dsh-graph-note">此操作会调用模型，可能需要一些时间。</p>
      <footer className="dsh-row">
        <button type="button" autoFocus onClick={() => dialog.current?.close()}>取消</button>
        <button type="button" className="primary-button" disabled={disabled} onClick={() => { if (pending.current) return; pending.current = true; onConfirm() }}>开始评估</button>
      </footer>
    </div>
  </dialog>
}

export { RoutingSwitch }

function GraphAction({ context, busy, running, percent, onStart, onInspect }: {
  context: WorkbenchContext, busy: boolean, running: boolean, percent?: number, onStart: () => void, onInspect?: () => void
}) {
  return <button type="button" className="dsh-workbench-action dsh-graph-action"
    data-running={running ? 'true' : undefined}
    title={running ? '查看实时建图进度' : '检查技能库并启动后台建图'}
    disabled={busy || (!running && !context.localData?.source.skills.length)}
    onClick={running && onInspect ? onInspect : onStart}>
    {running ? <Loader2 size={15} strokeWidth={2} className="dsh-progress-icon" aria-hidden="true" /> : <Share2 size={18} strokeWidth={1.8} aria-hidden="true" />}
    {busy ? '正在检查…' : running ? (typeof percent === 'number' ? `建图中 ${percent}%` : '建图中') : context.localData?.analysis ? '更新图谱' : '建图'}
  </button>
}

function LibraryTaskDialog({ heading, libraryName, onClose, children, open = true }: { heading: string, libraryName: string, onClose: () => void, children: ReactNode, open?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  useEffect(() => {
    if (!open) return
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [open])
  return <dialog className="dsh-use-dialog dsh-matching-dialog" ref={dialog} aria-labelledby={headingId}
    onClose={event => { if (open && !event.currentTarget.open) onClose() }}>
    <DialogHeader id={headingId} title={heading} subtitle={`技能库「${libraryName}」`} closeLabel={`关闭${heading}`} onClose={() => dialog.current?.close()} />
    {children}
  </dialog>
}

export function LibraryWorkbench({ logo, headerActions, active, target, onTarget, onUseSkill, onRouteDraft, onDiscover, onCreate, onDerive }: { logo: string, headerActions: ReactNode, active: boolean, target: ModelTarget, onTarget: (value: ModelTarget) => void, onUseSkill: (selection: SkillDraft) => void, onRouteDraft: (selection: RouteDraft) => void, onDiscover: () => void, onCreate: () => void, onDerive?: (source: string) => void }) {
  const { libraryUsageSummary, draftEditAndDerive } = useFeatures()
  const [usage, setUsage] = useState<WorkbenchContext | null>(null)
  const [embedding, setEmbedding] = useState<EmbeddingSummary>()
  const [embeddingSetup, setEmbeddingSetup] = useState<{ mode: EmbeddingSetupMode, context?: WorkbenchContext } | null>(null)
  const [autoRouting, setAutoRouting] = useState(true)
  const [routingSaving, setRoutingSaving] = useState(false)
  const [latest, setLatest] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<Record<string, boolean>>({})
  const [running, setRunning] = useState<Record<string, boolean>>({})
  const [activeBuilds, setActiveBuilds] = useState<Record<string, any | null>>({})
  const [buildDialogKey, setBuildDialogKey] = useState<string | null>(null)
  const [stoppingBuildIds, setStoppingBuildIds] = useState<string[]>([])
  const starting = useRef(new Set<string>())
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notices, setNotices] = useState<Record<string, string>>({})
  const [openGraph, setOpenGraph] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ key?: string, text: string, failed: boolean } | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const startedGraphs = useRef(new Set<string>())
  const [modelsOpen, setModelsOpen] = useState(false)
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchMode, setBatchMode] = useState<'missing' | 'all'>('missing')
  const [useSelection, setUseSelection] = useState<UseSelection | null>(null)
  useEffect(() => {
    if (!draftEditAndDerive) return
    const editInChat = (event: Event) => setUseSelection({ kind: 'prompt', ...(event as CustomEvent).detail })
    window.addEventListener('skillnet-edit-in-chat', editInChat)
    return () => window.removeEventListener('skillnet-edit-in-chat', editInChat)
  }, [draftEditAndDerive])
  const [confirmation, setConfirmation] = useState<{ context: WorkbenchContext, action: 'evaluate' } | null>(null)
  const installations = useInstallationManagement(active, name => announce(`已卸载 ${name}。可在「管理」的「已移除技能」中恢复。`))
  useEffect(() => () => clearTimeout(noticeTimer.current), [])
  useEffect(() => {
    if (!active) return
    let controller: AbortController | undefined
    function refresh() {
      controller?.abort()
      const request = new AbortController()
      controller = request
      void api('settings', {}, request.signal).then(value => {
        if (!request.signal.aborted) setEmbedding(embeddingSummary(value))
      }).catch(() => {})
    }
    refresh()
    window.addEventListener(settingsUpdated, refresh)
    return () => { controller?.abort(); window.removeEventListener(settingsUpdated, refresh) }
  }, [active])
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    void api('routing-config', {}, controller.signal).then(value => {
      if (!controller.signal.aborted && typeof value?.enabled === 'boolean') setAutoRouting(value.enabled)
    }).catch(() => {})
    return () => controller.abort()
  }, [active])
  async function toggleAutoRouting() {
    if (routingSaving) return
    const prev = autoRouting
    const next = !prev
    setAutoRouting(next)
    setRoutingSaving(true)
    try {
      const value = await api('routing-config', { enabled: next })
      const applied = typeof value?.enabled === 'boolean' ? value.enabled : next
      setAutoRouting(applied)
      announce(applied ? '已开启技能路由。' : '已关闭技能路由，对话不再自动调用。')
    } catch {
      setAutoRouting(prev)
      announce('路由设置保存失败，请重试。', undefined, true)
    } finally {
      setRoutingSaving(false)
    }
  }
  async function cancelBuild(task: any, key: string) {
    if (!task?.id || stoppingBuildIds.includes(task.id)) return
    setStoppingBuildIds(value => [...value, task.id])
    try {
      await api('cancel', { id: task.id })
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '无法取消建图，请重试。'
      setErrors(value => ({ ...value, [key]: message }))
      announce('无法取消建图，请重试。', key, true)
      setStoppingBuildIds(value => value.filter(id => id !== task.id))
    }
  }
  function clearNotice() {
    clearTimeout(noticeTimer.current)
    setNotice(null)
  }
  function closeModelPanel(panel: HTMLDetailsElement) {
    panel.open = false
    panel.querySelector('summary')?.focus()
  }
  function announce(text: string, key?: string, failed = false) {
    clearTimeout(noticeTimer.current)
    setNotice({ key, text, failed })
    noticeTimer.current = setTimeout(() => setNotice(null), 3500)
  }
  function configureFor(context: WorkbenchContext) {
    setEmbeddingSetup({ mode: context.localData?.analysis ? 'update' : 'build', context })
  }
  async function start(context: WorkbenchContext, action: WorkbenchAction, { retryTaskId, query, confirmedEmbedding = false }: { retryTaskId?: string, query?: string, confirmedEmbedding?: boolean } = {}) {
    if (!context.library || (action === 'route' && !query)) return
    const key = jobKey(context, action)
    if (starting.current.has(key) || running[key]) return
    if (action === 'analyze' && !retryTaskId && !confirmedEmbedding && embedding?.configured === false) {
      configureFor(context)
      return
    }
    starting.current.add(key); setBusy(value => ({ ...value, [key]: true })); setErrors(value => ({ ...value, [key]: '' })); setNotices(value => ({ ...value, [key]: '' }))
    try {
      const libraryId = context.library.id.replace(/^local:/, '')
      const input = action === 'route' ? { libraryId, query, retrievalMode: 'auto' }
        : action === 'evaluate-batch' ? { libraryId, ...(retryTaskId ? { retryTaskId } : {
          batchMode, sessionId: target.sessionId, modelSource: target.modelSource === 'sdk' ? 'sdk' : 'host',
        }) }
        : { sourcePath: context.library.sourcePath, ...(action === 'analyze' ? { retryTaskId } : { skillId: context.selectedSkill?.id }) }
      const task = await api('start', { ...(action === 'evaluate-batch' ? {} : target), action, ...input })
      if (task.upToDate) {
        if (action === 'analyze') announce(task.message || '图谱已是最新。', key)
        else setNotices(value => ({ ...value, [key]: task.message }))
        return
      }
      if (action === 'analyze') startedGraphs.current.add(task.id)
      setLatest(value => ({ ...value, [key]: task.id }))
      setRunning(value => ({ ...value, [key]: true }))
    } catch (cause) {
      if (action === 'analyze' && !retryTaskId && cause instanceof ApiError && cause.code === 'EMBEDDING_REQUIRED') {
        const fresh = await api('settings').then(embeddingSummary).catch(() => undefined)
        setEmbedding(fresh || (embedding && { ...embedding, hasKey: false, configured: false }))
        configureFor(context)
        return
      }
      const message = cause instanceof Error ? cause.message : '无法启动作业。'
      setErrors(value => ({ ...value, [key]: message }))
      if (action === 'analyze') announce('无法启动建图。详情见建图记录。', key, true)
    }
    finally { starting.current.delete(key); setBusy(value => ({ ...value, [key]: false })) }
  }
  const tasks = (context: WorkbenchContext, action: WorkbenchAction) => {
    const key = jobKey(context, action)
    const pickSkill = (id: string) => {
      if (action === 'evaluate-batch') setBatchOpen(false)
      context.selectSkill(id)
    }
    return <div className={`dsh-context-result dsh-${action}-context`}>
      {errors[key] && <p className="error-banner" role="alert">{errors[key]}</p>}
      <TaskList key={key} revision={0} latestTaskId={latest[key]} sourcePath={context.library?.sourcePath} onlyAction={action} skillId={action === 'evaluate' ? context.selectedSkill?.id : undefined} enabled={active} compact
        showHistory={action === 'analyze'}
        onPick={pickSkill}
        onRetryProfiles={() => void start(context, 'analyze')}
        onRetryRelations={id => void start(context, 'analyze', { retryTaskId: id })}
        onConfigureEmbedding={action === 'analyze' ? () => setEmbeddingSetup({ mode: 'configure' }) : undefined}
        onRetryBatch={id => void start(context, 'evaluate-batch', { retryTaskId: id })}
        retryDisabled={!!busy[key] || !!running[key]}
        onRunningChange={active => setRunning(value => value[key] === active ? value : { ...value, [key]: active })}
        onActiveTaskChange={action === 'analyze' ? task => {
          setActiveBuilds(value => value[key] === task ? value : { ...value, [key]: task })
          if (!task) setBuildDialogKey(current => current === key ? null : current)
        } : undefined}
        onSettled={(task, wasRunning) => {
          if (action !== 'analyze') return
          setStoppingBuildIds(value => value.filter(id => id !== task.id))
          setBuildDialogKey(current => current === key ? null : current)
          const startedHere = startedGraphs.current.delete(task.id)
          if (!wasRunning && !startedHere) return
          if (task.status === 'completed') { context.refresh(); announce('图谱已更新。', key) }
          else if (task.status === 'killed') announce('建图已取消。', key)
          else if (task.status === 'failed') announce('建图失败。详情见建图记录。', key, true)
        }} />
    </div>
  }
  return <>
    <App compactControls logoUrl={logo} headerActions={headerActions}
      emptyLibraryActions={<><button type="button" className="primary-button" onClick={onDiscover}>去发现安装技能</button><button type="button" className="dsh-workbench-action" onClick={onCreate}>创建技能</button></>}
      renderEmptyGraphHint={context => embedding?.configured === false && Boolean(context.localData?.source.skills.length) ? <>
        <span>建立关系图需要先配置向量模型（支持免费的硅基流动 BAAI/bge-m3，约 1 分钟即可配好）。</span>
        <button type="button" className="dsh-workbench-action dsh-embedding-empty-action" onClick={() => void start(context, 'analyze')}
          disabled={Boolean(busy[jobKey(context, 'analyze')] || running[jobKey(context, 'analyze')])}>配置向量模型并建图</button>
      </> : null}
      renderLibraryManagement={closeMenu => <>
        <RemovedInstallations management={installations} onOpen={() => { closeMenu(); clearNotice() }} />
      </>}
      renderListActions={context => context.library && <button type="button" className="dsh-list-batch-action" aria-haspopup="dialog"
        disabled={!context.localData?.source.skills.length}
        onClick={() => { clearNotice(); setBatchOpen(true) }}><ListChecks size={14} strokeWidth={1.85} aria-hidden="true" />批量评估</button>}
      renderOptions={context => {
        if (!context.library) return null
        const batchKey = jobKey(context, 'evaluate-batch')
        const evaluating = busy[batchKey] || running[batchKey]
        const ready = Boolean(context.localData?.source.skills.length)
        return <>
          {libraryUsageSummary && <button type="button" className="dsh-workbench-action dsh-usage-action" aria-haspopup="dialog" onClick={() => { clearNotice(); setUsage(context) }}><BarChart3 size={15} strokeWidth={1.8} aria-hidden="true" />使用情况</button>}
          <details className="dsh-workbench-tools" onToggle={event => setModelsOpen(event.currentTarget.open)} onKeyDown={event => {
            if (event.key === 'Escape' && event.currentTarget.open && !event.defaultPrevented) {
              event.preventDefault(); event.stopPropagation(); closeModelPanel(event.currentTarget)
            }
          }}>
            <summary><SlidersHorizontal size={15} strokeWidth={1.8} aria-hidden="true" />模型</summary><div className="dsh-tools-body">
              <div className="dsh-tools-model-row">
                {modelsOpen && <ModelChoice value={target} onChange={onTarget} showRefresh={false} />}
                <button type="button" className="dsh-workbench-action dsh-tools-close" aria-label="关闭模型设置" title="关闭模型设置" onClick={event => {
                  const panel = event.currentTarget.closest('details')
                  if (panel) closeModelPanel(panel)
                }}><X size={18} aria-hidden="true" /></button>
              </div>
              <div className="dsh-tools-embedding">
                <div className="dsh-tools-embedding-meta">
                  <span className="dsh-tools-embedding-label">向量模型</span>
                  <span className="dsh-tools-embedding-state" data-ready={embedding?.configured ? 'true' : 'false'}>
                    <i className="dsh-tools-embedding-dot" aria-hidden="true" />
                    {embedding?.configured ? embedding.model : embedding ? '未配置 · 建图必需' : '建图必需'}
                  </span>
                </div>
                <button type="button" className="dsh-workbench-action dsh-tools-embedding-btn" onClick={event => {
                  const panel = event.currentTarget.closest('details')
                  if (panel) closeModelPanel(panel)
                  setEmbeddingSetup({ mode: 'configure' })
                }}>{embedding?.configured ? '修改' : '去配置'}</button>
              </div>
            </div>
          </details>
          <RoutingSwitch enabled={autoRouting} disabled={routingSaving} onToggle={() => void toggleAutoRouting()} />
          {batchOpen && active && <LibraryTaskDialog heading="批量评估" libraryName={context.library.name} onClose={() => setBatchOpen(false)}>
            <form onSubmit={event => { event.preventDefault(); if (ready) void start(context, 'evaluate-batch') }}>
              <fieldset disabled={evaluating || !ready} className="dsh-batch-options">
                <label className="collection-control"><span>评估范围</span><Select aria-label="评估范围" value={batchMode} disabled={evaluating || !ready} onValueChange={value => setBatchMode(value as typeof batchMode)}>
                  <option value="missing">仅评估本版未覆盖的技能</option><option value="all">重新评估全部技能</option>
                </Select></label>
                <ModelChoice value={target} onChange={onTarget} showRefresh={false} />
                <button type="submit" className="primary-button" disabled={evaluating || !ready}>{evaluating ? '评估中…' : '开始批量评估'}</button>
              </fieldset>
            </form>
            {notices[batchKey] && <p role="status">{notices[batchKey]}</p>}
            {tasks(context, 'evaluate-batch')}
          </LibraryTaskDialog>}
        </>
      }}
      renderGraphActions={context => {
        if (!context.library) return null
        const key = jobKey(context, 'analyze')
        const activeTask = activeBuilds[key]
        const percent = activeTask ? buildProgressPercent(activeTask.progressDetail) : undefined
        return <>
          <GraphAction context={context} busy={!!busy[key]} running={!!running[key]} percent={percent}
            onStart={() => void start(context, 'analyze')} onInspect={() => setBuildDialogKey(key)} />
          <button type="button" className="dsh-workbench-action dsh-graph-history-button" aria-haspopup="dialog" aria-label="建图记录" title="建图记录" onClick={() => setOpenGraph(key)}><History size={16} strokeWidth={1.8} aria-hidden="true" /></button>
          <LibraryTaskDialog heading="建图记录" libraryName={context.library.name} open={active && openGraph === key} onClose={() => setOpenGraph(null)}>
            {tasks(context, 'analyze')}
          </LibraryTaskDialog>
          {active && notice && (!notice.key || notice.key === key) && <div className="dsh-workbench-toast" data-failed={notice.failed} role="status">{notice.failed ? <AlertCircle size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}{notice.text}</div>}
        </>
      }}
      renderGraphResult={context => {
        if (!context.library) return null
        const key = jobKey(context, 'analyze')
        const activeTask = activeBuilds[key]
        if (!activeTask) return null
        return <>
          <BuildProgressBar task={activeTask} stopping={stoppingBuildIds.includes(activeTask.id)}
            onExpand={() => setBuildDialogKey(key)} onCancel={() => void cancelBuild(activeTask, key)} />
          <BuildProgressDialog open={active && buildDialogKey === key} libraryName={context.library.name}
            task={activeTask} stopping={stoppingBuildIds.includes(activeTask.id)}
            onClose={() => setBuildDialogKey(null)} onCancel={() => void cancelBuild(activeTask, key)} />
        </>
      }}
      renderSkillActions={context => context.library && context.selectedSkill && <div className="dsh-skill-actions" role="group" aria-label="当前技能操作">
        <button className="dsh-workbench-action" aria-label="使用此技能" title="在 DSH 对话中使用" disabled={!context.localData?.source.skills.some(skill => skill.id === context.selectedSkill!.id)} onClick={() => setUseSelection({ kind: 'skill', sourcePath: context.library!.sourcePath, skillId: context.selectedSkill!.id, libraryName: context.library!.name, name: context.selectedSkill!.name })}><ArrowUpRight size={18} strokeWidth={1.8} aria-hidden="true" />使用</button>
        <RemoveInstalledSkill management={installations} filePath={context.localData?.source.skills.find(skill => skill.id === context.selectedSkill?.id)?.path} />
        <TrackInstalledSkillUpdate management={installations} filePath={context.localData?.source.skills.find(skill => skill.id === context.selectedSkill?.id)?.path} />
      </div>}
      renderSkillResult={context => context.library && context.selectedSkill && <section className="inspector-section skill-quality-section" aria-label="质量评估">
        <div className="section-heading"><h3 className="skill-section-label">质量评估</h3>
          <button type="button" className="dsh-workbench-action quality-action" aria-label="评估技能" aria-haspopup="dialog" title="检查当前技能的质量" disabled={busy[jobKey(context, 'evaluate')] || running[jobKey(context, 'evaluate')] || !context.localData?.source.skills.some(skill => skill.id === context.selectedSkill!.id)} onClick={() => setConfirmation({ context, action: 'evaluate' })}><ListChecks size={16} strokeWidth={1.8} aria-hidden="true" />评估</button>
        </div>
        {tasks(context, 'evaluate')}
      </section>}
    />
    {active && embeddingSetup && <EmbeddingSetupDialog mode={embeddingSetup.mode} initial={embedding}
      onClose={() => setEmbeddingSetup(null)} onSaved={summary => {
        const pending = embeddingSetup.context
        setEmbedding(summary)
        setEmbeddingSetup(null)
        if (pending) void start(pending, 'analyze', { confirmedEmbedding: true })
      }} />}
    {confirmation && <ModelOperationDialog context={confirmation.context} target={target} disabled={Boolean(busy[jobKey(confirmation.context, confirmation.action)] || running[jobKey(confirmation.context, confirmation.action)])} onClose={() => setConfirmation(null)} onConfirm={() => { setConfirmation(null); void start(confirmation.context, confirmation.action) }} />}
    {useSelection && <ConversationDraftDialog selection={useSelection} onClose={() => setUseSelection(null)}
      onUseSkill={onUseSkill} onRouteDraft={selection => { onRouteDraft(selection) }} />}
    <InstallationManagementDialog management={installations} />
    {active && libraryUsageSummary && usage?.library && <UsageDialog libraryId={usage.library.id.replace(/^local:/, '')}
      libraryName={usage.library.name} onClose={() => setUsage(null)} onSkill={usage.selectSkill} onRelation={usage.selectRelation} />}
  </>
}
