import { distanceMeters } from '../recommendations/repository';

/** 조사 문서의 매장 한 곳. 좌표를 모르면 latitude·longitude를 둘 다 비워 둡니다. */
export interface SurveyCafe {
  name: string;
  reviews: string[];
  latitude?: number;
  longitude?: number;
}

export interface CafeSurveyData {
  /** 리뷰를 모은 날짜 (YYYY-MM-DD) */
  collectedAt: string;
  /** 거리를 재는 기준점 */
  station: { latitude: number; longitude: number };
  /** 초기 DB에 있는 매장 */
  seed: SurveyCafe[];
  /** 추가로 조사한 매장 */
  collected: SurveyCafe[];
}

/** 카페 리뷰 한 건 */
export interface CafeReview {
  review_cafe_name: string;
  review_contents: string;
}

function distanceOf(station: CafeSurveyData['station'], { name, latitude, longitude }: SurveyCafe) {
  if (latitude === undefined && longitude === undefined) return null;
  if (typeof latitude !== 'number' || Math.abs(latitude) > 90 ||
      typeof longitude !== 'number' || Math.abs(longitude) > 180) {
    throw new Error(`카페 조사 데이터의 좌표가 올바르지 않습니다: ${name}`);
  }
  return distanceMeters(station, { latitude, longitude });
}

/** 리뷰를 한 건씩 펼칩니다. 가까운 카페부터, 같은 카페 안에서는 문서 순서대로입니다. */
export function listReviews(data: CafeSurveyData): CafeReview[] {
  const names = new Set<string>();
  const cafes = [...data.seed, ...data.collected].map((cafe, order) => {
    if (names.has(cafe.name)) throw new Error(`카페 조사 데이터에 같은 매장명이 두 번 있습니다: ${cafe.name}`);
    names.add(cafe.name);
    return { cafe, order, distance: distanceOf(data.station, cafe) };
  });
  cafes.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity) || a.order - b.order);
  return cafes.flatMap(({ cafe }) => cafe.reviews.map(review => ({
    review_cafe_name: cafe.name,
    review_contents: review,
  })));
}
