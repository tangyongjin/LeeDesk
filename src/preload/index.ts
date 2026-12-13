import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('leedesk', {
  electronVersion: process.versions.electron
})
