import { useCallback, useEffect, useState } from 'react'
import type { Settings } from './settingsStore'
import { browserStorage, loadSettings, saveSettings, sanitizeSettings } from './settingsStore'

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings(browserStorage()))

  useEffect(() => {
    saveSettings(browserStorage(), settings)
  }, [settings])

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => sanitizeSettings({ ...prev, ...patch }))
  }, [])

  return [settings, update] as const
}
