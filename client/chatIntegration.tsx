import React, { Component, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { api } from './api'
import { openRouteDraft, openSkillDraft } from './chatDraft'
import { SkillNetIcon } from './SkillNetIcon'
import { Catalog } from './pages'
import { starLabel } from './catalogPresentation'
import { useHostLocale } from './i18n'
import { useFeatures } from './features'

type ToolName = 'skillnet_route' | 'skillnet_route_continue' | 'skillnet_search'
type ToolProps = { phase?: string, block?: unknown, sessionId?: string }
type ToolRecord = Record<string, unknown>
const record = (value: unknown): ToolRecord | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as ToolRecord : undefined
const string = (value: unknown) => typeof value === 'string' ? value : ''
const rows = (value: unknown): ToolRecord[] => Array.isArray(value) ? value.map(record).filter((item): item is ToolRecord => item !== undefined) : []
const statuses = new Set(['recommended', 'loaded', 'blocked', 'partial', 'needs_library', 'no_match'])

export function readToolView(name: ToolName, props: ToolProps) {
  const block = record(props.block)
  const loading = props.phase === 'preparing' || Boolean(block && !('kind' in block) && !Array.isArray(block.content))
  if (loading) return { loading, text: '', result: undefined }
  const text = string(rows(block?.content).find(item => item.type === 'text')?.text)
  let result
  try {
    if (block?.isError) throw new Error()
    const meta = name === 'skillnet_search' ? undefined : record(record(block?.meta)?.skillnetRoute)
    if (!meta && (!text || text.length > 250_000)) throw new Error()
    const parsed = meta ?? record(JSON.parse(text))
    if (!parsed || !Array.isArray(parsed.skills) || (name !== 'skillnet_search' && !statuses.has(string(parsed.status)))) throw new Error()
    result = parsed
  } catch { /* The native tool result remains inspectable on malformed output. */ }
  return { loading, text, result }
}

class ChatBoundary extends Component<{ children: ReactNode, fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback ?? null : this.props.children }
}

function routeLabel(status: string, skills: number, loaded: number, blocked: number) {
  switch (status) {
    case 'loaded': return `已加载 ${loaded || skills} 项技能`
    case 'recommended': return `推荐 ${skills} 项技能`
    case 'blocked': return `${blocked} 项受阻`
    case 'partial': return `已加载 ${loaded} 项，${blocked} 项受阻`
    case 'needs_library': return '请选择技能库'
    default: return '未找到匹配的技能'
  }
}

export function ChatToolView({ tool, context, css, ...props }: ToolProps & { tool: ToolName, context: any, css: string }) {
  useHostLocale()
  const { workbenchPolish } = useFeatures()
  const state = readToolView(tool, props)
  const search = tool === 'skillnet_search'
  const [preview, setPreview] = useState<{ value: any, key?: string } | null>(null)
  const [installed, setInstalled] = useState<string[]>([])
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const status = string(state.result?.status)
  const skills = rows(state.result?.skills)
  const loaded = rows(state.result?.loaded)
  const blocked = rows(state.result?.blocked)
  const library = string(record(state.result?.library)?.name) || rows(state.result?.libraries).map(item => string(item.name)).filter(Boolean).join('、')
  const badgeText = !state.result ? '无法读取结果'
    : search ? `找到 ${skills.length} 项技能`
      : routeLabel(status, skills.length, loaded.length, blocked.length)
  const tone = !state.result ? 'error'
    : search ? 'info'
      : status === 'loaded' ? 'loaded'
        : ['blocked', 'partial'].includes(status) ? 'warn'
          : 'info'
  const ready = status === 'recommended' || (['blocked', 'partial'].includes(status) && blocked.length > 0
    && blocked.every(item => installed.includes(string(item.skillId))))
  const resume = string(state.result?.resumeId)

  async function openPreview(action: string, args: object, key?: string) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller; setError(''); setPending(true)
    try {
      const value = await api(action, args, controller.signal)
      if (value && !controller.signal.aborted) setPreview({ value, key })
    } catch (cause: any) { if (!controller.signal.aborted) setError(cause.message) }
    finally { if (request.current === controller) { request.current = null; setPending(false) } }
  }
  function continueRoute() {
    if (!props.sessionId || !resume) return
    try {
      openRouteDraft(context, { sessionId: props.sessionId, prompt: `请继续使用上次选中的技能执行任务（skillnet_route_continue，resumeId: ${resume}）。` })
      setError('')
    } catch (cause: any) { setError(cause.message) }
  }
  const icon = <SkillNetIcon size={15} />
  if (state.loading) {
    return <div className="dsh-skillnet-tool is-loading" data-skillnet-tool={tool}>
      <span className="dsh-skillnet-tool-trigger">
        <span className="dsh-skillnet-tool-icon is-spinning" aria-hidden="true">{icon}</span>
        <span className="dsh-skillnet-tool-brand">SkillNet</span>
        <span className="dsh-skillnet-tool-libname">{search ? '正在搜索技能…' : '正在匹配技能…'}</span>
      </span>
    </div>
  }
  const previewNames = !search ? skills.map(item => string(item.name)).filter(Boolean) : []
  return <div className="dsh-skillnet-tool" data-skillnet-tool={tool} data-tone={tone}>
    <details>
      <summary className="dsh-skillnet-tool-summary">
        <span className="dsh-skillnet-tool-row">
          <span className="dsh-skillnet-tool-icon" aria-hidden="true">{icon}</span>
          <span className="dsh-skillnet-tool-brand">SkillNet</span>
          {!search && library && <span className="dsh-skillnet-tool-libname">{library}</span>}
          <span className="dsh-skillnet-tool-badge" data-tone={tone}>
            {tone === 'loaded' && <i className="dsh-skillnet-tool-dot" aria-hidden="true" />}
            {badgeText}
          </span>
          <ChevronRight size={13} strokeWidth={1.8} className="dsh-skillnet-tool-chevron" aria-hidden="true" />
        </span>
        {previewNames.length > 0 && <span className="dsh-skillnet-tool-preview" aria-hidden="true">
          {previewNames.map((name, index) => <code key={`${name}-${index}`}>{name}</code>)}
        </span>}
      </summary>
      {(state.result || error || state.text) && <div className="dsh-skillnet-tool-card" data-tone={tone}>
        {state.result && skills.length > 0 && <ul className="dsh-skillnet-tool-list">{skills.map((item, index) => {
          const id = string(item.skill_id)
          const belongsToSkill = (row: ToolRecord) => row.skillId === id &&
            (!item.libraryId || !record(row.library)?.id || record(row.library)?.id === item.libraryId)
          const issue = blocked.find(belongsToSkill)
          const loadedSkill = loaded.find(belongsToSkill)
          const libraryId = string(item.libraryId || record(item.library)?.id || record(issue?.library)?.id || record(state.result?.library)?.id)
          const name = string(search ? item.skill_name : item.name)
          const sourceLibrary = state.result?.libraryScope === 'combine'
            ? string(record(loadedSkill?.library)?.name || record(issue?.library)?.name || item.libraryName) : ''
          const itemTone = installed.includes(id) || loadedSkill ? 'loaded' : issue ? 'warn' : 'info'
          const statusNote = installed.includes(id) ? '已安装'
            : string(issue?.message) || (loadedSkill && state.result?.status !== 'loaded' ? '已加载' : '')
          const reason = string(item.reason)
          return <li key={JSON.stringify([libraryId, id || name || index])}>
            <div className="dsh-skillnet-tool-item">
              <div className="dsh-skillnet-tool-head">
                {!search && <i className="dsh-skillnet-tool-item-dot" data-tone={itemTone} aria-hidden="true" />}
                <strong>{name}</strong>
                {sourceLibrary && <span className="dsh-skillnet-tool-lib">{sourceLibrary}</span>}
              </div>
              {search && <small>{string(item.repo_name)} {typeof item.stars === 'number' ? starLabel(item.stars) + ' ★' : ''}</small>}
              {!search && reason && <small>{reason}</small>}
              {!search && statusNote && <span className="dsh-skillnet-tool-note" data-tone={itemTone}>{statusNote}</span>}
            </div>
            {search && string(item.skill_url) && <button type="button" className="dsh-skillnet-tool-action" disabled={pending} onClick={() =>
              void openPreview('inspect', { url: item.skill_url, catalog: item })}>查看</button>}
            {!search && issue?.canInstallToPersonal === true && libraryId && id && !installed.includes(id) &&
              <button type="button" className="dsh-skillnet-tool-action" disabled={pending} onClick={() => void openPreview('preview-local', { libraryId, skillId: id }, id)}>安装到个人库</button>}
          </li>
        })}</ul>}
        {error && <p className="dsh-skillnet-tool-error" role="alert">{error}</p>}
        {(ready && resume && props.sessionId || state.text) && <div className="dsh-skillnet-tool-foot">
          {ready && resume && props.sessionId && <button type="button" className="dsh-skillnet-tool-continue" onClick={continueRoute}>继续执行</button>}
          {state.text && <details className="dsh-skillnet-tool-raw">
            <summary><ChevronRight size={12} strokeWidth={1.8} className="dsh-skillnet-tool-raw-chevron" aria-hidden="true" />查看原始数据</summary>
            <pre>{state.text}</pre>
          </details>}
        </div>}
      </div>}
    </details>
    {preview && <div className="skillnet-shell" data-workbench-polish={workbenchPolish || undefined}><style>{css}</style><Catalog preview={preview.value} target={{ sessionId: props.sessionId }}
      onUseSkill={draft => openSkillDraft(context, draft)} clearPreview={() => setPreview(null)} previewOnly personalOnly={Boolean(preview.key)}
      onInstalled={() => {
        if (preview.key) setInstalled(previous => [...previous, preview.key!])
        setPreview(null)
      }} /></div>}
  </div>
}

const chatStyle = `
  .dsh-skillnet-tool {
    --sn-chat-accent:#078b6b; --sn-chat-accent-bg:rgba(7,139,107,.1); --sn-chat-accent-border:rgba(7,139,107,.24);
    --sn-chat-warn:#9a6b16; --sn-chat-warn-bg:rgba(198,144,38,.12);
    --sn-chat-err:#b34c3a; --sn-chat-err-bg:rgba(179,76,58,.1);
    --sn-chat-card:#fbfdfc; --sn-chat-card-border:#e2eaed; --sn-chat-divider:rgba(34,55,68,.07);
    --sn-chat-chip-bg:#f2f6f7; --sn-chat-chip-border:#e1eaed; --sn-chat-chip-text:#48606d;
    --sn-chat-title:#243e4c; --sn-chat-muted:var(--dsw-alias-label-secondary,#60727d); --sn-chat-faint:var(--dsw-alias-label-tertiary,#7f909b);
    color:var(--sn-chat-muted); font-family:var(--dsw-font-family,inherit); font-size:13px; line-height:1.5; min-width:0;
  }
  body[data-ds-dark-theme] .dsh-skillnet-tool {
    --sn-chat-accent:#5cc4a5; --sn-chat-accent-bg:rgba(74,186,154,.14); --sn-chat-accent-border:rgba(92,196,165,.32);
    --sn-chat-warn:#dfb86b; --sn-chat-warn-bg:rgba(223,184,107,.13);
    --sn-chat-err:#e28383; --sn-chat-err-bg:rgba(226,131,131,.12);
    --sn-chat-card:#1c2026; --sn-chat-card-border:rgba(210,224,236,.09); --sn-chat-divider:rgba(210,224,236,.07);
    --sn-chat-chip-bg:rgba(214,228,240,.06); --sn-chat-chip-border:rgba(210,224,236,.1); --sn-chat-chip-text:#a8b6c4;
    --sn-chat-title:#d5dde6; --sn-chat-muted:#92a0ae; --sn-chat-faint:#6b7887;
  }
  .dsh-skillnet-tool details > summary { list-style:none; cursor:pointer; }
  .dsh-skillnet-tool details > summary::-webkit-details-marker { display:none; }
  .dsh-skillnet-tool-trigger, .dsh-skillnet-tool-row { display:inline-flex; flex-wrap:wrap; align-items:center; gap:7px; padding:3px 0; max-width:100%; }
  .dsh-skillnet-tool-summary { display:grid; gap:5px; }
  .dsh-skillnet-tool-icon { display:inline-flex; align-items:center; justify-content:center; color:var(--sn-chat-accent); flex:none; }
  .dsh-skillnet-tool-icon.is-spinning svg { animation:sn-tool-spin 3.2s linear infinite; }
  @keyframes sn-tool-spin { to { transform:rotate(360deg); } }
  .dsh-skillnet-tool-brand { font-weight:500; color:var(--sn-chat-title); }
  .dsh-skillnet-tool-libname { color:var(--sn-chat-muted); }
  .dsh-skillnet-tool-badge { display:inline-flex; align-items:center; gap:5px; padding:1px 8px; border-radius:999px; font-size:12px; font-weight:500; line-height:1.5; background:var(--sn-chat-chip-bg); color:var(--sn-chat-muted); }
  .dsh-skillnet-tool-badge[data-tone="loaded"] { background:var(--sn-chat-accent-bg); color:var(--sn-chat-accent); }
  .dsh-skillnet-tool-badge[data-tone="warn"] { background:var(--sn-chat-warn-bg); color:var(--sn-chat-warn); }
  .dsh-skillnet-tool-badge[data-tone="error"] { background:var(--sn-chat-err-bg); color:var(--sn-chat-err); }
  .dsh-skillnet-tool-dot { width:6px; height:6px; border-radius:999px; background:currentColor; flex:none; }
  .dsh-skillnet-tool-chevron { color:var(--sn-chat-faint); transition:transform 160ms ease, color 140ms ease; flex:none; }
  .dsh-skillnet-tool-summary:hover .dsh-skillnet-tool-chevron { color:var(--sn-chat-title); }
  .dsh-skillnet-tool > details[open] > summary .dsh-skillnet-tool-chevron { transform:rotate(90deg); }
  .dsh-skillnet-tool-preview { display:flex; flex-wrap:wrap; align-items:center; gap:5px; padding-inline-start:22px; }
  .dsh-skillnet-tool > details[open] > summary .dsh-skillnet-tool-preview { display:none; }
  .dsh-skillnet-tool-preview code { font-family:ui-monospace,Consolas,monospace; font-size:11.5px; line-height:1.35; padding:2px 7px; border-radius:5px; background:var(--sn-chat-chip-bg); border:1px solid var(--sn-chat-chip-border); color:var(--sn-chat-chip-text); }
  .dsh-skillnet-tool-card { margin:6px 0 4px 20px; padding:6px 14px 10px; border:1px solid var(--sn-chat-card-border); border-radius:10px; background:var(--sn-chat-card); box-shadow:0 1px 2px rgba(15,38,48,.03); }
  body[data-ds-dark-theme] .dsh-skillnet-tool-card { box-shadow:inset 0 1px 0 rgba(255,255,255,.035); }
  .dsh-skillnet-tool-list { list-style:none; margin:0; padding:0; }
  .dsh-skillnet-tool-list li { display:flex; justify-content:space-between; gap:12px; align-items:start; padding:8px 0; }
  .dsh-skillnet-tool-list li + li { border-top:1px solid var(--sn-chat-divider); }
  .dsh-skillnet-tool-item { min-width:0; display:grid; gap:3px; }
  .dsh-skillnet-tool-head { display:flex; flex-wrap:wrap; align-items:center; gap:7px; }
  .dsh-skillnet-tool-item-dot { width:6px; height:6px; border-radius:999px; background:var(--sn-chat-faint); flex:none; }
  .dsh-skillnet-tool-item-dot[data-tone="loaded"] { background:var(--sn-chat-accent); }
  .dsh-skillnet-tool-item-dot[data-tone="warn"] { background:var(--sn-chat-warn); }
  .dsh-skillnet-tool-head strong { color:var(--sn-chat-title); font-size:13px; font-weight:600; font-family:ui-monospace,Consolas,var(--dsw-font-family,inherit); }
  .dsh-skillnet-tool-lib { font-size:11px; line-height:1.25; padding:2px 6px; border-radius:4px; background:var(--sn-chat-chip-bg); border:1px solid var(--sn-chat-chip-border); color:var(--sn-chat-muted); }
  .dsh-skillnet-tool-item small { display:block; font-size:12.5px; line-height:1.6; color:var(--sn-chat-muted); padding-inline-start:13px; overflow-wrap:anywhere; }
  .dsh-skillnet-tool-note { display:inline-block; font-size:12px; line-height:1.45; padding-inline-start:13px; color:var(--sn-chat-muted); }
  .dsh-skillnet-tool-note[data-tone="loaded"] { color:var(--sn-chat-accent); }
  .dsh-skillnet-tool-note[data-tone="warn"] { color:var(--sn-chat-warn); }
  .dsh-skillnet-tool-action { flex:none; color:var(--sn-chat-title); background:transparent; border:1px solid var(--sn-chat-card-border); border-radius:6px; padding:3px 9px; cursor:pointer; font:inherit; font-size:12px; transition:border-color 140ms ease, background-color 140ms ease; }
  .dsh-skillnet-tool-action:hover:not(:disabled) { border-color:var(--sn-chat-accent-border); background:var(--sn-chat-accent-bg); color:var(--sn-chat-accent); }
  .dsh-skillnet-tool-action:disabled { opacity:.5; cursor:default; }
  .dsh-skillnet-tool-error { margin:6px 0 0; font-size:12px; color:var(--sn-chat-err); }
  .dsh-skillnet-tool-foot { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-top:6px; padding-top:7px; border-top:1px solid var(--sn-chat-divider); }
  .dsh-skillnet-tool-continue { border:1px solid var(--sn-chat-accent-border); border-radius:6px; padding:3px 10px; background:var(--sn-chat-accent-bg); color:var(--sn-chat-accent); font:inherit; font-size:12px; font-weight:500; cursor:pointer; }
  .dsh-skillnet-tool-continue:hover { border-color:var(--sn-chat-accent); }
  .dsh-skillnet-tool-raw { margin-inline-start:auto; font-size:11.5px; color:var(--sn-chat-faint); width:100%; }
  .dsh-skillnet-tool-raw > summary { display:inline-flex; align-items:center; gap:4px; color:var(--sn-chat-faint); padding:2px 0; transition:color 140ms ease; }
  .dsh-skillnet-tool-raw > summary:hover { color:var(--sn-chat-muted); }
  .dsh-skillnet-tool-raw-chevron { transition:transform 150ms ease; flex:none; }
  .dsh-skillnet-tool-raw[open] > summary .dsh-skillnet-tool-raw-chevron { transform:rotate(90deg); }
  .dsh-skillnet-tool-raw pre { margin:6px 0 0; padding:8px 10px; border-radius:6px; background:var(--sn-chat-chip-bg); color:var(--sn-chat-muted); white-space:pre-wrap; overflow-wrap:anywhere; max-height:210px; overflow:auto; font-size:11.5px; line-height:1.5; }
  @media (prefers-reduced-motion: reduce) {
    .dsh-skillnet-tool-icon.is-spinning svg { animation:none; }
    .dsh-skillnet-tool-chevron, .dsh-skillnet-tool-raw-chevron { transition:none; }
  }
`

export function registerChatToolViews(context: any, css: string) {
  context.effect(() => {
    const style = document.createElement('style')
    style.textContent = chatStyle
    document.head.append(style)
    return () => style.remove()
  })
  const tools: ToolName[] = ['skillnet_route', 'skillnet_route_continue', 'skillnet_search']
  context.slots.inject('tool.call.toolview', function* () {
    for (const tool of tools) yield context.slots.register({ name: 'tool.call.toolview', key: tool,
      inject: (sessionId?: string) => ({ sessionId }) }, (props: ToolProps) =>
      <ChatBoundary fallback={<span>SkillNet 无法读取结果</span>}><ChatToolView {...props} tool={tool} context={context} css={css} /></ChatBoundary>)
  })
}

type QuickSkill = { id: string, name: string, description: string, libraryId: string, libraryName: string, reason?: string }
export function filterQuickSkills(skills: QuickSkill[], query: string) {
  const q = query.trim().toLocaleLowerCase()
  return skills.filter(skill => !q || `${skill.name} ${skill.description}`.toLocaleLowerCase().includes(q))
}

function QuickSkills({ context, sessionId }: { context: any, sessionId?: string }) {
  useHostLocale()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedLibrary, setSelectedLibrary] = useState<string>('')
  const [skills, setSkills] = useState<QuickSkill[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const request = useRef<AbortController | null>(null)
  function close(restoreFocus = false) {
    request.current?.abort()
    request.current = null
    setOpen(false); setBusy(false); setError('')
    if (restoreFocus) button.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    const outside = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) close()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault(); event.stopPropagation(); close(true)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
      request.current?.abort()
    }
  }, [open])
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (request.current || !sessionId) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true); setError('')
    try { await work(controller.signal) }
    catch (cause: any) { if (!controller.signal.aborted) setError(cause.message) }
    finally { if (request.current === controller) { request.current = null; setBusy(false) } }
  }
  function show() {
    if (!sessionId) return
    setOpen(true); setQuery('')
    void run(async signal => {
      const loaded: QuickSkill[] = await api('quick-skills', { sessionId }, signal)
      setSkills(loaded)
      setSelectedLibrary(loaded[0]?.libraryId || '')
    })
  }
  async function pickOne(item: QuickSkill) {
    await run(async signal => {
      const result = await api('skill-draft', { libraryId: item.libraryId, skillId: item.id, sessionId, preview: false }, signal)
      if (!result?.ready) throw new Error(result?.message || '此技能暂时不能添加到当前对话。')
      signal.throwIfAborted()
      const ref = result.crossLibrary ? result.reference : result.reference.trim() + ' '
      openSkillDraft(context, { ...result, reference: ref, usage: result.usage || [] })
      close()
    })
  }
  if (!sessionId) return null
  const libraries: { id: string, name: string, count: number }[] = []
  const libraryMap = new Map<string, { id: string, name: string, count: number }>()
  for (const item of skills) {
    const existing = libraryMap.get(item.libraryId)
    if (existing) existing.count++
    else {
      const entry = { id: item.libraryId, name: item.libraryName, count: 1 }
      libraryMap.set(item.libraryId, entry)
      libraries.push(entry)
    }
  }
  const activeLibrary = selectedLibrary && libraryMap.has(selectedLibrary) ? selectedLibrary : ''
  const searching = query.trim().length > 0
  const pool = searching || !activeLibrary ? skills : skills.filter(item => item.libraryId === activeLibrary)
  const visible = filterQuickSkills(pool, query)
  return <div className="dsh-skillnet-quick" ref={root}>
    <button type="button" ref={button} title="选择 SkillNet 技能" aria-label="选择 SkillNet 技能" aria-expanded={open}
      onClick={() => open ? close() : show()}><SkillNetIcon size={16} /></button>
    {open && <section className="dsh-skillnet-popover" aria-label="选择 SkillNet 技能">
      <input autoFocus aria-label="筛选本地技能" placeholder="搜索全部技能库中的名称或描述" value={query} onChange={event => setQuery(event.target.value)} />
      {libraries.length > 1 && !searching && <div className="dsh-skillnet-quick-libs" role="group" aria-label="切换技能库">
        {libraries.map(lib => <button type="button" key={lib.id} aria-pressed={activeLibrary === lib.id}
          onClick={() => setSelectedLibrary(lib.id)}>{lib.name}<span>{lib.count}</span></button>)}
        <button type="button" aria-pressed={!activeLibrary} onClick={() => setSelectedLibrary('')}>全部<span>{skills.length}</span></button>
      </div>}
      <div className="dsh-skillnet-quick-items">{visible.map(skill => <button type="button" className="dsh-skillnet-quick-row" disabled={busy}
        key={skill.libraryId + '/' + skill.id} onClick={() => void pickOne(skill)}>
        <span className="dsh-skillnet-quick-main"><strong>{skill.name}</strong><small>{searching || !activeLibrary ? skill.libraryName : skill.description || skill.libraryName}</small></span>
      </button>)}</div>
      {!busy && !error && !visible.length && <p className="dsh-skillnet-quick-empty">没有匹配的本地技能。</p>}
      {busy && <small className="dsh-skillnet-quick-status" role="status">正在读取…</small>}
      {error && <p className="dsh-skillnet-quick-error" role="alert">{error}</p>}
    </section>}
  </div>
}

export function registerChatQuickEntries(context: any, _css?: string) {
  context.effect(() => {
    const style = document.createElement('style')
    style.textContent = `
      .dsh-skillnet-quick { position:relative; z-index:2; margin-inline-start:-6px; display:inline-flex; align-items:center; }
      .dsh-skillnet-quick>button { width:28px; height:28px; display:grid; place-items:center; border:0; border-radius:7px;
        color:var(--dsw-alias-label-secondary,#526773); background:transparent; cursor:pointer; transition:background-color 120ms, color 120ms; }
      .dsh-skillnet-quick>button svg { transition:transform 260ms cubic-bezier(0.22, 1, 0.36, 1); transform-origin:center; }
      .dsh-skillnet-quick>button:hover svg { transform:rotate(45deg); }
      .dsh-skillnet-quick>button:hover,.dsh-skillnet-quick>button[aria-expanded="true"] {
        background:var(--dsw-alias-interactive-bg-hover,#edf3f5); color:var(--dsw-alias-label-primary,#223744); }
      .dsh-skillnet-popover { position:absolute; inset:auto auto calc(100% + 8px) 0; width:min(360px,82vw); padding:12px;
        box-sizing:border-box; border:1px solid var(--dsw-alias-border-l2,#dce6e9); border-radius:12px; display:grid; gap:10px;
        background:var(--dsw-alias-bg-layer-1,#fff); color:var(--dsw-alias-label-primary,#223744);
        box-shadow:0 10px 30px rgba(15,38,48,.14); font-size:13px; line-height:1.45;
        animation:dsh-sn-popover-in 180ms cubic-bezier(0.22, 1, 0.36, 1) both; }
      @keyframes dsh-sn-popover-in { from { opacity:0; transform:translateY(6px) scale(.988); } to { opacity:1; transform:none; } }
      @media (prefers-reduced-motion: reduce) {
        .dsh-skillnet-quick>button svg { transition:none; }
        .dsh-skillnet-quick>button:hover svg { transform:none; }
        .dsh-skillnet-popover { animation:none; }
      }
      .dsh-skillnet-quick-tabs { display:grid; grid-template-columns:1fr 1fr; gap:4px; padding:3px; border-radius:8px;
        background:var(--dsw-alias-bg-module-platform,#f3f7f8); }
      .dsh-skillnet-quick-tabs button { border:0; border-radius:6px; padding:5px 8px; background:transparent;
        color:var(--dsw-alias-label-secondary,#526a78); font:inherit; font-weight:500; cursor:pointer; transition:background-color 120ms, color 120ms; }
      .dsh-skillnet-quick-tabs button[aria-pressed="true"] { background:var(--dsw-alias-bg-layer-1,#fff);
        color:var(--dsw-alias-label-primary,#223744); box-shadow:0 1px 3px rgba(15,38,48,.08); }
      .dsh-skillnet-popover input { width:100%; box-sizing:border-box; font:inherit; color:inherit; padding:7px 10px;
        border:1px solid var(--dsw-alias-border-l2,#dce6e9); border-radius:8px; background:var(--dsw-alias-bg-base,#fbfdfd); outline:none; }
      .dsh-skillnet-popover input:focus { border-color:#078b6b; box-shadow:0 0 0 2px rgba(7,139,107,.16); }
      body[data-ds-dark-theme] .dsh-skillnet-popover input:focus { border-color:#5cc4a5; box-shadow:0 0 0 2px rgba(92,196,165,.2); }
      .dsh-skillnet-quick-libs { display:flex; align-items:center; gap:6px; overflow-x:auto; padding-bottom:2px; scrollbar-width:thin; }
      .dsh-skillnet-quick-libs button { flex:none; display:inline-flex; align-items:center; gap:5px; padding:4px 9px;
        border:1px solid var(--dsw-alias-border-l2,#dce6e9); border-radius:99px; background:transparent;
        color:var(--dsw-alias-label-secondary,#526a78); font:inherit; font-size:12px; font-weight:500; cursor:pointer; white-space:nowrap; }
      .dsh-skillnet-quick-libs button span { opacity:.7; font-size:11px; font-variant-numeric:tabular-nums; }
      .dsh-skillnet-quick-libs button:hover { background:var(--dsw-alias-interactive-bg-hover,#f0f7f5); color:var(--dsw-alias-label-primary,#223744); }
      .dsh-skillnet-quick-libs button[aria-pressed="true"] { border-color:#078b6b; background:rgba(7,139,107,.1); color:#078b6b; }
      body[data-ds-dark-theme] .dsh-skillnet-quick-libs button[aria-pressed="true"] { border-color:rgba(92,196,165,.34); background:rgba(74,186,154,.14); color:#5cc4a5; }
      .dsh-skillnet-quick-match { display:grid; gap:10px; }
      .dsh-skillnet-quick-match-bar { display:flex; align-items:center; justify-content:space-between; gap:8px; }
      .dsh-skillnet-quick-match-bar small { color:var(--dsw-alias-label-tertiary,#6b808c); font-size:12px; }
      .dsh-skillnet-quick-primary { border:1px solid #078b6b; border-radius:7px; padding:6px 12px; background:#078b6b; color:#fff;
        font:inherit; font-weight:500; cursor:pointer; }
      .dsh-skillnet-quick-primary:hover:not(:disabled) { background:#067a5f; border-color:#067a5f; }
      body[data-ds-dark-theme] .dsh-skillnet-quick-primary { border-color:#1d7660; background:#1d7660; color:#e9f5f1; }
      body[data-ds-dark-theme] .dsh-skillnet-quick-primary:hover:not(:disabled) { border-color:#238a71; background:#238a71; }
      .dsh-skillnet-quick-primary:disabled { opacity:.5; cursor:default; }
      .dsh-skillnet-quick-items { display:grid; max-height:280px; gap:2px; overflow:auto; margin-inline:-4px; padding-inline:4px; }
      .dsh-skillnet-quick-row { display:flex; align-items:center; gap:8px; width:100%; border:0; border-radius:8px; padding:7px 8px;
        background:transparent; color:inherit; text-align:start; font:inherit; cursor:pointer; transition:background-color 100ms; }
      .dsh-skillnet-quick-row:hover:not(:disabled),.dsh-skillnet-quick-row[data-selected="true"] {
        background:var(--dsw-alias-interactive-bg-hover,#f0f7f5); }
      .dsh-skillnet-quick-row:disabled { opacity:.55; cursor:default; }
      .dsh-skillnet-quick-main { flex:1; min-width:0; display:grid; gap:2px; }
      .dsh-skillnet-quick-main strong { font-weight:550; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .dsh-skillnet-quick-main small { color:var(--dsw-alias-label-secondary,#5d7380); font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .dsh-skillnet-quick-check { flex:none; width:16px; height:16px; border-radius:4px; border:1px solid var(--dsw-alias-border-l2,#c4d4d9);
        display:grid; place-items:center; font-size:11px; color:#fff; }
      .dsh-skillnet-quick-row[data-selected="true"] .dsh-skillnet-quick-check { background:#078b6b; border-color:#078b6b; }
      body[data-ds-dark-theme] .dsh-skillnet-quick-row[data-selected="true"] .dsh-skillnet-quick-check { background:#1d7660; border-color:#1d7660; }
      .dsh-skillnet-quick-empty,.dsh-skillnet-quick-status,.dsh-skillnet-quick-error { margin:0; font-size:12px; }
      .dsh-skillnet-quick-empty,.dsh-skillnet-quick-status { color:var(--dsw-alias-label-secondary,#5d7380); padding:4px 2px; }
      .dsh-skillnet-quick-error { color:var(--dsw-alias-state-error-primary,#a7503c); padding:4px 2px; }
    `
    document.head.append(style)
    return () => style.remove()
  })
  context.slots.inject('conversation.input.left', () => context.slots.register({
    name: 'conversation.input.left', id: 'skillnet-quick', order: 800,
    inject: (sessionId?: string) => ({ sessionId }),
  }, ({ sessionId }: { sessionId?: string }) => <ChatBoundary><QuickSkills context={context} sessionId={sessionId} /></ChatBoundary>))
}
