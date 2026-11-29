import type { Dataset, Skill } from './upstream/src/data'
import { skillShortName } from './upstream/src/data'

export type Point = { x: number, y: number }
export const graphWidth = 680
export const graphHeight = 460
export const allGraphLimit = 60

export function graphLabel(skill: Skill) {
  const width = (character: string) => /^[\x00-\x7F]$/.test(character) ? 1 : 2
  const wrap = (text: string) => {
    let prefix = '', size = 0
    for (const character of text) {
      size += width(character)
      if (size > 18) break
      prefix += character
    }
    if (prefix.length === text.length) return [prefix, '']
    const space = prefix.lastIndexOf(' ')
    const split = space > 0 && space >= prefix.length / 3 ? space : prefix.length
    return [text.slice(0, split), text.slice(split).trimStart()]
  }
  const [first, rest] = wrap(skillShortName(skill))
  if (!rest) return [first]
  const [second, overflow] = wrap(rest)
  return [first, overflow ? second.slice(0, -1).trimEnd() + '…' : second]
}

export function allGraphLayout(dataset: Dataset, selectedSkillId: string) {
  const neighbors = new Map<string, string[]>()
  for (const { source, target } of dataset.relations) {
    if (!neighbors.has(source)) neighbors.set(source, [])
    if (!neighbors.has(target)) neighbors.set(target, [])
    neighbors.get(source)!.push(target)
    neighbors.get(target)!.push(source)
  }
  const byId = new Map(dataset.skills.map(skill => [skill.id, skill]))
  const seen = new Set<string>()
  const groups: string[][] = []
  const single: string[] = []
  for (const id of [selectedSkillId, ...byId.keys()]) {
    if (!byId.has(id) || seen.has(id)) continue
    seen.add(id)
    if (!neighbors.has(id)) { single.push(id); continue }
    const group = [id]
    for (const node of group) {
      for (const next of neighbors.get(node) || []) {
        if (seen.has(next)) continue
        seen.add(next); group.push(next)
      }
    }
    groups.push(group)
  }
  const selectedIsIsolated = single.includes(selectedSkillId)
  const positions = new Map<string, Point>()
  let y = 44
  const columns = 5
  const place = (ids: string[], limit: number) => {
    const visible = ids.slice(0, Math.max(0, limit - positions.size))
    if (!visible.length) return
    visible.forEach((id, index) => positions.set(id, { x: 68 + (index % columns) * 136, y: y + Math.floor(index / columns) * 76 }))
    y += Math.ceil(visible.length / columns) * 76
  }
  for (const group of groups) place(group, allGraphLimit - Number(selectedIsIsolated))
  const isolationLabelY = single.length && positions.size < allGraphLimit ? y + 7 : null
  if (isolationLabelY !== null) {
    y += 37
    place(single, allGraphLimit)
  }
  return {
    positions, isolationLabelY, height: Math.max(graphHeight, y + 12),
    skills: [...positions.keys()].map(id => byId.get(id)!),
    relations: dataset.relations.filter(relation => positions.has(relation.source) && positions.has(relation.target)),
  }
}

type Viewport = Point & { scale: number }
export const initialViewport: Viewport = { x: 0, y: 0, scale: 1 }
export function zoomGraph(view: Viewport, factor: number, anchor: Point): Viewport {
  const scale = Math.max(0.6, Math.min(2.2, view.scale * factor))
  const ratio = scale / view.scale
  return { x: anchor.x - (anchor.x - view.x) * ratio, y: anchor.y - (anchor.y - view.y) * ratio, scale }
}
