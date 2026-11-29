import React from 'react'
import type { Skill } from './upstream/src/data'

export function pickGraphSkill(selected: string[], id: string) {
  if (selected.includes(id)) return selected.filter(item => item !== id)
  return selected.length < 5 ? [...selected, id] : selected
}

export function GraphCompose({ selected, skills, onChange, onCancel, onAdd }: {
  selected: string[], skills: Skill[], onChange: (ids: string[]) => void, onCancel: () => void, onAdd: () => void,
}) {
  function move(index: number, delta: number) {
    const next = [...selected]
    ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
    onChange(next)
  }
  return <div className="dsh-graph-compose">
    {selected.length > 0 && <ol>{selected.map((id, index) => <li key={id}>
      {skills.find(skill => skill.id === id)?.name || id}
      <button type="button" aria-label="提前" disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
      <button type="button" aria-label="移后" disabled={index === selected.length - 1} onClick={() => move(index, 1)}>↓</button>
    </li>)}</ol>}
    {selected.length < 2 && <span>选择 2 至 5 个技能。</span>}
    <button type="button" disabled={selected.length < 2} onClick={onAdd}>添加到对话</button>
    <button type="button" onClick={onCancel}>取消</button>
  </div>
}
