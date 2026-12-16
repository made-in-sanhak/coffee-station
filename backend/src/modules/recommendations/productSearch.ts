import { caffeinePresence, menuCaffeineMgSql } from '../caffeine/menuCaffeine';
import { AppError } from "../../common/AppError";
import { pool } from "../../config/db";
import { env } from "../../config/env";
import { distanceMeters } from "./repository";
import { menuNameKey, productConditions, type ProductConditions } from "./productContract";
import { FEATURE_DEFINITIONS, judgeReview, type Feature } from "./reviewFeatures";

type Row = Record<string, unknown>;
export type SelectProducts = (
  sql: string,
  params: Array<string | number>
) => Promise<Row[]>;
const select: SelectProducts = async (sql, params) => {
  const [rows] = await pool.query({ sql, timeout: 5000 }, params);
  return rows as Row[];
};
const id = (value: unknown) =>
  typeof value === "string" && /^[1-9]\d*$/.test(value);
// 지도 도보 표기와 같은 분당 70m, 차량은 시속 30km로 직선 반경을 어림합니다.
const metersPerMinute = { walk: 70, drive: 500 };
// repository.ts의 distanceMeters와 같은 지구 반지름입니다.
const EARTH_RADIUS_M = 6371000;

// 카페인 코치 전용 서버 조건. 사용자 입력 조건(productConditions)에는 없습니다.
// maxMg: 함량을 아는 메뉴 중 이 값 이하 / overMg: 이 값을 넘는 메뉴(제외 사유 안내용)
export interface CaffeineBound {
  maxMg?: number;
  overMg?: number;
}

// 휴게소에 표시되는 사용자·예시 리뷰 중 매장 특징 판정에 쓰는 매장별 최근 리뷰 수입니다.
const FEATURE_REVIEWS_PER_CAFE = 50;
const QUOTE_LENGTH = 120;
interface FeatureMatch {
  matched: Feature[];
  quote: { text: string; label: string } | null;
}

// 후보 매장의 리뷰로 요청한 특징을 판정합니다. 특징마다 긍정 리뷰가 부정 리뷰보다 많아야 일치입니다.
async function matchFeatures(
  features: Feature[],
  cafeIds: string[],
  query: SelectProducts
): Promise<Map<string, FeatureMatch>> {
  const result = new Map<string, FeatureMatch>();
  if (!cafeIds.length) return result;
  let rows: Row[];
  try {
    rows = await query(
      `SELECT cafe_id, content, source, verified FROM (
      SELECT CAST(rv.cafe_id AS CHAR) AS cafe_id, rv.content, rv.source,
      EXISTS(SELECT 1 FROM review_receipts rr WHERE rr.review_id = rv.id) AS verified,
      ROW_NUMBER() OVER (PARTITION BY rv.cafe_id ORDER BY rv.created_at DESC, rv.id DESC) AS review_rank
      FROM community_reviews rv
      WHERE rv.cafe_id IN (${cafeIds.map(() => "?").join(", ")}) AND rv.deleted_at IS NULL) recent
      WHERE review_rank <= ${FEATURE_REVIEWS_PER_CAFE} ORDER BY cafe_id, review_rank`,
      cafeIds
    );
  } catch {
    throw new AppError(503, "추천 데이터를 조회할 수 없습니다.");
  }
  if (!Array.isArray(rows)) throw new AppError(503, "추천 데이터 형식을 확인할 수 없습니다.");
  const byCafe = new Map<string, Row[]>();
  for (const row of rows) {
    if (!id(row.cafe_id) || typeof row.content !== "string")
      throw new AppError(503, "추천 데이터 형식을 확인할 수 없습니다.");
    byCafe.set(row.cafe_id as string, [...(byCafe.get(row.cafe_id as string) ?? []), row]);
  }
  for (const [cafeId, reviews] of byCafe) {
    const tally = new Map<Feature, number>();
    const judged = reviews.map((review) => ({
      generated: review.source === "GENERATED",
      verified: Number(review.verified) === 1,
      ...judgeReview(review.content as string),
    }));
    for (const review of judged)
      for (const feature of features) {
        const polarity = review.features[feature];
        if (polarity) tally.set(feature, (tally.get(feature) ?? 0) + polarity);
      }
    const matched = features.filter((feature) => (tally.get(feature) ?? 0) > 0);
    if (!matched.length) continue;
    // 일치한 특징 수를 우선하고, 같으면 인증 방문자·방문자·예시 리뷰 순으로 최신 문장을 인용합니다.
    let quote: FeatureMatch["quote"] = null, best = -1;
    for (const review of judged) {
      const positive = matched.filter((feature) => review.features[feature] === 1 && review.sentences[feature]);
      const sourcePriority = review.generated ? 0 : review.verified ? 2 : 1;
      const score = positive.length * 3 + sourcePriority;
      if (!positive.length || score <= best) continue;
      best = score;
      const text = Array.from(review.sentences[positive[0]] as string);
      const label = review.generated ? "예시 리뷰" : review.verified ? "영수증 인증 방문자의 리뷰" : "방문자 리뷰";
      quote = {
        text: text.length > QUOTE_LENGTH ? text.slice(0, QUOTE_LENGTH - 1).join("") + "…" : text.join(""),
        label,
      };
    }
    result.set(cafeId, { matched, quote });
  }
  return result;
}

export async function searchProducts(
  input: unknown,
  query: SelectProducts = select,
  caffeine: CaffeineBound = {}
) {
  const c: ProductConditions = productConditions(input);
  if (env.catalogMode !== "mysql-seed")
    throw new AppError(503, "DB 추천 조회를 활성화해 주세요.");
  const filters = [
    "(p.source = 'DEMO' OR (p.source = 'OWNER' AND p.owner_verified = 1))",
    "p.sale_status = 'ON_SALE'",
    "p.price >= 0",
  ];
  const params: Array<string | number> = [];
  if (c.maxPrice !== null) {
    filters.push("p.price <= ?");
    params.push(c.maxPrice);
  }
  if (c.purpose === "DRIVE_THRU") filters.push("f.has_drive_thru = 1");
  const menu = c.menuName ? menuNameKey(c.menuName) : undefined;
  const decaf = c.tastes.includes("DECAF") || menu?.startsWith("디카페인");
  if (decaf) filters.push("m.is_decaf = 1");
  if (menu) {
    const nameSql = "REGEXP_REPLACE(LOWER(m.standard_name), '[[:space:]]+', '')";
    const bareName = menu.replace(/^디카페인/, "");
    const names = bareName === "라떼" ? ["라떼", "카페라떼"] : [bareName];
    if (decaf) names.push(...names.map(name => `디카페인${name}`));
    filters.push(`${nameSql} IN (${names.map(() => "?").join(", ")})`);
    params.push(...names);
  }
  if (c.tastes.includes("MILK")) filters.push("m.has_milk = 1");
  if (c.knownCaffeineOnly) filters.push(`${menuCaffeineMgSql} >= 0`);
  const origin = c.lat === undefined || c.lng === undefined
    ? undefined : { latitude: c.lat, longitude: c.lng };
  const radius = origin === undefined || c.travelMode === undefined || c.travelMinutes === undefined
    ? undefined : c.travelMinutes * metersPerMinute[c.travelMode];
  if (origin && radius !== undefined) {
    // 후보 수 제한(LIMIT 501) 전에 반경 밖 매장을 SQL에서 뺍니다.
    // 사각 범위로 먼저 줄이고, distanceMeters와 같은 하버사인 식으로 원 안만 남깁니다.
    // 경계의 부동소수 차이는 아래 JS 거리 검사가 한 번 더 거릅니다.
    const latDelta = (radius / EARTH_RADIUS_M) * (180 / Math.PI);
    const lngScale = Math.cos((origin.latitude * Math.PI) / 180);
    const lngDelta = lngScale > 1e-6 ? Math.min(180, latDelta / lngScale) : 180;
    filters.push(
      "f.latitude BETWEEN ? AND ?",
      "f.longitude BETWEEN ? AND ?",
      `${EARTH_RADIUS_M} * 2 * ASIN(SQRT(LEAST(1,
        POW(SIN(RADIANS(f.latitude - ?) / 2), 2)
        + COS(RADIANS(?)) * COS(RADIANS(f.latitude)) * POW(SIN(RADIANS(f.longitude - ?) / 2), 2)))) <= ?`
    );
    params.push(
      origin.latitude - latDelta, origin.latitude + latDelta,
      origin.longitude - lngDelta, origin.longitude + lngDelta,
      origin.latitude, origin.latitude, origin.longitude, radius
    );
  }
  // 경계를 정확히 비교하도록 백만분의 1mg 단위 정수로 바꿔 비교합니다(함량은 DECIMAL(8,3), 0.2mg = 200000).
  const microSql = `ROUND(${menuCaffeineMgSql} * 1000000)`;
  for (const [bound, sql] of [[caffeine.maxMg, `${microSql} BETWEEN 0 AND ?`], [caffeine.overMg, `${microSql} > ?`]] as const) {
    if (bound === undefined) continue;
    if (!Number.isFinite(bound) || bound < 0) throw new AppError(422, "추천 조건을 확인해 주세요.");
    filters.push(sql);
    params.push(Math.round(bound * 1_000_000));
  }
  let rows: Row[];
  try {
    rows = await query(
      `SELECT ranked.*,
      (SELECT COUNT(*) FROM community_reviews rv JOIN review_receipts rr ON rr.review_id=rv.id WHERE rv.cafe_id=ranked.cafe_id AND rv.deleted_at IS NULL) verified_review_count,
      (SELECT AVG(rv.rating) FROM community_reviews rv JOIN review_receipts rr ON rr.review_id=rv.id WHERE rv.cafe_id=ranked.cafe_id AND rv.deleted_at IS NULL) verified_review_rating,
      (SELECT LEFT(rv.content,120) FROM community_reviews rv JOIN review_receipts rr ON rr.review_id=rv.id
        WHERE rv.cafe_id=ranked.cafe_id AND rv.deleted_at IS NULL AND rv.rating>=4 ORDER BY rv.created_at DESC,rv.id DESC LIMIT 1) review_text
      FROM (SELECT CAST(f.cafe_id AS CHAR) AS cafe_id, f.name AS cafe_name,
      f.address, f.latitude, f.longitude, f.rating_avg, f.review_count,
      f.has_drive_thru, CAST(p.price_id AS CHAR) AS price_id,
      m.standard_name AS menu_name, m.category, p.size, p.option_name,
      ${menuCaffeineMgSql} AS caffeine_mg, n.caffeine_present,
      p.price, p.source, p.price_scope,p.owner_verified,DATE_FORMAT(p.verified_at,'%Y-%m-%d') checked_at,
      ROW_NUMBER() OVER (PARTITION BY f.cafe_id ORDER BY p.price, p.price_id) AS option_rank
      FROM menu_prices p JOIN cafes f ON f.cafe_id = p.cafe_id
      JOIN menus m ON m.menu_id = p.menu_id
      LEFT JOIN menu_option_caffeine n ON n.price_id = p.price_id
      WHERE ${filters.join(" AND ")}) ranked
      WHERE option_rank = 1 ORDER BY price, price_id LIMIT 501`,
      params
    );
  } catch {
    throw new AppError(503, "추천 데이터를 조회할 수 없습니다.");
  }
  if (!Array.isArray(rows) || rows.length > 500)
    throw new AppError(
      503,
      "추천 후보가 너무 많습니다. 조회 범위를 줄여 주세요."
    );
  const candidates = new Map<
    string,
    {
      cafe: Row;
      menu: Row;
      price: number;
      distance: number | undefined;
      priceId: string;
    }
  >();
  for (const row of rows) {
    const lat = Number(row.latitude),
      lng = Number(row.longitude),
      price = Number(row.price);
    if (
      !id(row.cafe_id) ||
      !id(row.price_id) ||
      typeof row.cafe_name !== "string" ||
      typeof row.address !== "string" ||
      typeof row.menu_name !== "string" ||
      !Number.isFinite(lat) ||
      Math.abs(lat) > 90 ||
      !Number.isFinite(lng) ||
      Math.abs(lng) > 180 ||
      !Number.isSafeInteger(price) ||
      price < 0 ||
      !["DEMO", "OWNER"].includes(String(row.source)) ||
      (row.source === "OWNER" &&
        (Number(row.owner_verified) !== 1 ||
          typeof row.checked_at !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(row.checked_at) ||
          !Number.isFinite(Date.parse(row.checked_at)))) ||
      !["STORE", "BRAND"].includes(String(row.price_scope))
    ) {
      throw new AppError(503, "추천 데이터 형식을 확인할 수 없습니다.");
    }
    if (c.maxPrice !== null && price > c.maxPrice)
      throw new AppError(503, "추천 가격 조건이 일치하지 않습니다.");
    const cafeId = row.cafe_id as string;
    const distance = origin && distanceMeters(origin, { latitude: lat, longitude: lng });
    if (radius !== undefined && (distance === undefined || distance > radius)) continue;
    if (!candidates.has(cafeId))
      candidates.set(cafeId, {
        cafe: row,
        menu: row,
        price,
        distance: distance === undefined ? undefined : Math.round(distance),
        priceId: row.price_id as string,
      });
  }
  // 매장 특징을 요청하면 상위 3곳으로 자르기 전에 리뷰로 판정합니다. 하나 이상 일치한 매장만 남고, 없으면 빈 결과입니다.
  const features = c.features ?? [];
  const featureMatches = features.length
    ? await matchFeatures(features, [...candidates.keys()], query)
    : undefined;
  const matchedCount = (cafeId: string) => featureMatches?.get(cafeId)?.matched.length ?? 0;
  // 순위는 (특징 요청 시) 일치한 특징 수가 먼저이고, 그다음 가격입니다. 인증 리뷰 점수는 같은 가격일 때만 쓰는 보조 기준입니다.
  // 인증 리뷰가 적을 때 한 건의 별점이 순위를 지배하지 않도록 중립값 3점·5건으로 보정합니다.
  const reviewScore = (r: Row) => {
    const n = Number(r.verified_review_count ?? 0), avg = Number(r.verified_review_rating ?? 3);
    return n > 0 && Number.isFinite(avg) ? (avg - 3) * n / (n + 5) : 0;
  };
  const items = [...candidates.values()]
    .filter((candidate) => !featureMatches || matchedCount(candidate.cafe.cafe_id as string) > 0)
    .sort(
      (a, b) =>
        matchedCount(b.cafe.cafe_id as string) - matchedCount(a.cafe.cafe_id as string) ||
        a.price - b.price || reviewScore(b.cafe) - reviewScore(a.cafe) ||
        (a.distance ?? Infinity) - (b.distance ?? Infinity) ||
        a.priceId.localeCompare(b.priceId)
    )
    .slice(0, 3)
    .map(({ cafe, menu, price, distance }) => ({
      cafe: {
        id: cafe.cafe_id as string,
        name: cafe.cafe_name as string,
        address: cafe.address as string,
        latitude: Number(cafe.latitude),
        longitude: Number(cafe.longitude),
        ...(distance === undefined ? {} : { distance }),
        rating: Number(cafe.rating_avg),
        reviewCount: Number(cafe.review_count),
        tags: [
          cafe.has_drive_thru ? "드라이브스루" : null,
          menu.source === "OWNER" ? "점주 확인" : null,
        ].filter(Boolean),
      },
      score: reviewScore(cafe),
      matchedMenu: {
        id: menu.price_id as string,
        cafeId: cafe.cafe_id as string,
        name: menu.menu_name as string,
        category: menu.category as string,
        size: String(menu.size),
        temperature: String(menu.option_name),
        price,
        priceScope: menu.price_scope,
        source: String(menu.source),
        isDemo: menu.source === "DEMO",
        checkedAt: menu.source === "OWNER" ? String(menu.checked_at) : null,
        caffeineMg: typeof menu.caffeine_mg === "number" && menu.caffeine_mg >= 0 ? menu.caffeine_mg : null,
        caffeinePresent: caffeinePresence(menu.caffeine_present),
      },
      reasons: [
        ...(featureMatches
          ? featureReasons(features, featureMatches.get(cafe.cafe_id as string))
          : typeof cafe.review_text === 'string' && cafe.review_text.trim()
            ? [`영수증 인증 방문자의 리뷰: “${cafe.review_text}”`] : []),
        `${menu.menu_name} ${menu.option_name} ${
          menu.size
        } ${price}원은 선택한 예산 조건에 맞는 ${
          menu.source === "OWNER" ? "점주 확인 " : ""
        }가격입니다.`,
      ],
    }));
  const hasDemo = items.some((item) => item.matchedMenu.isDemo);
  return {
    items,
    mode: "rules" as const,
    notice:
      hasDemo || !items.length
        ? "실제 판매 여부와 가격은 매장에서 달라질 수 있습니다."
        : "점주가 확인한 가격입니다. 실제 판매 여부와 가격은 매장에서 달라질 수 있습니다.",
  };
}

// 특징 검색의 이유: 일치한 리뷰의 출처와 원문, 리뷰에서 확인하지 못한 특징입니다.
function featureReasons(features: Feature[], match: FeatureMatch | undefined) {
  if (!match) return [];
  return [
    ...(match.quote ? [`${match.quote.label}: “${match.quote.text}”`] : []),
    ...features
      .filter((feature) => !match.matched.includes(feature))
      .map((feature) => `${FEATURE_DEFINITIONS[feature].unconfirmed} 아직 리뷰에서 확인되지 않았어요.`),
  ];
}
