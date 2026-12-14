import type { LeeDeskAPI } from '../preload/index'

declare global {
  interface Window {
    leedesk: LeeDeskAPI
  }
}

export {}
