// 로컬 개발용 매장에만 시연 상품을 준비하고 실제 HTTP/DB로 주문 생성·취소를 검사한다.
// --provider-ready를 명시한 경우에만 테스트 결제 준비/조회 API를 실제 호출한다.
// 결제 인증·승인·환불 성공을 대신 만들지 않는다.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { env } = require("../dist/config/env");
const { DEV_CAFE_ID } = require("../dist/modules/ownerInvites/router");
const { trustedPaymentUrl } = require("../dist/modules/commerce/gateway");

const {
  parseDemoCallbackOrigin,
} = require("../dist/modules/commerce/demoGuard");

class DemoRequestError extends Error {
  constructor(message, uncertain) {
    super(message);
    this.uncertain = uncertain;
  }
}
async function runPaymentDemo({
  settings = env,
  args = process.argv.slice(2),
  fetchImpl = fetch,
  log = console.log,
  errorLog = console.error,
} = {}) {
  if (
    settings.nodeEnv !== "development" ||
    !["127.0.0.1", "localhost", "::1"].includes(settings.db.host) ||
    process.env.KAKAOPAY_CID?.trim() !== "TC0ONETIME"
  ) {
    throw new Error(
      "로컬 development와 테스트 CID TC0ONETIME 환경에서만 실행하세요."
    );
  }
  if (args.some((arg) => arg.startsWith("--") && arg !== "--provider-ready"))
    throw new Error("지원하지 않는 실행 옵션입니다.");
  const providerReady = args.includes("--provider-ready");
  const days = Number(args.find((arg) => !arg.startsWith("--")) || 17);
  if (!Number.isInteger(days) || days < 1 || days > 30)
    throw new Error("판매 기간은 1~30일입니다.");
  const base = `http://127.0.0.1:${settings.port}`;
  let session,
    orderId,
    cancelled = false;
  async function api(path, body, authenticated = true) {
    try {
      const response = await fetchImpl(base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Coffee-Payment-Demo": "1",
          ...(authenticated && session
            ? { Authorization: `Bearer ${session.accessToken}` }
            : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      });
      if (!response.ok)
        throw new DemoRequestError(
          `${path}: HTTP ${response.status} (서버 실행·개발용 코드·권한·설정 확인)`,
          response.status >= 500
        );
      const result = await response.json();
      if (!result.success)
        throw new DemoRequestError(`${path}: 요청 거절`, false);
      return result.data;
    } catch (reason) {
      if (reason instanceof DemoRequestError) throw reason;
      // 전송·본문 수신 실패는 서버가 이미 커밋했을 가능성이 있다. 원문 오류나 토큰은 출력하지 않는다.
      throw new DemoRequestError(`${path}: 응답을 확인하지 못했습니다.`, true);
    }
  }
  async function createWithRecovery(path, body) {
    try {
      return await api(path, body);
    } catch (reason) {
      if (!reason.uncertain) throw reason;
      log(
        "확인: 생성 응답이 불확실하여 동일한 본문·요청 키로 한 번 복구합니다."
      );
      try {
        return await api(path, body);
      } catch (retryError) {
        if (retryError.uncertain)
          errorLog(
            `생성 결과를 확인하지 못했습니다. 재실행 전에 앱에서 확인하세요. 경로: ${path}, 요청 키: ${body.idempotencyKey}`
          );
        throw retryError;
      }
    }
  }
  try {
    const profile = await api("/auth/dev/payment-demo", undefined, false);
    assert.equal(
      profile?.protocolVersion,
      1,
      "서버를 최신 점검 프로토콜로 업데이트한 뒤 다시 실행하세요."
    );
    const callbackOrigin = providerReady
      ? parseDemoCallbackOrigin(profile.callbackOrigin)
      : null;
    if (providerReady && !callbackOrigin)
      throw new Error(
        "실제 백엔드의 공개 HTTPS 콜백 origin이 없거나 유효하지 않습니다. 서버 설정 후 재시작하세요."
      );
    session = await api(
      "/auth/dev/owner",
      { code: process.env.DEV_OWNER_CODE?.trim() || "DEVOWN" },
      false
    );
    let owner = await api("/api/owner/me");
    if (!owner.cafe) {
      const code = process.env.DEV_OWNER_CODE?.trim() || "DEVOWN";
      const verified = await api("/api/owner/invites/verify", { code });
      assert.equal(verified.valid, true, "개발용 초대 코드를 확인해 주세요.");
      assert.equal(
        verified.cafe?.id,
        String(DEV_CAFE_ID),
        "개발용 매장만 연결할 수 있습니다."
      );
      await api("/api/owner/invites/accept", { code });
      owner = await api("/api/owner/me");
      log("OK: 개발용 초대 확인·수락으로 시연 매장 연결");
    }
    assert.equal(
      owner.cafe?.id,
      String(DEV_CAFE_ID),
      "개발용 매장 이외의 데이터는 변경하지 않습니다."
    );
    const menus = await api(`/api/cafes/${DEV_CAFE_ID}/menus`);
    const menu =
      menus.find(
        (m) =>
          m.available &&
          /아메리카노/.test(m.name) &&
          !/디카페인/.test(m.name) &&
          m.temperature === "ICE"
      ) || menus.find((m) => m.available && m.price > 0);
    assert.ok(menu, "개발용 매장에 판매 중인 메뉴가 필요합니다.");
    const existing = await api(`/api/owner/deals?cafeId=${DEV_CAFE_ID}`);
    let deal = existing.find(
      (d) =>
        d.active &&
        d.stock > 0 &&
        Date.parse(d.startsAt) <= Date.now() &&
        Date.parse(d.endsAt) > Date.now()
    );
    if (!deal) {
      const day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
      const startsAt = `${day}T00:00:00+09:00`;
      deal = await createWithRecovery("/api/owner/deals", {
        cafeId: String(DEV_CAFE_ID),
        menuId: menu.id,
        price: Math.min(1000, menu.price),
        stock: 20,
        active: true,
        startsAt,
        endsAt: new Date(Date.parse(startsAt) + days * 86400000).toISOString(),
        idempotencyKey: `payment-demo-${randomUUID()}`,
      });
      log("OK: 개발용 매장에 테스트 결제용 타임딜 준비");
    } else log("OK: 기존 판매 중 타임딜 재사용 (가격·기간·재고 덮어쓰기 없음)");
    const publicDeals = await api("/api/deals", undefined, false);
    assert.ok(publicDeals.some((d) => d.id === deal.id));
    const events = await api("/api/events", undefined, false);
    assert.ok(events.some((e) => e.dealId === deal.id));
    log("OK: 공개 타임딜·이벤트 목록 노출");
    const quote = await api("/api/orders/quote", {
      dealId: deal.id,
      quantity: 1,
    });
    assert.equal(quote.total, deal.price);
    const input = {
      dealId: deal.id,
      quantity: 1,
      expectedTotal: quote.total,
      idempotencyKey: randomUUID(),
      termsAccepted: true,
      privacyAccepted: true,
      pickupMinutes: 10,
      requestNote: "로컬 주문 API 사전 점검",
    };
    const order = await createWithRecovery("/api/orders", input);
    orderId = order.id;
    assert.equal(order.status, "PENDING_PAYMENT");
    assert.equal((await api("/api/orders", input)).id, orderId);
    assert.equal(
      (await api(`/api/deals/${deal.id}`, undefined, false)).stock,
      deal.stock - 1
    );
    const ownerOrders = await api(`/api/owner/orders?cafeId=${DEV_CAFE_ID}`);
    assert.ok(
      !ownerOrders.some((o) => o.id === orderId),
      "결제 전 주문은 점주 접수 목록에 노출하지 않습니다."
    );
    log(
      "OK: 서버 견적·주문 생성·중복 요청 방지·재고 예약·미결제 주문 접수 차단"
    );
    if (providerReady) {
      assert.equal(
        quote.paymentAvailable,
        true,
        "백엔드에 결제 설정이 필요합니다."
      );
      const paymentKey = `${input.idempotencyKey}-payment`;
      const ready = await api(`/api/orders/${orderId}/pay`, {
        idempotencyKey: paymentKey,
      });
      assert.equal(ready.orderId, orderId);
      assert.ok(trustedPaymentUrl(ready.paymentUrl));
      const retry = await api(`/api/orders/${orderId}/pay`, {
        idempotencyKey: paymentKey,
      });
      assert.ok(
        retry.paymentUrl === ready.paymentUrl,
        "동일한 요청 키는 같은 결제창 주소를 반환해야 합니다."
      );
      assert.equal(
        (await api(`/api/orders/${orderId}`)).status,
        "PENDING_PAYMENT"
      );
      log(
        "OK: 실제 카카오페이 테스트 ready·공식 결제 URL 수신·중복 준비 요청 복구"
      );
      // state를 추측한 외부 요청은 승인/취소를 진행하지 못해야 한다.
      // 결제 준비를 처리하는 서버가 반환한 주소로 반드시 검사한다.
      // 스크립트 터미널의 콜백 설정은 사용하지 않는다.
      const response = await fetchImpl(
        `${callbackOrigin}/api/payments/kakaopay/cancel?orderId=${orderId}&state=invalid-check-state`,
        { redirect: "manual", signal: AbortSignal.timeout(15000) }
      );
      assert.equal(
        response.status,
        403,
        "HTTPS 중계에서 잘못된 state는 거절되어야 합니다."
      );
      assert.equal(
        response.headers.get("x-coffee-payment-callback-result"),
        "invalid-state",
        "403 응답이 실제 백엔드의 결제 state 검증 결과인지 확인할 수 없습니다."
      );
      assert.equal(
        (await api(`/api/orders/${orderId}`)).status,
        "PENDING_PAYMENT"
      );
      log("OK: 서버 HTTPS 복귀 경로의 잘못된 state 차단·주문 유지");
    }
    assert.equal(
      (await api(`/api/orders/${orderId}/cancel`, {})).status,
      "CANCELLED"
    );
    cancelled = true;
    assert.equal(
      (await api(`/api/orders/${orderId}/cancel`, {})).status,
      "CANCELLED"
    );
    assert.equal(
      (await api(`/api/deals/${deal.id}`, undefined, false)).stock,
      deal.stock
    );
    assert.ok(
      (await api(`/api/owner/orders?cafeId=${DEV_CAFE_ID}`)).some(
        (o) => o.id === orderId && o.status === "CANCELLED"
      )
    );
    log("OK: 미결제 주문 취소·중복 취소·재고 복원");
    log(
      JSON.stringify(
        {
          cafe: owner.cafe.name,
          dealId: deal.id,
          menu: deal.menuName,
          price: deal.price,
          stock: deal.stock,
          endsAt: deal.endsAt,
          paymentAvailable: quote.paymentAvailable,
        },
        null,
        2
      )
    );
    log(
      providerReady
        ? "실제 테스트 결제 준비·조회만 호출했습니다. 기기 인증·승인·환불·앱 복귀는 미검증입니다."
        : "결제사 호출·결제 인증·승인·환불·앱 복귀는 수행하지 않았습니다."
    );
    if (!quote.paymentAvailable)
      throw new Error(
        "주문 검사는 통과했지만 백엔드의 결제 설정이 비어 있습니다."
      );
  } finally {
    if (orderId && !cancelled) {
      try {
        await api(`/api/orders/${orderId}/cancel`, {});
      } catch {
        errorLog("점검 주문 취소 상태를 앱에서 확인하세요.");
      }
    }
    if (session?.refreshToken) {
      try {
        await api(
          "/api/auth/logout",
          { refreshToken: session.refreshToken },
          false
        );
      } catch {
        errorLog("점검 로그인 세션 종료를 확인하지 못했습니다.");
      }
    }
  }
}
if (require.main === module)
  runPaymentDemo().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { runPaymentDemo };
