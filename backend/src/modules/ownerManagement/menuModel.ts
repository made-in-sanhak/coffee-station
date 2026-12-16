import { createHash } from "node:crypto";
import { AppError } from "../../common/AppError";
import { integer, text } from "../community/validation";
import { caffeinePresence } from "../caffeine/menuCaffeine";

export type MenuRow = Record<string, unknown>;
export function menuRevision(row: MenuRow): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        row.standard_name,
        row.category,
        Number(row.is_decaf),
        row.size,
        row.option_name,
        Number(row.price),
        row.sale_status,
        row.caffeine_regular_mg == null
          ? null
          : Number(row.caffeine_regular_mg),
        row.caffeine_large_mg == null ? null : Number(row.caffeine_large_mg),
        row.caffeine_mg == null ? null : Number(row.caffeine_mg),
        ...(row.caffeine_present == null ? [] : [caffeinePresence(row.caffeine_present)]),
      ])
    )
    .digest("hex");
}

export function optionCaffeine(
  body: Record<string, unknown>,
  validatedMg: number | null,
  current?: MenuRow,
) {
  const previousPresence = caffeinePresence(current?.caffeine_present);
  let present = body.caffeinePresent === undefined ? previousPresence : body.caffeinePresent;
  if (present !== null && typeof present !== "boolean")
    throw new AppError(400, "카페인 포함 여부를 확인해 주세요.");

  const mg = body.caffeineMg !== undefined
    ? validatedMg
    : previousPresence !== false && typeof current?.caffeine_mg === "number" ? current.caffeine_mg : null;
  if (mg !== null && present !== null && present !== (mg > 0)) {
    if (body.caffeinePresent !== undefined)
      throw new AppError(400, "카페인 포함 여부와 함량이 일치하는지 확인해 주세요.");
    // 이전 앱에서 함량만 변경하면 새 함량과 모순되는 포함 표시를 지운다.
    present = null;
  }
  return { mg: present === false ? null : mg, present };
}
export const sizeKey = (size: string) =>
  ["regular", "기본", "r"].includes(size.toLowerCase())
    ? "regular"
    : ["large", "l"].includes(size.toLowerCase())
    ? "large"
    : size.toLowerCase();
export const nameKey = (name: string) => name.replace(/\s/g, "").toLowerCase();
export function menuInput(body: Record<string, unknown>, current?: MenuRow) {
  const existingName = current
    ? `${
        Number(current.is_decaf) &&
        !String(current.standard_name).includes("디카페인")
          ? "디카페인 "
          : ""
      }${current.standard_name}`
    : "";
  const name = text(
    body.name === undefined ? existingName : body.name,
    "메뉴 이름",
    100
  );
  const sizeInput = text(
    body.size === undefined ? current?.size ?? "Regular" : body.size,
    "사이즈",
    10
  );
  const key = sizeKey(sizeInput),
    size =
      key === "regular" ? "Regular" : key === "large" ? "Large" : sizeInput;
  const rawTemperature =
    body.temperature === undefined
      ? current?.option_name ?? ""
      : body.temperature;
  const temperature =
    rawTemperature == null || rawTemperature === "미표기"
      ? ""
      : text(rawTemperature, "온도", 30, true).toUpperCase();
  if (!["", "HOT", "ICE"].includes(temperature))
    throw new AppError(400, "온도는 HOT, ICE 또는 미표기로 입력해 주세요.");
  if (/^아이스\s/.test(name) && temperature === "HOT")
    throw new AppError(400, "아이스 메뉴의 온도를 확인해 주세요.");
  const category = text(
    body.category === undefined ? current?.category ?? "ETC" : body.category,
    "메뉴 분류",
    20
  ).toUpperCase();
  if (
    !["COFFEE", "LATTE", "TEA", "ETC", "BEVERAGE", "DECAF"].includes(category)
  )
    throw new AppError(400, "지원하지 않는 메뉴 분류입니다.");
  const decaf = category === "DECAF" || /디카페인/.test(name);
  const standardName = name.replace(/^(?:아이스\s+|디카페인\s*)+/, "").trim();
  if (!standardName) throw new AppError(400, "메뉴 이름을 입력해 주세요.");
  const caffeineKey =
    key === "large" ? "caffeine_large_mg" : "caffeine_regular_mg";
  const caffeine =
    body.caffeineMg === undefined
      ? current?.[caffeineKey] ?? null
      : body.caffeineMg;
  if (caffeine != null && (typeof caffeine !== "number" || !Number.isFinite(caffeine)
    || caffeine < 0 || caffeine > 2000 || Number(caffeine.toFixed(3)) !== caffeine))
    throw new AppError(400, "카페인 함량을 확인해 주세요.");
  const available =
    body.available === undefined
      ? current?.sale_status !== "SOLD_OUT"
      : body.available;
  if (typeof available !== "boolean")
    throw new AppError(400, "판매 여부는 true 또는 false로 입력해 주세요.");
  if (
    body.revision !== undefined &&
    (typeof body.revision !== "string" || !/^[a-f0-9]{64}$/.test(body.revision))
  )
    throw new AppError(400, "메뉴 수정 버전을 확인해 주세요.");
  return {
    name: standardName,
    category: category === "DECAF" ? "COFFEE" : category,
    decaf,
    size,
    temperature,
    price: integer(
      body.price === undefined
        ? current
          ? Number(current.price)
          : undefined
        : body.price,
      "가격",
      1,
      1000000
    ),
    caffeineMg: caffeine ?? null,
    available,
  };
}
