import { listReviews, type CafeReview } from './catalog';
import { haengsin } from './haengsin';

export type { CafeReview } from './catalog';

export function all_datas(): CafeReview[] {
  return listReviews(haengsin);
}
