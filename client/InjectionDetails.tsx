import React, { useEffect, useId, useRef } from 'react'
import { ChevronRight } from 'lucide-react'
import { sourceLines } from './upstream/src/data'

export type FindingLocation = { file: string, line: number }
type Finding = FindingLocation & { rule_id: string, severity: string, excerpt: string, message: string, message_zh?: string }
type Scan = { count?: number, complete?: boolean, findings?: Finding[], scan_issues?: Array<{ file: string, reason: string }> }

export function InjectionDetails({ scan, onLocate }: { scan?: Scan, onLocate?: (location: FindingLocation) => void }) {
  if (!scan || !scan.count || !scan.findings?.length) return null
  return <details className="dsh-injection-details">
    <summary><ChevronRight size={14} strokeWidth={1.9} className="dsh-disclosure-chevron" aria-hidden="true" /><span>{`检测到 ${scan.count} 处需留意的内容`}</span></summary>
    <ul>
      {scan.findings.map((finding, index) => {
        const location = `${finding.file}:${finding.line}`
        return <li key={index}>
          {onLocate ? <button type="button" onClick={() => onLocate(finding)}>{location}</button> : <code>{location}</code>}
          {' '}{finding.message_zh || finding.message} <small>{finding.rule_id}</small>
          {finding.excerpt && <code className="dsh-injection-excerpt">{finding.excerpt}</code>}
        </li>
      })}
    </ul>
  </details>
}

export function PackageSource({ source, file, line }: { source: string, file: string, line?: number }) {
  const title = useId()
  const highlighted = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!highlighted.current) return
    highlighted.current.scrollIntoView({ block: 'nearest' })
    highlighted.current.focus({ preventScroll: true })
  }, [file, line, source])
  return <pre className="dsh-package-source" aria-label={file}>
    {sourceLines(source).map((text, index) => {
      const active = index + 1 === line
      return <span translate="no" key={index} id={`${title}-${index + 1}`} className={active ? 'is-highlighted' : undefined}
        ref={active ? highlighted : undefined} tabIndex={active ? -1 : undefined}>
        <span aria-hidden="true">{index + 1}</span>{text || ' '}
      </span>
    })}
  </pre>
}
