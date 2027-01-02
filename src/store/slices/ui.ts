import type { StateCreator } from 'zustand'
import type { VirtualTour } from '@/lib/virtual-tours'

export type LightboxMediaMode = 'photos' | 'tour'

export interface LightboxOptions {
  virtualTour?: VirtualTour | null
  mode?: LightboxMediaMode
  sceneId?: string | null
  title?: string
}

export interface UISlice {
  lightboxImages: string[]
  lightboxIndex: number
  lightboxVirtualTour: VirtualTour | null
  lightboxMode: LightboxMediaMode
  lightboxSceneId: string | null
  lightboxTitle: string | null
  setLightbox: (images: string[], index?: number, options?: LightboxOptions) => void
  clearLightbox: () => void
  chatOpen: boolean
  setChatOpen: (open: boolean) => void
  pendingChatPrompt: string | null
  openChatWithPrompt: (prompt: string) => void
  clearPendingChatPrompt: () => void
  priceAlertsOpen: boolean
  setPriceAlertsOpen: (open: boolean) => void
}

export const createUISlice: StateCreator<UISlice> = (set) => ({
  lightboxImages: [],
  lightboxIndex: 0,
  lightboxVirtualTour: null,
  lightboxMode: 'photos',
  lightboxSceneId: null,
  lightboxTitle: null,
  setLightbox: (images, index = 0, options) =>
    set({
      lightboxImages: images,
      lightboxIndex: index,
      lightboxVirtualTour: options?.virtualTour ?? null,
      lightboxMode: options?.mode ?? 'photos',
      lightboxSceneId: options?.sceneId ?? null,
      lightboxTitle: options?.title ?? null,
    }),
  clearLightbox: () =>
    set({
      lightboxImages: [],
      lightboxIndex: 0,
      lightboxVirtualTour: null,
      lightboxMode: 'photos',
      lightboxSceneId: null,
      lightboxTitle: null,
    }),
  chatOpen: false,
  setChatOpen: (open) => set({ chatOpen: open }),
  pendingChatPrompt: null,
  openChatWithPrompt: (prompt) => set({ chatOpen: true, pendingChatPrompt: prompt }),
  clearPendingChatPrompt: () => set({ pendingChatPrompt: null }),
  priceAlertsOpen: false,
  setPriceAlertsOpen: (open) => set({ priceAlertsOpen: open }),
})
