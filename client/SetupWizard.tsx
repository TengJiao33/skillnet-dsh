import React, { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AlertCircle, ChevronRight, Loader2, PackageCheck, Terminal } from 'lucide-react'
import { api } from './api'
import { loadFeatures } from './features'

export type RuntimeStatus = {
  ready: boolean
  pythonFound: string | null
  pythonVersion: string | null
  uvFound: boolean
  venvExists: boolean
  sdkVersion: string | null
  expectedSdkVersion: string
  reason?: string
  overridden?: boolean
}
type Job = { id: string, status: 'running' | 'cancelling' | 'completed' | 'cancelled' | 'failed', logs: string[], error?: string }
const running = (job: Job | null) => job?.status === 'running' || job?.status === 'cancelling'
let startup: Promise<RuntimeStatus | null> | undefined

export function runtimeReport(refresh = false) {
  if (refresh) startup = undefined
  startup ??= loadFeatures().then(flags => flags.runtimeBootstrapWizard ? api('status', {}, AbortSignal.timeout(25_000)) : null)
    .catch(() => { startup = undefined; return null })
  return startup
}

export function RuntimeGate({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<RuntimeStatus | null | undefined>(undefined)
  useEffect(() => {
    let active = true
    void runtimeReport().then(value => { if (active) setReport(value) })
    return () => { active = false }
  }, [])
  if (report === undefined) return null
  if (report?.ready === false) return <SetupWizard report={report} onReady={() => void runtimeReport(true).then(setReport)} />
  return children
}

function resolveInstallStage(job: Job | null): string {
  if (job?.status === 'cancelling') return '正在取消安装…'
  const last = [...(job?.logs || [])].reverse().find(line => line.trim())
  if (!last) return '正在准备运行环境…'
  if (/venv|虚拟环境/i.test(last)) return '正在创建独立运行环境…'
  if (/download|collect|install|wheel|package|安装|下载/i.test(last)) return '正在下载并安装组件…'
  if (/verify|check|sdk|核对|验证/i.test(last)) return '正在验证安装结果…'
  return '正在安装运行组件…'
}

export function SetupWizard({ report, onReady }: { report: RuntimeStatus, onReady: () => void }) {
  const [job, setJob] = useState<Job | null>(null)
  const [mirror, setMirror] = useState<'default' | 'aliyun'>('default')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const ready = useRef(onReady)
  ready.current = onReady
  const active = running(job)

  useEffect(() => {
    const controller = new AbortController()
    void api('bootstrap-status', {}, controller.signal).then(value => {
      if (!controller.signal.aborted && running(value)) setJob(value)
    }).catch(() => {})
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!job || !active) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const value = await api('bootstrap-status', { id: job.id }, controller.signal)
        if (controller.signal.aborted) return
        setJob(value)
        setError('')
        if (value?.status === 'completed') ready.current()
        else if (running(value)) timer = setTimeout(poll, 650)
      } catch {
        if (!controller.signal.aborted) {
          setError('暂时无法读取安装进度，正在重试。')
          timer = setTimeout(poll, 2000)
        }
      }
    }
    void poll()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [job?.id, active])
  async function act(cancel = false) {
    if (pending.current) return
    pending.current = true
    setBusy(true); setError('')
    try {
      const value = cancel ? await api('bootstrap-status', { id: job?.id, cancel: true })
        : await api('bootstrap-runtime', { confirmed: true, mirror })
      if (value?.status === 'completed') ready.current()
      setJob(value)
    } catch (cause: any) { setError(cause.message) }
    finally { pending.current = false; setBusy(false) }
  }

  const canInstall = !report.overridden && Boolean(report.pythonFound || report.uvFound)
  const missingPython = !report.overridden && !canInstall
  const latestLog = [...(job?.logs || [])].reverse().find(line => line.trim()) || ''
  const stageText = resolveInstallStage(job)
  const failed = job?.status === 'failed'
  const introText = report.overridden
    ? '当前指定的 Python 环境尚未就绪。请检查环境变量配置，或取消指定后改用自动安装。'
    : canInstall
      ? '首次使用需要安装运行组件，独立保存在插件目录内，不会影响本机其他环境，通常约需 1 分钟。'
      : '请先在本机安装 Python 3.10 或更高版本，完成后重新打开 DSH 即可继续。'

  return <main className="dsh-page dsh-setup-page">
    <section className="dsh-card dsh-setup-card">
      <header className="dsh-setup-header">
        <div className="dsh-setup-title-row">
          <span className="dsh-setup-badge" aria-hidden="true"><PackageCheck size={19} strokeWidth={1.85} /></span>
          <div>
            <h1>初始化 SkillNet</h1>
            <span className="dsh-setup-subtitle">首次使用仅需配置一次</span>
          </div>
        </div>
        <p>{introText}</p>
      </header>

      {missingPython && <div className="dsh-setup-missing" role="status">
        <AlertCircle size={15} strokeWidth={1.9} aria-hidden="true" />
        <span>未检测到可用的 Python 3.10+ 环境</span>
      </div>}

      {active ? <div className="dsh-setup-progress" role="status" aria-live="polite">
        <div className="dsh-setup-progress-head">
          <span className="dsh-setup-progress-title">
            <Loader2 size={15} strokeWidth={2} className="dsh-progress-icon" aria-hidden="true" />
            <strong>{stageText}</strong>
          </span>
          <button type="button" className="dsh-setup-cancel" disabled={busy || job?.status === 'cancelling'} onClick={() => void act(true)}>
            {job?.status === 'cancelling' ? '取消中…' : '取消'}
          </button>
        </div>
        <div className="dsh-setup-progress-track" aria-hidden="true"><span /></div>
        <div className="dsh-setup-progress-foot">
          <span className="dsh-setup-progress-log">{latestLog || '正在后台准备组件，请稍候…'}</span>
          <span className="dsh-setup-progress-mirror">{mirror === 'aliyun' ? '国内镜像' : 'PyPI 官方源'}</span>
        </div>
      </div> : canInstall && <>
        <div className="dsh-setup-field">
          <div className="dsh-setup-field-head">
            <span>下载源</span>
            <small>国内网络较慢时建议选国内镜像（失败自动回退）</small>
          </div>
          <div className="dsh-setup-mirrors" role="group" aria-label="下载源">
            <button type="button" aria-pressed={mirror === 'default'} disabled={busy} onClick={() => setMirror('default')}>
              <span>PyPI 官方源</span>
            </button>
            <button type="button" aria-pressed={mirror === 'aliyun'} disabled={busy} onClick={() => setMirror('aliyun')}>
              <span>国内镜像</span>
              <em>推荐</em>
            </button>
          </div>
        </div>
        <div className="dsh-setup-actions">
          <button type="button" className="primary-button" disabled={busy} onClick={() => void act()}>
            {job?.status === 'failed' || job?.status === 'cancelled' ? '重新安装' : '开始安装'}
          </button>
        </div>
      </>}

      {(error || job?.error) && <div className="dsh-setup-error" role="alert">
        <AlertCircle size={15} strokeWidth={1.9} aria-hidden="true" />
        <div>
          <p>{error || job?.error}</p>
          {canInstall && !active && <small>安装已自动尝试备用下载源，可切换下载源或检查网络代理后重试。</small>}
        </div>
      </div>}

      <div className="dsh-setup-disclosures">
        {!!job?.logs.length && <details className="dsh-setup-disclosure" open={failed || undefined}>
          <summary>
            <ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" />
            <Terminal size={13} strokeWidth={1.8} aria-hidden="true" />
            <span>查看安装日志</span>
            <small>{job.logs.length} 条</small>
          </summary>
          <pre>{job.logs.join('\n')}</pre>
        </details>}
        <details className="dsh-setup-disclosure">
          <summary>
            <ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" />
            <span>手动指定已有环境</span>
          </summary>
          <p>如果你本机已准备好包含 SkillNet {report.expectedSdkVersion} 的 Python 环境，可将环境变量 <code>DSH_SKILLNET_PYTHON</code> 设为对应路径后重启 DSH。</p>
        </details>
      </div>
    </section>
  </main>
}
