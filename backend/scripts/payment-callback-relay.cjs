// 무료 HTTPS 터널은 이 포트에만 연결한다. 앱 API/개발자 로그인은 외부에 전달하지 않는다.
const http = require("node:http");

function createRelay(backendPort = 8080) {
  if (!Number.isInteger(backendPort) || backendPort < 1 || backendPort > 65535)
    throw new Error("백엔드 포트는 1~65535여야 합니다.");
  return http.createServer({ maxHeaderSize: 8192 }, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    // 원문 경로로 검사하여 정규화·인코딩 우회도 다른 API로 전달하지 않는다.
    if (
      !/^\/api\/payments\/kakaopay\/(approve|cancel|fail)(?:\?[^#\s\\]*)?$/.test(
        req.url || ""
      ) ||
      req.url.length > 4096
    ) {
      res.writeHead(404).end("Not found");
      return;
    }
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      res.writeHead(405).end("Method not allowed");
      return;
    }
    try {
      const upstream = await fetch(
        `http://127.0.0.1:${backendPort}${req.url}`,
        {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(30000),
        }
      );
      const location = upstream.headers.get("location");
      if (location) {
        const target = new URL(location);
        if (
          target.protocol !== "coffeestation:" ||
          target.hostname !== "payment-return" ||
          target.username ||
          target.password ||
          target.port ||
          target.pathname ||
          target.hash
        )
          throw new Error("허용되지 않은 복귀 주소");
        res.setHeader("Location", location);
      }
      // 상태 검증 식별값도 정확한 상태·값일 때만 전달한다. 다른 헤더는 복사하지 않는다.
      if (
        upstream.status === 403 &&
        upstream.headers.get("x-coffee-payment-callback-result") ===
          "invalid-state"
      )
        res.setHeader("X-Coffee-Payment-Callback-Result", "invalid-state");
      // 백엔드 오류 본문/토큰은 외부로 재전달하지 않는다. 승인 결과는 앱이 인증된 API로 조회한다.
      await upstream.body?.cancel();
      res
        .writeHead(upstream.status)
        .end(location ? undefined : "결제 처리 결과는 앱에서 확인해 주세요.");
    } catch {
      res.writeHead(502).end("결제 상태를 앱에서 다시 확인해 주세요.");
    }
  });
}

if (require.main === module) {
  const port = Number(process.argv[2] || 8090);
  const backendPort = Number(process.argv[3] || 8080);
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    port === backendPort
  ) {
    console.error("중계 포트는 백엔드와 다른 1~65535 값을 사용하세요.");
    process.exitCode = 1;
  } else {
    const server = createRelay(backendPort);
    server.on("error", () => {
      console.error("중계 포트를 열 수 없습니다. 포트 사용 상태를 확인하세요.");
      process.exitCode = 1;
    });
    server.listen(port, "127.0.0.1", () => {
      console.log(
        `결제 복귀 중계: http://127.0.0.1:${port} → 백엔드 ${backendPort}`
      );
      console.log(
        "HTTPS 터널은 중계 포트에만 연결하세요. 이 도구는 백엔드를 시작하지 않습니다."
      );
    });
  }
}
module.exports = { createRelay };
