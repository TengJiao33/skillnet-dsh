import React, { useEffect, useId, useRef, useState } from 'react'
import { AlertCircle, Check, ChevronRight, ExternalLink, Eye, EyeOff, Loader2, Lock } from 'lucide-react'
import { api } from './api'
import { DialogHeader } from './DialogHeader'
import { detectPreset, embeddingPresets, matchSavedPreset, safeEndpointHost, sameEmbeddingOrigin } from './embeddingPresets'
import type { EmbeddingPreset, EmbeddingSummary } from './embeddingPresets'

export type EmbeddingSetupMode = 'build' | 'update' | 'configure'
const copy = {
  build: ['配置向量模型以开始建图', '建图需先用向量模型快速初筛，能大幅节省大模型额度和耗时。配一次即可复用。', '验证并开始建图'],
  update: ['配置向量模型以更新图谱', '已有图谱会继续保留。配好向量模型后，就能用更省额度的方式更新关系图。', '验证并更新图谱'],
  configure: ['配置向量模型', '用于技能建图时的快速初筛与向量检索，配一次即可长期复用。', '验证并保存'],
} as const

type Draft = { embedding_base_url: string, embedding_model: string, embedding_api_key?: string }

export async function verifyAndSaveEmbedding(draft: Draft, signal: AbortSignal, onSave: () => void, request = api) {
  const checked = (await request('diagnose', { checks: ['embedding'], draft }, signal))?.embedding
  signal.throwIfAborted()
  if (!checked?.ok) throw new Error(checked?.message || '无法验证向量模型，请重试。')
  onSave()
  await request('settings', { values: draft }, signal)
  signal.throwIfAborted()
  return checked as { dimensions?: number, ms?: number }
}

export function EmbeddingSetupDialog({ mode, initial, onClose, onSaved }: {
  mode: EmbeddingSetupMode, initial?: EmbeddingSummary, onClose: () => void,
  onSaved: (summary: EmbeddingSummary) => void,
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const password = useRef<HTMLInputElement>(null)
  const details = useRef<HTMLDetailsElement>(null)
  const pending = useRef<AbortController | null>(null)
  const finish = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const headingId = useId()
  const [presetId, setPresetId] = useState(() => detectPreset(initial?.baseUrl || '', initial?.model || ''))
  const preset = embeddingPresets.find(option => option.id === presetId)!
  const [baseUrl, setBaseUrl] = useState(initial?.baseUrl || preset.baseUrl)
  const [model, setModel] = useState(initial?.model || preset.model)
  const [key, setKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [phase, setPhase] = useState<'checking' | 'saving' | 'saved' | null>(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ dimensions?: number, ms?: number } | null>(null)
  const [heading, subtitle, action] = copy[mode]
  const reuseKey = Boolean(initial?.hasKey && sameEmbeddingOrigin(initial.baseUrl, baseUrl))
  const ollama = presetId === 'ollama' && sameEmbeddingOrigin(preset.baseUrl, baseUrl)
  const canClose = phase !== 'saving' && phase !== 'saved'
  const hostChip = safeEndpointHost(baseUrl)
  const modelChip = model.trim()

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    password.current?.focus()
    return () => {
      pending.current?.abort()
      clearTimeout(finish.current)
      if (element?.open) element.close()
    }
  }, [])

  function dismiss() {
    if (!canClose) return
    pending.current?.abort()
    dialog.current?.close()
    onClose()
  }

  function select(next: EmbeddingPreset) {
    setPresetId(next.id)
    if (details.current) details.current.open = next.id === 'custom'
    setError('')
    if (next.id === 'custom') return
    if (!sameEmbeddingOrigin(baseUrl, next.baseUrl)) setKey('')
    setBaseUrl(next.baseUrl)
    setModel(next.model)
  }

  function updateEndpoint(nextBaseUrl: string) {
    if (!sameEmbeddingOrigin(baseUrl, nextBaseUrl)) setKey('')
    setBaseUrl(nextBaseUrl)
    setError('')
    setPresetId(matchSavedPreset(nextBaseUrl, model) ?? 'custom')
  }

  function updateModel(nextModel: string) {
    setModel(nextModel)
    setError('')
    setPresetId(matchSavedPreset(baseUrl, nextModel) ?? 'custom')
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending.current || phase) return
    const endpoint = baseUrl.trim()
    const name = model.trim()
    const nextKey = key.trim() || (ollama && !reuseKey ? 'ollama' : '')
    const url = URL.parse(endpoint)
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      setError('请填写不含凭据和查询参数的 HTTP(S) 地址。')
      if (details.current) details.current.open = true
      return
    }
    if (!name || (!nextKey && !reuseKey)) {
      setError('请填写完整的向量模型地址、模型名称和 API 密钥。')
      if (!name && details.current) details.current.open = true
      return
    }
    const controller = new AbortController()
    pending.current = controller
    setError('')
    setPhase('checking')
    try {
      const draft = { embedding_base_url: endpoint, embedding_model: name, ...(nextKey && { embedding_api_key: nextKey }) }
      const status = await verifyAndSaveEmbedding(draft, controller.signal, () => setPhase('saving'))
      setKey('')
      setResult(status)
      setPhase('saved')
      finish.current = setTimeout(() => onSaved({ baseUrl: endpoint, model: name, hasKey: true, configured: true }), 500)
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : '无法验证向量模型，请重试。')
        setPhase(null)
      }
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }

  return <dialog ref={dialog} className="dsh-use-dialog dsh-embedding-dialog" aria-labelledby={headingId}
    onCancel={event => { event.preventDefault(); dismiss() }}>
    <DialogHeader id={headingId} title={heading} subtitle={subtitle} disabled={!canClose} onClose={dismiss} />
    <form onSubmit={submit}>
      <fieldset disabled={Boolean(phase)}>
        <div className="dsh-embedding-presets" role="group" aria-label="向量服务">
          {embeddingPresets.map(option => <button type="button" key={option.id} aria-pressed={option.id === presetId}
            onClick={() => select(option)}><span>{option.label}</span>{option.badge && <small data-kind={option.id}>{option.badge}</small>}</button>)}
        </div>
        {preset.steps && <div className="dsh-embedding-guide">
          <div className="dsh-embedding-guide-head">
            <strong>{preset.guideTitle}</strong>
            <a className="dsh-embedding-console-link" href={preset.consoleUrl} target="_blank" rel="noreferrer">
              {preset.consoleLabel}<ExternalLink size={13} strokeWidth={1.9} aria-hidden="true" />
            </a>
          </div>
          <ol>{preset.steps.map((step, index) => <li key={step}><span className="dsh-embedding-step-num" aria-hidden="true">{index + 1}</span><span>{step}</span></li>)}</ol>
        </div>}
        <div className="dsh-embedding-field">
          <div className="dsh-embedding-field-head">
            <label htmlFor={`${headingId}-key`}>API 密钥</label>
            {reuseKey && <span className="dsh-embedding-field-note">留空沿用当前密钥</span>}
            {!reuseKey && ollama && <span className="dsh-embedding-field-note">本地服务通常留空即可</span>}
          </div>
          <div className="dsh-embedding-secret-wrap">
            <input id={`${headingId}-key`} ref={password} type={showKey ? 'text' : 'password'} autoComplete="off" value={key} maxLength={4096}
              onChange={event => { setKey(event.target.value); setError('') }}
              placeholder={reuseKey ? '已保存密钥，留空沿用当前密钥' : preset.keyPlaceholder} />
            <button type="button" className="dsh-embedding-reveal" onClick={() => setShowKey(value => !value)}
              aria-label={showKey ? '隐藏密钥' : '显示密钥'} title={showKey ? '隐藏密钥' : '显示密钥'}>
              {showKey ? <EyeOff size={15} strokeWidth={1.8} aria-hidden="true" /> : <Eye size={15} strokeWidth={1.8} aria-hidden="true" />}
            </button>
          </div>
          <p className="dsh-embedding-help"><Lock size={12} strokeWidth={1.9} aria-hidden="true" />密钥仅保存在本机，不会上传到 SkillNet。</p>
        </div>
        <details ref={details} open={presetId === 'custom' || undefined} className="dsh-embedding-parameters">
          <summary>
            <span className="dsh-embedding-param-title"><ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" />接口与模型设置</span>
            {(hostChip || modelChip) && <span className="dsh-embedding-param-chips">
              {hostChip && <code>{hostChip}</code>}
              {modelChip && <code>{modelChip}</code>}
            </span>}
          </summary>
          <div className="dsh-embedding-param-fields">
            <label className="dsh-embedding-field"><span>接口地址</span><input type="text" inputMode="url" maxLength={4096}
              value={baseUrl} placeholder="https://example.com/v1" onChange={event => updateEndpoint(event.target.value)} /></label>
            <label className="dsh-embedding-field"><span>模型名称</span><input value={model} maxLength={4096}
              placeholder="BAAI/bge-m3" onChange={event => updateModel(event.target.value)} /></label>
          </div>
        </details>
      </fieldset>
      <footer className="dsh-embedding-footer">
        {error && <p className="dsh-embedding-feedback is-error" role="alert"><AlertCircle size={15} strokeWidth={1.9} aria-hidden="true" /><span>{error}</span></p>}
        {result && <p className="dsh-embedding-feedback is-success" role="status"><Check size={15} strokeWidth={2.1} aria-hidden="true" /><span>已连接（{result.dimensions} 维，{result.ms} ms）</span></p>}
        <div className="dsh-embedding-actions">
          <button type="button" className="dsh-workbench-action" onClick={dismiss} disabled={!canClose}>取消</button>
          <button type="submit" className="primary-button" disabled={Boolean(phase)} aria-busy={phase === 'checking' || phase === 'saving'}>
            {(phase === 'checking' || phase === 'saving') && <Loader2 size={15} className="dsh-progress-icon" aria-hidden="true" />}
            {phase === 'checking' ? '正在验证连接…' : phase === 'saving' ? '正在保存…' : action}
          </button>
        </div>
      </footer>
    </form>
  </dialog>
}
