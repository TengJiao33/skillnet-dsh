import { useEffect, useId, useRef, useState } from 'react'
import { AlertCircle, Bot, Braces, Check, ChevronRight, ExternalLink, Globe, Layers, Loader2, Route } from 'lucide-react'
import { api } from './api'
import { invalidateInitialCatalog } from './pages'
import { Select } from './Select'
import { useFeatures } from './features'
import { DiagnosticCheck } from './SettingsDiagnostics'
import { PluginUpdateCard } from './PluginUpdate'
import { upstreamGitHub } from './WorkbenchPolish'
import { embeddingPresets, embeddingSummary, matchSavedPreset, sameEmbeddingOrigin, settingsUpdated } from './embeddingPresets'
import type { EmbeddingPreset } from './embeddingPresets'

type SettingField = readonly [key: string, label: string, secret?: true]
type SettingGroup = readonly [string, string, readonly SettingField[]]
const primaryGroup: SettingGroup = ['向量模型', '建图必需', [['embedding_base_url', '接口地址'], ['embedding_model', '模型'], ['embedding_api_key', 'API 密钥', true]]]
const advancedGroups: readonly SettingGroup[] = [
  ['独立模型 API', '高级', [['base_url', 'OpenAI 兼容接口地址'], ['model', '模型'], ['api_key', 'API 密钥', true]]],
  ['独立路由 API', '高级', [['explorer_base_url', 'DeepSeek Messages 接口地址'], ['explorer_model', '模型'], ['explorer_api_key', 'API 密钥', true]]],
  ['GitHub 与目录服务', '可选', [['github_token', 'GitHub Token', true], ['github_mirror', 'GitHub 下载镜像'], ['skillnet_api_url', 'SkillNet 目录服务地址']]],
]
const advancedKeys = [...advancedGroups.flatMap(([, , items]) => items.map(([key]) => key)), 'json_mode']
const groupIcons: Record<string, typeof Layers> = {
  '向量模型': Layers,
  '独立模型 API': Bot,
  '独立路由 API': Route,
  'GitHub 与目录服务': Globe,
}
const requiredDependencies = new Set(['graph', 'dsh'])
const dependencies: Record<string, string> = { graph: '图谱组件', dsh: 'DSH 探索器' }
type Fields = Record<string, { value: string | boolean | null, source: string }>
type SettingsData = { fields: Fields, checks: { dependencies: Record<string, boolean> } }

export function Settings({ active }: { active: boolean }) {
  const { settingsDiagnostics, workbenchPolish } = useFeatures()
  const id = useId()
  const [settings, setSettings] = useState<SettingsData | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [clearSecrets, setClearSecrets] = useState<string[]>([])
  const [message, setMessage] = useState<{ error: boolean, text: string } | null>(null)
  const [readRevision, setReadRevision] = useState(0)
  const [reading, setReading] = useState(true)
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const saveButton = useRef<HTMLButtonElement>(null)
  const dirty = Object.keys(values).length > 0 || clearSecrets.length > 0
  useEffect(() => {
    if (!active || dirty || saving.current) return
    const controller = new AbortController()
    setReading(true)
    setMessage(null)
    void api('settings', {}, controller.signal).then(data => {
      if (!controller.signal.aborted) setSettings(data)
    }).catch(error => {
      if (!controller.signal.aborted) setMessage({ error: true, text: error.message })
    }).finally(() => {
      if (!controller.signal.aborted) setReading(false)
    })
    return () => controller.abort()
    // Reload clean forms on entry. An edit or save must not trigger a read.
  }, [active, readRevision])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving.current || reading || !settings) return
    saving.current = true
    setBusy(true)
    setMessage(null)
    try {
      const submitted = Object.fromEntries(Object.entries(values).filter(([key]) => !clearSecrets.includes(key)))
      const updated: SettingsData = await api('settings', { values: submitted, clearSecrets })
      if (updated.fields.skillnet_api_url?.value !== settings.fields.skillnet_api_url?.value) invalidateInitialCatalog()
      setSettings(updated)
      setValues({})
      setClearSecrets([])
      setMessage({ error: false, text: '已保存。' })
      window.dispatchEvent(new CustomEvent(settingsUpdated))
    } catch (error: any) { setMessage({ error: true, text: error.message }) }
    finally { saving.current = false; setBusy(false) }
  }

  const disabled = busy || reading || !settings
  const setValue = (key: string, value: string) => {
    setValues(previous => {
      if (key !== 'embedding_base_url') return { ...previous, [key]: value }
      const current = previous[key] ?? String(settings?.fields[key]?.value ?? '')
      return { ...previous, [key]: value, ...(!sameEmbeddingOrigin(current, value) && { embedding_api_key: '' }) }
    })
    setMessage(null)
  }
  function fillPreset(preset: EmbeddingPreset) {
    setValue('embedding_base_url', preset.baseUrl)
    setValue('embedding_model', preset.model)
  }
  const currentEmbeddingUrl = values.embedding_base_url ?? String(settings?.fields.embedding_base_url?.value ?? '')
  const currentEmbeddingModel = values.embedding_model ?? String(settings?.fields.embedding_model?.value ?? '')
  const activeEmbeddingPreset = matchSavedPreset(currentEmbeddingUrl, currentEmbeddingModel)
  const embeddingConfigured = embeddingSummary(settings).configured
  const siliconFlowPreset = embeddingPresets[0]
  const missingDependencies = settings
    ? Object.entries(settings.checks.dependencies).filter(([name, found]) => requiredDependencies.has(name) && !found)
    : []
  const hasCustomAdvanced = Boolean(settings && advancedKeys.some(key => {
    const field = settings.fields[key]
    if (!field || field.source === 'default') return false
    if (key === 'json_mode') return field.value && field.value !== 'auto'
    return Boolean(field.value)
  }))

  const renderGroup = ([label, kind, items]: SettingGroup, wide = false) => {
    const Icon = groupIcons[label] || Layers
    const isPrimary = label === '向量模型'
    return <section className={`dsh-card${wide ? ' is-wide' : ''}`} key={label}>
    <header>
      <div className="dsh-settings-card-title">
        <span className="dsh-settings-card-icon" data-primary={isPrimary ? 'true' : undefined} aria-hidden="true">
          <Icon size={15} strokeWidth={1.85} />
        </span>
        <h2>{label}</h2>
        <span className="dsh-settings-badge" data-tone={isPrimary ? (embeddingConfigured ? 'ready' : 'required') : undefined}>{kind}</span>
      </div>
      {settingsDiagnostics && active && (label === '独立模型 API' || isPrimary) && <DiagnosticCheck kind={isPrimary ? 'embedding' : 'llm'} disabled={disabled || dirty} compact />}
    </header>
    {label === '向量模型' && <div className="dsh-settings-preset-row">
      <div className="dsh-settings-presets" role="group" aria-label="向量服务预设">
        {embeddingPresets.filter(preset => preset.id !== 'custom').map(preset => <button type="button" key={preset.id}
          aria-pressed={activeEmbeddingPreset === preset.id}
          disabled={disabled} onClick={() => fillPreset(preset)}>
          <span>{preset.label}</span>
          {preset.badge && <small data-kind={preset.id}>{preset.badge}</small>}
        </button>)}
      </div>
      {(activeEmbeddingPreset === null || activeEmbeddingPreset === 'siliconflow') && <a className="dsh-settings-preset-link"
        href={siliconFlowPreset.consoleUrl} target="_blank" rel="noreferrer">获取免费密钥<ExternalLink size={12} strokeWidth={1.9} aria-hidden="true" /></a>}
    </div>}
    <div className={wide ? 'dsh-settings-fields-grid' : 'dsh-settings-fields-stack'}>
      {items.map(([key, name, secret]) => {
        const fieldId = id + '-' + key
        const field = settings?.fields[key]
        const defaultCatalog = key === 'skillnet_api_url' && field?.source === 'default'
        const configured = secret && field?.value === true
        const clearing = clearSecrets.includes(key)
        const originChanged = key === 'embedding_api_key' && !!values.embedding_base_url &&
          !sameEmbeddingOrigin(String(settings?.fields.embedding_base_url?.value ?? ''), values.embedding_base_url)
        const placeholder = originChanged ? '请填写对应服务的 API 密钥' : configured ? '已配置，留空保留' : key === 'skillnet_api_url' ? '留空使用默认目录服务' : undefined
        return <div className={`dsh-settings-field${wide && secret && label === '向量模型' ? ' is-full' : ''}`} key={key}>
          <label htmlFor={fieldId}>{name}</label>
          <input id={fieldId} type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'}
            disabled={disabled || clearing} value={values[key] ?? (secret || defaultCatalog ? '' : String(field?.value ?? ''))}
            placeholder={placeholder} onChange={event => setValue(key, event.target.value)} />
          {key === 'github_mirror' && <small>用于匿名下载失败后的回退。</small>}
          {configured && <label className="dsh-clear"><input type="checkbox" disabled={disabled} checked={clearing}
            onChange={event => { setMessage(null); setClearSecrets(previous => event.target.checked ? [...previous, key] : previous.filter(item => item !== key)) }} />清除已保存的密钥</label>}
        </div>
      })}
    </div>
  </section>
  }

  return <main className="dsh-page dsh-settings-page" hidden={!active}>
    <header className="dsh-settings-head">
      <div>
        <h1>设置</h1>
        <p>默认直接使用 DSH 当前模型；建图前需配置向量模型，其余功能开箱即用。</p>
      </div>
      {settingsDiagnostics && active && <DiagnosticCheck kind="network" disabled={disabled || dirty} />}
    </header>
    {missingDependencies.length > 0 && <div className="dsh-settings-toolbar">
      <div className="dsh-checks" aria-label="依赖状态">{missingDependencies.map(([name]) =>
        <span key={name} data-ready={false}>{dependencies[name] || name} 未安装</span>)}</div>
    </div>}
    <form onSubmit={save}>
      <div className="dsh-settings-primary">
        {renderGroup(primaryGroup, true)}
      </div>
      <details className="dsh-settings-advanced">
        <summary>
          <ChevronRight size={15} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" />
          <span className="dsh-settings-advanced-title">高级设置</span>
          <span className="dsh-settings-advanced-note">独立模型接口、下载镜像与结构化输出</span>
          {hasCustomAdvanced && <span className="dsh-settings-advanced-tag">已自定义</span>}
        </summary>
        <div className="dsh-settings-advanced-body">
          <div className="dsh-settings-grid">
            {advancedGroups.map((group, index) => renderGroup(group, index === advancedGroups.length - 1))}
          </div>
          <div className="dsh-settings-protocol">
            <label><span className="dsh-settings-protocol-label"><Braces size={14} strokeWidth={1.85} aria-hidden="true" />结构化输出</span><Select aria-label="结构化输出" disabled={disabled} value={values.json_mode ?? String(settings?.fields.json_mode?.value ?? 'auto')} onValueChange={value => setValue('json_mode', value)}>
              <option value="auto">自动</option><option value="on">严格 JSON Schema</option><option value="off">关闭协议参数</option>
            </Select></label>
          </div>
        </div>
      </details>
      <footer className="dsh-settings-footer" data-dirty={dirty ? 'true' : undefined}>
        <div className="dsh-settings-status">
          {message?.error ? <span role="alert"><AlertCircle size={15} aria-hidden="true" />{message.text}</span>
            : <span role="status">{busy ? <><Loader2 size={15} className="dsh-progress-icon" aria-hidden="true" />正在保存…</>
              : message ? <><Check size={15} aria-hidden="true" />{message.text}</>
                : reading ? '正在读取设置…' : dirty ? '有未保存的修改' : ''}</span>}
        </div>
        {!dirty && message?.error && <button type="button" onClick={() => setReadRevision(value => value + 1)}>重新读取</button>}
        {dirty && <button type="button" disabled={disabled} onClick={() => {
          setValues({}); setClearSecrets([]); setMessage({ error: false, text: '已放弃修改。' }); saveButton.current?.focus()
        }}>放弃修改</button>}
        <button ref={saveButton} type="submit" className="primary-button" disabled={disabled}>保存设置</button>
      </footer>
    </form>
    <PluginUpdateCard />
    {workbenchPolish && <p className="dsh-settings-source"><a href={upstreamGitHub} target="_blank" rel="noreferrer">SkillNet GitHub</a></p>}
  </main>
}
