import { useSyncExternalStore } from 'react'
import names from '../src/feature-names.json'
import { api } from './api'

type Feature = keyof typeof names
type FeatureFlags = Readonly<Record<Feature, boolean>>
const featureNames = Object.keys(names) as Feature[]
const defaults = Object.fromEntries(featureNames.map(name => [name, true])) as FeatureFlags
export let FEATURES = defaults
const listeners = new Set<() => void>()
let loading: Promise<FeatureFlags> | undefined

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const snapshot = () => FEATURES

export function useFeatures() {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

export function loadFeatures() {
  loading ??= api('features', {}, AbortSignal.timeout(5000)).then(value => {
    FEATURES = Object.fromEntries(featureNames.map(name => [name, value?.[name] !== false])) as FeatureFlags
    for (const listener of listeners) listener()
    return FEATURES
  }).catch(error => { loading = undefined; throw error })
  return loading
}
