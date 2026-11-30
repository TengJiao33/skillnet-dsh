import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown, ChevronRight, FolderGit2, Info, ListChecks, RefreshCw, Search, SlidersHorizontal, Star } from 'lucide-react'
import { DialogHeader } from './DialogHeader'
import { api } from './api'
import { InjectionDetails, PackageSource } from './InjectionDetails'
import type { FindingLocation } from './InjectionDetails'
import { useFeatures } from './features'
import { PreviewEvaluation } from './PreviewEvaluation'
import { EvaluationReport } from './operations'
import { EvaluationLevel } from './WorkbenchPolish'
import { MarkdownPreview } from './MarkdownPreview'
import { DraftEditor } from './DraftEditor'
import { categories, starLabel } from './catalogPresentation'
import type { ModelTarget } from './operations'
import { Select } from './Select'
import type { SkillDraft, SkillDraftTarget } from './chatDraft'
import { GraphUpdateLink, InstalledSkillUpdate, installationLocation, installationsFrom, notifyInstallationsChanged, useInstallationInventory } from './installationManagement'
import type { Installation } from './installationManagement'
const evaluationNames: Record<string, string> = { safety: '安全性', completeness: '完整性', executability: '可执行性', cost_awareness: '成本意识', maintainability: '可维护性' }
type InstallTarget = { id: string, name: string }

function catalogReadFailure(error: any) {
  const message = String(error?.message || error)
  if (/\b504\b|Gateway Timeout/i.test(message)) return 'SkillNet 目录服务响应超时，请稍后重试。'
  if (/\b502\b|\b503\b|Bad Gateway|Service Unavailable/i.test(message)) return 'SkillNet 目录服务暂时不可用，请稍后重试。'
  if (/timed out|timeout|ETIMEDOUT|ECONNRESET/i.test(message)) return '连接 SkillNet 目录服务超时，请检查网络后重试。'
  return message
}

function packageReadFailure(error: any) {
  const message = String(error?.message || error)
  const status = message.match(/GitHub API Error \[(\d+)\]/i)?.[1]
  if (status === '403') return 'GitHub 暂时拒绝读取技能包，请稍后重试；若持续失败，请检查仓库访问权限或请求额度。'
  if (status === '404') return '技能来源路径或版本不存在，请检查仓库中的技能文件。'
  if (status === '429') return 'GitHub 请求过于频繁，请稍后重试。'
  if (status === '0' || /timed out|timeout/i.test(message)) return '读取技能包超时或连接失败，请检查网络后重试。'
  if (status) return '读取 GitHub 技能包失败，请稍后重试。'
  return message
}

function repositoryUrl(source: string) {
  try {
    const url = new URL(source)
    const [owner, repo] = url.pathname.split('/').filter(Boolean)
    if (url.protocol === 'https:' && url.hostname === 'github.com' && owner && repo) return `https://github.com/${owner}/${repo}`
  } catch {}
  return undefined
}

let initialCatalog: any = null
let initialCatalogExpiresAt = 0
let initialCatalogRequest: Promise<any> | null = null
export function invalidateInitialCatalog() {
  initialCatalog = null
  initialCatalogExpiresAt = 0
  initialCatalogRequest = null
}

function readInitialCatalog() {
  if (initialCatalog && Date.now() < initialCatalogExpiresAt) return Promise.resolve(initialCatalog)
  if (!initialCatalogRequest) {
    const request = api('discover').then(value => {
      if (initialCatalogRequest === request) {
        initialCatalog = value
        initialCatalogExpiresAt = Date.now() + 300_000
      }
      return value
    }).finally(() => {
      if (initialCatalogRequest === request) initialCatalogRequest = null
    })
    initialCatalogRequest = request
  }
  return initialCatalogRequest
}

function PackageDialog({ name, pending, onClose, children }: { name: string, pending: boolean, onClose: () => void, children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  return <dialog ref={dialog} className="dsh-use-dialog dsh-package-dialog" aria-labelledby="dsh-package-heading" onClose={onClose} onCancel={event => { if (pending) event.preventDefault() }}>
    <DialogHeader id="dsh-package-heading" title={name} disabled={pending} onClose={() => dialog.current?.close()} />
    <div className="dsh-package-dialog-body">{children}</div>
  </dialog>
}

export function Catalog({ preview, target, clearPreview, onUseSkill, previewOnly = false, personalOnly = false, onInstalled }: {
  preview: any, target: ModelTarget, clearPreview: () => void, onUseSkill: (selection: SkillDraft) => void,
  previewOnly?: boolean, personalOnly?: boolean, onInstalled?: (record: Installation) => void
}) {
  const { injectionDetails, remoteEvaluateAndCreateExtras, discoverAndDialogPolish, draftEditAndDerive } = useFeatures()
  const [query, setQuery] = useState('')
  const [searchMode, setSearchMode] = useState('auto')
  const [category, setCategory] = useState('')
  const [browseCategory, setBrowseCategory] = useState('')
  const [sort, setSort] = useState('stars')
  const [stars, setStars] = useState(0)
  const [threshold, setThreshold] = useState(0.8)
  const [limit, setLimit] = useState(20)
  const [moreFilters, setMoreFilters] = useState(false)
  const [result, setResult] = useState<any>(() => Date.now() < initialCatalogExpiresAt ? initialCatalog : null)
  const [browseBusy, setBrowseBusy] = useState(false)
  const [browseError, setBrowseError] = useState('')
  const { inventory, error: inventoryError } = useInstallationInventory(!previewOnly)
  const [detail, setDetail] = useState<any>(preview)
  const [packageCopies, setPackageCopies] = useState<Installation[]>([])
  const [packageOpen, setPackageOpen] = useState(Boolean(preview))
  const [packageName, setPackageName] = useState(preview?.name || '')
  const [packageLoading, setPackageLoading] = useState(false)
  const [packageError, setPackageError] = useState('')
  const [packageAction, setPackageAction] = useState<'view' | 'download'>(preview ? 'download' : 'view')
  const [file, setFile] = useState<any>(null)
  const [location, setLocation] = useState<FindingLocation | null>(null)
  const [packageTab, setPackageTab] = useState<'read' | 'source' | 'files'>('read')
  const [copyStatus, setCopyStatus] = useState('')
  const [editing, setEditing] = useState(false)
  const [previewRevision, setPreviewRevision] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [installTargets, setInstallTargets] = useState<{ previewId: string, targets: InstallTarget[], error?: string } | null>(null)
  const [installTarget, setInstallTarget] = useState('')
  const searchController = useRef<AbortController | null>(null)
  const packageController = useRef<AbortController | null>(null)
  const acting = useRef(false)
  const resultVersion = useRef(0)
  useEffect(() => () => searchController.current?.abort(), [])
  useEffect(() => () => { packageController.current?.abort(); packageController.current = null }, [])
  useEffect(() => {
    if (!previewOnly && !result) void browse()
    return () => { resultVersion.current++ }
  }, [previewOnly])
  useEffect(() => {
    if (preview) {
      packageController.current?.abort(); packageController.current = null
      setDetail(preview); setPackageName(preview.name); setPackageError(''); setPackageLoading(false)
      setFile(null); setError(''); setNotice(''); setPackageCopies([]); setPackageAction('download'); setPackageOpen(true)
    }
  }, [preview])
  const previewId = detail?.validation.valid ? detail.previewId : null
  useEffect(() => { setLocation(null); setPackageTab('read'); setCopyStatus(''); setEditing(false) }, [detail?.name, detail?.installationId, detail?.previewId])
  const conversation = preview?.conversation as SkillDraftTarget | undefined
  const forConversation = Boolean(conversation)
  const onlyPersonal = forConversation || personalOnly
  useEffect(() => {
    setInstallTargets(null)
    if (!previewId) return
    const controller = new AbortController()
    void api('install-targets', {}, controller.signal).then(value => {
      if (controller.signal.aborted) return
      setInstallTargets({ previewId, targets: onlyPersonal ? value.targets.filter((item: InstallTarget) => !item.id) : value.targets })
      setInstallTarget(onlyPersonal ? '' : value.currentId)
    }).catch(cause => {
      if (!controller.signal.aborted) setInstallTargets({ previewId, targets: [], error: cause.message })
    })
    return () => controller.abort()
  }, [previewId, onlyPersonal])
  async function act(work: () => Promise<void>) {
    if (acting.current) return
    acting.current = true
    setBusy(true); setError(''); setNotice('')
    try { await work() } catch (error: any) { setError(error.message) }
    finally { acting.current = false; setBusy(false) }
  }
  async function browse(page = 1, filter = browseCategory, refresh = false) {
    const version = ++resultVersion.current
    setBrowseBusy(true); setBrowseError('')
    try {
      if (refresh) invalidateInitialCatalog()
      const value = await (!refresh && !filter && page === 1
        ? readInitialCatalog()
        : api('discover', { page, category: filter, ...(refresh ? { refresh: true } : {}) }))
      if (version === resultVersion.current) setResult(value)
    } catch (e: any) { if (version === resultVersion.current) setBrowseError(catalogReadFailure(e)) }
    finally { if (version === resultVersion.current) setBrowseBusy(false) }
  }
  async function search(page = 1) {
    await act(async () => {
      const version = ++resultVersion.current
      setBrowseBusy(false); setBrowseError('')
      const controller = new AbortController(); searchController.current = controller
      try { setResult(null); const value = await api('search', { q: query, mode: searchMode, sort_by: sort, min_stars: stars, category, threshold, page, limit, includeCandidates: true, sessionId: target.sessionId }, controller.signal); if (!controller.signal.aborted && version === resultVersion.current) setResult(value) }
      catch (e: any) { if (!controller.signal.aborted && version === resultVersion.current) throw new Error(catalogReadFailure(e)) }
      finally { if (searchController.current === controller) searchController.current = null }
    })
  }
  function searchPage(page: number) {
    if (result?.mode === 'auto' && Array.isArray(result.candidates)) {
      setResult({ ...result, page, skills: result.candidates.slice((page - 1) * result.limit, page * result.limit) })
    } else void search(page)
  }
  async function openPackage(name: string, load: (signal: AbortSignal) => Promise<any>, action: 'view' | 'download' = 'view') {
    if (acting.current || packageController.current) return
    const controller = new AbortController()
    packageController.current = controller
    setPackageName(name); setPackageAction(action); setPackageOpen(true); setPackageLoading(true); setPackageError(''); setDetail(null); setFile(null); setPackageCopies([])
    await act(async () => {
      try {
        const value = await load(controller.signal)
        if (!controller.signal.aborted && packageController.current === controller) setDetail(value)
      } catch (e: any) { if (!controller.signal.aborted) setPackageError(packageReadFailure(e)) }
      finally { if (packageController.current === controller) { packageController.current = null; setPackageLoading(false) } }
    })
  }
  function closePackage() {
    packageController.current?.abort(); packageController.current = null
    setPackageOpen(false); setPackageLoading(false); setDetail(null); setFile(null); setPackageCopies([]); clearPreview()
  }
  function viewInstalled(record: Installation) {
    return openPackage(record.name, signal => api('installed', { id: record.id }, signal))
  }
  function openFile(name: string, line?: number) {
    const next = typeof line === 'number' ? { file: name, line } : null
    if (name === 'SKILL.md' && next) {
      setFile(null); setLocation(next)
      if (discoverAndDialogPolish) setPackageTab('source')
      return
    }
    void act(async () => {
      setFile(await api('file', { previewId: detail.previewId, id: detail.installationId, file: name }))
      setLocation(next)
      if (discoverAndDialogPolish) setPackageTab('files')
    })
  }
  const visible = result?.skills || []
  async function copyPackageSource() {
    try {
      await navigator.clipboard.writeText(packageTab === 'files' ? file?.text || detail.source : detail.source)
      setCopyStatus('已复制')
    } catch { setCopyStatus('复制失败，请重试') }
  }
  const packageFiles = detail && <div className="dsh-package-files"><div className="dsh-file-list" role="group" aria-label="选择文件">
    {detail.files.map((name: string) => <button type="button" key={name} aria-pressed={file?.file === name} disabled={busy} onClick={() => openFile(name)}>{name}</button>)}
  </div>{file && <div><h3>{file.file}</h3>{!file.binary && (discoverAndDialogPolish || (injectionDetails && location?.file === file.file))
    ? <PackageSource source={file.text} file={file.file} line={location?.file === file.file ? location?.line : undefined} />
    : <pre>{file.binary ? '二进制文件' : file.text}</pre>}{file.truncated && <p>仅显示前 256 KiB。</p>}</div>}</div>
  function inspect(skill: any, copies: Installation[], action: 'view' | 'download' = 'view') {
    if (acting.current || packageController.current) return
    if (action === 'view' && copies.length === 1) return viewInstalled(copies[0])
    if (action === 'view' && copies.length > 1) {
      setDetail(null); setPackageName(skill.skill_name); setPackageError(''); setFile(null)
      setNotice(''); setError(''); setPackageCopies(copies); setPackageAction('view'); setPackageOpen(true)
      return
    }
    return openPackage(skill.skill_name, signal => api('inspect', { url: skill.skill_url, catalog: skill }, signal), action)
  }
  const native = (value: any) => value?.effective ? value.modelInvocable || value.userInvocable ? 'DSH 可直接调用' : '已安装，当前预设禁用调用' : value?.available ? '存在同名覆盖' : '已安装'
  const targetOptions = installTargets?.previewId === previewId ? installTargets : null
  const destination = targetOptions?.targets.find(item => item.id === installTarget)
  async function install() {
    if (!destination || !previewId) return
    await act(async () => {
      const args = destination.id ? { previewId, libraryId: destination.id } : { previewId, scope: 'user' }
      const value = await api('install', args)
      const graphUpdate = value.reused ? null : { connection: value.connection, libraryName: value.libraryName }
      setDetail({ ...detail, previewId: null, installationId: value.id, native: value.native, record: value, graphUpdate })
      onInstalled?.(value)
      const installed = value.reused ? `已复用「${value.libraryName}」中的同源技能。` : `已安装到「${value.libraryName}」。`
      if (!conversation) setNotice(installed)
      if (value.connectionWarning) setError(`技能库刷新失败：${value.connectionWarning}`)
      notifyInstallationsChanged(value.connection)
    })
  }
  async function addToConversation() {
    if (!conversation || !detail?.installationId) return
    const { sourcePath, skillId, sessionId } = conversation
    await act(async () => {
      const value = await api('skill-draft', { sourcePath, skillId, sessionId, preview: false })
      if (!value.ready) throw new Error(value.message || '此技能暂时无法添加到目标对话。')
      onUseSkill(value)
      closePackage()
    })
  }
  const savedToManaged = detail?.record?.scope === 'managed' && !detail.native?.effective
  const installation = detail && (detail.previewId ? <div className="dsh-package-install">
    {!detail.validation.valid ? <p>此技能包无法安装。</p> :
      targetOptions?.error ? <p role="alert">{targetOptions.error}</p> :
      targetOptions ? <label className="dsh-install-target"><span>安装到</span>
        {targetOptions.targets.length > 1 ? <Select aria-label="安装到" value={installTarget} disabled={busy} onValueChange={setInstallTarget}>
          {targetOptions.targets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select> : <strong>{destination?.name}</strong>}
      </label> : <p role="status">正在读取技能库…</p>}
    <button type="button" className="primary-button" disabled={busy || editing || !destination || !detail.validation.valid} onClick={() => void install()}>确认安装</button>
  </div> : conversation && detail.installationId ? <div className="dsh-package-install">
    <p role="status">{detail.record.reused ? '已复用个人技能库中的同源技能。' : '已安装到个人技能库。'}</p>
    <p>添加技能后会打开对话草稿。检查内容后发送，即可继续任务。</p>
    <button type="button" className="primary-button" disabled={busy} onClick={() => void addToConversation()}>添加到对话草稿</button>
  </div> : null)
  return <>
    {!previewOnly && <main className="dsh-page dsh-discover-page"><h1>发现下一项能力</h1>
    <form className="dsh-search" onSubmit={e => { e.preventDefault(); void search() }}>
      <div className="dsh-search-row">
        <label className="dsh-search-input"><Search size={16} aria-hidden="true" /><input aria-label="搜索技能" placeholder="搜索技能或描述任务" required value={query} onChange={e => setQuery(e.target.value)} /></label>
        <button className="primary-button" disabled={busy}>搜索</button>
        {busy && searchController.current && <button type="button" onClick={() => searchController.current?.abort()}>取消检索</button>}
      </div>
      <div className="dsh-filters-bar" role="group" aria-label="筛选条件">
        <label className="dsh-filter-item"><span>分类</span><Select compact aria-label="技能分类" value={category} onValueChange={value => {
          setCategory(value)
          if (!query.trim()) { setBrowseCategory(value); void browse(1, value) }
        }}><option value="">全部</option>{categories.map(item => <option key={item} value={item}>{item}</option>)}</Select></label>
        <label className="dsh-filter-item"><span>排序</span><Select compact aria-label="排序" title={sort === 'stars' ? '按来源仓库星标从高到低排序' : sort === 'recent' ? '按最近更新排序' : '相关性优先，同等匹配优先仓库星标'} value={sort} onValueChange={setSort}><option value="stars">星标</option><option value="relevance">相关度</option>{searchMode === 'keyword' && <option value="recent">最近</option>}</Select></label>
        {(() => {
          const activeCount = (searchMode !== 'auto' ? 1 : 0) + (stars > 0 ? 1 : 0) + (limit !== 20 ? 1 : 0) + (searchMode === 'vector' && threshold !== 0.8 ? 1 : 0)
          return <button type="button" className="dsh-filter-toggle" aria-expanded={moreFilters} onClick={() => setMoreFilters(open => !open)}>
            <SlidersHorizontal size={13} strokeWidth={1.9} aria-hidden="true" />
            <span>更多筛选</span>
            {activeCount > 0 && <em className="dsh-filter-badge">{activeCount}</em>}
          </button>
        })()}
      </div>
      {moreFilters && <div className="dsh-filters-advanced" role="group" aria-label="更多筛选条件">
        <label className="dsh-filter-item"><span>检索方式</span><Select compact aria-label="检索方式" value={searchMode} onValueChange={value => { setSearchMode(value); if (value !== 'keyword' && sort === 'recent') setSort('stars') }}><option value="auto">智能检索</option><option value="keyword">关键词</option><option value="vector">语义</option></Select></label>
        <label className="dsh-filter-item dsh-filter-number"><span>最低星标</span><input aria-label="最低星标" type="number" min="0" value={stars} onChange={e => setStars(Number(e.target.value))} /></label>
        <label className="dsh-filter-item"><span>每页</span><Select compact aria-label="每页显示" value={limit} onValueChange={value => setLimit(Number(value))}>{[5, 10, 20, 50].map(n => <option key={n} value={n}>{n}</option>)}</Select></label>
        {searchMode === 'vector' && <label className="dsh-filter-item dsh-filter-number"><span>相似度</span><input aria-label="相似度阈值" type="number" min="0" max="1" step="0.05" value={threshold} onChange={e => setThreshold(Number(e.target.value))} /></label>}
      </div>}
    </form>
    {browseBusy && !result && <><p role="status">正在读取 SkillNet 技能…</p><div className="dsh-catalog" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <div className="dsh-card dsh-catalog-placeholder" key={i}><span /><span /><span /></div>)}</div></>}
    {browseError && <div className="error-banner" role="alert">{browseError} <button disabled={browseBusy} onClick={() => void browse(result?.page || 1, browseCategory, true)}>重试</button></div>}
    {result?.warnings?.length > 0 && <div className="dsh-search-feedback" role="status"><Info size={16} aria-hidden="true" /><span>{result.warnings.join(' ')}{result.skills.length > 0 && ' 已保留已获取的匹配结果。'}</span></div>}
    {result && <>
      <div className="dsh-row dsh-catalog-heading"><h2>{result.browse ? '浏览技能' : '搜索结果'}</h2>{result.browse && <span>{browseCategory || '按来源仓库星标排序'}</span>}<span>{Array.isArray(result.candidates) ? `找到 ${result.candidateCount} 项，第 ${result.page} 页（当前 ${visible.length} 项）` : `${result.mode === 'keyword' ? `第 ${result.page} 页 / ` : ''}${visible.length} 项`}</span>
        {result.browse && <button type="button" className="dsh-catalog-refresh" disabled={busy || browseBusy} title="重新获取目录列表" onClick={() => void browse(result.page || 1, browseCategory, true)}><RefreshCw size={13} strokeWidth={1.9} className={browseBusy ? 'dsh-progress-icon' : undefined} aria-hidden="true" /><span>刷新</span></button>}
        {!result.browse && <button disabled={busy || browseBusy} onClick={() => { setQuery(''); setCategory(''); setBrowseCategory(''); void browse(1, '') }}>返回浏览</button>}{(result.mode === 'keyword' || Array.isArray(result.candidates)) && <><button disabled={busy || browseBusy || result.page <= 1} onClick={() => result.browse ? void browse(result.page - 1) : searchPage(result.page - 1)}>上一页</button><button disabled={busy || browseBusy || (Array.isArray(result.candidates) ? result.page * result.limit >= result.candidates.length : !(result.hasMore ?? result.skills.length >= result.limit))} onClick={() => result.browse ? void browse(result.page + 1) : searchPage(result.page + 1)}>下一页</button></>}</div>
      {!result.skills.length && <p role="status">{result.hasMore ? '本页暂无可用技能，可继续查看下一页。' : result.browse ? '暂无可浏览的技能，可输入任务搜索。' : '没有找到匹配的技能，试试调整搜索内容或筛选条件。'}</p>}
      <div className="dsh-catalog">{visible.map((skill: any) => {
        const repository = repositoryUrl(skill.skill_url)
        const source = <><FolderGit2 size={15} aria-hidden="true" /><span>{skill.repo_name || '来源仓库'}</span></>
        const copies = installationsFrom(inventory?.records || [], skill.skill_url)
        return <article className="dsh-card" key={skill.skill_url}>
        <header className="dsh-catalog-card-heading"><h2>{skill.skill_name}</h2>{discoverAndDialogPolish && skill.category && <span className="dsh-card-category">{skill.category}</span>}</header>
        <p className="dsh-catalog-description">{skill.skill_description}</p>
        <div className="dsh-catalog-meta">{repository ? <a className="dsh-catalog-repository" href={repository} target="_blank" rel="noreferrer" title={skill.repo_name}>{source}</a> : <span className="dsh-catalog-repository" title={skill.repo_name}>{source}</span>}<span className="dsh-catalog-stars" title={discoverAndDialogPolish ? Number(skill.stars ?? 0).toLocaleString('en-US') : '来源仓库星标'}><Star size={15} fill="currentColor" strokeWidth={1.6} aria-hidden="true" />{discoverAndDialogPolish ? starLabel(Number(skill.stars ?? 0)) : skill.stars}</span></div>
        {copies.length > 0 && <div className="dsh-evaluation dsh-installed-locations"><span>已安装于</span>
          {copies.map(record => <span key={record.id} title={record.path}>{installationLocation(record, inventory?.libraries || [])}</span>)}
        </div>}
        <footer className="dsh-catalog-footer">
          {Object.keys(skill.evaluation || {}).some(key => evaluationNames[key]) && <details className="dsh-catalog-assessment">
            <summary><ListChecks size={14} aria-hidden="true" /><span>目录已有评估</span><ChevronDown size={14} aria-hidden="true" /></summary>
            <p className="dsh-catalog-assessment-source">来自 SkillNet 目录</p>
            <div className="dsh-evaluation">{Object.entries(skill.evaluation).filter(([key]) => evaluationNames[key]).map(([key, value]) => <span key={key}>{evaluationNames[key]} <EvaluationLevel value={value as string | { level?: string }} /></span>)}</div>
          </details>}
          <div className="dsh-catalog-actions"><button type="button" aria-disabled={busy} onClick={() => void inspect(skill, copies)}>{copies.length ? '查看已安装' : '查看'}</button><button type="button" className="dsh-catalog-download" aria-disabled={busy} onClick={() => void inspect(skill, copies, 'download')}>{copies.length ? '安装' : '下载'}</button></div>
        </footer>
      </article>})}</div>
    </>}
    {!packageOpen && <>{busy && <p role="status">正在处理…</p>}{error && <p className="error-banner" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}</>}
    {inventoryError && <p className="error-banner" role="alert">读取安装记录失败。{inventoryError}</p>}
    {inventory?.warnings.map(warning => <p key={warning} role="status">{warning}</p>)}
    </main>}
    {packageOpen && <PackageDialog name={detail?.name || packageName} pending={busy && !packageLoading} onClose={closePackage}>
      {packageLoading && <p role="status">正在读取技能包…</p>}
      {packageError && <p className="error-banner" role="alert">{packageError}</p>}
      {busy && !packageLoading && <p role="status">正在处理…</p>}{error && <p className="error-banner" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
      {packageCopies.length > 0 && <section aria-label="选择安装位置">
        {packageCopies.map(record => <div className="dsh-row" key={record.id}>
          <button type="button" disabled={busy} onClick={() => void viewInstalled(record)}>{installationLocation(record, inventory?.libraries || [])}</button>
          <span className="dsh-path">{record.path}</span>
        </div>)}
      </section>}
    {detail && <section className="dsh-package" aria-label="技能包内容">
      {(detail.url || detail.record?.url || (detail.installationId && !savedToManaged)) && <div className="dsh-package-meta-bar">
        {detail.url && <a href={detail.url} target="_blank" rel="noreferrer">原仓库 ↗</a>}
        {detail.installationId && !savedToManaged && <span className="dsh-native-status" data-state={detail.native?.effective && (detail.native.modelInvocable || detail.native.userInvocable) ? 'ready' : detail.native?.available ? 'restricted' : 'missing'}>{native(detail.native)}</span>}
        {detail.record?.url && <InstalledSkillUpdate key={detail.record.id} record={detail.record} libraries={inventory?.libraries || []}
          onUpdated={async record => { setDetail(await api('installed', { id: record.id })); setFile(null) }} />}
      </div>}
      {conversation && <p className="dsh-package-context">来源技能库「{conversation.libraryName}」 · 目标对话「{conversation.sessionTitle}」</p>}
      {packageAction === 'download' && installation}
      {detail.graphUpdate && <GraphUpdateLink {...detail.graphUpdate} onOpen={closePackage} />}
      {injectionDetails && <InjectionDetails scan={detail.security_scan} onLocate={({ file, line }) => openFile(file, line)} />}
      {[...detail.validation.errors, ...detail.validation.warnings].map((message: string, i: number) => <p role="status" key={i}>{message}</p>)}
      {((draftEditAndDerive && detail.draft && detail.previewId) || (remoteEvaluateAndCreateExtras && detail.previewId && detail.validation.valid)) && !editing && <div className="dsh-package-tools">
        {draftEditAndDerive && detail.draft && detail.previewId && <button type="button" disabled={busy} onClick={() => setEditing(true)}>编辑</button>}
        {remoteEvaluateAndCreateExtras && detail.previewId && detail.validation.valid && <PreviewEvaluation key={`${detail.previewId}:${previewRevision}`} previewId={detail.previewId} target={target}
          draft={detail.draft === true} confirmInitially={detail.evaluate === true}
          renderReport={task => <EvaluationReport task={task} onLocate={({ file, line }) => openFile(file, line)} />} />}
      </div>}
      {editing ? <DraftEditor source={detail.source} busy={busy} onCancel={() => setEditing(false)}
        onSave={source => void act(async () => {
          const value = await api('preview-update', { previewId: detail.previewId, source })
          if (!value) return
          setDetail(value); setFile(null); setLocation(null); setEditing(false); setPreviewRevision(revision => revision + 1)
        })} /> : discoverAndDialogPolish ? <div className="dsh-package-viewer">
        <div className="dsh-package-tabs">
          <div className="dsh-package-tab-group" role="group" aria-label="浏览技能包">
            {([['read', '说明'], ['source', '源码'], ['files', `文件 (${detail.files.length})`]] as const)
              .map(([tab, label]) => <button type="button" key={tab} aria-pressed={tab === packageTab} onClick={() => { setPackageTab(tab); setCopyStatus('') }}>{label}</button>)}
          </div>
          <button type="button" className="dsh-package-copy" onClick={() => void copyPackageSource()}>{copyStatus || '复制'}</button>
        </div>
        <div className="dsh-package-viewer-body">
          {packageTab === 'read' && <MarkdownPreview source={detail.source} />}
          {packageTab === 'source' && <PackageSource source={detail.source} file="SKILL.md" line={injectionDetails && location?.file === 'SKILL.md' ? location.line : undefined} />}
          {packageTab === 'files' && packageFiles}
        </div>
      </div> : <>
        {injectionDetails && location?.file === 'SKILL.md' ? <PackageSource source={detail.source} file="SKILL.md" line={location.line} /> : <pre>{detail.source}</pre>}
        <details open={injectionDetails && location?.file !== 'SKILL.md' && Boolean(location) ? true : undefined}><summary><ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" /><span>技能包文件</span></summary>{packageFiles}</details>
      </>}
      {detail.catalog?.evaluation && <details className="dsh-package-assessment"><summary><ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" /><span>目录已有评估</span></summary><div className="dsh-package-assessment-list">{Object.entries(detail.catalog.evaluation).filter(([key]) => evaluationNames[key]).map(([key, value]: [string, any]) => <section key={key}><h3>{evaluationNames[key]} <EvaluationLevel value={value} /></h3><p>{value.reason}</p></section>)}</div></details>}
      {packageAction === 'view' && installation}
    </section>}
    </PackageDialog>}
  </>
}
