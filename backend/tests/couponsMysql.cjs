const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
process.env.NODE_ENV = "test";

// 영수증 한 장당 쿠폰 한 장, 중복 방지와 쿠폰 사용을 실제 MySQL에서 확인합니다.
test(
  "real MySQL receipt verification issues one coupon per receipt and coupons are used once",
  { skip: !process.env.COUPON_TEST_DB },
  async () => {
    assert.match(process.env.DB_NAME || "", /^coffee_coupon_test_\d+$/);
    const fs = require("node:fs");
    const path = require("node:path");
    const { pool } = require("../dist/config/db");
    let server;
    try {
      for (const name of [
        "schema.sql",
        "migrations/006_community_schema.sql",
        "migrations/010_user_purchases.sql",
        "migrations/014_receipt_coupons.sql",
        "migrations/014_receipt_coupons.sql", // 다시 실행해도 안전해야 합니다.
        "migrations/011_commerce.sql",
        "migrations/013_caffeine_coach.sql",
        "migrations/015_service_completion.sql",
        "migrations/018_review_deletion.sql",
      ]) {
        const sql = fs.readFileSync(path.join(__dirname, "../sql", name), "utf8");
        for (const statement of sql
          .replace(/^\s*--.*$/gm, "")
          .split(";")
          .filter((s) => s.trim()))
          await pool.query(statement);
      }
      const { userStore } = require("../dist/modules/auth/userStore");
      const { newRefreshToken, signAccessToken } = require("../dist/modules/auth/tokens");
      const { registerReceiptScan } = require("../dist/modules/coupons/rewards");
      const users = [];
      for (const name of ["coupon-alice", "coupon-bob"]) {
        const u = await userStore.upsertKakaoUser({ kakaoId: name, nickname: name, profileImageUrl: null });
        const r = newRefreshToken(),
          sessionId = randomUUID();
        await userStore.saveRefreshToken(u.id, r.hash, r.expiresAt, sessionId);
        users.push({ id: u.id, token: signAccessToken({ userId: u.id, role: u.role, sessionId }) });
      }
      const [alice, bob] = users;
      server = require("../dist/app").app.listen(0, "127.0.0.1");
      await once(server, "listening");
      async function request(p, method = "GET", user = alice, body) {
        const r = await fetch("http://127.0.0.1:" + server.address().port + "/api" + p, {
          method,
          headers: {
            "Content-Type": "application/json",
            ...(user ? { Authorization: "Bearer " + user.token } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        return { status: r.status, ...(await r.json()) };
      }
      const now = new Date();
      const paidAt = (minutesAgo) => new Date(now.getTime() - minutesAgo * 60000).toISOString();
      const receipt = (n, extra = {}) => ({
        storeName: "메가MGC커피 행신역점",
        purchasedAt: paidAt(n),
        total: 2000 + n,
        transactionRef: "A" + (1000 + n),
        ...extra,
      });
      const scan = (user, r) => registerReceiptScan(user.id, r, "img-" + randomUUID(), now);
      const save = (user, receiptId, key) =>
        request("/purchases/batch", "POST", user, {
          idempotencyKey: key,
          items: [
            {
              cafeName: "메가MGC커피 행신역점",
              menuName: "아이스 아메리카노",
              quantity: 1,
              unitPrice: 2000,
              caffeineMg: null,
              purchasedAt: paidAt(1),
              source: receiptId ? "ocr" : "manual",
              ...(receiptId ? { receiptId } : {}),
            },
          ],
        });

      // 인증할 수 없는 영수증은 id 없이 이유만 돌려줍니다.
      assert.ok("verificationNote" in (await registerReceiptScan(null, receipt(1), "h", now)));
      assert.ok("verificationNote" in (await scan(alice, receipt(1, { total: null }))));
      assert.ok("verificationNote" in (await scan(alice, receipt(60 * 24 * 31))));
      assert.ok("verificationNote" in (await scan(alice, receipt(-30))));

      // 서로 다른 영수증·요청 키를 동시에 저장해도
      // 회원 잠금을 먼저 잡으므로 교착 상태 없이 둘 다 저장돼야 합니다(PR #84 리뷰).
      const first = await scan(alice, receipt(1));
      const second = await scan(alice, receipt(2));
      const together = await Promise.all([
        save(alice, first.id, "coupon-key-1"),
        save(alice, second.id, "coupon-key-2"),
      ]);
      for (const saved of together) {
        assert.equal(saved.status, 200, JSON.stringify(saved));
        assert.ok(saved.data.every((p) => p.verified && p.source === "ocr"));
      }
      let stats = await request("/users/me/statistics");
      // 인증 2장은 도장만 쌓이고 쿠폰은 아직 나오지 않습니다.
      assert.deepEqual(stats.data.receiptReward, { total: 2, progress: 2, target: 3 });
      assert.equal(stats.data.stamps, 2);
      assert.equal((await request("/coupons")).data.length, 0);

      // 다른 사람이 받은 영수증 id로는 인증할 수 없습니다.
      const third = await scan(alice, receipt(3));
      const stolen = await save(bob, third.id, "bob-steals");
      assert.equal(stolen.status, 404);
      assert.equal(stolen.code, "RECEIPT_REJECTED");

      // 같은 영수증을 동시에 두 번 저장해도 한 번만 인증되고, 같은 요청 키 재시도는 그대로 성공합니다.
      const retries = await Promise.all([save(alice, third.id, "coupon-key-3"), save(alice, third.id, "coupon-key-3")]);
      assert.deepEqual(retries.map((r) => r.status), [200, 200], JSON.stringify(retries));
      const again = await save(alice, third.id, "coupon-key-3-other");
      assert.equal(again.status, 409);
      assert.equal(again.code, "RECEIPT_REJECTED");

      // 세 번째 영수증을 인증하면 30일 기한의 1,000원 쿠폰을 한 장 발급합니다.
      stats = await request("/users/me/statistics");
      assert.deepEqual(stats.data.receiptReward, { total: 3, progress: 0, target: 3 });
      let coupons = (await request("/coupons")).data;
      assert.equal(coupons.length, 1);
      const [coupon] = coupons;
      assert.equal(coupon.type, "FIXED");
      assert.equal(coupon.value, 1000);
      assert.equal(coupon.status, "ACTIVE");
      assert.match(coupon.code, /^\d{14}$/);
      const days = (Date.parse(coupon.expiresAt) - now.getTime()) / 86400000;
      assert.ok(days > 29 && days <= 30, String(days));
      assert.equal((await request("/coupons?status=USED")).data.length, 0);
      assert.equal((await request("/coupons?status=bad")).status, 400);

      // 이미 인증된 영수증은 다른 계정이 다시 찍어도 인증할 수 없습니다.
      assert.match((await scan(bob, receipt(3))).verificationNote, /이미 인증된/);
      // 인증 전 스캔이 둘이면 먼저 저장한 쪽만 인증됩니다.
      const bobFirst = await scan(bob, receipt(4));
      const aliceSecond = await scan(alice, receipt(4));
      assert.equal((await save(bob, bobFirst.id, "bob-receipt-4")).status, 200);
      const lost = await save(alice, aliceSecond.id, "alice-receipt-4");
      assert.equal(lost.status, 409);
      assert.equal(lost.code, "RECEIPT_REJECTED");
      assert.match(lost.message, /한 번만/);
      assert.equal((await request("/coupons")).data.length, 1);
      // bob은 인증 1장이라 아직 쿠폰이 없습니다.
      assert.equal((await request("/coupons", "GET", bob)).data.length, 0);
      // 거절된 요청은 롤백되어, 같은 내용을 인증 없이 새 요청 키로 저장할 수 있습니다.
      const plain = await save(alice, null, "alice-receipt-4-plain");
      assert.equal(plain.status, 200);
      assert.ok(plain.data.every((p) => !p.verified));

      // 쿠폰 사용: 다른 사람은 404, 한 번 사용하면 다시 쓸 수 없습니다.
      assert.equal((await request(`/coupons/${coupon.id}/use`, "POST", bob, {})).status, 404);
      const used = await request(`/coupons/${coupon.id}/use`, "POST", alice, {});
      assert.equal(used.status, 200, JSON.stringify(used));
      assert.equal(used.data.status, "USED");
      assert.ok(used.data.usedAt);
      assert.equal((await request(`/coupons/${coupon.id}/use`, "POST", alice, {})).status, 409);
      assert.equal((await request("/coupons?status=USED")).data.length, 1);

      // 유효기간이 지나면 조회 시 EXPIRED이고 사용할 수 없습니다.
      await pool.query(
        "INSERT INTO coupons(user_id,coupon_type,title,issue_key,discount_type,discount_value,coupon_code,issued_at,valid_until) VALUES(?, 'VERIFICATION', '지난 쿠폰', 'TEST:old', 'FIXED', 1000, '00000000000001', ?, ?)",
        [alice.id, new Date(now.getTime() - 40 * 86400000), new Date(now.getTime() - 60000)]
      );
      coupons = (await request("/coupons?status=EXPIRED")).data;
      assert.equal(coupons.length, 1);
      assert.equal((await request(`/coupons/${coupons[0].id}/use`, "POST", alice, {})).status, 409);
      assert.equal((await request("/coupons", "GET", null)).status, 401);

      // 직접 입력한 기록은 인증·도장과 무관합니다.
      const manual = await save(alice, null, "manual-key");
      assert.equal(manual.status, 200);
      assert.ok(manual.data.every((p) => !p.verified && p.source === "manual"));
      assert.equal((await request("/users/me/statistics")).data.receiptReward.total, 3);
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  }
);
