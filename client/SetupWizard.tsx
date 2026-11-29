import React, { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from './api'
import { loadFeatures } from './features'
import { Select } from './Select'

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

export function SetupWizard({ report, onReady }: { report: RuntimeStatus, onReady: () => void }) {
  const [job, setJob] = useState<Job | null>(null)
  const [mirror, setMirror] = useState('default')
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
  return <main className="dsh-page dsh-setup-page">
    <section className="dsh-card dsh-setup-card">
      <header className="dsh-setup-header">
        <h1>准备 Python 环境</h1>
        <p>{report.reason}</p>
      </header>
      <div className="dsh-setup-meta">
        <span>检测到的解释器</span>
        <strong>{report.pythonFound ? <span title={report.pythonFound}>Python {report.pythonVersion}</span> : '未检测到 Python'}</strong>
      </div>
      <label className="dsh-setup-field">
        <span>下载源</span>
        <Select aria-label="下载源" value={mirror} disabled={busy || active} onValueChange={setMirror}>
          <option value="default">PyPI 官方源</option><option value="tsinghua">清华镜像</option>
        </Select>
      </label>
      <div className="dsh-setup-actions">
        {active ? <><span role="status">{job?.status === 'cancelling' ? '正在取消…' : '正在安装依赖…'}</span>
          <button type="button" disabled={busy || job?.status === 'cancelling'} onClick={() => void act(true)}>取消安装</button></>
          : <button type="button" className="primary-button" disabled={busy || !canInstall} onClick={() => void act()}>
            {job?.status === 'failed' || job?.status === 'cancelled' ? '重新安装' : '安装依赖'}
          </button>}
      </div>
      {(error || job?.error) && <p className="dsh-setup-error" role="alert">{error || job?.error}</p>}
      {!!job?.logs.length && <details className="dsh-setup-disclosure"><summary>查看日志</summary><pre>{job.logs.join('\n')}</pre></details>}
      <details className="dsh-setup-disclosure"><summary>手动指定 Python</summary>
        <p>在含 SkillNet {report.expectedSdkVersion} 的 Python 环境中，将解释器路径设为 <code>DSH_SKILLNET_PYTHON</code>，然后重新打开 DSH。</p>
      </details>
    </section>
  </main>
}
