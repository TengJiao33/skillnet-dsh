import React, { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { api } from './api'
import type { ProfileScenario } from './upstream/src/data'

type Validation = { valid: boolean, errors: string[], warnings: string[] }

export function ValidationDetails({ value }: { value: Validation | null }) {
  const messages = [...(value?.errors || []), ...(value?.warnings || [])]
  if (!messages.length) return null
  return <details className="dsh-injection-details">
    <summary><ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" /><span>结构提示（{messages.length}）</span></summary>
    <ul>{messages.map((message, index) => <li key={index}>{message}</li>)}</ul>
  </details>
}

export function SkillValidation({ libraryId, skillId, source }: { libraryId: string, skillId: string, source: string }) {
  const [value, setValue] = useState<Validation | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setValue(null)
    void api('skill-validation', { libraryId, skillId }, controller.signal).then(result => {
      if (!controller.signal.aborted) setValue(result)
    }).catch(() => {})
    return () => controller.abort()
  }, [libraryId, skillId, source])
  return <ValidationDetails value={value} />
}

export function ProfileScenarios({ scenarios, onFocus }: { scenarios?: ProfileScenario[], onFocus: (line: number) => void }) {
  if (!scenarios?.length) return null
  return <section className="profile-group">
    <h4>使用场景</h4>
    {scenarios.map((scenario, index) => <section key={index} className="profile-scenario">
      <strong>{scenario.name}</strong>
      {([['前置条件', scenario.before], ['产出', scenario.after]] as const).map(([label, fields]) => fields.length > 0 &&
        <div key={label}>
          <small>{label}</small>
          {fields.map((field, fieldIndex) => <div className="profile-item" key={fieldIndex}>
            <span>{field.text}</span>
            {[...new Set(field.evidence.map(citation => citation.line))].map(line =>
              <button key={line} type="button" title={`查看源码第 ${line} 行`} onClick={() => onFocus(line)}>L{line}</button>)}
          </div>)}
        </div>)}
    </section>)}
  </section>
}
