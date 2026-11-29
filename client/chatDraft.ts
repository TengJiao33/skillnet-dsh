import { api } from './api'
import { FEATURES } from './features'

export type DraftUsage = { libraryId: string, skillId: string, skillName: string }

export interface SkillDraft {
  sessionId: string
  reference: string
  skill: { name: string; path: string }
  usage?: DraftUsage[]
}

export interface SkillDraftTarget {
  sourcePath: string
  skillId: string
  libraryName: string
  sessionId: string
  sessionTitle: string
}

function appendDraft(ctx: any, sessionId: string, prompt: string, source: string, blocked: string) {
  const retained = ctx.sessions.retain(sessionId, { source })
  try {
    const result = ctx.conversation.input.requestDraftInitialization(retained.binding, {
      prompt,
      whenDraftExists: 'append',
    })
    if (result !== 'applied') throw new Error(blocked)
    ctx.uiWorkspace.openSession(sessionId)
  } finally {
    retained.release()
  }
}

export function openSkillDraft(ctx: any, selection: SkillDraft) {
  appendDraft(ctx, selection.sessionId, selection.reference, 'skillnet-draft', '目标对话正在提交消息，请稍后再添加技能。')
  recordDraft(selection.usage)
}

export interface RouteDraft { sessionId: string, prompt: string, usage?: DraftUsage[] }

export function openRouteDraft(ctx: any, selection: RouteDraft) {
  appendDraft(ctx, selection.sessionId, selection.prompt, 'skillnet-route-draft', '目标对话正在提交消息，请稍后再添加任务。')
  recordDraft(selection.usage)
}

function recordDraft(usage?: DraftUsage[]) {
  if (!FEATURES.libraryUsageSummary || !usage?.length) return
  void api('usage-draft', { skills: usage.map(({ libraryId, skillId }) => ({ libraryId, skillId })) }).catch(() => {})
}

export interface AnalysisDraft { sessionId: string, prompt: string }

export function openAnalysisDraft(ctx: any, selection: AnalysisDraft) {
  appendDraft(ctx, selection.sessionId, selection.prompt, 'skillnet-analysis-draft', '建图对话正在提交消息，请稍后重试。')
}
