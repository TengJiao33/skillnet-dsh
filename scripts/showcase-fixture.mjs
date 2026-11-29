import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

export const inject = ['llm', 'agents', 'connection', 'workspaceRegistry', 'sessionController'];
const provider = 'skillnet-review';
const selection = '示例模型';
const fixtureTools = ['skillnet_route', 'skillnet_route_continue', 'skillnet_search'];
const routeSkills = [
  { skill_id: 'report-check', name: 'report-check', reason: '检查报表字段与范围。', libraryId: '00000000-0000-4000-8000-000000000001' },
  { skill_id: 'monthly-notes', name: 'monthly-notes', reason: '按主题汇总月报。', libraryId: '00000000-0000-4000-8000-000000000002' },
];
const library = { id: '00000000-0000-4000-8000-000000000001', name: '报表分析' };
const catalog = { skills: [{ skill_name: 'weekly-notes', repo_name: 'example/reports', stars: 1200,
  skill_url: 'https://github.com/example/reports/tree/main/weekly-notes', skill_description: '整理每周记录。' }] };

function result(status) {
  const loaded = status === 'loaded' ? routeSkills.map(skill => ({ skillId: skill.skill_id, name: skill.name })) : [];
  const blocked = status === 'blocked' ? [{ skillId: 'monthly-notes', name: 'monthly-notes', code: 'native_missing',
    library: { id: '00000000-0000-4000-8000-000000000002', name: '工作流示例' }, canInstallToPersonal: true, message: '需安装到个人库。' }] : [];
  return { status, library: status === 'needs_library' ? null : library, retrievalMode: 'model',
    skills: status === 'needs_library' ? [] : routeSkills, loaded, blocked,
    libraries: status === 'needs_library' ? [library, { name: '工作流示例' }] : [],
    resumeId: ['recommended', 'blocked'].includes(status) ? 'review-resume-id' : null };
}
function* streamBlock(block) {
  yield { type: 'block-start', index: 0, blockType: block.type };
  if (block.type === 'tool-call') yield { type: 'tool-call-delta', index: 0, id: block.id, name: block.name, argumentsDelta: block.arguments };
  else yield { type: 'text-delta', index: 0, text: block.text };
  yield { type: 'block-end', index: 0, block };
  yield { type: 'finish', reason: { kind: block.type === 'tool-call' ? 'tool-calls' : 'stop' } };
}
const cases = ['recommended', 'loaded', 'blocked', 'needs_library', 'search', 'invalid'];
export function apply(ctx) {
  const sessions = new Map();
  let seeded, seedError;
  ctx.llm.registerAdapter([provider], {
    providerInfo: id => ({ id, name: 'SkillNet review fixture' }),
    providerRetryPolicy: () => undefined,
    imageRequestPricing: () => undefined,
    imageRequestTarget: (_provider, _model, data) => data,
    listModels: async () => [{ provider, id: selection, name: selection }],
    resolveModel: async (_provider, id) => ({ provider, id, name: selection, contextWindow: 128000 }),
    async prepareCall(_provider, id) {
      return { model: await this.resolveModel(provider, id), stream: async function* ({ messages }) {
        const index = messages.findLastIndex(message => message.role === 'user' && /review:[a-z_]+/.test(JSON.stringify(message.content)));
        const status = index === -1 ? '' : JSON.stringify(messages[index].content).match(/review:([a-z_]+)/)?.[1];
        if (!cases.includes(status) || messages.slice(index + 1).some(message => message.role === 'tool')) {
          yield* streamBlock({ type: 'text', text: '已整理示例结果。' });
          return;
        }
        const name = status === 'search' ? 'skillnet_search' : status === 'loaded' ? 'skillnet_route_continue' : 'skillnet_route';
        yield* streamBlock({ type: 'tool-call', id: randomUUID(), name, arguments: JSON.stringify({}) });
      } };
    },
  });
  ctx.effect(() => {
    const work = (async () => {
      const workspace = await ctx.workspaceRegistry.create(join(process.env.DSH_HOME, 'example-project'));
      for (const status of cases) {
        const created = await ctx.sessionController.create({ workspaceId: workspace.id, sessionId: randomUUID() });
        await ctx.sessionController.rename({ sessionId: created.sessionId, title: '示例 / ' + status });
        sessions.set(status, created.sessionId);
      }
      seeded = true;
    })().catch(error => { seeded = false; seedError = error.name; });
    return () => work;
  });
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/skillnet-review/sessions', methods: ['POST'], requestBody: 'buffered', fetch: async () =>
      Response.json({ seeded, seedError, cases: [...sessions.keys()] }),
  }));
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/skillnet-review/run', methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      const { status } = await request.json();
      const id = sessions.get(status);
      const agent = id && ctx.agents.get(id);
      if (!seeded || !agent) return Response.json({ ready: false });
      const disposers = [];
      try {
        for (const name of fixtureTools) {
          disposers.push(agent.ctx.tools.register({
            name, description: 'Local scripted review response', parameters: { type: 'object' },
            output: { schema: { type: 'object' }, render: (_args, value) =>
              [{ type: 'text', text: status === 'invalid' ? '示例工具数据不可读取。' : JSON.stringify(value) }] },
            execute: () => name === 'skillnet_search' ? catalog : result(status),
          }));
        }
        await agent.followup({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: `review:${status}` }], source: { kind: 'user' } });
        await agent.whenIdle();
        return Response.json({ ready: true });
      } catch {
        return Response.json({ ready: false, fixtureError: true });
      } finally {
        for (const dispose of disposers) if (typeof dispose === 'function') dispose();
      }
    },
  }));
}
