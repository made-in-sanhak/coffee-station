import { AppError } from '../../common/AppError';
import { FEATURES, isFeature, type Feature } from './reviewFeatures';

// 앱의 이동 시간 칩(도보 5·10분, 차로 10분)을 넉넉히 덮는 상한입니다. 정수 분만 받습니다.
export const MAX_TRAVEL_MINUTES = 60;

export interface ProductConditions {
  maxPrice: number | null;
  purpose: 'DRIVE_THRU' | null;
  tastes: Array<'DECAF' | 'MILK'>;
  // 리뷰로 확인하는 매장 특징. 비어 있으면 키 자체를 두지 않습니다(이전 요청·결과와 같게).
  features?: Feature[];
  knownCaffeineOnly?: boolean;
  lat?: number;
  lng?: number;
  travelMode?: 'walk' | 'drive';
  travelMinutes?: number;
}

export function productConditions(value: unknown): ProductConditions {
  const fail = (): never => { throw new AppError(422, '추천 조건을 확인해 주세요.'); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(key => !['maxPrice', 'purpose', 'tastes', 'features', 'lat', 'lng', 'knownCaffeineOnly', 'travelMode', 'travelMinutes'].includes(key))) return fail();
  const maxPrice = v.maxPrice ?? null;
  const purpose = v.purpose ?? null;
  const tastes = v.tastes ?? [];
  const features = v.features ?? [];
  if (maxPrice !== null && (!Number.isSafeInteger(maxPrice) || Number(maxPrice) < 0)
    || purpose !== null && purpose !== 'DRIVE_THRU'
    || v.knownCaffeineOnly !== undefined && typeof v.knownCaffeineOnly !== 'boolean'
    || !Array.isArray(tastes) || tastes.length > 2
    || tastes.some(item => item !== 'DECAF' && item !== 'MILK')
    || new Set(tastes).size !== tastes.length
    || !Array.isArray(features) || features.length > FEATURES.length
    || features.some(item => !isFeature(item))
    || new Set(features).size !== features.length
    || (v.lat === undefined) !== (v.lng === undefined)
    || v.lat !== undefined && (typeof v.lat !== 'number' || !Number.isFinite(v.lat) || Math.abs(v.lat) > 90)
    || v.lng !== undefined && (typeof v.lng !== 'number' || !Number.isFinite(v.lng) || Math.abs(v.lng) > 180)) return fail();
  const conditions: ProductConditions = { maxPrice: maxPrice as number | null, purpose: purpose as ProductConditions['purpose'],
    tastes: tastes as ProductConditions['tastes'],
    ...(features.length ? { features: [...features] as Feature[] } : {}),
    ...(v.knownCaffeineOnly === true ? { knownCaffeineOnly: true } : {}),
    ...(v.lat === undefined ? {} : {lat: v.lat as number, lng: v.lng as number}) };
  if (v.travelMode !== undefined || v.travelMinutes !== undefined) {
    if (conditions.lat === undefined || (v.travelMode !== 'walk' && v.travelMode !== 'drive')
      || typeof v.travelMinutes !== 'number' || !Number.isSafeInteger(v.travelMinutes)
      || v.travelMinutes < 1 || v.travelMinutes > MAX_TRAVEL_MINUTES) return fail();
    conditions.travelMode = v.travelMode;
    conditions.travelMinutes = v.travelMinutes;
  }
  return conditions;
}
