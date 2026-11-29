import React, { Component, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from './api'
import { openRouteDraft, openSkillDraft } from './chatDraft'
import { SkillNetIcon } from './SkillNetIcon'
import { Catalog } from './pages'
import { starLabel } from './catalogPresentation'
import { translateUI, useHostLocale } from './i18n'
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
    if (block?.isError || !text || text.length > 250_000) throw new Error()
    const parsed = record(JSON.parse(text))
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
  const summary = state.loading ? search ? 'SkillNet 正在搜索技能…' : 'SkillNet 正在匹配技能…'
    : !state.result ? 'SkillNet · 无法读取结果'
      : ['SkillNet', !search && library, search ? `找到 ${skills.length} 项技能` : routeLabel(status, skills.length, loaded.length, blocked.length)].filter(Boolean).join(' · ')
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
  if (state.loading) return <div className="dsh-skillnet-tool" data-skillnet-tool={tool}><span>{icon}{summary}</span></div>
  return <div className="dsh-skillnet-tool" data-skillnet-tool={tool}>
    <details>
      <summary>{icon}{summary}</summary>
      {state.result && <div className="dsh-skillnet-tool-body">
        {skills.length > 0 && <ul>{skills.map((item, index) => {
          const id = string(item.skill_id)
          const issue = blocked.find(row => row.skillId === id)
          const libraryId = string(item.libraryId || record(item.library)?.id || record(issue?.library)?.id || record(state.result?.library)?.id)
          const name = string(search ? item.skill_name : item.name)
          return <li key={id || name || index}>
            <div><strong>{name}</strong>
              {search && <small>{string(item.repo_name)} {typeof item.stars === 'number' ? starLabel(item.stars) + ' ★' : ''}</small>}
              {!search && <small>{[string(item.reason), installed.includes(id) ? '已安装' : string(issue?.message) ||
                (loaded.some(row => row.skillId === id) ? '已加载' : '')].filter(Boolean).join(' · ')}</small>}
            </div>
            {search && string(item.skill_url) && <button type="button" disabled={pending} onClick={() =>
              void openPreview('inspect', { url: item.skill_url, catalog: item })}>查看</button>}
            {!search && issue?.canInstallToPersonal === true && libraryId && id && !installed.includes(id) &&
              <button type="button" disabled={pending} onClick={() => void openPreview('preview-local', { libraryId, skillId: id }, id)}>安装到个人库</button>}
          </li>
        })}</ul>}
        {ready && resume && props.sessionId && <button type="button" onClick={continueRoute}>继续执行</button>}
      </div>}
      {error && <p role="alert">{error}</p>}
      {state.text && <details className="dsh-skillnet-tool-raw"><summary>查看原始数据</summary><pre>{state.text}</pre></details>}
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
  .dsh-skillnet-tool { color:var(--dsw-alias-label-secondary, #50616b); font:inherit; font-size:13px; min-width:0; }
  .dsh-skillnet-tool > details > summary,.dsh-skillnet-tool > span { display:flex; gap:7px; align-items:center; padding:4px 0; }
  .dsh-skillnet-tool summary { cursor:pointer; overflow-wrap:anywhere; }
  .dsh-skillnet-tool > details > summary::after { content:'›'; margin-inline-start:3px; }
  .dsh-skillnet-tool > details[open] > summary::after { transform:rotate(90deg); }
  .dsh-skillnet-tool-body { margin:2px 0 5px 10px; padding-inline-start:11px; border-inline-start:1px solid var(--dsw-alias-border-l2,#dde5e8); }
  .dsh-skillnet-tool-body ul { list-style:none; margin:0; padding:0; }
  .dsh-skillnet-tool-body li { display:flex; justify-content:space-between; gap:10px; align-items:start; padding:5px 0; }
  .dsh-skillnet-tool-body small { display:block; overflow-wrap:anywhere; }
  .dsh-skillnet-tool-body button { flex:none; color:inherit; background:transparent; border:1px solid var(--dsw-alias-border-l2,#dde5e8); border-radius:5px; padding:3px 6px; cursor:pointer; font:inherit; }
  .dsh-skillnet-tool-raw { margin-inline-start:21px; font-size:12px; }
  .dsh-skillnet-tool-raw pre { white-space:pre-wrap; overflow-wrap:anywhere; max-height:210px; overflow:auto; }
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
      <ChatBoundary fallback={<span>SkillNet · 无法读取结果</span>}><ChatToolView {...props} tool={tool} context={context} css={css} /></ChatBoundary>)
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
      const result = await api('skill-draft', { libraryId: item.libraryId, skillId: item.id, sessionId, preview: false, allowCrossLibrary: true }, signal)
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
