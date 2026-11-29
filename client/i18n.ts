import React, { useSyncExternalStore } from 'react'
import zh from '../locale/zh.json'
import en from '../locale/en.json'
import { FEATURES } from './features'

type Language = 'zh' | 'en'
type Locale = {
  getSnapshot: () => { active: string }
  subscribe: (listener: () => void) => () => void
  register?: (namespace: string, dictionaries: Record<Language, Record<string, string>>) => (() => void) | void
}
const source = (zh as { ui?: Record<string, string> }).ui || {}
const english = (en as { ui?: Record<string, string> }).ui || {}
const meta = { zh: { ...zh.meta, ...source }, en: { ...en.meta, ...english } }
let language: Language = 'zh'
const listeners = new Set<() => void>()
const active = () => language
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useHostLocale() {
  return useSyncExternalStore(subscribe, active, active)
}

export function followHostLocale(locale?: Locale) {
  if (!FEATURES.i18nFollowHost || !locale?.getSnapshot || !locale.subscribe) return
  const dispose = locale.register?.('skillnet', meta)
  const sync = () => {
    const next = /^en(?:[-_]|$)/i.test(locale.getSnapshot().active || '') ? 'en' : 'zh'
    if (next === language) return
    language = next
    for (const notify of listeners) notify()
  }
  const unsubscribe = locale.subscribe(sync)
  sync()
  return () => { unsubscribe(); if (typeof dispose === 'function') dispose() }
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const patterns = Object.entries(english).flatMap(([key, value]) => {
  if (!/\{\d+\}/.test(key)) return []
  const pieces = key.split(/(\{\d+\})/)
  const countOnly = /^\{0\}\s*[项行次对秒]$/.test(key)
  // A template needs a fixed phrase to avoid matching unrelated skill content.
  if (!countOnly && pieces.filter((_part, index) => index % 2 === 0).join('').trim().length < 2) return []
  const slots: number[] = []
  const regex = new RegExp('^' + pieces.map((part, index) => {
    if (index % 2 === 0) return escape(part)
    slots.push(Number(part.slice(1, -1)))
    return countOnly ? '([\\d,.]+)' : '([\\s\\S]*?)'
  }).join('') + '$')
  return [{ regex, slots, value }]
})

export function translateUI(text: string): string {
  if (language !== 'en' || !FEATURES.i18nFollowHost || !/[\u3400-\u9fff]/.test(text)) return text
  const key = text.trim()
  if (Object.hasOwn(english, key)) return text.replace(key, () => english[key])
  for (const { regex, slots, value } of patterns) {
    const match = key.match(regex)
    if (match) return text.replace(key, () => value.replace(/\{(\d+)\}/g, (slot, n) => match[slots.indexOf(Number(n)) + 1] ?? slot))
  }
  if (key.includes(' · ')) return text.split(' · ').map(translateUI).join(' · ')
  return text
}

const labels = ['aria-label', 'aria-description', 'title', 'placeholder', 'label', 'subtitle', 'closeLabel', 'heading']
const raw = new Set(['pre', 'code', 'script', 'style', 'textarea'])
// Translate visible copy at the existing React creation boundary. Data, editor
// values, route payloads and explicitly marked source content keep their text.
export function skillnetElement(type: any, properties: any, ...children: any[]) {
  if (language !== 'en' || !FEATURES.i18nFollowHost || properties?.translate === 'no') {
    return React.createElement(type, properties, ...children)
  }
  let props = properties
  for (const label of labels) {
    if (typeof props?.[label] !== 'string') continue
    const localized = translateUI(props[label])
    if (localized !== props[label]) props = { ...props, [label]: localized }
  }
  if (raw.has(type)) return React.createElement(type, props, ...children)
  const localized = []
  for (let index = 0; index < children.length;) {
    const start = index
    while (typeof children[index] === 'string' || typeof children[index] === 'number') index++
    if (index > start) {
      const parts = children.slice(start, index)
      const text = parts.join('')
      const result = translateUI(text)
      if (result === text) localized.push(...parts.map(part => typeof part === 'string' ? translateUI(part) : part))
      else localized.push(result)
    } else {
      localized.push(children[index++])
    }
  }
  return React.createElement(type, props, ...localized)
}
