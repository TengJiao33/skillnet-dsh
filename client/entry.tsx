import React, { useEffect, useState } from 'react'
import { SkillNetIcon } from './SkillNetIcon'
import { LibraryWorkbench } from './workbench'
import type { ModelTarget } from './operations'
import { CreatePage } from './CreatePage'
import type { CreateRequest } from './CreatePage'
import { preloadWorkspace } from './upstream/src/useWorkspace'
import { api } from './api'
import { openRouteDraft, openSkillDraft } from './chatDraft'
import type { SkillDraft, RouteDraft } from './chatDraft'
import { Catalog } from './pages'
import { Settings } from './Settings'
import { PluginUpdateNavPill } from './PluginUpdate'
import { loadFeatures, useFeatures } from './features'
import { registerChatQuickEntries, registerChatToolViews } from './chatIntegration'
import { runtimeReport, RuntimeGate } from './SetupWizard'
import { followHostLocale, useHostLocale } from './i18n'
import css from 'skillnet:styles'
import logo from 'skillnet:logo'

declare const __SKILLNET_BUILD__: string

function Panel({ onUseSkill, onRouteDraft, takeCreate }: { onUseSkill: (selection: SkillDraft) => void,
  onRouteDraft: (selection: RouteDraft) => void, takeCreate: () => CreateRequest | undefined }) {
  useHostLocale()
  const { workbenchPolish } = useFeatures()
  const [target, setTarget] = useState<ModelTarget>({})
  const [tab, setTab] = useState<'workbench' | 'discover' | 'create' | 'settings'>('workbench')
  const [preview, setPreview] = useState<any>(null)
  const [visitedCreate, setVisitedCreate] = useState(false)
  const [visitedSettings, setVisitedSettings] = useState(false)
  const [createRequest, setCreateRequest] = useState<CreateRequest>()
  const openCreate = () => { setVisitedCreate(true); setTab('create') }
  useEffect(() => {
    const openPreview = (event: Event) => { setPreview((event as CustomEvent).detail) }
    const openLibrary = () => { setPreview(null); setTab('workbench') }
    const openRequestedCreate = () => {
      const request = takeCreate()
      if (request) { setPreview(null); setCreateRequest(request); openCreate() }
    }
    openRequestedCreate()
    window.addEventListener('skillnet-preview', openPreview)
    window.addEventListener('skillnet-open-library', openLibrary)
    window.addEventListener('skillnet-create-request', openRequestedCreate)
    return () => {
      window.removeEventListener('skillnet-preview', openPreview)
      window.removeEventListener('skillnet-open-library', openLibrary)
      window.removeEventListener('skillnet-create-request', openRequestedCreate)
    }
  }, [])
  const navigation = <div className="dsh-nav-wrap"><PluginUpdateNavPill /><nav className="dsh-nav" aria-label="SkillNet"><button aria-current={tab === 'workbench' ? 'page' : undefined} onClick={() => setTab('workbench')}>我的技能库</button><button aria-current={tab === 'discover' ? 'page' : undefined} onClick={() => setTab('discover')}>发现</button><button aria-current={tab === 'create' ? 'page' : undefined} onClick={openCreate}>创建</button><button aria-current={tab === 'settings' ? 'page' : undefined} onClick={() => { setVisitedSettings(true); setTab('settings') }}>设置</button></nav></div>
  return <div data-skillnet-build={__SKILLNET_BUILD__} data-workbench-polish={workbenchPolish || undefined} className={`skillnet-shell ${tab !== 'workbench' ? 'dsh-other-page' : ''}`}><style>{css}</style>
    <RuntimeGate>
    <LibraryWorkbench logo={logo} headerActions={navigation} active={tab === 'workbench'} target={target} onTarget={setTarget} onUseSkill={onUseSkill} onRouteDraft={onRouteDraft}
      onDiscover={() => setTab('discover')} onCreate={openCreate}
      onDerive={source => {
        setCreateRequest({ kind: 'prompt', content: '请基于以下技能创建一个新版本，保留核心步骤，并按下列要求调整。\n\n我的要求：\n\n原技能：\n' + source.slice(0, 45_000) })
        openCreate()
      }} />
    {(tab === 'discover' || preview) && <Catalog previewOnly={tab !== 'discover'} preview={preview} target={target} clearPreview={() => setPreview(null)} onUseSkill={onUseSkill}
      personalOnly={preview?.personalOnly === true} onInstalled={() => { if (preview?.afterInstall) { setPreview(null); preview.afterInstall() } }} />}
    {visitedCreate && <CreatePage key="create" active={tab === 'create'} target={target} onTarget={setTarget} request={createRequest} />}
    {visitedSettings && <Settings key="settings" active={tab === 'settings'} />}
    </RuntimeGate>
  </div>
}
export const inject = ['slots', 'connection', 'sessions', 'conversation', 'uiWorkspace', 'layout', 'locale']
export const isPlugin = true
export function apply(ctx: any) {
  let pendingCreate: CreateRequest | undefined
  const openConversationCreate = (sessionId: string) => {
    pendingCreate = { kind: 'conversation', sessionId }
    ctx.layout.selectPanel('skillnet')
    window.dispatchEvent(new Event('skillnet-create-request'))
  }
  ctx.effect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const report = async () => {
      try { await api('client-ready', { revision: __SKILLNET_BUILD__ }, AbortSignal.timeout(5000)) }
      catch { if (!stopped) timer = setTimeout(report, 1500) }
    }
    void report()
    return () => { stopped = true; clearTimeout(timer) }
  })
  ctx.effect(() => {
    const style = document.createElement('style')
    // Keep native diagnostics in the trace for dedicated graph conversations.
    style.textContent = '[data-conversation-session^="skillnet-analysis-"] [data-chat-flow-kind="turn-error"] { display: none; }'
    document.head.append(style)
    return () => style.remove()
  })
  void runtimeReport().then(value => { if (value?.ready !== false) return preloadWorkspace() }).catch(() => {})
  ctx.effect(() => {
    let active = true
    let unfollow: (() => void) | undefined
    void loadFeatures().then(FEATURES => {
      if (active && FEATURES.i18nFollowHost) unfollow = followHostLocale(ctx.locale)
      if (active && FEATURES.chatToolViews) registerChatToolViews(ctx, css)
      if (active && FEATURES.chatQuickEntries) registerChatQuickEntries(ctx, css)
    }).catch(() => {})
    return () => { active = false; unfollow?.() }
  })
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'skillnet', order: 10, label: 'SkillNet' }, ({ size }: { size?: number }) => <SkillNetIcon size={size} />))
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'skillnet' }, () => <Panel onUseSkill={selection => openSkillDraft(ctx, selection)}
    onRouteDraft={selection => openRouteDraft(ctx, selection)} takeCreate={() => { const request = pendingCreate; pendingCreate = undefined; return request }} />))
}
