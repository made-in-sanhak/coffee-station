const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
process.env.NODE_ENV = "test";
test(
  "commerce HTTP and MySQL: permissions, inventory races, durable payment recovery and owner lifecycle",
  { skip: !process.env.COMMERCE_TEST_DB },
  async (t) => {
    assert.match(process.env.DB_NAME || "", /^coffee_commerce_test_\d+$/);
    const { pool } = require("../dist/config/db");
    let server;
    const { paymentGateway } = require("../dist/modules/commerce/gateway");
    const originalGateway = { ...paymentGateway };
    const payments = require("../dist/modules/commerce/payments");
    const provider = new Map(),
      callbacks = new Map();
    let readyCalls = 0,
      approveCalls = 0,
      cancelCalls = 0;
    const savedEnv = { ...process.env };
    try {
      for (const file of [
        "schema.sql",
        "migrations/006_community_schema.sql",
        "migrations/007_owner_invites.sql",
        "migrations/008_owner_management.sql",
        "migrations/007_caffeine_intakes.sql",
        "migrations/011_commerce.sql",
        // 픽업 준비 완료 알림이 notifications(013)에 저장된다.
        "migrations/013_caffeine_coach.sql",
      ]) {
        const sql = require("node:fs").readFileSync(
          require("node:path").join(__dirname, "../sql", file),
          "utf8"
        );
        for (const statement of sql
          .replace(/^\s*--.*$/gm, "")
          .split(";")
          .filter((s) => s.trim()))
          await pool.query(statement);
      }
      const { userStore } = require("../dist/modules/auth/userStore"),
        {
          newRefreshToken,
          signAccessToken,
        } = require("../dist/modules/auth/tokens");
      async function login(name) {
        const u = await userStore.upsertKakaoUser({
            kakaoId: name,
            nickname: name,
            profileImageUrl: null,
          }),
          refresh = newRefreshToken(),
          sessionId = randomUUID();
        await userStore.saveRefreshToken(
          u.id,
          refresh.hash,
          refresh.expiresAt,
          sessionId
        );
        return {
          ...u,
          token: signAccessToken({ userId: u.id, role: u.role, sessionId }),
        };
      }
      const owner = await login("commerce-owner"),
        buyer = await login("commerce-buyer"),
        other = await login("commerce-other");
      await pool.query(
        "INSERT INTO cafes(cafe_id,owner_id,name,address,latitude,longitude) VALUES(101,?,'내 매장','서울',37,127),(102,?,'다른 매장','서울',37,127)",
        [owner.id, other.id]
      );
      await pool.query(
        "INSERT INTO menus(menu_id,standard_name,category) VALUES(1,'커피','COFFEE')"
      );
      await pool.query(
        "INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,verified_at) VALUES(1,101,1,'Regular','ICE',3000,'OWNER',CURRENT_DATE),(2,102,1,'Regular','ICE',3000,'OWNER',CURRENT_DATE)"
      );
      server = require("../dist/app").app.listen(0, "127.0.0.1");
      await once(server, "listening");
      async function request(path, method = "GET", user = owner, body) {
        const r = await fetch(
          "http://127.0.0.1:" + server.address().port + path,
          {
            method,
            redirect: "manual",
            headers: {
              "Content-Type": "application/json",
              ...(user ? { Authorization: "Bearer " + user.token } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
          }
        );
        const json = r.headers.get("content-type")?.includes("application/json")
          ? await r.json()
          : {};
        return {
          status: r.status,
          location: r.headers.get("location"),
          ...json,
        };
      }
      const base = {
        cafeId: "101",
        menuId: "1",
        price: 2500,
        stock: 5,
        active: true,
        startsAt: new Date(Date.now() - 60000).toISOString(),
        endsAt: new Date(Date.now() + 3600000).toISOString(),
      };
      async function deal(patch = {}) {
        const r = await request("/api/owner/deals", "POST", owner, {
          ...base,
          idempotencyKey: randomUUID(),
          ...patch,
        });
        assert.equal(r.status, 201, JSON.stringify(r));
        return r.data;
      }
      async function order(dealId, user = buyer, patch = {}) {
        return request("/api/orders", "POST", user, {
          dealId,
          quantity: 1,
          expectedTotal: 2500 * (patch.quantity ?? 1),
          termsAccepted: true,
          privacyAccepted: true,
          idempotencyKey: randomUUID(),
          ...patch,
        });
      }
      const readDeal = async (d) => (await request("/api/deals/" + d.id)).data;
      const response = (o, status = "READY") => ({
        tid: "T" + o.id,
        partner_order_id: o.id,
        partner_user_id: o.userId,
        amount: { total: o.total },
        status,
        canceled_amount: { total: 0 },
      });
      paymentGateway.ready = async (o, token) => {
        readyCalls++;
        const r = response(o);
        provider.set(r.tid, r);
        callbacks.set(o.id, token);
        return {
          tid: r.tid,
          url: "https://online-payment.kakaopay.com/pay/" + o.id,
        };
      };
      paymentGateway.approve = async (o, tid) => {
        approveCalls++;
        const r = { ...provider.get(tid), status: "SUCCESS_PAYMENT" };
        provider.set(tid, r);
        return r;
      };
      paymentGateway.lookup = async (tid) => provider.get(tid);
      paymentGateway.cancel = async (tid, total) => {
        cancelCalls++;
        const r = {
          ...provider.get(tid),
          status: "CANCEL_PAYMENT",
          canceled_amount: { total },
        };
        provider.set(tid, r);
        return r;
      };
      function configured() {
        Object.assign(process.env, {
          KAKAOPAY_SECRET_KEY: "test-in-process-only",
          KAKAOPAY_CID: "TC0ONETIME",
          KAKAOPAY_CALLBACK_BASE_URL: "https://payment.example",
        });
      }
      async function prepare(o) {
        const key = "payment-" + o.id;
        const r = await request("/api/orders/" + o.id + "/pay", "POST", buyer, {
          idempotencyKey: key,
        });
        assert.equal(r.status, 200, JSON.stringify(r));
        return { r, key };
      }
      async function approve(o) {
        const r = await request(
          "/api/payments/kakaopay/approve?orderId=" +
            o.id +
            "&state=" +
            callbacks.get(o.id) +
            "&pg_token=test-pg",
          "GET",
          null
        );
        assert.equal(r.status, 303, JSON.stringify(r));
        assert.equal(
          r.location,
          "coffeestation://payment-return?orderId=" + o.id
        );
      }
      await t.test(
        "owner scope, validation, event feed and safe creation retries",
        async () => {
          assert.equal(
            (await request("/api/owner/deals", "POST", null, base)).status,
            401
          );
          assert.equal(
            (
              await request("/api/owner/deals", "POST", other, {
                ...base,
                idempotencyKey: randomUUID(),
              })
            ).status,
            403
          );
          for (const patch of [
            { price: 3001 },
            { stock: -1 },
            { menuId: "2" },
            { endsAt: base.startsAt },
          ])
            assert.equal(
              (
                await request("/api/owner/deals", "POST", owner, {
                  ...base,
                  idempotencyKey: randomUUID(),
                  ...patch,
                })
              ).status,
              400
            );
          const key = randomUUID(),
            d = await deal({ idempotencyKey: key });
          const retry = await deal({ idempotencyKey: key });
          assert.equal(d.id, retry.id);
          assert.equal(
            (
              await request("/api/owner/deals", "POST", owner, {
                ...base,
                price: 2400,
                idempotencyKey: key,
              })
            ).status,
            409
          );
          assert.equal(
            (await request("/api/owner/deals?cafeId=101", "GET", other)).status,
            403
          );
          const hidden = await deal({ active: false }),
            future = await deal({
              startsAt: new Date(Date.now() + 60000).toISOString(),
            }),
            empty = await deal({ stock: 0 });
          const visible = (await request("/api/deals", "GET", null)).data.map(
            (d) => d.id
          );
          assert.ok(visible.includes(d.id));
          for (const id of [hidden.id, future.id, empty.id])
            assert.ok(!visible.includes(id));
          assert.ok(
            (await request("/api/events", "GET", null)).data.some(
              (e) => e.dealId === d.id
            )
          );
          assert.equal(
            (
              await request("/api/owner/deals/" + d.id, "PATCH", other, {
                ...base,
                revision: d.revision,
              })
            ).status,
            403
          );
          assert.equal(
            (
              await request("/api/owner/deals/" + d.id, "PATCH", owner, {
                ...base,
                revision: d.revision,
                price: 2400,
              })
            ).status,
            200
          );
          assert.equal(
            (
              await request("/api/owner/deals/" + d.id, "PATCH", owner, {
                ...base,
                revision: d.revision,
              })
            ).status,
            409
          );
          assert.equal(
            (await request("/api/owner/deals/" + d.id, "DELETE")).status,
            200
          );
          assert.equal((await request("/api/deals/" + d.id)).status, 404);
        }
      );
      await t.test(
        "concurrent last-item reservations never oversell; same request reserves only once",
        async () => {
          const d = await deal({ stock: 1 }),
            results = await Promise.all([
              order(d.id, buyer),
              order(d.id, other),
            ]);
          assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
          const winner = results.find((r) => r.status === 201).data,
            user = results[0].status === 201 ? buyer : other;
          assert.equal((await readDeal(d)).stock, 0);
          assert.equal(
            (
              await request(
                "/api/orders/" + winner.id,
                "GET",
                user === buyer ? other : buyer
              )
            ).status,
            404
          );
          const cancelled = await request(
            "/api/orders/" + winner.id + "/cancel",
            "POST",
            user
          );
          assert.equal(cancelled.status, 200);
          await request("/api/orders/" + winner.id + "/cancel", "POST", user);
          assert.equal((await readDeal(d)).stock, 1);
          const d2 = await deal({ stock: 2 }),
            key = randomUUID(),
            same = await Promise.all([
              order(d2.id, buyer, { idempotencyKey: key }),
              order(d2.id, buyer, { idempotencyKey: key }),
            ]);
          assert.deepEqual(
            same.map((r) => r.status),
            [201, 201]
          );
          assert.equal(same[0].data.id, same[1].data.id);
          assert.equal((await readDeal(d2)).stock, 1);
          assert.equal(
            (await order(d2.id, buyer, { idempotencyKey: key, quantity: 2 }))
              .status,
            409
          );
          assert.equal(
            (
              await request("/api/owner/deals/" + d2.id, "PATCH", owner, {
                ...base,
                stock: 100,
                revision: d2.revision,
              })
            ).status,
            409
          );
        }
      );
      await t.test(
        "quotes ignore client totals, require both consents, and missing payment configuration fails closed",
        async () => {
          const d = await deal();
          for (const patch of [
            { termsAccepted: false },
            { privacyAccepted: false },
            { quantity: 21 },
            { couponId: "fake" },
          ])
            assert.equal((await order(d.id, buyer, patch)).status, 400);
          delete process.env.KAKAOPAY_SECRET_KEY;
          delete process.env.KAKAOPAY_CID;
          delete process.env.KAKAOPAY_CALLBACK_BASE_URL;
          const quote = await request("/api/orders/quote", "POST", buyer, {
            dealId: d.id,
            quantity: 2,
            total: 1,
          });
          assert.equal(quote.data.total, 5000);
          assert.equal(quote.data.paymentAvailable, false);
          const o = (await order(d.id, buyer, { total: 1 })).data;
          assert.equal(o.total, 2500);
          assert.equal(
            (
              await request("/api/orders/" + o.id + "/pay", "POST", buyer, {
                idempotencyKey: randomUUID(),
              })
            ).status,
            503
          );
          const [rows] = await pool.query(
            "SELECT state FROM commerce_payments WHERE order_id=?",
            [o.id]
          );
          assert.equal(rows[0].state, "NONE");
          await request("/api/orders/" + o.id + "/cancel", "POST", buyer);
          configured();
        }
      );
      await t.test(
        "stale quotes reject before reservation and same-key retries recover the original order after price changes",
        async () => {
          configured();
          const d = await deal({ stock: 2 });
          const quote = await request("/api/orders/quote", "POST", buyer, {
            dealId: d.id,
            quantity: 1,
          });
          const key = randomUUID();
          const changed = await request(
            "/api/owner/deals/" + d.id,
            "PATCH",
            owner,
            { ...base, stock: 2, price: 2900, revision: d.revision }
          );
          assert.equal(changed.status, 200, JSON.stringify(changed));
          const stale = await order(d.id, buyer, {
            idempotencyKey: key,
            expectedTotal: quote.data.total,
          });
          assert.equal(stale.status, 409, JSON.stringify(stale));
          assert.equal((await readDeal(d)).stock, 2);
          const [none] = await pool.query(
            "SELECT COUNT(*) n FROM commerce_orders WHERE user_id=? AND request_key=?",
            [buyer.id, key]
          );
          assert.equal(none[0].n, 0);
          const fresh = await request("/api/orders/quote", "POST", buyer, {
            dealId: d.id,
            quantity: 1,
          });
          const created = await order(d.id, buyer, {
            idempotencyKey: key,
            expectedTotal: fresh.data.total,
          });
          assert.equal(created.status, 201, JSON.stringify(created));
          assert.equal(created.data.total, 2900);
          const reserved = await readDeal(d);
          assert.equal(
            (
              await request("/api/owner/deals/" + d.id, "PATCH", owner, {
                ...base,
                stock: reserved.stock,
                price: 2400,
                revision: reserved.revision,
              })
            ).status,
            200
          );
          const replay = await order(d.id, buyer, {
            idempotencyKey: key,
            expectedTotal: fresh.data.total,
          });
          assert.equal(replay.status, 201, JSON.stringify(replay));
          assert.equal(replay.data.id, created.data.id);
          assert.equal(replay.data.total, 2900);
          assert.equal((await readDeal(d)).stock, 1);
          await prepare(created.data);
          assert.equal(provider.get("T" + created.data.id).amount.total, 2900);
          assert.equal(
            (
              await request(
                "/api/orders/" + created.data.id + "/cancel",
                "POST",
                buyer
              )
            ).status,
            200
          );
        }
      );
      await t.test(
        "payment preparation and approval replay safely; owner lifecycle enforces transitions and ownership",
        async () => {
          const d = await deal(),
            o = (await order(d.id)).data,
            before = readyCalls;
          const { key } = await prepare(o);
          const again = await request(
            "/api/orders/" + o.id + "/pay",
            "POST",
            buyer,
            { idempotencyKey: key }
          );
          assert.equal(again.status, 200);
          assert.equal(readyCalls, before + 1);
          assert.equal(
            (
              await request(
                "/api/payments/kakaopay/approve?orderId=" +
                  o.id +
                  "&state=forged&pg_token=forged",
                "GET",
                null
              )
            ).status,
            403
          );
          await approve(o);
          const approvedBefore = approveCalls;
          await approve(o);
          assert.equal(approveCalls, approvedBefore);
          assert.equal(
            (await request("/api/orders/" + o.id, "GET", buyer)).data.status,
            "PAID"
          );
          assert.equal(
            (
              await request(
                "/api/owner/orders/" + o.id + "/accept",
                "POST",
                other
              )
            ).status,
            403
          );
          assert.equal(
            (
              await request(
                "/api/owner/orders/" + o.id + "/ready",
                "POST",
                owner
              )
            ).status,
            409
          );
          for (const [action, status] of [
            ["accept", "ACCEPTED"],
            ["ready", "READY"],
            ["complete", "PICKED_UP"],
          ]) {
            const r = await request(
              "/api/owner/orders/" + o.id + "/" + action,
              "POST"
            );
            assert.equal(r.status, 200, JSON.stringify(r));
            assert.equal(r.data.status, status);
            assert.equal(
              (
                await request(
                  "/api/owner/orders/" + o.id + "/" + action,
                  "POST"
                )
              ).status,
              200
            );
          }
          assert.equal(
            (await request("/api/orders/" + o.id + "/cancel", "POST", buyer))
              .status,
            409
          );
          // ready 전이가 같은 트랜잭션에서 손님에게 알림을 정확히 하나 남겼다.
          const [notes] = await pool.query(
            "SELECT user_id,type,target_id FROM notifications WHERE dedupe_key=?",
            ["ORDER_READY:" + o.id]
          );
          assert.equal(notes.length, 1);
          assert.equal(Number(notes[0].user_id), Number(buyer.id));
          assert.equal(notes[0].type, "ORDER_READY");
          assert.equal(notes[0].target_id, null);
          const dashboard = await request("/api/owner/dashboard?cafeId=101");
          assert.equal(dashboard.status, 200, JSON.stringify(dashboard));
          assert.ok(dashboard.data.todaySales >= 2500);
          assert.ok(dashboard.data.deals.some((x) => x.id === d.id));
        }
      );
      await t.test(
        "a lost approval response is recovered by provider lookup without approving again",
        async () => {
          const d = await deal(),
            o = (await order(d.id)).data;
          await prepare(o);
          const normal = paymentGateway.approve;
          paymentGateway.approve = async (...args) => {
            await normal(...args);
            throw new (require("../dist/common/AppError").AppError)(
              502,
              "lost response"
            );
          };
          const r = await request(
            "/api/payments/kakaopay/approve?orderId=" +
              o.id +
              "&state=" +
              callbacks.get(o.id) +
              "&pg_token=test",
            "GET",
            null
          );
          assert.equal(r.status, 502);
          paymentGateway.approve = normal;
          const before = approveCalls;
          assert.equal(
            (await request("/api/orders/" + o.id, "GET", buyer)).data.status,
            "PAID"
          );
          assert.equal(approveCalls, before);
        }
      );
      await t.test(
        "expired uncertain approvals remain tracked until late success is refunded exactly once",
        async () => {
          const d = await deal({ stock: 1 }),
            o = (await order(d.id)).data;
          await prepare(o);
          const tid = "T" + o.id,
            normal = paymentGateway.approve;
          const callback =
            "/api/payments/kakaopay/approve?orderId=" +
            o.id +
            "&state=" +
            callbacks.get(o.id) +
            "&pg_token=test";
          try {
            paymentGateway.approve = async () => {
              provider.set(tid, {
                ...provider.get(tid),
                status: "AUTH_PASSWORD",
              });
              throw new (require("../dist/common/AppError").AppError)(
                502,
                "approval timeout"
              );
            };
            assert.equal((await request(callback, "GET", null)).status, 502);
          } finally {
            paymentGateway.approve = normal;
          }
          await pool.query(
            "UPDATE commerce_orders SET expires_at=? WHERE id=?",
            [new Date(Date.now() - 1000), o.id]
          );
          const beforeCancel = cancelCalls,
            beforeApprove = approveCalls;
          for (let i = 0; i < 2; i++) await payments.sweepOrders();
          const pending = await request("/api/orders/" + o.id, "GET", buyer);
          assert.equal(
            pending.data.status,
            "PENDING_PAYMENT",
            JSON.stringify(pending)
          );
          const [tracking] = await pool.query(
            "SELECT state FROM commerce_payments WHERE order_id=?",
            [o.id]
          );
          assert.equal(tracking[0].state, "APPROVING");
          assert.equal((await readDeal(d)).stock, 0);
          assert.equal(
            (await request("/api/orders/" + o.id + "/cancel", "POST", buyer))
              .status,
            409
          );
          assert.equal((await request(callback, "GET", null)).status, 409);
          provider.set(tid, {
            ...provider.get(tid),
            status: "SUCCESS_PAYMENT",
          });
          await payments.sweepOrders();
          assert.equal(
            (await request("/api/orders/" + o.id, "GET", buyer)).data.status,
            "CANCELLED"
          );
          assert.equal(provider.get(tid).status, "CANCEL_PAYMENT");
          assert.equal(provider.get(tid).canceled_amount.total, o.total);
          assert.equal(cancelCalls, beforeCancel + 1);
          assert.equal((await readDeal(d)).stock, 1);
          await payments.sweepOrders();
          await approve(o);
          assert.equal(cancelCalls, beforeCancel + 1);
          assert.equal(approveCalls, beforeApprove);
          assert.equal((await readDeal(d)).stock, 1);
        }
      );
      await t.test(
        "uncertain expired approvals release stock only after the provider confirms failure",
        async () => {
          const d = await deal({ stock: 1 }),
            o = (await order(d.id)).data;
          await prepare(o);
          const tid = "T" + o.id;
          await pool.query(
            "UPDATE commerce_payments SET state='APPROVING' WHERE order_id=?",
            [o.id]
          );
          await pool.query(
            "UPDATE commerce_orders SET expires_at=? WHERE id=?",
            [new Date(Date.now() - 1000), o.id]
          );
          provider.set(tid, { ...provider.get(tid), status: "AUTH_PASSWORD" });
          await payments.sweepOrders();
          assert.equal((await readDeal(d)).stock, 0);
          provider.set(tid, { ...provider.get(tid), status: "FAIL_PAYMENT" });
          await payments.sweepOrders();
          assert.equal(
            (await request("/api/orders/" + o.id, "GET", buyer)).data.status,
            "FAILED"
          );
          assert.equal((await readDeal(d)).stock, 1);
          await payments.sweepOrders();
          assert.equal((await readDeal(d)).stock, 1);
        }
      );
      await t.test(
        "refund timeout remains pending until confirmed and restores stock exactly once",
        async () => {
          const d = await deal({ stock: 1 }),
            o = (await order(d.id)).data;
          await prepare(o);
          await approve(o);
          const normal = paymentGateway.cancel;
          paymentGateway.cancel = async (...args) => {
            await normal(...args);
            throw new (require("../dist/common/AppError").AppError)(
              502,
              "lost refund response"
            );
          };
          assert.equal(
            (await request("/api/owner/orders/" + o.id + "/reject", "POST"))
              .status,
            502
          );
          paymentGateway.cancel = normal;
          const [p] = await pool.query(
            "SELECT state FROM commerce_payments WHERE order_id=?",
            [o.id]
          );
          assert.equal(p[0].state, "REFUNDING");
          assert.equal((await readDeal(d)).stock, 0);
          const before = cancelCalls;
          assert.equal(
            (await request("/api/orders/" + o.id, "GET", buyer)).data.status,
            "CANCELLED"
          );
          assert.equal(cancelCalls, before);
          assert.equal((await readDeal(d)).stock, 1);
          await request("/api/orders/" + o.id + "/cancel", "POST", buyer);
          assert.equal((await readDeal(d)).stock, 1);
        }
      );
      await t.test(
        "expiry worker releases unpaid reservations and automatically refunds unaccepted paid orders",
        async () => {
          const d = await deal({ stock: 2 }),
            o = (await order(d.id)).data;
          await pool.query(
            "UPDATE commerce_orders SET expires_at=? WHERE id=?",
            [new Date(Date.now() - 1000), o.id]
          );
          await payments.sweepOrders();
          assert.equal(
            (await request("/api/orders/" + o.id, "GET", buyer)).data.status,
            "FAILED"
          );
          assert.equal((await readDeal(d)).stock, 2);
          const paid = (await order(d.id)).data;
          await prepare(paid);
          await approve(paid);
          await pool.query(
            "UPDATE commerce_orders SET accept_deadline=? WHERE id=?",
            [new Date(Date.now() - 1000), paid.id]
          );
          await payments.sweepOrders();
          assert.equal(
            (await request("/api/orders/" + paid.id, "GET", buyer)).data.status,
            "CANCELLED"
          );
          assert.equal((await readDeal(d)).stock, 2);
        }
      );
      await t.test(
        "mismatched provider amount cannot mark an order paid",
        async () => {
          const d = await deal(),
            o = (await order(d.id)).data;
          await prepare(o);
          const normal = paymentGateway.approve;
          paymentGateway.approve = async (...args) => {
            const r = await normal(...args),
              bad = { ...r, amount: { total: 1 } };
            provider.set(r.tid, bad);
            return bad;
          };
          assert.equal(
            (
              await request(
                "/api/payments/kakaopay/approve?orderId=" +
                  o.id +
                  "&state=" +
                  callbacks.get(o.id) +
                  "&pg_token=test",
                "GET",
                null
              )
            ).status,
            502
          );
          paymentGateway.approve = normal;
          const [rows] = await pool.query(
            "SELECT status FROM commerce_orders WHERE id=?",
            [o.id]
          );
          assert.equal(rows[0].status, "PENDING_PAYMENT");
          assert.equal(
            (await request("/api/orders/" + o.id, "GET", buyer)).status,
            502
          );
          const tid = "T" + o.id;
          provider.set(tid, {
            ...provider.get(tid),
            amount: { total: o.total },
          });
          assert.equal(
            (await request("/api/orders/" + o.id, "GET", buyer)).data.status,
            "PAID"
          );
        }
      );
      await t.test(
        "opposing customer cancellation and owner acceptance cannot both succeed",
        async () => {
          const d = await deal(),
            o = (await order(d.id)).data;
          await prepare(o);
          await approve(o);
          const results = await Promise.all([
            request("/api/orders/" + o.id + "/cancel", "POST", buyer),
            request("/api/owner/orders/" + o.id + "/accept", "POST"),
          ]);
          assert.equal(
            results.filter((r) => r.status === 200).length,
            1,
            JSON.stringify(results)
          );
          assert.ok(results.some((r) => r.status === 409));
          const final = (await request("/api/orders/" + o.id, "GET", buyer))
            .data;
          assert.ok(["CANCELLED", "ACCEPTED"].includes(final.status));
          assert.equal(
            (await readDeal(d)).stock,
            final.status === "CANCELLED" ? 5 : 4
          );
        }
      );
      await t.test(
        "ambiguous ready response is not retried as a second payment",
        async () => {
          const d = await deal(),
            o = (await order(d.id)).data,
            normal = paymentGateway.ready,
            before = readyCalls;
          paymentGateway.ready = async (...args) => {
            await normal(...args);
            throw new (require("../dist/common/AppError").AppError)(
              502,
              "lost ready"
            );
          };
          const key = randomUUID();
          assert.equal(
            (
              await request("/api/orders/" + o.id + "/pay", "POST", buyer, {
                idempotencyKey: key,
              })
            ).status,
            502
          );
          paymentGateway.ready = normal;
          assert.equal(
            (
              await request("/api/orders/" + o.id + "/pay", "POST", buyer, {
                idempotencyKey: key,
              })
            ).status,
            409
          );
          assert.equal(readyCalls, before + 1);
          assert.equal(
            (await request("/api/orders/" + o.id + "/cancel", "POST", buyer))
              .data.status,
            "CANCELLED"
          );
        }
      );
      // PAYMENT_MODE는 테스트마다 설정하고 끝나면 원래 값으로 되돌린다.
      async function withPaymentMode(value, work) {
        const had = Object.prototype.hasOwnProperty.call(
            process.env,
            "PAYMENT_MODE"
          ),
          previous = process.env.PAYMENT_MODE;
        if (value === undefined) delete process.env.PAYMENT_MODE;
        else process.env.PAYMENT_MODE = value;
        try {
          return await work();
        } finally {
          if (had) process.env.PAYMENT_MODE = previous;
          else delete process.env.PAYMENT_MODE;
        }
      }
      // 모의 결제 경로에서는 결제사 스텁의 어떤 메서드도 불리면 안 된다.
      async function withoutProvider(work) {
        const stubs = { ...paymentGateway },
          called = [];
        for (const name of ["ready", "approve", "lookup", "cancel"])
          paymentGateway[name] = async () => {
            called.push(name);
            throw new Error("provider must not be called: " + name);
          };
        try {
          await work();
        } finally {
          Object.assign(paymentGateway, stubs);
        }
        assert.deepEqual(called, []);
      }
      async function mockPrepare(o, key = randomUUID()) {
        const r = await request("/api/orders/" + o.id + "/pay", "POST", buyer, {
          idempotencyKey: key,
        });
        assert.equal(r.status, 200, JSON.stringify(r));
        return r.data;
      }
      async function paymentRow(o) {
        const [rows] = await pool.query(
          "SELECT state,tid,payment_url FROM commerce_payments WHERE order_id=?",
          [o.id]
        );
        return rows[0];
      }
      await t.test(
        "mock mode pays at once without the provider or KakaoPay settings",
        async () => {
          await withPaymentMode("mock", async () => {
            delete process.env.KAKAOPAY_SECRET_KEY;
            delete process.env.KAKAOPAY_CID;
            delete process.env.KAKAOPAY_CALLBACK_BASE_URL;
            try {
              const d = await deal({ stock: 2 }),
                o = (await order(d.id)).data;
              await withoutProvider(async () => {
                const quote = await request(
                  "/api/orders/quote",
                  "POST",
                  buyer,
                  { dealId: d.id, quantity: 1 }
                );
                assert.equal(quote.data.paymentAvailable, true);
                const paidResult = await mockPrepare(o);
                assert.equal(paidResult.orderId, o.id);
                assert.equal(
                  paidResult.paymentUrl,
                  "coffeestation://payment-return?orderId=" + o.id
                );
                assert.equal(
                  (await request("/api/orders/" + o.id, "GET", buyer)).data
                    .status,
                  "PAID"
                );
              });
              const p = await paymentRow(o);
              assert.equal(p.state, "PAID");
              assert.match(p.tid, /^MOCK-/);
              assert.equal(
                p.payment_url,
                "coffeestation://payment-return?orderId=" + o.id
              );
              assert.equal((await readDeal(d)).stock, 1);
            } finally {
              configured();
            }
          });
        }
      );
      await t.test(
        "mock mode continues orders whose KakaoPay ready failed without a TID",
        async () => {
          configured();
          const d = await deal({ stock: 2 }),
            failed = (await order(d.id)).data,
            preparing = (await order(d.id)).data;
          await withPaymentMode(undefined, async () => {
            const normal = paymentGateway.ready;
            paymentGateway.ready = async () => {
              throw new (require("../dist/common/AppError").AppError)(
                502,
                "결제사 요청을 완료하지 못했습니다."
              );
            };
            try {
              assert.equal(
                (
                  await request(
                    "/api/orders/" + failed.id + "/pay",
                    "POST",
                    buyer,
                    { idempotencyKey: randomUUID() }
                  )
                ).status,
                502
              );
            } finally {
              paymentGateway.ready = normal;
            }
          });
          let p = await paymentRow(failed);
          assert.equal(p.state, "UNKNOWN");
          assert.equal(p.tid, null);
          // 준비 요청 중 서버가 멈춘 경우(PREPARING, 거래번호 없음)
          await pool.query(
            "UPDATE commerce_payments SET state='PREPARING',request_key=? WHERE order_id=?",
            [randomUUID(), preparing.id]
          );
          await withPaymentMode("mock", () =>
            withoutProvider(async () => {
              for (const o of [failed, preparing]) {
                await mockPrepare(o);
                assert.equal(
                  (await request("/api/orders/" + o.id, "GET", buyer)).data
                    .status,
                  "PAID"
                );
              }
            })
          );
          for (const o of [failed, preparing]) {
            p = await paymentRow(o);
            assert.equal(p.state, "PAID");
            assert.match(p.tid, /^MOCK-/);
          }
          assert.equal((await readDeal(d)).stock, 0);
        }
      );
      await t.test(
        "mock orders are cancelled, rejected and auto-refunded in the DB without the provider",
        async () => {
          configured();
          await withPaymentMode("mock", async () => {
            const d = await deal({ stock: 3 }),
              customer = (await order(d.id)).data,
              rejected = (await order(d.id)).data,
              unaccepted = (await order(d.id)).data;
            await withoutProvider(async () => {
              for (const o of [customer, rejected, unaccepted])
                await mockPrepare(o);
              assert.equal((await readDeal(d)).stock, 0);
              const cancelled = await request(
                "/api/orders/" + customer.id + "/cancel",
                "POST",
                buyer
              );
              assert.equal(cancelled.status, 200, JSON.stringify(cancelled));
              assert.equal(cancelled.data.status, "CANCELLED");
              const reject = await request(
                "/api/owner/orders/" + rejected.id + "/reject",
                "POST"
              );
              assert.equal(reject.status, 200, JSON.stringify(reject));
              assert.equal(reject.data.status, "CANCELLED");
              await pool.query(
                "UPDATE commerce_orders SET accept_deadline=? WHERE id=?",
                [new Date(Date.now() - 1000), unaccepted.id]
              );
              await payments.sweepOrders();
              assert.equal(
                (await request("/api/orders/" + unaccepted.id, "GET", buyer))
                  .data.status,
                "CANCELLED"
              );
              // 이미 환불된 주문을 다시 처리해도 재고가 두 번 복원되지 않는다.
              await payments.sweepOrders();
              await request("/api/orders/" + customer.id + "/cancel", "POST", buyer);
            });
            for (const o of [customer, rejected, unaccepted])
              assert.equal((await paymentRow(o)).state, "REFUNDED");
            assert.equal((await readDeal(d)).stock, 3);
          });
        }
      );
      await t.test(
        "mock orders are still refunded in the DB after PAYMENT_MODE is turned off",
        async () => {
          configured();
          const d = await deal({ stock: 1 }),
            o = (await order(d.id)).data;
          await withPaymentMode("mock", () =>
            withoutProvider(() => mockPrepare(o))
          );
          assert.equal((await readDeal(d)).stock, 0);
          await withPaymentMode(undefined, () =>
            withoutProvider(async () => {
              assert.equal(
                (await request("/api/orders/" + o.id, "GET", buyer)).data
                  .status,
                "PAID"
              );
              const cancelled = await request(
                "/api/orders/" + o.id + "/cancel",
                "POST",
                buyer
              );
              assert.equal(cancelled.status, 200, JSON.stringify(cancelled));
              assert.equal(cancelled.data.status, "CANCELLED");
            })
          );
          assert.equal((await paymentRow(o)).state, "REFUNDED");
          assert.equal((await readDeal(d)).stock, 1);
        }
      );
      await t.test(
        "empty PAYMENT_MODE without KakaoPay settings keeps payment unavailable",
        async () => {
          configured();
          const d = await deal(),
            o = (await order(d.id)).data;
          await withPaymentMode(undefined, async () => {
            delete process.env.KAKAOPAY_SECRET_KEY;
            delete process.env.KAKAOPAY_CID;
            delete process.env.KAKAOPAY_CALLBACK_BASE_URL;
            try {
              await withoutProvider(async () => {
                const quote = await request(
                  "/api/orders/quote",
                  "POST",
                  buyer,
                  { dealId: d.id, quantity: 1 }
                );
                assert.equal(quote.data.paymentAvailable, false);
                assert.equal(
                  (
                    await request("/api/orders/" + o.id + "/pay", "POST", buyer, {
                      idempotencyKey: randomUUID(),
                    })
                  ).status,
                  503
                );
              });
              assert.equal((await paymentRow(o)).state, "NONE");
              await request("/api/orders/" + o.id + "/cancel", "POST", buyer);
            } finally {
              configured();
            }
          });
        }
      );
    } finally {
      Object.assign(paymentGateway, originalGateway);
      for (const key of Object.keys(process.env))
        if (!(key in savedEnv)) delete process.env[key];
      Object.assign(process.env, savedEnv);
      if (server) await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  }
);
