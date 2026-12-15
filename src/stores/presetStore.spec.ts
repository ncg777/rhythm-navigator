import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function normalizeAppliedSnapshot(snapshot: any) {
  const cloned = deepClone(snapshot ?? {})
  const tracks = Array.isArray(cloned.tracks) ? cloned.tracks : []
  cloned.tracks = tracks.map((track: any) => ({
    ...track,
    params: {
      normalizedDefault: 1,
      ...(track?.params ?? {})
    }
  }))
  return cloned
}

const DEFAULT_SESSION = {
  bpm: 120,
  loopBars: 4,
  swingPercent: 0,
  swingGrid: 'eighth',
  midiEnabled: false,
  midiOutputId: null,
  midiChannel: 10,
  tracks: [
    {
      id: 'track-1',
      type: 'kick',
      volume: 0.8,
      pan: 0,
      velocity: 0.8,
      velRandom: 0,
      timeScale: 1,
      noteLength: 0.5,
      params: {},
      patterns: []
    }
  ]
}

const currentSession = ref(normalizeAppliedSnapshot(DEFAULT_SESSION))
const persistedSession = ref(normalizeAppliedSnapshot(DEFAULT_SESSION))

const sequencerMock = {
  captureSessionState: vi.fn(() => deepClone(currentSession.value)),
  applySessionState: vi.fn((snapshot: any) => {
    currentSession.value = normalizeAppliedSnapshot(snapshot)
  }),
  resetToDefaultSession: vi.fn(() => {
    currentSession.value = normalizeAppliedSnapshot(DEFAULT_SESSION)
  }),
  loadFromStorage: vi.fn(() => {
    currentSession.value = normalizeAppliedSnapshot(persistedSession.value)
  }),
  saveToStorage: vi.fn(() => {
    persistedSession.value = deepClone(currentSession.value)
  })
}

const uiMock = {
  pushToast: vi.fn()
}

vi.mock('@/stores/sequencerStore', () => ({
  useSequencerStore: () => sequencerMock
}))

vi.mock('@/stores/uiStore', () => ({
  useUiStore: () => uiMock
}))

import { usePresetStore } from '@/stores/presetStore'

class LocalStorageMock {
  private readonly storage = new Map<string, string>()

  getItem(key: string): string | null {
    return this.storage.has(key) ? this.storage.get(key)! : null
  }

  setItem(key: string, value: string): void {
    this.storage.set(key, String(value))
  }

  removeItem(key: string): void {
    this.storage.delete(key)
  }

  clear(): void {
    this.storage.clear()
  }
}

function seedSinglePreset(store: ReturnType<typeof usePresetStore>) {
  store.presets = [
    {
      id: 'preset-1',
      name: 'Test preset',
      folderId: null,
      order: 0,
      createdAt: 1,
      updatedAt: 1,
      sequencer: {
        ...deepClone(DEFAULT_SESSION),
        tracks: [
          {
            ...deepClone(DEFAULT_SESSION.tracks[0]),
            params: {}
          }
        ]
      }
    }
  ] as any
  store.folders = []
  store.activePresetId = ''
}

describe('presetStore dirty baseline', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    currentSession.value = normalizeAppliedSnapshot(DEFAULT_SESSION)
    persistedSession.value = normalizeAppliedSnapshot(DEFAULT_SESSION)
    sequencerMock.captureSessionState.mockClear()
    sequencerMock.applySessionState.mockClear()
    sequencerMock.resetToDefaultSession.mockClear()
    sequencerMock.loadFromStorage.mockClear()
    sequencerMock.saveToStorage.mockClear()
    uiMock.pushToast.mockClear()
    Object.defineProperty(globalThis, 'localStorage', {
      value: new LocalStorageMock(),
      configurable: true
    })
  })

  it('keeps loaded preset clean after sequencer normalization', () => {
    const store = usePresetStore()
    seedSinglePreset(store)

    const loaded = store.loadPreset('preset-1')

    expect(loaded).toBe(true)
    expect(store.activePresetId).toBe('preset-1')
    expect(store.isDirty).toBe(false)
    expect(store.dirtyState).toBe('clean')
    expect(store.canSaveActive).toBe(false)
  })

  it('returns to clean state after restoreActivePreset', () => {
    const store = usePresetStore()
    seedSinglePreset(store)
    store.loadPreset('preset-1')

    currentSession.value = {
      ...deepClone(currentSession.value),
      bpm: 136
    }

    expect(store.isDirty).toBe(true)
    expect(store.dirtyState).toBe('modified')

    const restored = store.restoreActivePreset()

    expect(restored).toBe(true)
    expect(store.isDirty).toBe(false)
    expect(store.dirtyState).toBe('clean')
  })

  it('stays clean after save and persistence reload', () => {
    const store = usePresetStore()
    currentSession.value = {
      ...deepClone(currentSession.value),
      bpm: 132
    }
    const saved = store.saveCurrentAsPreset('Saved session')!

    expect(saved.name).toBe('Saved session')
    expect(store.dirtyState).toBe('clean')

    setActivePinia(createPinia())
    sequencerMock.loadFromStorage()
    const reloaded = usePresetStore()
    reloaded.initPersistence()

    expect(currentSession.value.bpm).toBe(132)
    expect(reloaded.activePresetId).toBe(saved.id)
    expect(reloaded.isDirty).toBe(false)
    expect(reloaded.dirtyState).toBe('clean')
  })

  it('reloads the last loaded preset without discarding live edits', () => {
    const store = usePresetStore()
    const saved = store.saveCurrentAsPreset('Saved session')!

    currentSession.value = {
      ...deepClone(currentSession.value),
      bpm: 98
    }
    const loaded = store.saveCurrentAsPreset('Loaded session')!
    store.loadPreset(saved.id)

    currentSession.value = {
      ...deepClone(currentSession.value),
      bpm: 142
    }
    sequencerMock.applySessionState.mockClear()

    setActivePinia(createPinia())
    const reloaded = usePresetStore()
    reloaded.initPersistence()

    expect(reloaded.activePresetId).toBe(saved.id)
    expect(reloaded.activePresetId).not.toBe(loaded.id)
    expect(sequencerMock.applySessionState).not.toHaveBeenCalled()
    expect(currentSession.value.bpm).toBe(142)
    expect(reloaded.isDirty).toBe(true)
    expect(reloaded.dirtyState).toBe('modified')
  })

  it('starts from defaults and adds a library entry only after a named save', () => {
    const store = usePresetStore()
    const folder = store.createFolder('Drafts')
    store.setSelectedFolder(folder.id)
    currentSession.value.bpm = 140
    const existing = store.saveCurrentAsPreset('Existing preset')!
    const savedLibrary = localStorage.getItem('rn.presets')

    store.startPresetDraft()

    expect(currentSession.value.bpm).toBe(DEFAULT_SESSION.bpm)
    expect(store.activePreset).toBeNull()
    expect(store.dirtyState).toBe('unsaved')
    expect(store.canSaveActive).toBe(true)
    expect(store.canRestoreActive).toBe(false)
    expect(store.saveCurrentAsPreset('   ')).toBeNull()
    expect(localStorage.getItem('rn.presets')).toBe(savedLibrary)

    currentSession.value.bpm = 96
    const saved = store.saveCurrentAsPreset('  New rhythm  ')

    expect(saved).toMatchObject({ name: 'New rhythm', folderId: folder.id, sequencer: { bpm: 96 } })
    expect(store.presets).toHaveLength(2)
    expect(store.presets.find((preset) => preset.id === existing.id)?.sequencer.bpm).toBe(140)
    expect(store.activePresetId).toBe(saved?.id)
    expect(store.dirtyState).toBe('clean')
  })

  it('keeps the unnamed draft saveable after a reload and clears it when a preset is loaded', () => {
    const store = usePresetStore()
    const saved = store.saveCurrentAsPreset('Existing preset')!
    store.startPresetDraft()
    currentSession.value.bpm = 96
    sequencerMock.saveToStorage()

    setActivePinia(createPinia())
    sequencerMock.loadFromStorage()
    const reloaded = usePresetStore()
    reloaded.initPersistence()

    expect(currentSession.value.bpm).toBe(96)
    expect(reloaded.presets).toHaveLength(1)
    expect(reloaded.dirtyState).toBe('unsaved')
    expect(reloaded.isDirty).toBe(true)
    expect(reloaded.canSaveActive).toBe(true)

    expect(reloaded.loadPreset(saved.id)).toBe(true)
    expect(reloaded.dirtyState).toBe('clean')
    expect(reloaded.canSaveActive).toBe(false)
  })
})
