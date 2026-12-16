const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
process.env.NODE_ENV = "test";
test(
  "real MySQL purchases isolate accounts, serialize retries, filter Korean months, roll back and delete durably",
  { skip: !process.env.PURCHASE_TEST_DB },
  async () => {
    assert.match(process.env.DB_NAME || "", /^coffee_purchase_test_\d+$/);
    const { pool } = require("../dist/config/db");
    let server;
    try {
      for (const name of [
        "schema.sql",
        "migrations/006_community_schema.sql",
        "migrations/010_user_purchases.sql",
        "migrations/014_receipt_coupons.sql",
        "migrations/011_commerce.sql",
        "migrations/013_caffeine_coach.sql",
        "migrations/015_service_completion.sql",
        "migrations/018_review_deletion.sql",
      ]) {
        const sql = require("node:fs").readFileSync(
          require("node:path").join(__dirname, "../sql", name),
          "utf8"
        );
        for (const statement of sql
          .replace(/^\s*--.*$/gm, "")
          .split(";")
          .filter((s) => s.trim()))
          await pool.query(statement);
      }
      const { userStore } = require("../dist/modules/auth/userStore");
      const {
        newRefreshToken,
        signAccessToken,
      } = require("../dist/modules/auth/tokens");
      const tokens = [];
      for (const name of ["purchase-alice", "purchase-bob"]) {
        const u = await userStore.upsertKakaoUser({
          kakaoId: name,
          nickname: name,
          profileImageUrl: null,
        });
        const r = newRefreshToken(),
          sessionId = randomUUID();
        await userStore.saveRefreshToken(u.id, r.hash, r.expiresAt, sessionId);
        tokens.push(signAccessToken({ userId: u.id, role: u.role, sessionId }));
      }
      server = require("../dist/app").app.listen(0, "127.0.0.1");
      await once(server, "listening");
      async function request(path, method = "GET", token = tokens[0], body) {
        const r = await fetch(
          "http://127.0.0.1:" + server.address().port + "/api" + path,
          {
            method,
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: "Bearer " + token } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
          }
        );
        return { status: r.status, ...(await r.json()) };
      }
      const item = {
        cafeName: "기록 카페",
        menuName: "커피",
        quantity: 2,
        unitPrice: 2500,
        caffeineMg: null,
        purchasedAt: "2024-02-01T00:00:00+09:00",
        source: "manual",
      };
      const body = {
        items: [
          item,
          { ...item, purchasedAt: "2024-02-29T23:59:59.999+09:00" },
          { ...item, purchasedAt: "2024-03-01T00:00:00+09:00" },
        ],
        idempotencyKey: "purchase-test-key",
      };
      assert.equal(
        (await request("/purchases?month=2024-02", "GET", null)).status,
        401
      );
      assert.equal((await request("/purchases?month=bad")).status, 400);
      const saved = await Promise.all([
        request("/purchases/batch", "POST", tokens[0], body),
        request("/purchases/batch", "POST", tokens[0], body),
      ]);
      assert.deepEqual(
        saved.map((r) => r.status),
        [200, 200],
        JSON.stringify(saved)
      );
      assert.deepEqual(
        saved[0].data.map((r) => r.id),
        saved[1].data.map((r) => r.id)
      );
      assert.equal(saved[0].data.length, 3);
      assert.ok(
        saved[0].data.every(
          (r) => !r.verified && r.total === 5000 && r.source === "manual"
        )
      );
      assert.equal(
        (
          await request("/purchases/batch", "POST", tokens[0], {
            ...body,
            items: [{ ...item, unitPrice: 6000 }],
          })
        ).status,
        409
      );
      let feb = await request("/purchases?month=2024-02");
      assert.equal(feb.data.length, 2);
      assert.equal(
        Date.parse(feb.data[0].purchasedAt),
        Date.parse(item.purchasedAt)
      );
      assert.equal((await request("/purchases?month=2024-03")).data.length, 1);
      assert.deepEqual(
        (await request("/purchases?month=2024-02", "GET", tokens[1])).data,
        []
      );
      const id = feb.data[0].id;
      assert.equal(
        (await request("/purchases/" + id, "DELETE", tokens[1])).status,
        404
      );
      assert.equal(
        (
          await request("/purchases/batch", "POST", tokens[0], {
            idempotencyKey: "rollback-test-key",
            items: [item, { ...item, cafeId: "9999999999999" }],
          })
        ).status,
        400
      );
      const [rolled] = await pool.query(
        "SELECT COUNT(*) n FROM purchase_batches WHERE request_key=?",
        ["rollback-test-key"]
      );
      assert.equal(rolled[0].n, 0);
      assert.equal(
        (
          await request("/purchases/batch", "POST", tokens[0], {
            idempotencyKey: "fake-ocr-test",
            items: [{ ...item, source: "ocr", verified: true }],
          })
        ).status,
        400
      );
      assert.equal((await request("/purchases/" + id, "DELETE")).status, 200);
      assert.equal((await request("/purchases/" + id, "DELETE")).status, 200);
      assert.equal((await request("/purchases?month=2024-02")).data.length, 1);
      assert.equal(
        (await request("/purchases/batch", "POST", tokens[0], body)).data
          .length,
        2,
        "retry must not resurrect a deleted purchase"
      );
      const [remaining] = await pool.query(
        "SELECT COUNT(*) n FROM user_purchases WHERE deleted_at IS NULL"
      );
      assert.equal(remaining[0].n, 2);
      assert.equal((await request("/users/me/statistics")).data.reviewCount, 0);
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  }
);
