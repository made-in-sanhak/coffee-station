import { AppError } from "../common/AppError";
import { env } from "./env";

// 기본 운영 차단을 유지하고 명시적으로 선택한 기능만 연다.
export function productionDemoEnabled(
  feature: keyof typeof env.productionDemo
) {
  return env.nodeEnv === "production" && env.productionDemo[feature];
}

export function assertProductionDemo(feature: keyof typeof env.productionDemo) {
  if (!productionDemoEnabled(feature))
    throw new AppError(503, "운영 시연 기능이 활성화되지 않았습니다.");
  if (!env.db.sslCaFile)
    throw new AppError(503, "운영 DB 인증서 설정을 확인해 주세요.");
}
