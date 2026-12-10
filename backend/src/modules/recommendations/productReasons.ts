import {llm} from '../../common/llm';
import {env} from '../../config/env';
import type {searchProducts} from './productSearch';

type Result = Omit<Awaited<ReturnType<typeof searchProducts>>, 'mode'> & {mode:'rules'|'ai'};

const reasonSchema = {
  type:'object',
  properties:{
    reasons:{
      type:'array',
      items:{
        type:'object',
        properties:{id:{type:'string'},reason:{type:'string'}},
        required:['id','reason'],
        additionalProperties:false,
      },
    },
  },
  required:['reasons'],
  additionalProperties:false,
};

// The provider can choose only a sentence built from verified search fields.
// It never receives arbitrary DB rows or permission to add claims.
export async function explainProducts(result: Result): Promise<Result> {
  if (env.extractionMode !== 'claude' || !result.items.length || !llm.model())
    return result;
  const choices = result.items.map(item => ({
    id:item.matchedMenu.id,
    price:item.reasons[0],
    ...(item.cafe.distance === undefined ? {} : {
      distance:`매장까지의 직선거리는 약 ${item.cafe.distance}m입니다.`,
    }),
  }));
  try {
    const parsed = await llm.extract({
      system:'각 ID에 대해 제공된 price 또는 distance 문장 하나만 그대로 고른다. 새 사실·문구를 쓰지 않는다.',
      user:JSON.stringify(choices),
      schema:reasonSchema,
      maxTokens:1024,
    }) as {reasons?: unknown};
    if (!parsed || !Array.isArray(parsed.reasons) || parsed.reasons.length!==choices.length) return result;
    const seen=new Set<string>();
    const selected=new Map<string,string>();
    for (const entry of parsed.reasons) {
      const choice=choices.find(c=>c.id===entry?.id);
      if (!choice || seen.has(choice.id) || typeof entry?.reason !== 'string' || !entry.reason.trim()
        || (entry.reason!==choice.price && entry.reason!==choice.distance))
        return result;
      seen.add(choice.id);selected.set(choice.id,entry.reason);
    }
    return {...result,mode:'ai',items:result.items.map(item=>({...item,
      reasons:[selected.get(item.matchedMenu.id)!]}))};
  } catch { return result; }
}
