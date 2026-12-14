import { AppError } from "../../common/AppError";
export interface PaymentOrder {
  id: string;
  userId: string;
  menuName: string;
  quantity: number;
  total: number;
}
export interface ProviderOrder {
  tid: string;
  partner_order_id: string;
  partner_user_id: string;
  status?: string;
  amount: { total: number };
  canceled_amount?: { total: number };
}
// PAYMENT_MODE=mock: 카카오페이를 호출하지 않는 임시 결제. 결제 요청 즉시 승인 처리한다.
export function mockPaymentMode() {
  return process.env.PAYMENT_MODE?.trim().toLowerCase() === "mock";
}
export const MOCK_TID_PREFIX = "MOCK-";
export function isMockTid(tid: unknown): tid is string {
  return typeof tid === "string" && tid.startsWith(MOCK_TID_PREFIX);
}
export function mockPaymentReturnUrl(orderId: string) {
  return "coffeestation://payment-return?orderId=" + encodeURIComponent(orderId);
}
export function mockProviderOrder(
  o: PaymentOrder,
  tid: string,
  status: "SUCCESS_PAYMENT" | "CANCEL_PAYMENT"
): ProviderOrder {
  return {
    tid,
    partner_order_id: o.id,
    partner_user_id: o.userId,
    status,
    amount: { total: o.total },
    ...(status === "CANCEL_PAYMENT" ? { canceled_amount: { total: o.total } } : {}),
  };
}
export function paymentSettings() {
  const key = process.env.KAKAOPAY_SECRET_KEY?.trim(),
    cid = process.env.KAKAOPAY_CID?.trim(),
    base = process.env.KAKAOPAY_CALLBACK_BASE_URL?.trim();
  if (!key || !cid || !base)
    throw new AppError(
      503,
      "현재 결제를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요."
    );
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new AppError(503, "결제 서비스 설정을 확인해 주세요.");
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/" ||
    (url.protocol !== "https:" &&
      !(
        process.env.NODE_ENV !== "production" &&
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(url.hostname)
      ))
  )
    throw new AppError(503, "결제 콜백 주소 설정을 확인해 주세요.");
  return { key, cid, base: url.origin };
}
export function paymentAvailable() {
  if (mockPaymentMode()) return true;
  try {
    paymentSettings();
    return true;
  } catch {
    return false;
  }
}
export function trustedPaymentUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^https:\/\/online-payment\.kakaopay\.com\/(?!\/)[^\s\\]*$/i.test(value)
  );
}
async function call(path: string, body: Record<string, unknown>) {
  const { key, cid } = paymentSettings();
  let response: Response;
  try {
    response = await fetch(
      "https://open-api.kakaopay.com/online/v1/payment/" + path,
      {
        method: "POST",
        headers: {
          Authorization: "SECRET_KEY " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ cid, ...body }),
        signal: AbortSignal.timeout(10000),
        redirect: "error",
      }
    );
  } catch {
    throw new AppError(
      502,
      "결제사의 응답을 확인하지 못했습니다. 주문 상태를 다시 확인해 주세요."
    );
  }
  if (!response.ok)
    throw new AppError(
      502,
      "결제사 요청을 완료하지 못했습니다. 주문 상태를 다시 확인해 주세요."
    );
  try {
    const value = await response.json();
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error("invalid provider response");
    return value as Record<string, any>;
  } catch {
    throw new AppError(502, "결제사 응답을 확인할 수 없습니다.");
  }
}
export const paymentGateway = {
  async ready(o: PaymentOrder, callbackToken: string) {
    const { base } = paymentSettings();
    const callback = (action: string) =>
      base +
      "/api/payments/kakaopay/" +
      action +
      "?orderId=" +
      o.id +
      "&state=" +
      callbackToken;
    const r = await call("ready", {
      partner_order_id: o.id,
      partner_user_id: o.userId,
      item_name: o.menuName,
      quantity: o.quantity,
      total_amount: o.total,
      tax_free_amount: 0,
      approval_url: callback("approve"),
      cancel_url: callback("cancel"),
      fail_url: callback("fail"),
    });
    if (
      typeof r.tid !== "string" ||
      !r.tid ||
      r.tid.length > 40 ||
      !trustedPaymentUrl(r.next_redirect_mobile_url)
    )
      throw new AppError(502, "안전한 결제 주소를 확인하지 못했습니다.");
    return { tid: r.tid, url: r.next_redirect_mobile_url };
  },
  async approve(o: PaymentOrder, tid: string, pgToken: string) {
    return (await call("approve", {
      tid,
      partner_order_id: o.id,
      partner_user_id: o.userId,
      pg_token: pgToken,
    })) as unknown as ProviderOrder;
  },
  async lookup(tid: string) {
    return (await call("order", { tid })) as unknown as ProviderOrder;
  },
  async cancel(tid: string, total: number) {
    return (await call("cancel", {
      tid,
      cancel_amount: total,
      cancel_tax_free_amount: 0,
    })) as unknown as ProviderOrder;
  },
};
export function verifyPayment(r: ProviderOrder, o: PaymentOrder, tid: string) {
  if (
    !r ||
    r.tid !== tid ||
    r.partner_order_id !== o.id ||
    r.partner_user_id !== o.userId ||
    r.amount?.total !== o.total
  )
    throw new AppError(
      502,
      "결제 정보가 주문과 일치하지 않습니다. 확인 후 다시 시도해 주세요."
    );
}
