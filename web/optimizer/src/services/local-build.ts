import type { SaveDataZod, ZodCharacterData } from '../model/save-data-zod'

export type ManualChoices=Partial<Pick<ZodCharacterData,
  'pinnedSlots'|'mainStatFilters'|'targetFourPieceSetId'|'targetTwoPieceSetIds'|'effectiveStats'|'objective'>>

/** Only changes a private draft. A failed check never partially equips a build. */
export function assignBuild(data:SaveDataZod,agentId:string,ids:readonly string[]) {
  const owner=data.characters.find(c=>c.id===agentId)
  if(!owner || ids.length!==6 || new Set(ids).size!==6)throw Error('配装需要六个不同盘位')
  const cards=ids.map((id,i)=>{
    const card=data.discs.find(d=>d.id===id)
    if(!card || Number(card.slotKey)!==i+1)throw Error('盘位 '+(i+1)+' 已变化，请重新计算')
    if(card.trash && !card.lock)throw Error('盘位 '+(i+1)+' 已弃置，请重新选盘')
    if(card.ownerUncertain)throw Error('盘位 '+(i+1)+' 归属待核对')
    const pin=owner.pinnedSlots?.[i+1]
    if(pin && pin!==id)throw Error('不能替换已固定的 '+(i+1)+' 号盘')
    if(data.characters.some(c=>c.id!==agentId && Object.values(c.pinnedSlots??{}).includes(id)))
      throw Error('有盘已被其他角色固定，请先修改固定设置')
    return card
  })
  for (const character of data.characters) {
    if(character===owner)continue
    for (const [key,id] of Object.entries(character.equippedDiscs??{}))
      if(ids.includes(id))character.equippedDiscs[key]=''
  }
  for(const d of data.discs)if(d.location===owner.id || d.location===owner.key)d.location=''
  owner.equippedDiscs={}
  for(const card of cards) {
    owner.equippedDiscs[card.slotKey]=card.id
    card.location=owner.id
  }
}
