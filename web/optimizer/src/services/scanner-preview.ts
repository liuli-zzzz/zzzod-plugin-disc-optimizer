// 齿轮打开一个带临时片段的页面。尽早移除片段，令牌不进本地存档、请求路径和历史记录。
import type { SaveDataZod } from '../model/save-data-zod'

let incoming: Promise<{file:File;sync:boolean} | null> | undefined

export function beginScannerPreview(space: string) {
  if (location.hostname !== '127.0.0.1' || !/^实例 \d+$/.test(space) ||
      location.search !== '?preview' || !location.hash.startsWith('#scan=')) return false
  const token = location.hash.slice(6)
  history.replaceState(history.state, '', location.pathname)
  incoming = fetchSnapshot(token).catch(() => null)
  return true
}

async function fetchSnapshot(token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) return null
  const response = await fetch('/scan-preview', {
    mode: 'same-origin', credentials: 'omit', cache: 'no-store', redirect: 'error',
    headers: { 'X-Disc-Preview': token },
  })
  const name = response.headers.get('X-Disc-Filename') ?? ''
  if (!response.ok || !/^inventory_(?:partial_)?(?:\d{10}|\d{13})\.json$/.test(name)) return null
  // Only the one-use local server response can request a sync. A URL,
  // filename or JSON field supplied by a manual import cannot opt in.
  return { file:new File([await response.blob()], name, { type: 'application/json' }),
    sync:response.headers.get('X-Disc-Sync')==='1' }
}

// 只有第一次挂载存档页时交接文件，取消或切换页面后不会重新弹窗。
export function takeScannerPreview() {
  const result = incoming
  incoming = undefined
  return result
}

export const syncKey = 'disc.scan.target.v1'

/** No guessing between accounts. An empty default left behind after a user
 * created their first real inventory is not another populated account. */
export function scanTarget(saves: ReadonlyMap<string,SaveDataZod>, current: string|null, mode:string) {
  if(mode.startsWith('save:')){
    const name=mode.slice(5)
    return saves.has(name)?name:undefined
  }
  if(mode!=='auto'||!current||!saves.has(current))return
  if(saves.size===1)return current
  const populated=[...saves].filter(([,x])=>x.discs?.length||x.wengines?.length||x.characters?.length||
    x.teams?.length||x.battles?.length||x.unresolved?.length)
  if(populated.length===1&&populated[0][0]===current)return current
}
