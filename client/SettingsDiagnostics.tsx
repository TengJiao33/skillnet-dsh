import React, { useEffect, useRef, useState } from 'react'
import { api } from './api'

type Check = 'environment' | 'catalog' | 'github' | 'embedding' | 'llm'
type Result = { ok: boolean, message?: string, ms?: number, remaining?: number, limit?: number, authenticated?: boolean,
  python?: string, pythonVersion?: string, sdkVersion?: string, venv?: boolean, dimensions?: number }
type Results = Partial<Record<Check, Result>>
const names: Record<Check, string> = { environment: 'Python 环境', catalog: '目录服务', github: 'GitHub', embedding: '向量接口', llm: '独立模型接口' }
const free: Check[] = ['environment', 'catalog', 'github']

export function DiagnosticResults({ results }: { results: Results }) {
  const items = (Object.entries(results) as [Check, Result][]).map(([key, row]) => {
    if (!row.ok) return `${names[key]}：${row.message || '检查未完成。'}`
    if (key === 'environment') return `Python ${row.pythonVersion} / SkillNet ${row.sdkVersion}${row.venv ? '（虚拟环境）' : ''}`
    if (key === 'github') return `GitHub ${row.authenticated ? '' : '匿名'}配额 ${row.remaining} / ${row.limit}`
    return `${names[key]}正常（${row.ms} ms${row.dimensions ? `，${row.dimensions} 维` : ''}）`
  })
  return items.length ? <p className="dsh-diagnostic-results" role="status" title={results.environment?.python}>{items.join(' · ')}</p> : null
}

export function DiagnosticCheck({ kind, disabled, compact = false }: { kind: 'network' | 'embedding' | 'llm', disabled: boolean, compact?: boolean }) {
  const [results, setResults] = useState<Results>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function run() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller; setBusy(true); setResults({}); setError('')
    try {
      const value = await api('diagnose', { checks: kind === 'network' ? free : [kind] }, controller.signal)
      if (!controller.signal.aborted) setResults(value || {})
    } catch {
      if (!controller.signal.aborted) setError('检查未完成，请稍后重试。')
    } finally {
      if (request.current === controller) { request.current = null; setBusy(false) }
    }
  }
  return <div className={`dsh-diagnostic${compact ? ' is-compact' : ''}`}>
    <div className="dsh-diagnostic-action">
      {busy ? <><span role="status">正在检查…</span> <button type="button" onClick={() => {
        request.current?.abort(); request.current = null; setBusy(false)
      }}>取消</button></> : <button type="button" disabled={disabled} title={kind === 'network' ? undefined : '调用已保存的接口发送一次测试请求'}
        onClick={() => void run()}>{kind === 'network' ? '检查网络与配额' : '测试连接'}</button>}
    </div>
    {error && <p className="dsh-diagnostic-error" role="alert">{error}</p>}
    <DiagnosticResults results={results} />
  </div>
}
