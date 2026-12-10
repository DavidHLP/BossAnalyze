import { computed, ref, watchEffect } from 'vue'
import { createSharedComposable, useMediaQuery, useMounted, useStorage } from '@vueuse/core'
import { applyTheme, DARK_THEME_QUERY, resolveTheme, THEME_STORAGE_KEY, type Theme } from '@/lib/theme'

export const useTheme = createSharedComposable(() => {
  const storageUnavailable = ref(false)
  const preference = useStorage(THEME_STORAGE_KEY, '', undefined, {
    initOnMounted: true,
    writeDefaults: false,
    onError: () => { storageUnavailable.value = true },
  })
  const mode = computed(() => preference.value === 'light' || preference.value === 'dark' ? preference.value : 'system')
  const mounted = useMounted()
  const prefersDark = useMediaQuery(DARK_THEME_QUERY)
  const theme = computed(() => mounted.value ? resolveTheme(preference.value, prefersDark.value) : 'light')

  watchEffect(() => {
    if (!mounted.value) return
    applyTheme(theme.value)
  }, { flush: 'sync' })

  function setMode(value: Theme | 'system') {
    preference.value = value === 'system' ? '' : value
  }

  function toggleTheme() {
    setMode(theme.value === 'dark' ? 'light' : 'dark')
  }

  return { theme, mode, storageUnavailable, setMode, toggleTheme }
})
