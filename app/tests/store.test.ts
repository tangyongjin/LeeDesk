import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const electronPaths = vi.hoisted(() => ({
  appPath: '',
  userData: ''
}))

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => electronPaths.appPath,
    getPath: () => electronPaths.userData
  },
  clipboard: {
    readImage: () => ({ isEmpty: () => true })
  }
}))

let root = ''
let dataDir = ''

async function loadStore() {
  vi.resetModules()
  electronPaths.appPath = path.join(root, 'app')
  electronPaths.userData = path.join(root, 'userdata')
  return await import('../src/main/db/store')
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-store-'))
  dataDir = path.join(root, 'data')
  fs.mkdirSync(dataDir, { recursive: true })
})

afterEach(() => {
  vi.resetModules()
  fs.rmSync(root, { recursive: true, force: true })
})

test('选题、素材、内容产出和持久化流程可用', async () => {
  const sourceDir = path.join(root, 'sources')
  fs.mkdirSync(sourceDir)
  const imagePath = path.join(sourceDir, 'cover.png')
  const documentPath = path.join(sourceDir, 'script.md')
  fs.writeFileSync(imagePath, 'image')
  fs.writeFileSync(documentPath, '# 文案')

  const store = await loadStore()
  const topic = store.createTopic({ title: '新选题', note: '测试备注' })
  const [image, document] = store.importPaths(topic.id, [sourceDir])

  expect(image).toMatchObject({
    topicId: topic.id,
    name: 'cover.png',
    kind: 'image',
    path: imagePath
  })
  expect(document).toMatchObject({
    topicId: topic.id,
    name: 'script.md',
    kind: 'document',
    path: documentPath
  })
  expect(image && document).toBeTruthy()

  const tagged = store.updateAsset(image.id, {
    note: '主视觉',
    tags: [' 风险 ', '风险', 'x'.repeat(30), '合规']
  })
  expect(tagged.note).toBe('主视觉')
  expect(tagged.tags).toEqual(['风险', 'x'.repeat(24), '合规'])

  const output = store.createContentOutput(topic.id, 'short_video')
  const firstLink = store.linkOutputAsset(output.id, image.id)
  const secondLink = store.linkOutputAsset(output.id, image.id)
  expect(secondLink.assetIds).toEqual([image.id])
  store.linkOutputAsset(firstLink.id, document.id)
  expect(store.getTopicDetail(topic.id).outputs[0].assetIds).toEqual([
    image.id,
    document.id
  ])

  // 缺失素材可以被检测，并在修复后保留 ID、内容关联和编辑信息。
  const repairedPath = path.join(sourceDir, 'repaired.png')
  fs.renameSync(imagePath, repairedPath)
  expect(store.getMissingAssetIds(topic.id)).toEqual([image.id])
  const repaired = store.repairAsset(image.id, repairedPath)
  expect(repaired.id).toBe(image.id)
  expect(repaired.name).toBe('repaired.png')
  expect(repaired.path).toBe(repairedPath)
  expect(repaired.note).toBe('主视觉')
  expect(store.getMissingAssetIds(topic.id)).toEqual([])

  // 删除素材会自动清理内容产出关联。
  store.deleteAsset(document.id)
  expect(store.getTopicDetail(topic.id).outputs[0].assetIds).toEqual([image.id])

  const persisted = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'leedesk.json'), 'utf8')
  ) as { topics: unknown[]; assets: unknown[]; outputs: unknown[] }
  expect(persisted.topics).toHaveLength(1)
  expect(persisted.assets).toHaveLength(1)
  expect(persisted.outputs[0] && 'assetIds' in persisted.outputs[0]).toBe(true)

  // 重新加载模块，验证 JSON 状态可恢复且没有原子写入残留。
  const reloaded = await loadStore()
  const detail = reloaded.getTopicDetail(topic.id)
  expect(detail.topic.title).toBe('新选题')
  expect(detail.assets).toHaveLength(1)
  expect(detail.outputs[0].assetIds).toEqual([image.id])
  expect(fs.readdirSync(dataDir)).toEqual(['leedesk.json'])
})

test('损坏 JSON 会自动备份并从空状态恢复', async () => {
  fs.writeFileSync(path.join(dataDir, 'leedesk.json'), '{broken', 'utf8')
  const store = await loadStore()

  expect(store.listTopics()).toEqual([])
  const files = fs.readdirSync(dataDir)
  const backups = files.filter((name) =>
    name.startsWith('leedesk.json.corrupt-')
  )
  expect(backups).toHaveLength(1)
  expect(fs.readFileSync(path.join(dataDir, backups[0]), 'utf8')).toBe('{broken')

  const topic = store.createTopic({ title: '恢复后创建' })
  expect(store.listTopics()).toHaveLength(1)
  expect(topic.title).toBe('恢复后创建')
})
