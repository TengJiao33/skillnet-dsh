import React, { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from './api'
import type { ModelTarget } from './operations'

type PreviewTask = { id: string, status: 'running' | 'stopping' | 'completed' | 'failed' | 'killed', error?: string }
const running = (task: PreviewTask | null) => task?.status === 'running' || task?.status === 'stopping'

export function PreviewEvaluation({ previewId, target, draft, confirmInitially, renderReport }: {
  previewId: string
  target: ModelTarget
  draft: boolean
  confirmInitially?: boolean
  renderReport: (task: PreviewTask) => ReactNode
}) {
  const [confirm, setConfirm] = useState(Boolean(confirmInitially))
  const [task, setTask] = useState<PreviewTask | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lifecycle = useRef<AbortController>(null)
  const polling = running(task)
  useEffect(() => {
    const controller = new AbortController()
    lifecycle.current = controller
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!task || !polling) return
    const controller = new AbortController()
    let next: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const value = await api('task', { id: task.id }, controller.signal)
        if (controller.signal.aborted) return
        setTask(value)
        if (running(value)) next = setTimeout(poll, 650)
      } catch {
        if (!controller.signal.aborted) {
          setError('暂时无法读取评估结果，正在重试。')
          next = setTimeout(poll, 2000)
        }
      }
    }
    void poll()
    return () => { controller.abort(); clearTimeout(next) }
  }, [task?.id, polling])

  async function start() {
    if (busy || polling) return
    setError(''); setBusy(true)
    try {
      setTask(await api('start', { ...target, action: 'evaluate', previewId }, lifecycle.current?.signal))
      setConfirm(false)
    } catch (cause: any) { if (!lifecycle.current?.signal.aborted) setError(cause.message) }
    finally { setBusy(false) }
  }
  async function cancel() {
    if (!task || busy) return
    setError(''); setBusy(true)
    try { setTask(await api('cancel', { id: task.id }, lifecycle.current?.signal)) }
    catch (cause: any) { if (!lifecycle.current?.signal.aborted) setError(cause.message) }
    finally { setBusy(false) }
  }
  return <section className="dsh-preview-evaluation">
    {confirm ? <div>
      <p>评估会调用所选模型。是否继续？</p>
      <div className="dsh-row">
        <button type="button" disabled={busy} onClick={() => void start()}>开始评估</button>
        <button type="button" disabled={busy} onClick={() => setConfirm(false)}>返回</button>
      </div>
    </div> : polling ? <div className="dsh-row"><span role="status">正在评估…</span>
      <button type="button" disabled={busy || task?.status === 'stopping'} onClick={() => void cancel()}>取消评估</button>
    </div> : <button type="button" onClick={() => setConfirm(true)}>{draft ? '评估草稿' : '评估技能'}</button>}
    {(error || task?.error) && <p role="alert">{error || task?.error}</p>}
    {task?.status === 'completed' && renderReport(task)}
  </section>
}
