import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { AlertCircle, ArrowUpCircle, CheckCircle2, Loader2, RefreshCw, RotateCcw } from 'lucide-react'
import { api } from './api'
import { DialogHeader } from './DialogHeader'

export interface PluginUpdateJob {
  id: string
  fromVersion: string
  targetVersion: string
  phase: 'preparing' | 'checking' | 'removing' | 'installing' | 'restoring' | 'installed' | 'failed'
  message: string | null
  error: { code?: string, message: string } | null
  rollback: 'unchanged' | 'restored' | 'failed' | 'unknown' | null
}

export interface PluginUpdateState {
  status: 'idle' | 'checking' | 'available' | 'updating' | 'restart_required' | 'up_to_date' | 'failed'
  packageName: string
  currentVersion: string
  latestVersion: string | null
  targetVersion: string | null
  installKind: 'npm' | 'local' | 'other' | 'unknown'
  compatibility: {
    status: 'unknown' | 'not_needed' | 'compatible' | 'compatible_alternative' | 'no_compatible_release'
    hostVersion: string | null
    requiredDsh: string | null
  }
  lastCheckedAt: string | null
  stale: boolean
  canApply: boolean
  requiresRestart: boolean
  canReload: boolean
  reason: string | null
  job: PluginUpdateJob | null
}

interface StoreSnapshot {
  data: PluginUpdateState | null
  submitting: boolean
  requestError: string
}

let snapshot: StoreSnapshot = { data: null, submitting: false, requestError: '' }
let initialized = false
let pollTimer: ReturnType<typeof setTimeout> | undefined
let pollMisses = 0
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function setSnapshot(patch: Partial<StoreSnapshot>) {
  snapshot = { ...snapshot, ...patch }
  emit()
}

function stopPoll() {
  if (pollTimer) {
    clearTimeout(pollTimer)
    pollTimer = undefined
  }
}

function schedulePoll(ms = 1200) {
  stopPoll()
  pollTimer = setTimeout(() => { void pollOnce() }, ms)
}

function shouldPoll(data: PluginUpdateState | null) {
  return data?.status === 'checking' || data?.status === 'updating'
}

async function fetchStatus(force = false) {
  const response = await fetch('api/skillnet/plugin-update', force
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ force: true }) }
    : { method: 'GET' })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('暂时无法连接 SkillNet 更新服务。')
  }
  const body = await response.json()
  if (!response.ok || !body.ok) throw new Error(body.error?.message || '检查更新失败。')
  return body.data as PluginUpdateState
}

async function pollOnce() {
  try {
    const data = await fetchStatus(false)
    pollMisses = 0
    setSnapshot({ data, requestError: '' })
    if (shouldPoll(data)) schedulePoll(data.status === 'updating' ? 1000 : 1200)
    else stopPoll()
  } catch {
    if (snapshot.data?.status === 'updating' && pollMisses < 6) {
      pollMisses++
      schedulePoll(1500)
      return
    }
    stopPoll()
  }
}

export function ensurePluginUpdateChecked() {
  if (initialized) return
  initialized = true
  void fetchStatus(false).then(data => {
    pollMisses = 0
    setSnapshot({ data, requestError: '' })
    if (shouldPoll(data)) schedulePoll(1000)
  }).catch(() => {})
}

export async function checkPluginUpdateNow() {
  if (snapshot.submitting) return
  setSnapshot({ requestError: '' })
  try {
    const data = await fetchStatus(true)
    pollMisses = 0
    setSnapshot({ data, requestError: '' })
    if (shouldPoll(data)) schedulePoll(900)
  } catch (error: any) {
    setSnapshot({ requestError: error?.message || '检查更新失败。' })
  }
}

export async function applyPluginUpdate() {
  const targetVersion = snapshot.data?.targetVersion
  if (!targetVersion || snapshot.submitting) return
  setSnapshot({ submitting: true, requestError: '' })
  try {
    const data = await api('plugin-update-apply', { version: targetVersion }) as PluginUpdateState
    pollMisses = 0
    setSnapshot({ data, submitting: false, requestError: '' })
    if (shouldPoll(data)) schedulePoll(900)
  } catch (error: any) {
    setSnapshot({ submitting: false, requestError: error?.message || '启动更新失败。' })
  }
}

export function usePluginUpdate() {
  useEffect(() => { ensurePluginUpdateChecked() }, [])
  return useSyncExternalStore(
    listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
    () => snapshot,
    () => snapshot,
  )
}

export function phaseLabel(job: PluginUpdateJob | null): string {
  if (!job) return '正在准备更新…'
  if (job.message) return job.message
  const map: Record<PluginUpdateJob['phase'], string> = {
    preparing: '正在准备更新环境…',
    checking: '正在核对版本兼容性…',
    removing: '正在替换旧版本…',
    installing: `正在下载并安装 v${job.targetVersion}…`,
    restoring: '更新未成功，正在恢复原版本…',
    installed: `已安装 v${job.targetVersion}`,
    failed: '更新未完成',
  }
  return map[job.phase] || '正在更新…'
}

export function describePluginUpdate(data: PluginUpdateState | null): {
  tone: 'idle' | 'available' | 'updating' | 'restart' | 'failed'
  badge: string
  summary: string
  note?: string
} {
  if (!data) {
    return { tone: 'idle', badge: '', summary: '正在读取当前插件版本…' }
  }
  const current = `v${data.currentVersion}`
  const target = data.targetVersion ? `v${data.targetVersion}` : ''
  const latest = data.latestVersion ? `v${data.latestVersion}` : ''

  if (data.status === 'updating') {
    return {
      tone: 'updating',
      badge: '更新中',
      summary: phaseLabel(data.job),
      note: '更新期间会短暂暂停后台任务，请勿关闭窗口。',
    }
  }
  if (data.status === 'restart_required' || data.requiresRestart) {
    const installed = data.job?.targetVersion ? `v${data.job.targetVersion}` : target || latest
    return {
      tone: 'restart',
      badge: '重启生效',
      summary: installed ? `已更新至 ${installed}，退出并重新打开 DeepSeek Harness 后生效。` : '新版本已安装，退出并重新打开 DeepSeek Harness 后生效。',
      note: '已有技能库与 Python 运行环境会自动保留，无需重新初始化。',
    }
  }
  if (data.status === 'failed') {
    const reason = data.job?.error?.message || '更新未能完成，请稍后重试。'
    const rollbackNote = data.job?.rollback === 'restored'
      ? `已自动恢复至原版本 ${current}。`
      : data.job?.rollback === 'failed'
        ? '自动恢复未完成，请到 DSH 插件管理页检查插件状态。'
        : data.job?.rollback === 'unchanged'
          ? `当前仍保留原版本 ${current}。`
          : undefined
    return { tone: 'failed', badge: '更新失败', summary: reason, note: rollbackNote }
  }
  if (data.status === 'checking') {
    return { tone: 'idle', badge: current, summary: '正在检查新版本…' }
  }
  if (data.status === 'available') {
    if (data.canApply && target) {
      if (data.compatibility.status === 'compatible_alternative' && latest && latest !== target) {
        return {
          tone: 'available',
          badge: `可更新至 ${target}`,
          summary: `最新版本 ${latest} 需要更高版本的 DSH，当前可安全更新至 ${target}。`,
          note: '更新完成后重启 DSH 即可生效，原有技能库与运行环境不会丢失。',
        }
      }
      return {
        tone: 'available',
        badge: `发现 ${target}`,
        summary: `发现新版本 ${target}（当前 ${current}），点击即可原地完成更新。`,
        note: '更新完成后重启 DSH 即可生效，原有技能库与运行环境不会丢失。',
      }
    }
    if (data.installKind === 'local') {
      return {
        tone: 'idle',
        badge: '本地安装',
        summary: latest ? `当前为本地目录安装（${current}），npm 最新版本为 ${latest}。` : `当前为本地目录安装（${current}）。`,
      }
    }
    if (data.reason === 'no_compatible_release' || data.compatibility.status === 'no_compatible_release') {
      return {
        tone: 'idle',
        badge: current,
        summary: latest ? `最新版本 ${latest} 需要更新的 DeepSeek Harness 版本。` : '暂未找到适配当前 DSH 版本的新发行版。',
      }
    }
    return {
      tone: 'idle',
      badge: latest ? `最新 ${latest}` : current,
      summary: latest ? `发现新版本 ${latest}（当前 ${current}），当前环境暂不支持插件内直接更新。` : `当前版本 ${current}。`,
    }
  }
  if (data.status === 'up_to_date') {
    return {
      tone: 'idle',
      badge: '已是最新',
      summary: data.installKind === 'local' ? `当前版本 ${current}（本地目录安装）。` : `当前版本 ${current}，已是最新版本。`,
    }
  }
  if (data.reason === 'registry_unreachable') {
    return { tone: 'idle', badge: current, summary: '暂时无法连接版本服务器，可稍后手动重试。' }
  }
  return { tone: 'idle', badge: current, summary: `当前版本 ${current}。` }
}

function PluginUpdateDialog({ open, state, submitting, requestError, onClose, onApply, onCheck }: {
  open: boolean
  state: PluginUpdateState | null
  submitting: boolean
  requestError: string
  onClose: () => void
  onApply: () => void
  onCheck: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  useEffect(() => {
    if (!open) return
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [open])

  if (!open || !state) return null
  const info = describePluginUpdate(state)
  const busy = submitting || state.status === 'updating'
  const canRun = state.canApply && Boolean(state.targetVersion) && (state.status === 'available' || state.status === 'failed')

  return <dialog ref={dialog} className="dsh-use-dialog dsh-plugin-update-dialog" aria-labelledby={headingId}
    onClose={event => { if (open && !event.currentTarget.open) onClose() }}>
    <DialogHeader id={headingId} title="插件更新" subtitle={`SkillNet v${state.currentVersion}`} closeLabel="关闭更新窗口" onClose={() => dialog.current?.close()} />
    <div className="dsh-plugin-update-body" data-tone={info.tone}>
      <div className="dsh-plugin-update-status">
        {info.tone === 'updating' && <Loader2 size={18} strokeWidth={2} className="dsh-progress-icon" aria-hidden="true" />}
        {info.tone === 'restart' && <CheckCircle2 size={18} strokeWidth={1.9} aria-hidden="true" />}
        {info.tone === 'failed' && <AlertCircle size={18} strokeWidth={1.9} aria-hidden="true" />}
        {(info.tone === 'available' || info.tone === 'idle') && <ArrowUpCircle size={18} strokeWidth={1.9} aria-hidden="true" />}
        <div>
          <p className="dsh-plugin-update-summary">{info.summary}</p>
          {info.note && <small className="dsh-plugin-update-note">{info.note}</small>}
        </div>
      </div>
      {requestError && <p className="dsh-plugin-update-error" role="alert">{requestError}</p>}
    </div>
    <footer className="dsh-row">
      {state.status !== 'updating' && state.status !== 'restart_required' && (
        <button type="button" disabled={busy || state.status === 'checking'} onClick={onCheck}>
          {state.status === 'checking' ? '检查中…' : '重新检查'}
        </button>
      )}
      {canRun ? (
        <button type="button" className="primary-button" disabled={busy} onClick={onApply}>
          {busy ? '更新中…' : state.status === 'failed' ? '重试更新' : `立即更新至 v${state.targetVersion}`}
        </button>
      ) : (
        <button type="button" className="primary-button" onClick={() => dialog.current?.close()}>知道了</button>
      )}
    </footer>
  </dialog>
}

export function PluginUpdateNavPill({ stateOverride }: { stateOverride?: PluginUpdateState | null } = {}) {
  const store = usePluginUpdate()
  const state = stateOverride !== undefined ? stateOverride : store.data
  const [open, setOpen] = useState(false)

  const visible = Boolean(state && (
    (state.status === 'available' && state.canApply && state.targetVersion) ||
    state.status === 'updating' ||
    state.status === 'restart_required' ||
    state.status === 'failed'
  ))
  if (!visible || !state) return null

  const tone = state.status === 'restart_required' ? 'restart'
    : state.status === 'failed' ? 'failed'
      : state.status === 'updating' ? 'updating' : 'available'
  const label = state.status === 'updating' ? '更新中…'
    : state.status === 'restart_required' ? '重启 DSH 生效'
      : state.status === 'failed' ? '更新未完成'
        : `更新 v${state.targetVersion}`

  return <>
    <button type="button" className="dsh-update-pill" data-tone={tone} onClick={() => setOpen(true)} title={label}>
      {tone === 'updating'
        ? <Loader2 size={14} strokeWidth={2} className="dsh-progress-icon" aria-hidden="true" />
        : tone === 'restart'
          ? <RotateCcw size={14} strokeWidth={1.9} aria-hidden="true" />
          : tone === 'failed'
            ? <AlertCircle size={14} strokeWidth={1.9} aria-hidden="true" />
            : <ArrowUpCircle size={14} strokeWidth={1.9} aria-hidden="true" />}
      <span>{label}</span>
    </button>
    <PluginUpdateDialog open={open} state={state} submitting={store.submitting} requestError={store.requestError}
      onClose={() => setOpen(false)} onApply={() => void applyPluginUpdate()} onCheck={() => void checkPluginUpdateNow()} />
  </>
}

export function PluginUpdateCard({ stateOverride }: { stateOverride?: PluginUpdateState | null } = {}) {
  const store = usePluginUpdate()
  const state = stateOverride !== undefined ? stateOverride : store.data
  const info = describePluginUpdate(state)
  const busy = store.submitting || state?.status === 'updating'
  const checking = state?.status === 'checking'
  const canRun = Boolean(state?.canApply && state?.targetVersion && (state.status === 'available' || state.status === 'failed'))

  return <section className="dsh-card dsh-plugin-update-card" data-tone={info.tone} aria-label="插件版本与更新">
    <header>
      <div className="dsh-settings-card-title">
        <span className="dsh-settings-card-icon" data-primary={info.tone === 'available' || info.tone === 'restart' ? 'true' : undefined} aria-hidden="true">
          {info.tone === 'updating'
            ? <Loader2 size={15} strokeWidth={2} className="dsh-progress-icon" />
            : info.tone === 'restart'
              ? <CheckCircle2 size={15} strokeWidth={1.9} />
              : info.tone === 'failed'
                ? <AlertCircle size={15} strokeWidth={1.9} />
                : <ArrowUpCircle size={15} strokeWidth={1.9} />}
        </span>
        <h2>插件版本</h2>
        {info.badge && <span className="dsh-settings-badge" data-tone={info.tone === 'available' || info.tone === 'restart' ? 'ready' : info.tone === 'failed' ? 'required' : undefined}>{info.badge}</span>}
      </div>
      <div className="dsh-plugin-update-card-actions">
        {canRun && (
          <button type="button" className="primary-button" disabled={busy} onClick={() => void applyPluginUpdate()}>
            {busy ? '更新中…' : state?.status === 'failed' ? '重试更新' : '立即更新'}
          </button>
        )}
        {state?.status !== 'updating' && state?.status !== 'restart_required' && (
          <button type="button" className="dsh-workbench-action" disabled={busy || checking} onClick={() => void checkPluginUpdateNow()}>
            <RefreshCw size={14} strokeWidth={1.85} className={checking ? 'dsh-progress-icon' : undefined} aria-hidden="true" />
            {checking ? '检查中…' : '检查更新'}
          </button>
        )}
      </div>
    </header>
    <p className="dsh-plugin-update-card-summary">{info.summary}</p>
    {info.note && <small className="dsh-plugin-update-card-note">{info.note}</small>}
    {store.requestError && <p className="dsh-plugin-update-error" role="alert">{store.requestError}</p>}
  </section>
}
