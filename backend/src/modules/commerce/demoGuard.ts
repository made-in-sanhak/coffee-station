import { Router, type Request, type RequestHandler } from "express";
import { AppError } from "../../common/AppError";
import { ok } from "../../common/response";
import { env } from "../../config/env";
import { developmentOwnerAllowed } from "../ownerInvites/router";

import { paymentSettings } from "./gateway";

// 공개 콜백은 경로·인증정보 없는 정규화된 HTTPS origin만 허용한다.
export function parseDemoCallbackOrigin(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.origin !== value ||
      ["localhost", "[::1]", "0.0.0.0", "example.com"].includes(url.hostname) ||
      /^127\./.test(url.hostname) ||
      url.hostname.endsWith(".localhost") ||
      url.hostname.endsWith(".example") ||
      url.hostname.endsWith(".example.com")
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}
function currentCallbackOrigin(): string | null {
  try {
    return parseDemoCallbackOrigin(paymentSettings().base);
  } catch {
    return null;
  }
}

export const PAYMENT_DEMO_HEADER = "x-coffee-payment-demo";
export function assertPaymentDemoServer(req: Pick<Request, "socket">) {
  // 스크립트의 환경이 아니라 실제 쓰기·결제를 처리할 서버의 현재 환경을 검사한다.
  if (
    !developmentOwnerAllowed(req) ||
    !["127.0.0.1", "localhost", "::1"].includes(env.db.host) ||
    process.env.KAKAOPAY_CID?.trim() !== "TC0ONETIME"
  )
    throw new AppError(
      503,
      "결제 점검은 로컬 개발 서버·로컬 DB·테스트 CID TC0ONETIME에서만 실행할 수 있습니다."
    );
}
export const paymentDemoGuard: RequestHandler = (req, _res, next) => {
  const marker = req.get(PAYMENT_DEMO_HEADER);
  if (marker !== undefined) {
    if (marker !== "1")
      throw new AppError(400, "지원하지 않는 결제 점검 요청입니다.");
    // 로그인·초대 수락·상품·주문·결제·정리 요청 모두 라우터에 도달하기 전에 검사한다.
    assertPaymentDemoServer(req);
  }
  next();
};
export const paymentDemoRouter = Router();
paymentDemoRouter.get("/", (req, res) => {
  if (req.get(PAYMENT_DEMO_HEADER) !== "1")
    throw new AppError(404, "경로를 찾을 수 없습니다.");
  assertPaymentDemoServer(req);
  res
    .set("Cache-Control", "no-store")
    .json(ok({ protocolVersion: 1, callbackOrigin: currentCallbackOrigin() }));
});
