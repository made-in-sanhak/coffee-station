import type { Coordinate, RecommendationFeature, RecommendationRequest } from '../../app/domain';

// 상품 검색의 지원 조건입니다. 목록을 따로 내려 주는 API는 없습니다.
export const SEARCH_TASTES = ['디카페인', '우유 들어간'];
export const FEATURE_LABELS: Record<RecommendationFeature, string> = {
  OUTLET: '콘센트', QUIET: '조용한', WORK: '공부·작업', WIFI: '와이파이', SPACIOUS: '넓은', PARKING: '주차',
};
export const SEARCH_PURPOSES = [FEATURE_LABELS.WORK, '드라이브스루'];
const isFeature = (value: unknown): value is RecommendationFeature =>
  typeof value === 'string' && Object.hasOwn(FEATURE_LABELS, value);
export const featureLabels = (features?: RecommendationFeature[]) =>
  (features ?? []).map(feature => FEATURE_LABELS[feature]);
export const validPriceLimit = (value: number | null) =>
  value === null || (Number.isSafeInteger(value) && value >= 0);
export const MAX_TRAVEL_MINUTES = 60;
export const validTravelMinutes = (minutes: number) =>
  Number.isSafeInteger(minutes) && minutes >= 1 && minutes <= MAX_TRAVEL_MINUTES;

// 위치를 확인하지 못한 경우와 같이 처리해 검색과 자연어 분석에 같은 좌표만 전달한다.
export function recommendationLocation(point?: Partial<Coordinate> | null): Coordinate | undefined {
  const { latitude, longitude } = point ?? {};
  if (latitude === undefined || !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      longitude === undefined || !Number.isFinite(longitude) || Math.abs(longitude) > 180) return undefined;
  return { latitude, longitude };
}

export interface ProductConditions {
  maxPrice: number | null;
  purpose: 'DRIVE_THRU' | null;
  tastes: Array<'DECAF' | 'MILK'>;
  features?: RecommendationFeature[];
  knownCaffeineOnly?: boolean;
  lat?: number;
  lng?: number;
  travelMode?: RecommendationRequest['travelMode'];
  travelMinutes?: number;
}

export interface ProductProposal {
  status: 'NEEDS_CLARIFICATION' | 'AWAITING_CONFIRMATION';
  proposalId: string;
  conditions: ProductConditions;
  evidence: Record<string,string>;
  unresolved: string[];
  extractionMode: 'mock' | 'claude';
}

export function toProductConditions(request: RecommendationRequest): ProductConditions {
  const unknownPurpose = request.purposes.filter(value => !SEARCH_PURPOSES.includes(value));
  const unknownTaste = request.tastes.filter(value => !SEARCH_TASTES.includes(value));
  if (unknownPurpose.length || unknownTaste.length) {
    throw new Error('선택한 목적·취향은 아직 검색할 수 없습니다.');
  }
  const features = request.features ?? [];
  if (!validPriceLimit(request.budget) || request.purposes.length > 1 || new Set(request.tastes).size !== request.tastes.length
    || !features.every(isFeature) || new Set(features).size !== features.length) {
    throw new Error('추천 조건을 확인해 주세요.');
  }
  if (request.travelMinutes !== 0 && !validTravelMinutes(request.travelMinutes)) {
    throw new Error('이동 시간은 1~60분 사이의 정수로 입력해 주세요.');
  }
  // 공부·작업은 드라이브스루와 달리 매장 리뷰로 확인하는 조건입니다.
  const searchFeatures = request.purposes.includes(FEATURE_LABELS.WORK)
    ? [...new Set<RecommendationFeature>([...features, 'WORK'])]
    : features;
  const location = recommendationLocation(request);
  return {
    maxPrice: request.budget,
    ...(request.knownCaffeineOnly ? { knownCaffeineOnly: true } : {}),
    purpose: request.purposes.includes('드라이브스루') ? 'DRIVE_THRU' : null,
    tastes: [
      ...(request.tastes.includes('디카페인') ? ['DECAF' as const] : []),
      ...(request.tastes.includes('우유 들어간') ? ['MILK' as const] : []),
    ],
    ...(searchFeatures.length ? { features: [...searchFeatures] } : {}),
    ...(!location ? {} : {
      lat: location.latitude, lng: location.longitude,
      ...(request.travelMinutes > 0 ? { travelMode: request.travelMode, travelMinutes: request.travelMinutes } : {}),
    }),
  };
}

export function fromProductConditions(conditions: ProductConditions, query: string): RecommendationRequest {
  return {
    budget: conditions.maxPrice,
    ...(conditions.knownCaffeineOnly ? { knownCaffeineOnly: true } : {}),
    purposes: conditions.purpose === 'DRIVE_THRU' ? ['드라이브스루'] : [],
    tastes: [
      ...(conditions.tastes.includes('DECAF') ? ['디카페인'] : []),
      ...(conditions.tastes.includes('MILK') ? ['우유 들어간'] : []),
    ],
    ...(conditions.features?.length ? { features: conditions.features.filter(isFeature) } : {}),
    travelMode: conditions.travelMode ?? 'walk',
    travelMinutes: conditions.travelMinutes ?? 0,
    query,
    ...(conditions.lat === undefined || conditions.lng === undefined ? {} : {
      latitude:conditions.lat,longitude:conditions.lng,
    }),
  };
}
