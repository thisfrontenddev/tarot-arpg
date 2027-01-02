import { useSyncExternalStore } from 'react'
import { isThemePreference, resolveTheme, type ThemePreference, type PaletteId } from '../shared/appearance.mjs'

export type WorkspaceTheme = ThemePreference
export type ResolvedTheme = PaletteId
export type ThemeTarget = 'workspace' | 'chat'
const changed = 'mrmak-workspace-theme'
const system = window.matchMedia('(prefers-color-scheme: dark)')
const valid = (value: unknown): WorkspaceTheme => isThemePreference(value) ? value : 'dark'
const readPreference = (target: ThemeTarget) => { try { return valid(localStorage.getItem(`mrmak.${target}Theme`)) } catch { return 'dark' as const } }
const subscribe = (listener: () => void) => {
  window.addEventListener('storage', listener)
  window.addEventListener(changed, listener)
  system.addEventListener('change', listener)
  return () => {
    window.removeEventListener('storage', listener)
    window.removeEventListener(changed, listener)
    system.removeEventListener('change', listener)
  }
}
const snapshot = () => `${readPreference('workspace')}:${readPreference('chat')}:${system.matches}`

export function useWorkspaceTheme(target: ThemeTarget = 'workspace') {
  useSyncExternalStore(subscribe, snapshot)
  const preference = readPreference(target)
  const resolved = resolveTheme(preference, system.matches)
  return { preference, resolved }
}

export async function setWorkspaceTheme(preference: WorkspaceTheme, target: ThemeTarget = 'workspace') {
  localStorage.setItem(`mrmak.${target}Theme`, preference)
  window.dispatchEvent(new Event(changed))
}
