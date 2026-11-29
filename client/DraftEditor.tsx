import React, { useState } from 'react'

export function DraftEditor({ source, busy, onSave, onCancel }: {
  source: string, busy: boolean, onSave: (source: string) => void, onCancel: () => void
}) {
  const [content, setContent] = useState(source)
  return <section className="dsh-draft-editor">
    <label>SKILL.md<textarea aria-label="编辑 SKILL.md" value={content} rows={12} autoFocus disabled={busy}
      onChange={event => setContent(event.target.value)} /></label>
    <div className="dsh-row">
      <button type="button" disabled={busy || content === source} onClick={() => onSave(content)}>保存修改</button>
      <button type="button" disabled={busy} onClick={onCancel}>取消</button>
    </div>
  </section>
}
