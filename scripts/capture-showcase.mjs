import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { access, copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createTaskStore } from '../src/task-store.js';

const script = fileURLToPath(import.meta.url);
const root = resolve(dirname(script), '..');
const review = join(root, '.dev/v07-review');
if (process.argv.includes('--showcase')) {
  const archive = join(review, 'showcase');
  for (const args of [['--wave=1'], ['--wave=2'], ['--wave=3'], ['--wave=4', '--runtime-missing']]) {
    await new Promise((done, reject) => {
      const child = spawn(process.execPath, [script, '--archive', ...args], { cwd: root, stdio: 'inherit', windowsHide: true });
      child.once('error', reject);
      child.once('exit', code => code === 0 ? done() : reject(new Error(`Showcase run (${args.join(' ')}) failed (${code}).`)));
    });
  }
  const publicFiles = join(root, 'docs/screenshots/v07');
  await rm(publicFiles, { recursive: true, force: true });
  await mkdir(publicFiles, { recursive: true });
  const views = [
    [2, 'm5-graph', 'library', ['light', 'dark']],
    [2, 'm5-relation', 'relation', ['light', 'dark']],
    [2, 'v07-build-monitor', 'build-monitor', ['light', 'dark']],
    [2, 'v07-build-history', 'build-history', ['light', 'dark']],
    [2, 'm7-discover', 'discover', ['light', 'dark']],
    [2, 'm7-markdown', 'package', ['light', 'dark']],
    [2, 'm7-diff', 'diff', ['light', 'dark']],
    [3, 'm8-loaded', 'route', ['light', 'dark']],
    [3, 'm10-local', 'quick-picker', ['light', 'dark']],
    [3, 'm11-usage', 'usage', ['light', 'dark']],
    [1, 'm3-create', 'create', ['light', 'dark']],
    [1, 'm3-evaluation', 'evaluation', ['light', 'dark']],
    [1, 'm4-settings', 'settings', ['light', 'dark']],
    [4, 'm13-setup', 'setup', ['light', 'dark']],
  ];
  let saved = 0;
  for (const [wave, view, name, selectedVariants] of views) {
    for (const variant of selectedVariants) {
      await copyFile(join(archive, `wave-${wave}`, `${view}-${variant}.png`), join(publicFiles, `${name}-${variant}.png`));
      saved++;
    }
  }
  console.log(`Saved ${saved} high-DPI showcase screenshots.`);
  process.exit(0);
}
const wave = Number(process.argv.find(arg => arg.startsWith('--wave='))?.split('=')[1] || 1);
assert.ok([1, 2, 3, 4].includes(wave));
const runtimeMissing = wave === 4 && process.argv.includes('--runtime-missing');
const embeddingReview = process.argv.includes('--embedding-setup');
const legacyGraph = embeddingReview && process.argv.includes('--legacy-graph');
const output = embeddingReview ? join(root, '.dev/embedding-review', legacyGraph ? 'legacy' : 'fresh')
  : join(review, ...(process.argv.includes('--archive') ? ['showcase'] : []), `wave-${wave}`);
const profileRoot = join(review, 'profiles');
await mkdir(profileRoot, { recursive: true });
const home = await mkdtemp(join(profileRoot, `skillnet-v07-wave${wave}-`));
const profile = join(home, 'profiles/desktop');
const plugin = runtimeMissing ? join(home, 'plugin') : root;
const installation = process.env.SKILLNET_DSH_INSTALLATION || join(homedir(), 'AppData/Local/Programs/DeepSeek Harness');
const runtime = join(installation, 'resources/app.asar/dsh');
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/API[_-]?KEY|TOKEN|PROXY|SECRET|PASSWORD|CREDENTIAL|^DSH_|^SKILLNET_/i.test(key)));
const pkg = { name: 'skillnet-dsh-review', private: true,
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'skillnet-dsh'] } },
  dependencies: { 'skillnet-dsh': 'link:' + plugin.replaceAll('\\', '/') } };
const workbenchOnly = process.argv.includes('--workbench-only');
const moduleFlags = wave === 1 ? ['m1', 'm2', 'm3', 'm4'] : wave === 2 ? ['m5', 'm6', 'm7'] :
  wave === 3 ? ['m8', 'm9', 'm10', 'm11', 'm12'] : ['m13', 'm14'];
const singleFlag = process.argv.find(arg => arg.startsWith('--disable='))?.split('=')[1];
assert.ok(!singleFlag || moduleFlags.includes(singleFlag), `Feature does not belong to Wave ${wave}`);
const disabledFlags = singleFlag ? [singleFlag] : process.argv.includes('--disabled') ? moduleFlags : [];
const off = flag => disabledFlags.includes(flag);
const reportName = singleFlag ? `${singleFlag}-off` : disabledFlags.length ? 'disabled' : 'enabled';
const captures = [];
const failures = [];
const failedResponses = [];
let child, browser, page, exposedPlugin, exited = false, stage = 'profile';
const hostNotes = [];
const originURL = 'https://github.com/example/reports/tree/main/weekly-notes';
const installed = { id: 'fixture-installed', name: 'weekly-notes', scope: 'user', state: 'installed', exists: true, url: originURL,
  path: 'D:/example/skills/weekly-notes', installedAt: '2026-11-15T00:00:00Z' };
const oldSource = '---\nname: weekly-notes\ndescription: 整理每周记录。\n---\n# 周报汇总\n\n1. 核对输入和日期。\n2. 将日报逐条合并。\n3. 输出周报初稿。';
const newSource = oldSource.replace('将日报逐条合并。', '按主题整理日报。\n3. 标记待确认事项。').replace('3. 输出', '4. 输出');
const draftSkillName = wave >= 3 ? 'weekly-draft' : 'weekly-notes';
const routeFixture = { id: 'fixture-matching', status: 'completed', action: 'route', query: '检查并整理周报。', result: {
  skills: [{ skill_id: 'report-check', name: 'report-check', reason: '检查报表字段。' }, { skill_id: 'weekly-notes', name: 'weekly-notes', reason: '整理周报。' }],
} };
let definedRoute = false;
let showcaseBuildMode = null;
let embeddingServer, embeddingUrl, embeddingVerified = false, savedEmbedding, graphStarts = 0, configuredReads = 0;
let staleEmbedding = false, recoveredStaleEmbedding = false;
const embeddingKey = embeddingReview ? randomUUID() : undefined;
let setupStatus;
let setupPolls = 0;
let setupAttempts = 0;
const discovered = Array.from({ length: 7 }, (_, index) => {
  const repos = ['reports', 'reports', 'reports', 'reports', 'figures', 'analysis', 'documents'];
  const names = ['weekly-notes', 'monthly-notes', 'quarterly-notes', 'report-index', 'vector-figures', 'csv-review', 'paper-outline'];
  const url = `https://github.com/example/${repos[index]}/tree/main/${names[index]}`;
  return { skill_url: url, skill_name: names[index], repo_name: `example/${repos[index]}`, category: index > 3 ? 'Research' : 'Productivity',
    stars: index > 3 ? 1200 : 372974, skill_description: ['整理周报与待复核记录。', '汇总月度数据。', '检查季度报表。'][index % 3],
    evaluation: { safety: { level: 'Good', reason: '步骤和输入清晰。' }, completeness: { level: 'Average', reason: '缺少示例。' }, maintainability: { level: 'Poor', reason: '依赖约束未记录。' } } };
});

async function save(file, value) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, value);
}
async function browserDriver() {
  const binary = process.env.SKILLNET_CHROMIUM;
  const available = path => access(path).then(() => true, () => false);
  const load = async entry => {
    const driver = await import(entry).catch(() => null);
    if (!driver) return null;
    if (binary) return { ...driver, executablePath: binary };
    const chromium = driver.chromium.executablePath();
    const registry = dirname(dirname(chromium));
    const revision = basename(registry).match(/^chromium-(\d+)$/)?.[1];
    const shell = revision && join(dirname(registry), 'chromium_headless_shell-' + revision, 'chrome-headless-shell-win64/chrome-headless-shell.exe');
    if (shell && await available(shell)) return { ...driver, executablePath: shell };
    if (await available(chromium)) return { ...driver, executablePath: chromium };
    return null;
  };
  if (process.env.SKILLNET_PLAYWRIGHT) {
    const installed = await load(pathToFileURL(process.env.SKILLNET_PLAYWRIGHT));
    if (installed) return installed;
  }
  for (const name of ['playwright', 'playwright-core']) {
    const installed = await load(name);
    if (installed) return installed;
  }
  const cache = join(homedir(), 'AppData/Local/npm-cache/_npx');
  const installs = await readdir(cache).catch(() => []);
  for (const id of installs) {
    const entry = join(cache, id, 'node_modules/playwright-core/index.mjs');
    if (await available(entry)) {
      const installed = await load(pathToFileURL(entry));
      if (installed) return installed;
    }
  }
  throw new Error('Install Playwright and Chromium, or set SKILLNET_PLAYWRIGHT and SKILLNET_CHROMIUM.');
}
async function seed() {
  if (runtimeMissing) {
    await mkdir(plugin);
    for (const name of ['package.json', 'requirements.txt', 'cordis.patch.yml', 'src', 'python', 'locale']) {
      await cp(join(root, name), join(plugin, name), { recursive: true });
    }
  }
  await save(join(profile, 'package.json'), JSON.stringify(pkg));
  await save(join(profile, 'cordis.yml'), '[]\n');
  const example = join(home, 'example-project');
  await mkdir(example, { recursive: true });
  const seedPath = join(profile, 'review-model.mjs');
  await copyFile(join(root, 'scripts/showcase-fixture.mjs'), seedPath);
  await save(join(profile, 'cordis.patch.yml'), `- id: agent-default-model
  config:
    provider: skillnet-review
    model: 示例模型
- insert:
    - id: skillnet-review-model
      name: ${JSON.stringify(seedPath.replaceAll('\\', '/'))}
`);
  await symlink(plugin, join(await mkdir(join(profile, 'node_modules'), { recursive: true }), 'skillnet-dsh'), 'junction');
  if (disabledFlags.length) await save(join(home, 'skillnet/settings.json'), JSON.stringify({ features: Object.fromEntries(disabledFlags.map(flag => [flag, false])) }));
  const name = 'report-check';
  const description = wave === 1 ? '检查报表字段、行数和异常值。'.repeat(44)
    : '检查原始报表的字段、行数和日期范围，将异常记录保留在单独的复核清单中。适合在生成周报或汇总分部门数据前使用。';
  const source = `---\nname: ${name}\ndescription: ${description}\n---\n# 核对报表\n\n先准备原始报表。\n\n输出需要复核的记录。\n` + (wave === 1 ? '复核输入和产出。\n'.repeat(510) : '');
  const local = join(home, 'skills', name, 'SKILL.md');
  await save(local, source);
  const snapshot = join(home, 'skills/.skillnet/snapshot-demo');
  const field = (text, line) => ({ text, evidence: [{ line }] });
  const profileFields = { capability: field('核对报表字段和异常值。', 5), when_to_use: [], inputs: [], outputs: [], tools: [], constraints: [],
    scenarios: [{ name: '归档周报', before: [field('已准备原始报表', 7)], after: [field('待复核记录', 9)] }] };
  const skills = [
    { skill_id: name, name, source, path: local, content_hash: 'fixture', profile: profileFields },
  ];
  const relations = [];
  if (wave >= 2) {
    for (const [id, display, description] of [
      ['weekly-notes', 'weekly-notes', '按主题整理各部门周报并生成分析摘要。'],
      ['summary-tables', 'summary-tables', '汇总多表指标并输出结构化对比明细。'],
      ['source-review', 'source-review', '交叉核对原始数据与复核记录。'],
      ['chart-export', 'chart-export', '将核对后的报表数据绘制为矢量图表。'],
      ['csv-cleaner', 'csv-cleaner', '清洗缺失值、编码和日期格式，准备规范 CSV。'],
      ['anomaly-audit', 'anomaly-audit', '检查字段异常波动并输出审计条目。'],
      ['pdf-brief', 'pdf-brief', '将分析摘要与图表排版为 PDF 简报。'],
      ['slide-deck', 'slide-deck', '把阶段性汇总整理为汇报幻灯片。'],
      ['paper-outline', 'paper-outline', '准备文章纲要。'],
    ]) {
      const text = `---\nname: ${id}\ndescription: ${description}\n---\n# ${description}\n\n检查输入格式与必要字段。\n\n输出标准化的中间结果供下游复用。\n`;
      const file = join(home, 'skills', id, 'SKILL.md');
      await save(file, text);
      skills.push({ skill_id: id, name: display, source: text, path: file, content_hash: 'fixture',
        profile: { ...profileFields, scenarios: [], capability: field(description, 5) } });
    }
    const edge = (source, target, type, scenario, explanation = '按相同输入格式串联检查与整理。', conditions = []) => ({ source, target, type,
      contexts: [{ scenario, explanation, conditions, source_evidence: [{ line: 5 }, { line: 7 }], target_evidence: [{ line: 5 }, { line: 7 }] }] });
    relations.push(
      edge('report-check', 'weekly-notes', 'compose_with', '整理周报与复核摘要',
        '先由 report-check 校对原始报表字段与异常值，再交由 weekly-notes 按部门合并成周报摘要与待复核清单。',
        ['原始报表需包含日期与部门字段', '异常记录以独立清单传递给下游汇总']),
      edge('report-check', 'summary-tables', 'compose_with', '输出分部门汇总表'),
      edge('summary-tables', 'report-check', 'compose_with', '回溯核对汇总异常'),
      edge('report-check', 'source-review', 'similar_to', '数据字段与口径复核'),
      edge('report-check', 'chart-export', 'compose_with', '核对后绘制矢量图表'),
      edge('csv-cleaner', 'report-check', 'compose_with', '清洗后进入报表校验'),
      edge('report-check', 'anomaly-audit', 'similar_to', '异常字段与波动审计'),
      edge('report-check', 'anomaly-audit', 'compose_with', '移交异常清单复审'),
      edge('report-check', 'pdf-brief', 'compose_with', '生成定期 PDF 简报'),
      edge('report-check', 'slide-deck', 'compose_with', '整理周会汇报幻灯片'),
      edge('weekly-notes', 'source-review', 'similar_to', '复核周报'),
      edge('summary-tables', 'chart-export', 'compose_with', '汇总表转图表'),
    );
  }
  if (!embeddingReview || legacyGraph) {
    await save(join(snapshot, 'graph.json'), JSON.stringify({ schema_version: 1, embedding_model: '', embedding_base_url: '', skills, relations }));
    await save(join(home, 'skills/.skillnet/CURRENT'), 'snapshot-demo\n');
  }
  if (legacyGraph) await createTaskStore(join(home, 'skillnet')).write({ id: 'skillnet-analyze-0000000000000001', action: 'analyze',
    sourcePath: join(home, 'skills'), status: 'failed', startedAt: '2026-11-29T09:00:00Z', error: '向量模型认证失败 (401)。' });
  if (wave >= 3) {
    const sourcePath = join(home, 'independent-skills');
    await save(join(sourcePath, 'monthly-notes/SKILL.md'), '---\nname: monthly-notes\ndescription: 按主题汇总月报。\n---\n# 月报\n\n逐个核对每周报告。\n');
    const personal = { id: '00000000-0000-4000-8000-000000000001', name: '我的技能库', sourcePath: join(home, 'skills'), indexPath: join(home, 'skills/.skillnet') };
    const independent = { id: '00000000-0000-4000-8000-000000000002', name: '工作流示例', sourcePath, indexPath: join(sourcePath, '.skillnet') };
    await save(join(home, 'skillnet/workspace.json'), JSON.stringify({ libraries: [personal, independent], lastPath: personal.sourcePath }));
  }
  const draft = join(home, 'skillnet/artifacts/skillnet-create-0000000000000001/drafts', draftSkillName);
  const draftSource = `---\nname: ${draftSkillName}\ndescription: 将每周记录整理成报告。\n---\n# 周报\n\n汇总本周记录。\u200b\n\n- 核对报表\n- 保留复核项\n`;
  await save(join(draft, 'SKILL.md'), draftSource);
  await save(join(draft, 'scripts/check.py'), '# Static scanner fixture. This file is never run.\nimport os\nos.getenv("API_KEY")\n');
  await createTaskStore(join(home, 'skillnet')).write({ id: 'skillnet-create-0000000000000001', action: 'create', status: 'completed',
    startedAt: '2026-11-29T09:00:00Z', result: { drafts: [{ name: draftSkillName, path: draft, metadata: { description: '将每周记录整理成报告。' }, validation: { valid: true }, source: draftSource }] } });
  if (wave === 3) {
    const ts = new Date().toISOString();
    const records = ['report-check', 'report-check', 'report-check', 'report-check', 'report-check', 'weekly-notes', 'weekly-notes', 'weekly-notes', 'chart-export', 'chart-export', 'csv-cleaner'].map(skillId =>
      ({ ts, event: 'draft_used', libraryId: '00000000-0000-4000-8000-000000000001', skillId, skillName: skillId }));
    await save(join(home, 'skillnet/usage.jsonl'), records.map(record => JSON.stringify(record)).join('\n') + '\n');
  }
}
async function startHost() {
  child = spawn(join(installation, 'DeepSeek Harness.exe'), ['--expose-internals',
    join(runtime, 'node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js'), runtime, profile, join(installation, 'resources/runtime/primary-runtime')], {
    cwd: root, env: { ...env, ELECTRON_RUN_AS_NODE: '1', DSH_HOME: home, SKILLNET_CONFIG: join(home, 'skillnet-sdk-settings.json') }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  child.stdout.resume();
  child.stderr.on('data', chunk => {
    for (const row of String(chunk).split('\n')) {
      if (/review-model|skillnet-review/.test(row) && !/authorization|bearer|token|secret|credential/i.test(row)) hostNotes.push(row.trim().slice(0, 220));
    }
  });
  child.once('exit', () => { exited = true; });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('隔离桌面宿主启动超时')), 45_000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error('隔离桌面宿主退出 ' + code)); });
    child.on('message', message => {
      if (message.type === 'ready') { clearTimeout(timer); resolve(message); }
      if (message.type === 'fatal') {
        clearTimeout(timer);
        const text = String(message.message || '').split('\n')[0].replace(/https?:\/\/\S+|Bearer\s+\S+|[\w-]{28,}/gi, '[省略]');
        reject(new Error('隔离桌面宿主启动失败 ' + text.slice(0, 260)));
      }
    });
  });
}

try {
  await mkdir(output, { recursive: true });
  await seed();
  if (embeddingReview) {
    embeddingServer = createServer(async (request, response) => {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks));
      embeddingVerified = request.url === '/v1/embeddings' && request.headers.authorization === `Bearer ${embeddingKey}` &&
        body.model === 'fixture-vector' && body.input === 'ping';
      response.writeHead(embeddingVerified ? 200 : 401, { 'content-type': 'application/json' });
      response.end(JSON.stringify(embeddingVerified ? { model: 'fixture-vector', object: 'list', data: [{ embedding: [1, 0, 0], index: 0, object: 'embedding' }] }
        : { error: { message: 'Fixture rejected authentication' } }));
    });
    await new Promise((done, fail) => { embeddingServer.once('error', fail); embeddingServer.listen(0, '127.0.0.1', done); });
    embeddingUrl = `http://127.0.0.1:${embeddingServer.address().port}/v1`;
  }
  stage = 'host';
  const ready = await startHost();
  const boot = ready.injections?.find(row => row.kind === 'global' && row.name === '__DSH_BOOT__')?.value;
  exposedPlugin = (boot?.entries || boot?.modules || []).some(row => row.id === 'skillnet-dsh');
  const { chromium, executablePath } = await browserDriver();
  browser = await chromium.launch({ headless: true, executablePath });
  page = await browser.newPage({ viewport: { width: 1536, height: 1050 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
  page.setDefaultTimeout(15_000);
  const base = new URL(ready.url).origin;
  const requests = [];
  await page.route('**/*', async route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== base) return route.abort();
    const action = pathname.match(/^\/api\/skillnet\/([^/]+)$/)?.[1];
    if (action) requests.push(action);
    if (embeddingReview && action === 'diagnose' && route.request().postDataJSON()?.draft) {
      const { draft, checks } = route.request().postDataJSON();
      assert.deepEqual(checks, ['embedding']);
      if (draft.embedding_base_url === embeddingUrl) return route.continue();
      assert.equal(draft.embedding_base_url, 'https://api.siliconflow.cn/v1');
      return route.fulfill({ json: { ok: true, data: { embedding: { ok: false, message: '认证失败，请检查 API 密钥是否正确。' } } } });
    }
    if (embeddingReview && action === 'settings') {
      const { values } = route.request().postDataJSON() || {};
      if (values) {
        assert.ok(embeddingVerified && values.embedding_api_key === embeddingKey);
        savedEmbedding = { embedding_base_url: { value: values.embedding_base_url }, embedding_model: { value: values.embedding_model },
          embedding_api_key: { value: true } };
      }
      if (savedEmbedding) {
        configuredReads++;
        return route.fulfill({ json: { ok: true, data: { fields: savedEmbedding, checks: { dependencies: {} } } } });
      }
      if (staleEmbedding && !recoveredStaleEmbedding) return route.fulfill({ json: { ok: true, data: { fields: {
        embedding_base_url: { value: 'https://api.openai.com/v1' }, embedding_model: { value: 'text-embedding-3-small' },
        embedding_api_key: { value: true },
      } } } });
    }
    if (embeddingReview && action === 'start' && route.request().postDataJSON()?.action === 'analyze') {
      if (route.request().headers()['x-embedding-review']) return route.continue();
      if (staleEmbedding && !recoveredStaleEmbedding) {
        recoveredStaleEmbedding = true;
        return route.continue();
      }
      if (!savedEmbedding || !embeddingVerified || Object.hasOwn(route.request().postDataJSON(), 'retrievalMode')) {
        failures.push('Graph started before embedding setup or sent an explicit retrieval mode.');
        return route.abort();
      }
      graphStarts++;
      return route.fulfill({ json: { ok: true, data: { upToDate: true, message: '图谱已是最新。' } } });
    }
    if (runtimeMissing && action === 'bootstrap-runtime') {
      assert.equal(route.request().postDataJSON().confirmed, true);
      setupStatus = 'running'; setupPolls = 0; setupAttempts++;
      return route.fulfill({ json: { ok: true, data: { id: 'fixture-bootstrap', status: setupStatus, logs: ['正在创建 Python 虚拟环境…'] } } });
    }
    if (runtimeMissing && action === 'bootstrap-status' && setupStatus) {
      if (route.request().postDataJSON().cancel) setupStatus = 'cancelled';
      if (setupStatus === 'running' && setupAttempts > 1 && ++setupPolls > 1) setupStatus = 'completed';
      return route.fulfill({ json: { ok: true, data: { id: 'fixture-bootstrap', status: setupStatus,
        logs: ['正在创建 Python 虚拟环境…', '正在安装依赖…', setupStatus === 'completed' ? 'Python 环境已就绪。' : '正在核对 SkillNet SDK 版本…'] } } });
    }
    if (runtimeMissing && action === 'status' && setupStatus === 'completed') {
      return route.fulfill({ json: { ok: true, data: { ready: true, sdkVersion: '0.1.5' } } });
    }
    if (runtimeMissing && setupStatus === 'completed' && action === 'workspace-read') {
      const skill = { id: 'report-check', name: 'report-check', description: '检查报表。', source: '# 报表', path: join(home, 'skills/report-check/SKILL.md') };
      return route.fulfill({ json: { ok: true, data: { name: '我的技能库',
        connection: { id: 'bootstrap-demo', name: '我的技能库', sourcePath: join(home, 'skills') },
        source: { kind: 'source', title: '我的技能库', skills: [skill], relations: [] },
        graph: null, warnings: [], changedSkills: 0, addedSkills: 0, removedSkills: 0,
      } } });
    }
    if (runtimeMissing && setupStatus === 'completed' && action === 'skill-validation') {
      return route.fulfill({ json: { ok: true, data: { valid: true, errors: [], warnings: [] } } });
    }
    if (wave >= 2 && action === 'discover') {
      const category = route.request().postDataJSON()?.category;
      const skills = category ? discovered.filter(skill => skill.category === category) : discovered;
      return route.fulfill({ json: { ok: true, data: { browse: true, mode: 'keyword', page: 1, limit: 12, skills, hasMore: false } } });
    }
    if (wave === 4 && action === 'inspect') return route.fulfill({ json: { ok: true, data: {
      name: 'weekly-notes', source: oldSource, files: ['SKILL.md'],
      validation: { valid: true, errors: [], warnings: [] }, url: originURL,
    } } });
    if (wave === 2 && action === 'library') return route.fulfill({ json: { ok: true, data: { installed: [installed], catalog: [], complete: true, warnings: [] } } });
    if (wave === 2 && action === 'installed') return route.fulfill({ json: { ok: true, data: {
      name: installed.name, source: oldSource, files: ['SKILL.md', 'scripts/review.py'], validation: { valid: true, errors: [], warnings: [] },
      catalog: discovered[0], installationId: installed.id, record: installed, url: originURL,
    } } });
    if (wave >= 2 && action === 'update-preview') return route.fulfill({ json: { ok: true, data: {
      status: 'ready', previewId: 'fixture-update', currentVersion: '4e7a142b12dd', remoteVersion: '947bbc09d72b',
      changes: [{ path: 'SKILL.md', kind: 'modified' }], currentSource: oldSource, remoteSource: newSource,
    } } });
    if (action === 'diagnose') {
      assert.deepEqual(route.request().postDataJSON().checks, ['environment', 'catalog', 'github']);
      return route.fulfill({ json: { ok: true, data: {
        environment: { ok: true, pythonVersion: '3.12.10', sdkVersion: '0.1.5', venv: true },
        catalog: { ok: true, ms: 148 }, github: { ok: true, remaining: 43, limit: 60, authenticated: false },
      } } });
    }
    if (action === 'start') {
      if ((wave === 3 || embeddingReview) && route.request().postDataJSON().action === 'route') {
        definedRoute = true;
        return route.fulfill({ json: { ok: true, data: routeFixture } });
      }
      assert.equal(route.request().postDataJSON().action, 'evaluate');
      assert.ok(route.request().postDataJSON().previewId);
      return route.fulfill({ json: { ok: true, data: { id: 'fixture-assessment', status: 'running' } } });
    }
    if ((wave === 3 || embeddingReview) && action === 'tasks' && definedRoute && route.request().postDataJSON().action === 'route') {
      return route.fulfill({ json: { ok: true, data: { items: [routeFixture] } } });
    }
    if ((wave === 3 || embeddingReview) && action === 'task' && route.request().postDataJSON().id === routeFixture.id) {
      return route.fulfill({ json: { ok: true, data: routeFixture } });
    }
    if (wave === 2 && showcaseBuildMode && action === 'tasks' && route.request().postDataJSON()?.action === 'analyze') {
      const historyItems = [
        {
          id: 'showcase-build-cancelled',
          action: 'analyze',
          status: 'killed',
          sourcePath: join(home, 'skills'),
          startedAt: '2026-11-30T10:12:00Z',
          finishedAt: '2026-11-30T10:12:14Z',
          durationSeconds: 14,
          progress: '作业已取消。',
          progressDetail: {
            stage: 'profiles',
            totalSkills: 10,
            profilesDone: 7,
            profilesCached: 2,
            profilesGenerated: 5,
            profilesFailed: 0,
            elapsedSeconds: 14,
          },
        },
        {
          id: 'showcase-build-completed',
          action: 'analyze',
          status: 'completed',
          sourcePath: join(home, 'skills'),
          startedAt: '2026-11-29T16:30:00Z',
          finishedAt: '2026-11-29T16:30:42Z',
          durationSeconds: 42,
          result: { skill_count: 10, relation_counts: { compose_with: 9, similar_to: 3 }, seconds: { total: 42 } },
          progressDetail: {
            stage: 'completed',
            totalSkills: 10,
            profilesDone: 10,
            profilesCached: 0,
            profilesGenerated: 10,
            profilesFailed: 0,
            relationsTotal: 24,
            relationsDone: 24,
            relationsCached: 0,
            relationsJudged: 24,
            elapsedSeconds: 42,
          },
        },
      ];
      const runningItem = {
        id: 'showcase-build-running',
        action: 'analyze',
        status: 'running',
        sourcePath: join(home, 'skills'),
        startedAt: new Date(Date.now() - 22_000).toISOString(),
        progress: '正在复核关系',
        progressDetail: {
          stage: 'relations',
          totalSkills: 10,
          profilesDone: 10,
          profilesCached: 3,
          profilesGenerated: 7,
          profilesFailed: 0,
          vectorsTotal: 10,
          vectorsDone: 10,
          candidatePairs: 24,
          relationsTotal: 24,
          relationsDone: 16,
          relationsCached: 4,
          relationsJudged: 12,
          currentSkill: 'report-check',
          concurrency: 6,
          maxConcurrency: 8,
          softCeiling: 8,
          elapsedSeconds: 22,
        },
      };
      return route.fulfill({ json: { ok: true, data: { items: showcaseBuildMode === 'running' ? [runningItem, ...historyItems] : historyItems } } });
    }
    if (wave === 2 && showcaseBuildMode && action === 'task') {
      const id = route.request().postDataJSON()?.id;
      if (id === 'showcase-build-cancelled') {
        return route.fulfill({ json: { ok: true, data: {
          id, action: 'analyze', status: 'killed', sourcePath: join(home, 'skills'),
          startedAt: '2026-11-30T10:12:00Z', finishedAt: '2026-11-30T10:12:14Z', durationSeconds: 14,
          progress: '作业已取消。',
          progressDetail: { stage: 'profiles', totalSkills: 10, profilesDone: 7, profilesCached: 2, profilesGenerated: 5, profilesFailed: 0, elapsedSeconds: 14 },
        } } });
      }
      if (id === 'showcase-build-completed') {
        return route.fulfill({ json: { ok: true, data: {
          id, action: 'analyze', status: 'completed', sourcePath: join(home, 'skills'),
          startedAt: '2026-11-29T16:30:00Z', finishedAt: '2026-11-29T16:30:42Z', durationSeconds: 42,
          result: { skill_count: 10, relation_counts: { compose_with: 9, similar_to: 3 }, seconds: { total: 42 } },
          progressDetail: { stage: 'completed', totalSkills: 10, profilesDone: 10, profilesCached: 0, profilesGenerated: 10, profilesFailed: 0, relationsTotal: 24, relationsDone: 24, relationsCached: 0, relationsJudged: 24, elapsedSeconds: 42 },
        } } });
      }
    }
    if (wave === 3 && action === 'quick-match') {
      assert.equal(route.request().postDataJSON().confirmed, true);
      return route.fulfill({ json: { ok: true, data: { skills: [{ id: 'weekly-notes', name: 'weekly-notes',
        description: '整理周报。', reason: '适合整理已核对的记录。', libraryId: '00000000-0000-4000-8000-000000000001', libraryName: '我的技能库' }] } } });
    }
    if (action === 'task' && route.request().postDataJSON().id === 'fixture-assessment') return route.fulfill({ json: { ok: true, data: {
      id: 'fixture-assessment', status: 'completed', result: Object.fromEntries(
        ['safety', 'completeness', 'executability', 'cost_awareness', 'maintainability'].map(key => [key, { level: 'Good', reason: '示例评估结果。' }])),
    } } });
    return route.continue();
  });
  page.on('pageerror', error => failures.push(error.name));
  page.on('response', response => {
    const { pathname } = new URL(response.url());
    if (!pathname.startsWith('/api/skillnet/') || response.status() < 400) return;
    if (embeddingReview && response.request().headers()['x-embedding-review'] === 'expect-required') return;
    if (recoveredStaleEmbedding && stage === 'open and validate embedding setup' && pathname === '/api/skillnet/start' && response.status() === 400) return;
    failures.push(`SkillNet API ${response.status()} ${pathname} (${stage})`);
    failedResponses.push(response.json().then(value => {
      const reason = String(value?.error?.message ?? '').match(/\b(?:abort(?:ed)?|timeout|timed out|EPERM|EACCES|EBUSY|ENOENT)\b|[\u4e00-\u9fff]*(?:超时|取消|已退出|无法启动)[\u4e00-\u9fff]*/i);
      if (reason) failures.push(`SkillNet API ${pathname}: ${reason[0]}`);
    }).catch(() => {}));
  });
  stage = 'panel';
  await page.goto(ready.url, { waitUntil: 'domcontentloaded' });
  const welcome = page.getByRole('button', { name: /^(继续|Continue)$/ });
  if (await welcome.waitFor({ timeout: 7000 }).then(() => true, () => false)) await welcome.click();
  const addKey = page.getByRole('button', { name: '添加 API Key', exact: true });
  if (await addKey.waitFor({ state: 'visible', timeout: 2500 }).then(() => true, () => false)) {
    await page.getByRole('button', { name: '关闭', exact: true }).last().click();
  }
  await page.getByRole('button', { name: 'SkillNet', exact: true }).click();
  const panel = page.locator('[data-skillnet-build]');
  await panel.waitFor();
  const nav = panel.getByRole('navigation', { name: 'SkillNet' });
  async function variants(name, locator) {
    if (singleFlag || (disabledFlags.length && !name.endsWith('-off'))) return;
    await page.evaluate(() => document.fonts.ready);
    for (const [variant, width, dark] of [['light', 1536, false], ['dark', 1536, true], ['narrow', 840, false]]) {
      await page.setViewportSize({ width, height: 1050 });
      await page.evaluate(value => document.body.toggleAttribute('data-ds-dark-theme', value), dark);
      await locator.screenshot({ path: join(output, `${name}-${variant}.png`), animations: 'disabled' });
      captures.push(`${name}-${variant}.png`);
    }
    await page.setViewportSize({ width: 1536, height: 1050 });
  }
  const inspect = panel.locator('.inspector-content');
  if (embeddingReview) {
    stage = 'first open';
    await panel.locator('.skill-row').filter({ hasText: 'report-check' }).click();
    const setup = panel.locator('.dsh-embedding-dialog');
    assert.equal(await setup.count(), 0);
    assert.ok(!requests.includes('diagnose'));
    if (legacyGraph) {
      await panel.locator('.graph-svg .graph-node').first().waitFor();
      await variants('legacy-graph', panel);
      stage = 'failed job repair entry';
      await panel.getByRole('button', { name: '建图记录', exact: true }).click();
      const history = panel.getByRole('dialog', { name: '建图记录' });
      await history.getByRole('button', { name: '检查向量模型配置', exact: true }).click();
      await setup.getByRole('heading', { name: '配置向量模型', exact: true }).waitFor();
      await variants('repair-dialog', setup);
      await setup.getByRole('button', { name: '取消', exact: true }).click();
      await page.keyboard.press('Escape');
    } else {
      await panel.getByRole('button', { name: '配置向量模型并建图', exact: true }).waitFor();
      await variants('build-empty', panel);
      stage = 'automatic matching without embeddings';
      await panel.getByRole('button', { name: '任务匹配', exact: true }).click();
      const matching = panel.getByRole('dialog', { name: '任务匹配' });
      await matching.getByLabel('任务', { exact: true }).fill(routeFixture.query);
      await matching.getByRole('button', { name: '匹配技能', exact: true }).click();
      await matching.getByRole('button', { name: /report-check/ }).waitFor();
      await variants('match-without-embedding', matching);
      await page.keyboard.press('Escape');
    }
    stage = 'real backend embedding requirement';
    const required = await page.evaluate(async () => {
      const post = (action, body, headers = {}) => fetch(`/api/skillnet/${action}`, { method: 'POST',
        headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
      const { data } = await (await post('libraries', {})).json();
      const reply = await post('start', { action: 'analyze', libraryId: data[0].id }, { 'x-embedding-review': 'expect-required' });
      return { status: reply.status, code: (await reply.json()).error?.code };
    });
    assert.deepEqual(required, { status: 400, code: 'EMBEDDING_REQUIRED' });
    if (legacyGraph) {
      staleEmbedding = true;
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('skillnet-settings-updated')));
      const toolbar = panel.locator('.dsh-workbench-tools');
      await toolbar.locator('summary').click();
      await toolbar.getByText('text-embedding-3-small', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
    }
    stage = 'open and validate embedding setup';
    await panel.getByRole('button', { name: legacyGraph ? '更新图谱' : '建图', exact: true }).click();
    const submit = setup.getByRole('button', { name: legacyGraph ? '验证并更新图谱' : '验证并开始建图', exact: true });
    await submit.waitFor();
    if (legacyGraph) assert.ok(recoveredStaleEmbedding);
    const password = setup.locator('input[type=password]');
    assert.ok(await password.evaluate(element => element === document.activeElement));
    assert.equal(await setup.getByRole('button', { name: /硅基流动/ }).getAttribute('aria-pressed'), 'true');
    await variants(legacyGraph ? 'update-setup' : 'build-setup', setup);
    await password.fill(randomUUID());
    await submit.click();
    await setup.getByText('认证失败，请检查 API 密钥是否正确。', { exact: true }).waitFor();
    assert.equal(savedEmbedding, undefined);
    assert.equal(graphStarts, 0);
    await variants('setup-auth-failed', setup);
    await setup.getByRole('button', { name: '自定义', exact: true }).click();
    await setup.getByLabel('接口地址', { exact: true }).fill(embeddingUrl);
    await setup.getByLabel('模型名称', { exact: true }).fill('fixture-vector');
    await password.fill(embeddingKey);
    await submit.click();
    await setup.waitFor({ state: 'hidden' });
    await panel.getByText('图谱已是最新。', { exact: true }).waitFor();
    assert.ok(embeddingVerified && savedEmbedding && configuredReads > 0);
    assert.equal(graphStarts, 1);
    stage = 'configured model status and settings presets';
    const modelPanel = panel.locator('.dsh-workbench-tools');
    await modelPanel.locator('summary').click();
    await modelPanel.getByText('fixture-vector', { exact: true }).waitFor();
    assert.equal(await modelPanel.getByText('建图模式', { exact: true }).count(), 0);
    await variants('model-status', modelPanel.locator('.dsh-tools-body'));
    await page.keyboard.press('Escape');
    await nav.getByRole('button', { name: '设置', exact: true }).click();
    const settings = panel.locator('.dsh-settings-page');
    const embeddingCard = settings.getByRole('heading', { name: '向量模型', exact: true }).locator('xpath=ancestor::section[1]');
    await embeddingCard.getByText('建图必需', { exact: true }).waitFor();
    await embeddingCard.getByRole('button', { name: 'OpenAI', exact: true }).click();
    assert.equal(await embeddingCard.getByLabel('接口地址', { exact: true }).inputValue(), 'https://api.openai.com/v1');
    assert.equal(savedEmbedding.embedding_base_url.value, embeddingUrl);
    await variants('settings-embedding', settings);
    assert.deepEqual(failures, []);
  } else if (wave === 4) {
    stage = 'runtime status';
    if (runtimeMissing) {
      const wizard = panel.locator('.dsh-setup-page');
      await wizard.getByRole('heading', { name: '初始化 SkillNet', exact: true }).waitFor();
      const status = await page.evaluate(async () => (await (await fetch('/api/skillnet/status')).json()).data);
      assert.equal(status.venvExists, false);
      assert.equal(status.ready, false);
      assert.ok(!requests.includes('bootstrap-runtime'));
      await variants('m13-setup', wizard.locator('.dsh-setup-card'));
      await wizard.getByRole('button', { name: '开始安装', exact: true }).click();
      await wizard.getByRole('button', { name: '取消', exact: true }).waitFor();
      await wizard.getByText('查看安装日志', { exact: true }).click();
      await wizard.getByText('正在创建 Python 虚拟环境…', { exact: false }).waitFor();
      await variants('m13-progress', wizard);
      await wizard.getByRole('button', { name: '取消', exact: true }).click();
      await wizard.getByRole('button', { name: '重新安装', exact: true }).click();
      await wizard.waitFor({ state: 'hidden' });
      await nav.getByRole('button', { name: '我的技能库', exact: true }).waitFor();
    } else {
      await nav.getByRole('button', { name: '我的技能库', exact: true }).waitFor();
      if (!off('m13')) {
        const status = await page.evaluate(async () => (await (await fetch('/api/skillnet/status')).json()).data);
        assert.equal(status.ready, true);
        assert.equal(status.sdkVersion, '0.1.5');
      } else assert.ok(!requests.includes('status'));
      stage = 'native language setting';
      const openSettings = page.getByRole('button', { name: /账号菜单|Account menu/ });
      await openSettings.click();
      await page.getByRole('menuitem', { name: '设置', exact: true }).click();
      const language = page.getByText('语言', { exact: true }).last();
      await language.waitFor();
      stage = 'choosing English';
      await page.getByText('中文', { exact: true }).last().click();
      await page.getByText('English', { exact: true }).last().click();
      await page.waitForFunction(() => document.documentElement.lang.startsWith('en'));
      await page.keyboard.press('Escape');
      if (!off('m14')) {
        await nav.getByRole('button', { name: 'My library', exact: true }).waitFor();
        await variants('m14-library-en', panel);
        await nav.getByRole('button', { name: 'Settings', exact: true }).click();
        await panel.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
        await panel.getByRole('button', { name: 'Check network and quota', exact: true }).waitFor();
        await variants('m14-settings-en', panel);
        await nav.getByRole('button', { name: 'Discover', exact: true }).click();
        await panel.getByRole('heading', { name: 'Browse skills', exact: true }).waitFor();
        await variants('m14-discover-en', panel);
        await panel.locator('.dsh-catalog article').filter({ hasText: 'weekly-notes' }).getByRole('button', { name: 'View', exact: true }).click();
        const modal = panel.getByRole('dialog', { name: 'weekly-notes', exact: true });
        await modal.getByRole('button', { name: 'Instructions', exact: true }).waitFor();
        await variants('m14-package-en', modal);
        await page.keyboard.press('Escape');
        await nav.getByRole('button', { name: 'Create', exact: true }).click();
        await panel.getByRole('button', { name: 'Generate skill draft', exact: true }).waitFor();
        await variants('m14-create-en', panel);
      } else {
        await nav.getByRole('button', { name: '我的技能库', exact: true }).waitFor();
        await variants('m14-library-off', panel);
      }
      stage = 'choosing Chinese again';
      await openSettings.click();
      await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
      await page.getByText('English', { exact: true }).last().click();
      await page.getByText('中文', { exact: true }).last().click();
      await page.waitForFunction(() => document.documentElement.lang.startsWith('zh'));
      await page.keyboard.press('Escape');
      await nav.getByRole('button', { name: '我的技能库', exact: true }).waitFor();
    }
    assert.deepEqual(failures, []);
  } else if (wave === 3) {
    if (!workbenchOnly) {
    stage = 'native tool views';
    const sessionState = await page.evaluate(async () => {
      const response = await fetch('/api/skillnet-review/sessions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const content = await response.text();
      return content.startsWith('{') ? JSON.parse(content) : { status: response.status, bytes: content.length };
    });
    assert.equal(sessionState.seeded, true, JSON.stringify(sessionState));
    const group = page.getByText('example-project', { exact: true }).first();
    if (!await page.getByText('示例 / recommended', { exact: true }).first().isVisible() && await group.isVisible()) await group.click();
    const expected = { recommended: /推荐 2 项技能/, loaded: /已加载 2 项技能/, blocked: /1 项受阻/,
      needs_library: /请选择技能库/, search: /找到 1 项技能/, invalid: /无法读取结果/ };
    for (const [status, label] of Object.entries(expected)) {
      stage = 'native tool views / ' + status + ' / run';
      const result = await page.evaluate(async status => (await (await fetch('/api/skillnet-review/run', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }),
      })).json()), status);
      assert.equal(result.ready, true, JSON.stringify(result));
      stage = 'native tool views / ' + status + ' / open';
      const session = page.getByText('示例 / ' + status, { exact: true }).first();
      if (!await session.isVisible() && await group.isVisible()) await group.click();
      await session.click();
      stage = 'native tool views / ' + status + ' / output';
      const view = page.locator('[data-skillnet-tool]').last();
      const completed = page.getByText(/已完成.*用时/).last();
      if (await completed.waitFor({ state: 'visible', timeout: 3500 }).then(() => true, () => false) && !await view.isVisible()) await completed.click();
      const toolGroup = page.getByRole('button', { name: '已调用工具', exact: true }).last();
      if (await toolGroup.isVisible() && !await view.isVisible()) await toolGroup.click();
      if (off('m8')) {
        await page.getByText('已整理示例结果。', { exact: true }).last().waitFor();
        assert.equal(await view.count(), 0);
        continue;
      }
      const summary = view.locator('summary').first().filter({ hasText: label });
      await summary.waitFor();
      if (!await summary.evaluate(element => element.parentElement.open)) await summary.click();
      await variants('m8-' + status, view);
      if (status === 'blocked') {
        await view.getByRole('button', { name: '安装到个人库', exact: true }).click();
        const modal = page.getByRole('dialog', { name: 'monthly-notes', exact: true });
        await modal.getByRole('button', { name: '确认安装', exact: true }).waitFor();
        await variants('m8-install', modal);
        await modal.getByRole('button', { name: '确认安装', exact: true }).click();
        await view.getByRole('button', { name: '继续执行', exact: true }).click();
        await page.locator('[contenteditable="true"]').last().getByText(/请继续使用上次选中的技能/).waitFor();
        await readFile(join(home, 'skills/monthly-notes/SKILL.md'), 'utf8').then(value => assert.match(value, /按主题汇总月报/));
      }
    }
    stage = 'chat quick entries';
    const quick = page.getByRole('button', { name: '选择 SkillNet 技能', exact: true });
    const currentEditor = page.locator('[contenteditable="true"]').last();
    if (!off('m10')) {
      await currentEditor.fill('已有输入。');
      await quick.click();
      const picker = page.getByRole('region', { name: '选择 SkillNet 技能', exact: true });
      await picker.getByRole('textbox', { name: '筛选本地技能', exact: true }).fill('report');
      await picker.getByRole('button', { name: /report-check/ }).waitFor();
      await variants('m10-local', picker);
      await picker.getByRole('button', { name: /report-check/ }).click();
      await picker.waitFor({ state: 'hidden' });
      await currentEditor.getByText(/已有输入/).waitFor();
      assert.match(await currentEditor.innerText(), /report-check/);
    } else assert.equal(await quick.count(), 0);
    }
    stage = 'routing switch';
    if (!await panel.isVisible()) await page.getByRole('button', { name: 'SkillNet', exact: true }).click();
    await nav.getByRole('button', { name: '我的技能库', exact: true }).click();
    await panel.locator('.skill-row').filter({ hasText: 'report-check' }).click();
    if (!off('m9')) {
      const routingToggle = panel.getByRole('switch', { name: '路由' });
      await routingToggle.waitFor();
      assert.equal(await routingToggle.getAttribute('aria-checked'), 'true');
    }
    stage = 'library usage';
    const usage = panel.getByRole('button', { name: '使用情况', exact: true });
    if (!off('m11')) {
      await usage.click();
      const modal = panel.getByRole('dialog', { name: '使用情况' });
      await modal.getByText(workbenchOnly || off('m8') ? /共 10 个技能/ : /共 11 个技能/).waitFor();
      await modal.getByRole('button', { name: /report-check.*近 30 天 [56] 次/ }).waitFor();
      await delay(750);
      await variants('m11-usage', modal);
      await modal.getByRole('button', { name: /report-check/ }).click();
    } else assert.equal(await usage.count(), 0);
    stage = 'draft edit';
    await nav.getByRole('button', { name: '创建', exact: true }).click();
    await panel.getByRole('button', { name: '查看草稿', exact: true }).click();
    const draft = panel.getByRole('dialog', { name: draftSkillName, exact: true });
    await draft.getByRole('button', { name: '确认安装', exact: true }).waitFor();
    if (!off('m12')) {
      await draft.getByRole('button', { name: '编辑', exact: true }).click();
      const editor = draft.getByRole('textbox', { name: '编辑 SKILL.md', exact: true });
      const original = await editor.inputValue();
      await editor.fill(original.replace('name: ' + draftSkillName, 'name: Illegal!'));
      await variants('m12-edit', draft);
      await draft.getByRole('button', { name: '保存修改', exact: true }).click();
      await draft.getByText(/技能名称应为/).waitFor();
      assert.equal(await draft.getByRole('button', { name: '确认安装', exact: true }).isEnabled(), false);
      await variants('m12-invalid', draft);
      await draft.getByRole('button', { name: '编辑', exact: true }).click();
      await editor.fill(original + '\n确认输入后再生成周报。\n');
      await draft.getByRole('button', { name: '保存修改', exact: true }).click();
      await draft.getByRole('button', { name: '确认安装', exact: true }).click();
      await draft.getByText(/已安装到/).waitFor();
      assert.match(await readFile(join(home, 'skills', draftSkillName, 'SKILL.md'), 'utf8'), /确认输入后再生成周报/);
    } else assert.equal(await draft.getByRole('button', { name: '编辑', exact: true }).count(), 0);
    assert.deepEqual(failures, []);
  } else if (wave === 2) {
    stage = 'relation graph';
    await panel.locator('.skill-row').filter({ hasText: 'report-check' }).click();
    const graph = panel.locator('.graph-svg');
    await graph.waitFor();
    const workbench = panel.locator('.workspace');
    if (!off('m5')) {
      assert.equal(await graph.locator('.graph-node.is-active .node-label').count(), 0);
      await variants('m5-graph', panel);
      const edge = graph.locator('.graph-edge').first();
      await edge.focus();
      await panel.locator('.graph-viewport-caption').getByText(/可组合/).waitFor();
      await variants('m5-graph-detail', panel.locator('.graph-panel'));
      await page.keyboard.press('Enter');
      await panel.locator('.detail-panel').getByText('关系详情', { exact: true }).waitFor();
      await variants('m5-relation', panel);
      await panel.locator('.skill-row').filter({ hasText: 'paper-outline' }).click();
      await panel.getByText('当前技能暂无关联关系', { exact: true }).waitFor();
      await variants('m5-isolated', workbench);
    } else {
      assert.equal(await graph.locator('.graph-node.is-active .node-label').count(), 0);
      await panel.locator('.skill-row').filter({ hasText: 'paper-outline' }).click();
    }
    if (!off('m6')) {
      await workbench.getByRole('button', { name: '复制路径', exact: true }).click();
      await workbench.getByRole('button', { name: '已复制路径', exact: true }).waitFor();
      assert.match(await page.evaluate(() => navigator.clipboard.readText()), /paper-outline[/\\]SKILL\.md$/);
      assert.equal(await panel.locator('.site-header .header-link').count(), 0);
      await variants('m6-workbench', panel);
    } else {
      assert.equal(await panel.getByRole('button', { name: '复制路径', exact: true }).count(), 0);
      assert.equal(await panel.locator('.site-header .header-link').count(), 1);
    }
    stage = 'catalog';
    await nav.getByRole('button', { name: '发现', exact: true }).click();
    const cards = panel.locator('.dsh-catalog article');
    await cards.first().waitFor();
    if (!off('m7')) {
      assert.equal(await cards.count(), 7);
      await cards.first().getByText('目录已有评估', { exact: true }).click();
      await cards.first().getByText('373k', { exact: true }).waitFor();
      await variants('m7-discover', panel);
    } else {
      assert.equal(await cards.count(), 7);
      await cards.first().getByText('372974', { exact: true }).waitFor();
    }
    await cards.filter({ hasText: 'weekly-notes' }).getByRole('button', { name: '查看已安装', exact: true }).click();
    stage = 'markdown and diff';
    const modal = panel.getByRole('dialog', { name: 'weekly-notes', exact: true });
    await modal.getByRole('button', { name: '检查更新', exact: true }).waitFor();
    if (!off('m7')) {
      await modal.getByRole('heading', { name: '周报汇总' }).waitFor();
      await modal.getByRole('button', { name: '文件 (2)', exact: true }).click();
      await modal.getByRole('button', { name: 'scripts/review.py', exact: true }).waitFor();
      await modal.getByRole('button', { name: '说明', exact: true }).click();
      await variants('m7-markdown', modal);
    } else {
      assert.equal(await modal.getByRole('button', { name: '说明', exact: true }).count(), 0);
      await modal.locator('pre').getByText(/name: weekly-notes/).waitFor();
    }
    await modal.getByRole('button', { name: '检查更新', exact: true }).click();
    const diff = panel.getByRole('dialog', { name: '更新 weekly-notes' });
    if (!off('m7')) {
      await diff.getByLabel('技能说明变更').waitFor();
      assert.ok(await diff.locator('[data-kind="add"]').count() > 0);
      assert.ok(await diff.locator('[data-kind="remove"]').count() > 0);
      await variants('m7-diff', diff);
      await diff.getByRole('button', { name: '查看完整对比', exact: true }).click();
      await diff.getByRole('button', { name: '只看变更', exact: true }).waitFor();
    } else {
      await diff.getByText('对照技能说明', { exact: true }).click();
      await diff.getByRole('heading', { name: '当前版本', exact: true }).waitFor();
      assert.equal(await diff.locator('.dsh-diff').count(), 0);
    }
    if (!disabledFlags.length) {
      stage = 'build history and live monitor';
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      showcaseBuildMode = 'history';
      await nav.getByRole('button', { name: '我的技能库', exact: true }).click();
      await panel.getByRole('button', { name: '建图记录', exact: true }).click();
      const historyDialog = panel.getByRole('dialog', { name: '建图记录' });
      await historyDialog.getByRole('button', { name: '从已保存进度继续', exact: true }).waitFor();
      await variants('v07-build-history', historyDialog);
      await page.keyboard.press('Escape');
      await nav.getByRole('button', { name: '发现', exact: true }).click();
      showcaseBuildMode = 'running';
      await nav.getByRole('button', { name: '我的技能库', exact: true }).click();
      const buildingBtn = panel.getByRole('button', { name: /建图中/ });
      await buildingBtn.waitFor();
      await buildingBtn.click();
      const monitorDialog = panel.getByRole('dialog', { name: '建图进度' });
      await monitorDialog.getByText('16/24', { exact: true }).waitFor();
      await variants('v07-build-monitor', monitorDialog);
      await page.keyboard.press('Escape');
      showcaseBuildMode = null;
    }
    assert.deepEqual(failures, []);
  } else {
  stage = 'profile display';
  await panel.locator('.skill-row').filter({ hasText: 'report-check' }).click();
  await inspect.waitFor();
  if (!off('m2')) {
    await inspect.getByText('归档周报', { exact: true }).waitFor();
    await variants('m2-profile', inspect);
    await inspect.getByRole('button', { name: 'L7', exact: true }).click();
    await panel.locator('.source-dialog .is-highlighted').getByText('先准备原始报表。', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
  } else {
    assert.equal(await inspect.getByText('归档周报', { exact: true }).count(), 0);
    assert.ok(!requests.includes('skill-validation'));
  }
  stage = 'create';
  await nav.getByRole('button', { name: '创建', exact: true }).click();
  await panel.getByText('GitHub 仓库', { exact: true }).click();
  if (!off('m3')) {
    await panel.getByLabel('最多分析文件数').inputValue().then(value => assert.equal(value, '50'));
    await variants('m3-create', panel.locator('.dsh-create-page'));
  } else assert.equal(await panel.getByLabel('最多分析文件数').count(), 0);
  stage = 'draft preview';
  await panel.getByRole('button', { name: '查看草稿', exact: true }).click();
  const dialog = panel.getByRole('dialog', { name: 'weekly-notes' });
  await dialog.getByRole('button', { name: '确认安装', exact: true }).waitFor();
  if (!off('m1')) {
    await dialog.getByText(/检测到 2 处/).click();
    await dialog.getByRole('button', { name: 'SKILL.md:7', exact: true }).click();
    await dialog.locator('.dsh-package-source .is-highlighted').waitFor();
    await dialog.getByRole('button', { name: 'scripts/check.py:3', exact: true }).click();
    await dialog.locator('[aria-label="scripts/check.py"] .is-highlighted').waitFor();
    await variants('m1-injection', dialog);
  } else assert.equal(await dialog.locator('.dsh-injection-details').count(), 0);
  assert.ok(!requests.includes('start'));
  if (!off('m3')) {
    await dialog.getByRole('button', { name: '评估草稿', exact: true }).click();
    await dialog.getByRole('button', { name: '开始评估', exact: true }).click();
    await dialog.getByLabel('技能评估结果').waitFor();
    await variants('m3-evaluation', dialog);
  } else assert.equal(await dialog.getByRole('button', { name: '评估草稿', exact: true }).count(), 0);
  await page.keyboard.press('Escape');
  stage = 'settings';
  await nav.getByRole('button', { name: '设置', exact: true }).click();
  const settings = panel.locator('.dsh-settings-page');
  await settings.waitFor();
  if (!off('m4')) {
    await settings.getByRole('button', { name: '检查网络与配额', exact: true }).click();
    await settings.getByText(/GitHub 匿名配额 43/).waitFor();
    await variants('m4-settings', settings);
  } else assert.equal(await settings.getByRole('button', { name: '检查网络与配额', exact: true }).count(), 0);
  assert.deepEqual(failures, []);
  }
} catch (error) {
  failures.push(error.name + ': ' + String(error.message).split('\n')[0].replace(/https?:\/\/\S+/g, '[URL]').slice(0, 250));
  if (page) {
    const visible = await page.locator('button').evaluateAll(elements => elements.filter(element => element.getBoundingClientRect().width)
      .slice(0, 32).map(element => (element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent || '').trim().slice(0, 80)));
    failures.push(`Visible controls: ${JSON.stringify(visible)}`);
    await page.screenshot({ path: join(output, `${reportName}-failure.png`) }).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  await Promise.all(failedResponses);
  await browser?.close();
  embeddingServer?.closeAllConnections();
  embeddingServer?.close();
  if (child?.connected && !exited) child.send({ type: 'shutdown' }, () => {});
  for (let count = 0; child && count < 30 && !exited; count++) await delay(100);
  if (child && !exited) child.kill();
  assert.equal(dirname(home).toLowerCase(), profileRoot.toLowerCase());
  // The generated profile has a link to the workspace. Remove the link first.
  await rm(join(profile, 'node_modules/skillnet-dsh'), { force: true });
  await rm(home, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
  const report = { host: 'installed desktop', exposedPlugin, disabled: disabledFlags.length > 0, disabledFlags, stage, captures, failures,
    ...(failures.length && hostNotes.length && { hostNotes: hostNotes.slice(-10) }), liveModelCalls: 0 };
  await writeFile(join(output, reportName + (workbenchOnly ? '-workbench' : '') + (runtimeMissing ? '-missing' : '') + '.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
