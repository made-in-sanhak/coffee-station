const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID, randomBytes } = require("node:crypto");
process.env.NODE_ENV = "test";

test(
  "owner management HTTP + isolated MySQL",
  { skip: !process.env.OWNER_MANAGEMENT_TEST_DB },
  async (t) => {
    assert.match(process.env.DB_NAME || "", /^coffee_owner_test_\d+$/);
    const { pool } = require("../dist/config/db");
    const { userStore } = require("../dist/modules/auth/userStore");
    const {
      signAccessToken,
      newRefreshToken,
    } = require("../dist/modules/auth/tokens");
    const fs = require("node:fs/promises"),
      path = require("node:path");
    const conn = await pool.getConnection();
    try {
      for (const file of [
        "schema.sql",
        "migrations/006_community_schema.sql",
        "migrations/008_owner_management.sql", "migrations/011_commerce.sql",
        "migrations/007_caffeine_intakes.sql",
        "migrations/010_owner_option_caffeine.sql",
        "migrations/010_user_purchases.sql",
        "migrations/013_caffeine_coach.sql",
        "migrations/014_receipt_coupons.sql",
        "migrations/015_service_completion.sql",
        "migrations/016_commerce_deal_closure.sql",
        "migrations/017_regular_orders.sql",
        "migrations/018_review_deletion.sql",
      ]) {
        const sql = await fs.readFile(
          path.join(__dirname, "../sql", file),
          "utf8"
        );
        for (const statement of sql
          .replace(/^\s*--.*$/gm, "")
          .split(";")
          .filter((value) => value.trim()))
          await conn.query(statement);
      }
    } finally {
      conn.release();
    }
    const login = async (name) => {
      const u = await userStore.upsertKakaoUser({
        kakaoId: name,
        nickname: name,
        profileImageUrl: null,
      });
      const refresh = newRefreshToken(),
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
    };
    const owner = await login("owner"),
      other = await login("other"),
      member = await login("member");
    await pool.query(
      `INSERT INTO cafes(cafe_id,owner_id,name,address,latitude,longitude) VALUES
    (101,?,'내 매장','주소',37.6,126.8),(102,?,'다른 지점','주소',37.6,126.8),(103,?,'통계 매장','주소',37.6,126.8)`,
      [owner.id, other.id, owner.id]
    );
    await pool.query(
      "INSERT INTO menus(menu_id,standard_name,category,has_milk,caffeine_regular_mg,caffeine_large_mg) VALUES(1,'카페라떼','LATTE',1,100,150)"
    );
    await pool.query(`INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,verified_at) VALUES
    (1,101,1,'Regular','ICE',3000,'DEMO',CURRENT_DATE),(2,102,1,'Regular','ICE',3000,'DEMO',CURRENT_DATE)`);
    const { app } = require("../dist/app");
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const request = async (url, method = "GET", body, user = owner) => {
      if (method === "POST" && /^\/api\/cafes\/[^/]+\/price-requests$/.test(url) && !("revision" in body)) {
        const cafeId = url.split("/")[3];
        const menus = await request(`/api/cafes/${cafeId}/menus`);
        body = { ...body, revision: menus.data?.find(item => item.id === body.menuId)?.revision ?? "0".repeat(64) };
      }
      const response = await fetch(
        "http://127.0.0.1:" + server.address().port + url,
        {
          method,
          headers: {
            "Content-Type": "application/json",
            ...(user ? { Authorization: "Bearer " + user.token } : {}),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }
      );
      return { status: response.status, ...(await response.json()) };
    };
    const menu = async (priceId) => {
      const cafeId = priceId === "2" ? "102" : "101";
      const result = await request("/api/cafes/" + cafeId + "/menus");
      assert.equal(result.status, 200, result.message);
      return result.data.find((item) => item.id === priceId);
    };
    try {
      await t.test("owner changes keep menu, recommendation and saved intake caffeine consistent", async () => {
        const { env } = require("../dist/config/env");
        const { searchProducts } = require("../dist/modules/recommendations/productSearch");
        const previousMode = env.catalogMode;
        env.catalogMode = "mysql-seed";
        try {
          await pool.query(
            "INSERT INTO cafes(cafe_id,owner_id,name,address,latitude,longitude) VALUES(108,?,'카페인 회귀 매장','주소',37.6,126.8)",
            [owner.id],
          );
          await pool.query(
            "INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,verified_at) VALUES(108,108,1,'Regular','ICE',1000,'DEMO',CURRENT_DATE)",
          );
          await pool.query(
            "INSERT INTO menu_option_caffeine(price_id,caffeine_mg,serving_ml,source_url,verified_at) VALUES(108,166,660,'https://example.com/nutrition',CURRENT_DATE)",
          );
          const patch = data => request("/api/owner/menus/108", "PATCH", data);
          const verify = async (expected, present = null) => {
            const menus = await request("/api/cafes/108/menus");
            assert.equal(menus.status, 200);
            const item = menus.data.find(row => row.id === "108");
            assert.equal(item.caffeineMg, expected);
            assert.equal(item.caffeinePresent, present);
            const results = await searchProducts({ maxPrice: 2000 });
            const matched = results.items.find(row => row.cafe.id === "108").matchedMenu;
            assert.equal(matched.caffeineMg, expected);
            assert.equal(matched.caffeinePresent, present);
            const saved = await request("/api/caffeine/intakes/batch", "POST", {
              idempotencyKey: randomUUID(),
              items: [{
                source: "manual", menuId: "108", menuName: item.name,
                consumedAt: "2026-11-29T12:00:00+09:00", quantity: 1,
              }],
            });
            assert.equal(saved.status, 200);
            assert.equal(saved.data[0].caffeineMg, expected);
            return item;
          };
          const official = await verify(166);
          assert.equal((await patch({ price: 1100, revision: official.revision })).status, 200);
          const unchanged = await verify(166);
          assert.equal((await patch({ caffeineMg: 123.45, revision: unchanged.revision })).status, 200);
          const updated = await verify(123.45);
          assert.equal((await patch({ temperature: "HOT", revision: updated.revision })).status, 200);
          const invalidated = await verify(null);
          assert.equal((await patch({ size: "Tall", caffeineMg: 0, revision: invalidated.revision })).status, 200);
          const zero = await verify(0);
          assert.equal((await patch({ caffeineMg: null, revision: zero.revision })).status, 200);
          const unknown = await verify(null);
          assert.equal((await patch({ caffeinePresent: true, revision: unknown.revision })).status, 200);
          const contains = await verify(null, true);
          assert.notEqual(contains.revision, unknown.revision);
          assert.equal((await patch({ caffeinePresent: false, caffeineMg: 50 })).status, 400);
          assert.equal((await patch({ caffeinePresent: false, revision: contains.revision })).status, 200);
          const caffeineFree = await verify(0, false);
          const known = await searchProducts({ maxPrice: 2000, knownCaffeineOnly: true });
          assert.equal(known.items.find(row => row.cafe.id === "108").matchedMenu.caffeineMg, 0);
          assert.equal((await patch({ caffeinePresent: null, revision: caffeineFree.revision })).status, 200);
          await verify(null);
          const [[stored]] = await pool.query(
            "SELECT caffeine_mg,serving_ml,source_url FROM menu_option_caffeine WHERE price_id=108",
          );
          assert.deepEqual(stored, { caffeine_mg: null, serving_ml: null, source_url: null });
          await pool.execute("UPDATE menu_prices SET sale_status='DELETED' WHERE price_id=108");
        } finally {
          env.catalogMode = previousMode;
        }
      });
      await t.test(
        "renaming preserves milk metadata and MILK search results for both shared branches",
        async () => {
          const { env } = require("../dist/config/env");
          const { searchProducts } = require("../dist/modules/recommendations/productSearch");
          const previousMode = env.catalogMode;
          env.catalogMode = "mysql-seed";
          try {
            await pool.query(
              "INSERT INTO cafes(cafe_id,owner_id,name,address,latitude,longitude) VALUES(104,?,'우유 회귀 매장','주소',37.6,126.8),(105,?,'공유 메뉴 지점','주소',37.6,126.8)",
              [owner.id, other.id]
            );
            for (const milk of [0, 1]) {
              const menuId = 10 + milk;
              const priceId = String(10 + milk);
              const sharedPriceId = String(20 + milk);
              const originalName = `우유 회귀 메뉴 ${milk}`;
              await pool.query(
                "INSERT INTO menus(menu_id,standard_name,category,has_milk,caffeine_regular_mg,caffeine_large_mg) VALUES(?,?,'LATTE',?,100,150)",
                [menuId, originalName, milk]
              );
              await pool.query(
                "INSERT INTO menu_prices(price_id,cafe_id,menu_id,size,option_name,price,source,verified_at) VALUES(?,104,?,'Regular','ICE',1000,'DEMO',CURRENT_DATE),(?,105,?,'Regular','ICE',1000,'DEMO',CURRENT_DATE)",
                [priceId, menuId, sharedPriceId, menuId]
              );
              const before = await searchProducts({ tastes: ["MILK"] });
              assert.equal(before.items.some(item => item.matchedMenu.id === priceId), Boolean(milk));
              const renamed = await request(`/api/owner/menus/${priceId}`, "PATCH", {
                name: `이름 수정 ${milk}`,
              });
              assert.equal(renamed.status, 200, renamed.message);
              const [stored] = await pool.query(
                "SELECT p.price_id,p.menu_id,m.standard_name,m.has_milk,m.caffeine_regular_mg,m.caffeine_large_mg FROM menu_prices p JOIN menus m ON m.menu_id=p.menu_id WHERE p.price_id IN(?,?) ORDER BY p.price_id",
                [priceId, sharedPriceId]
              );
              assert.equal(stored[0].has_milk, milk);
              assert.equal(stored[1].has_milk, milk);
              assert.equal(stored[0].standard_name, `이름 수정 ${milk}`);
              assert.equal(stored[1].standard_name, originalName);
              assert.notEqual(stored[0].menu_id, stored[1].menu_id);
              assert.equal(stored[0].caffeine_regular_mg, 100);
              assert.equal(stored[0].caffeine_large_mg, 150);
              const after = await searchProducts({ tastes: ["MILK"] });
              assert.equal(after.items.some(item => item.matchedMenu.id === priceId), Boolean(milk));
              assert.equal(after.items.some(item => item.matchedMenu.id === sharedPriceId), Boolean(milk));
            }
          } finally {
            env.catalogMode = previousMode;
          }
        }
      );
      await t.test(
        "owner scopes and field validation reject unauthorized or malformed writes",
        async () => {
          assert.equal(
            (
              await request(
                "/api/owner/menus/1",
                "PATCH",
                { price: 3500 },
                null
              )
            ).status,
            401
          );
          assert.equal(
            (await request("/api/owner/menus/2", "PATCH", { price: 3500 }))
              .status,
            403
          );
          assert.equal(
            (await request("/api/owner/menus/2", "DELETE")).status,
            403
          );
          assert.equal(
            (
              await request("/api/owner/cafes/102/menus", "POST", {
                name: "메뉴",
                price: 1000,
              })
            ).status,
            403
          );
          assert.equal(
            (await request("/api/owner/menus/1", "PATCH", { price: -1 }))
              .status,
            400
          );
          assert.equal(
            (await request("/api/owner/menus/1", "PATCH", { price: "3500" }))
              .status,
            400
          );
          assert.equal(
            (await request("/api/owner/dashboard?cafeId=102")).status,
            403
          );
          assert.equal(
            (await request("/api/owner/statistics?cafeId=102")).status,
            403
          );
          assert.equal(
            (await request("/api/owner/price-requests?cafeId=102")).status,
            403
          );
        }
      );
      await t.test(
        "editing a shared menu clones only its definition; stale versions cannot overwrite",
        async () => {
          const original = await menu("1");
          const edited = await request("/api/owner/menus/1", "PATCH", {
            name: "바닐라 카페라떼",
            price: 3500,
            caffeineMg: 80,
            revision: original.revision,
          });
          assert.equal(edited.status, 200, edited.message);
          assert.equal(edited.data.price, 3500);
          assert.equal(edited.data.caffeineMg, 80);
          assert.equal((await menu("2")).name, "카페라떼");
          assert.equal((await menu("2")).price, 3000);
          assert.equal((await menu("2")).caffeineMg, 100);
          assert.equal(
            (
              await request("/api/owner/menus/1", "PATCH", {
                price: 4000,
                revision: original.revision,
              })
            ).status,
            409
          );
          const [prices] = await pool.query(
            "SELECT menu_id,source,owner_verified,price_scope FROM menu_prices WHERE price_id IN(1,2) ORDER BY price_id"
          );
          assert.notEqual(prices[0].menu_id, prices[1].menu_id);
          assert.equal(prices[0].source, "OWNER");
          assert.equal(prices[0].owner_verified, 1);
          assert.equal(prices[0].price_scope, "STORE");
        }
      );
      let createdId;
      await t.test(
        "create, duplicate prevention, sold out/restock, public lookup and audit work",
        async () => {
          const body = {
            name: "디카페인 아메리카노",
            category: "DECAF",
            size: "기본",
            temperature: "ICE",
            price: 2500,
            caffeineMg: null,
            available: true,
          };
          const created = await request(
            "/api/owner/cafes/101/menus",
            "POST",
            body
          );
          assert.equal(created.status, 201, created.message);
          createdId = created.data.id;
          assert.equal(created.data.name, "디카페인 아메리카노");
          assert.equal(created.data.size, "Regular");
          const duplicate = await Promise.all(
            [0, 1].map(() =>
              request("/api/owner/cafes/101/menus", "POST", {
                ...body,
                size: "R",
              })
            )
          );
          assert.ok(duplicate.every((item) => item.status === 409));
          assert.equal(
            (
              await request("/api/owner/menus/" + createdId, "PATCH", {
                available: false,
              })
            ).data.available,
            false
          );
          assert.equal((await menu(createdId)).available, false);
          assert.equal(
            (
              await request("/api/owner/menus/" + createdId, "PATCH", {
                available: true,
              })
            ).data.available,
            true
          );
          const [logs] = await pool.query(
            "SELECT COUNT(*) n FROM owner_menu_changes WHERE price_id=?",
            [createdId]
          );
          assert.equal(Number(logs[0].n), 3);
          const report = await request(
            "/api/cafes/101/price-requests",
            "POST",
            { menuId: createdId, reportedPrice: 2600, note: "실제 메뉴판" },
            member
          );
          assert.equal(report.status, 201);
          assert.equal(
            (await request("/api/owner/menus/" + createdId, "DELETE")).status,
            200
          );
          assert.equal(
            (await request("/api/owner/menus/" + createdId, "DELETE")).status,
            200
          );
          assert.equal(await menu(createdId), undefined);
          assert.equal(
            (
              await request(
                "/api/cafes/101/price-requests",
                "POST",
                { menuId: createdId, reportedPrice: 2700 },
                member
              )
            ).status,
            404
          );
          assert.equal(
            (
              await request("/api/owner/menus/" + createdId, "PATCH", {
                price: 2800,
              })
            ).status,
            404
          );
          assert.equal(
            (
              await request(
                "/api/owner/price-requests/" + report.data.id + "/resolve",
                "POST",
                { decision: "ACCEPT", expectedPrice: 2500 }
              )
            ).status,
            409
          );
          assert.equal(
            (
              await request(
                "/api/owner/price-requests/" + report.data.id + "/resolve",
                "POST",
                { decision: "REJECT", expectedPrice: 2500 }
              )
            ).status,
            200
          );
        }
      );
      await t.test("report submission and identity changes serialize; stale client revisions conflict", async () => {
        await pool.query("INSERT INTO cafes(cafe_id,owner_id,name,address,latitude,longitude) VALUES(107,?,'접수 경쟁 매장','주소',37.6,126.8)",[owner.id]);
        const created = await request('/api/owner/cafes/107/menus', 'POST', {
          name:'경쟁 상태 회귀', price:2400, size:'Regular', temperature:'ICE',
        });
        const priceId=created.data.id, revision=created.data.revision;
        let releaseRead, selected, mutationStarted;
        const hold=new Promise(resolve=>{releaseRead=resolve});
        const read=new Promise(resolve=>{selected=resolve});
        const mutation=new Promise(resolve=>{mutationStarted=resolve});
        const original=pool.getConnection;
        pool.getConnection=async function(){
          const conn=await original.call(this), execute=conn.execute;
          conn.execute=async function(sql,params){
            if(sql.includes('owner_id=?') && sql.includes('FOR UPDATE')) mutationStarted();
            const result=await execute.call(this,sql,params);
            if(sql.includes('SELECT p.*,m.standard_name')) { selected(); await hold; }
            return result;
          };
          const release=conn.release;
          conn.release=function(){conn.execute=execute;return release.call(this)};
          return conn;
        };
        let report, changed;
        try {
          report=request('/api/cafes/107/price-requests','POST',{
            menuId:priceId, revision, reportedPrice:3900,
          },member);
          await read;
          changed=request(`/api/owner/menus/${priceId}`,'PATCH',{name:'경쟁 상태 변경'});
          await mutation;
          releaseRead();
          const [r,c]=await Promise.all([report,changed]);
          assert.equal(r.status,201); assert.equal(c.status,200);
          const [rows]=await pool.query('SELECT status FROM cafe_price_requests WHERE id=?',[r.data.id]);
          assert.equal(rows[0].status,'REJECTED');
          assert.equal((await request(`/api/owner/price-requests/${r.data.id}/resolve`,'POST',{
            decision:'ACCEPT',expectedPrice:2400,
          })).status,409);
          assert.equal((await request('/api/cafes/107/price-requests','POST',{
            menuId:priceId,revision,reportedPrice:3900,
          },member)).status,409);
          assert.equal((await request('/api/cafes/107/price-requests','POST',{
            menuId:priceId,revision:undefined,reportedPrice:3900,
          },member)).status,409);
          assert.equal((await request('/api/cafes/107/price-requests','POST',{
            menuId:priceId,revision:c.data.revision,reportedPrice:3900,
          },member)).status,201);
        } finally {releaseRead();await Promise.allSettled([report,changed]);pool.getConnection=original;}
      });
      await t.test(
        "identity changes invalidate pending reports even when the price stays unchanged",
        async () => {
          await pool.query("INSERT INTO cafes(cafe_id,owner_id,name,address,latitude,longitude) VALUES(106,?,'옵션 회귀 매장','주소',37.6,126.8)", [owner.id]);
          const created = await request("/api/owner/cafes/106/menus", "POST", {
            name: "옵션 변경 회귀", price: 2400, size: "Regular", temperature: "ICE",
          });
          assert.equal(created.status, 201);
          const priceId = created.data.id;
          for (const change of [
            { size: "빽사이즈" },
            { temperature: "HOT" },
            { name: "디카페인 옵션 변경 회귀" },
            { name: "다른 옵션 이름" },
          ]) {
            const report = await request("/api/cafes/106/price-requests", "POST", {
              menuId: priceId, reportedPrice: 3900, note: "이전 옵션 가격",
            }, member);
            assert.equal(report.status, 201);
            const changed = await request(`/api/owner/menus/${priceId}`, "PATCH", change);
            assert.equal(changed.status, 200, changed.message);
            assert.equal(changed.data.price, 2400);
            const [reports] = await pool.query("SELECT status FROM cafe_price_requests WHERE id=?", [report.data.id]);
            assert.equal(reports[0].status, "REJECTED");
            const [resolutions] = await pool.query("SELECT decision FROM owner_price_request_resolutions WHERE request_id=?", [report.data.id]);
            assert.equal(resolutions[0].decision, "INVALIDATE");
            const resolved = await request(`/api/owner/price-requests/${report.data.id}/resolve`, "POST", {
              decision: "ACCEPT", expectedPrice: 2400,
            });
            assert.equal(resolved.status, 409);
          }
          const report = await request("/api/cafes/106/price-requests", "POST", {
            menuId: priceId, reportedPrice: 2600, note: "현재 옵션 가격",
          }, member);
          assert.equal(report.status, 201);
          assert.equal((await request(`/api/owner/menus/${priceId}`, "PATCH", { caffeineMg: 50 })).status, 200);
          const [reports] = await pool.query("SELECT status FROM cafe_price_requests WHERE id=?", [report.data.id]);
          assert.equal(reports[0].status, "OPEN");
          const resolved = await request(`/api/owner/price-requests/${report.data.id}/resolve`, "POST", {
            decision: "ACCEPT", expectedPrice: 2400,
          });
          assert.equal(resolved.status, 200);
        }
      );
      await t.test(
        "approval/rejection, stale price protection, authorization, replay and concurrent decisions are atomic",
        async () => {
          const report = async (price) => {
            const result = await request(
              "/api/cafes/101/price-requests",
              "POST",
              { menuId: "1", reportedPrice: price, note: "가격 제보" },
              member
            );
            assert.equal(result.status, 201);
            return result.data.id;
          };
          const first = await report(3600),
            second = await report(3700);
          const resolve = (id) =>
            "/api/owner/price-requests/" + id + "/resolve";
          assert.equal(
            (
              await request(
                resolve(first),
                "POST",
                { decision: "ACCEPT", expectedPrice: 3500 },
                other
              )
            ).status,
            403
          );
          assert.equal((await request(resolve(first), "POST", {})).status, 400);
          assert.equal(
            (
              await request(resolve(first), "POST", {
                decision: "ACCEPT",
                expectedPrice: 3400,
              })
            ).status,
            409
          );
          const results = await Promise.all(
            [first, second].map((value) =>
              request(resolve(value), "POST", {
                decision: "ACCEPT",
                expectedPrice: 3500,
              })
            )
          );
          assert.deepEqual(
            results.map((item) => item.status).sort(),
            [200, 409]
          );
          const winner = results[0].status === 200 ? first : second,
            loser = results[0].status === 200 ? second : first;
          const price = (await menu("1")).price;
          assert.equal(
            (
              await request(resolve(winner), "POST", {
                decision: "ACCEPT",
                expectedPrice: 3500,
              })
            ).status,
            200
          );
          assert.equal(
            (
              await request(resolve(winner), "POST", {
                decision: "REJECT",
                expectedPrice: price,
              })
            ).status,
            409
          );
          assert.equal(
            (
              await request(resolve(loser), "POST", {
                decision: "REJECT",
                expectedPrice: price,
              })
            ).status,
            200
          );
          assert.equal((await menu("1")).price, price);
          const list = await request(
            "/api/owner/price-requests?cafeId=101&status=RESOLVED&limit=1"
          );
          assert.equal(list.status, 200);
          assert.equal(list.data.total, 1);
          assert.equal(list.data.items.length, 1);
          assert.match(list.data.items[0].createdAt, /Z$/);
          assert.match(list.data.items[0].resolvedAt, /Z$/);
          assert.equal(
            (await request("/api/owner/price-requests?limit=oops")).status,
            400
          );
        }
      );
      await t.test(
        "KST aggregation has correct midnight boundary, previous comparison, empty days and cafe scope",
        async () => {
          const events = [
            ["2026-11-22T14:59:59Z", "DETAIL_VIEW"],
            ["2026-11-22T15:00:00Z", "DETAIL_VIEW"],
            ["2026-11-28T14:59:59Z", "DETAIL_VIEW"],
            ["2026-11-28T15:00:00Z", "DETAIL_VIEW"],
            ["2026-11-28T15:00:00Z", "DIRECTIONS"],
          ];
          for (const [time, type] of events)
            await pool.query(
              "INSERT INTO cafe_interactions(interaction_key,cafe_id,interaction_type,created_at) VALUES(?,103,?,FROM_UNIXTIME(?))",
              [randomBytes(32).toString("hex"), type, Date.parse(time) / 1000]
            );
          const {
            ownerStatistics,
          } = require("../dist/modules/ownerManagement/statistics");
          const now = Date.parse("2026-11-29T14:59:59Z");
          const stats = await ownerStatistics("103", undefined, undefined, now);
          assert.equal(stats.detailViews, 3);
          assert.equal(stats.directions, 1);
          assert.equal(stats.detailViewsChange, 200);
          assert.equal(stats.directionsChange, null);
          assert.deepEqual(
            stats.weeklyViews.map((item) => item.count),
            [1, 0, 0, 0, 0, 1, 1]
          );
          assert.equal(
            (await ownerStatistics("102", undefined, undefined, now))
              .detailViews,
            0
          );
          assert.equal(
            (await request("/api/owner/statistics?cafeId=103")).data.weeklyViews
              .length,
            7
          );
          const empty = await request("/api/owner/dashboard?cafeId=101");
          assert.equal(empty.status, 200, empty.message);
          assert.equal(empty.data.priceRequests.length, 0);
          assert.equal(empty.data.priceRequestCount, 0);
          assert.equal(empty.data.weeklyViews.length, 7);
          assert.equal(empty.data.verifiedReceipts, 0);
          assert.equal(
            (await request("/api/owner/statistics?from=2026-02-30")).status,
            400
          );
        }
      );
      await t.test(
        "interaction idempotency is reflected in dashboard totals",
        async () => {
          const key = randomBytes(32).toString("hex");
          for (let i = 0; i < 2; i++)
            assert.equal(
              (
                await request(
                  "/api/cafes/101/interactions",
                  "POST",
                  { type: "DETAIL_VIEW", interactionKey: key },
                  null
                )
              ).status,
              200
            );
          assert.equal(
            (await request("/api/owner/dashboard?cafeId=101")).data.detailViews,
            1
          );
        }
      );
      await t.test(
        "audit failure rolls back both the shared-definition clone and the price change",
        async () => {
          const original = await menu("1");
          const pendingReport = await request("/api/cafes/101/price-requests", "POST", {
            menuId: "1", reportedPrice: 4200, note: "롤백 검증",
          }, member);
          assert.equal(pendingReport.status, 201);
          const [before] = await pool.query("SELECT COUNT(*) n FROM menus");
          t.mock.method(console, "error", () => {});
          const getConnection = pool.getConnection.bind(pool);
          let intercepted, originalExecute;
          const hook = t.mock.method(pool, "getConnection", async () => {
            const connection = await getConnection();
            intercepted = connection;
            originalExecute = connection.execute;
            connection.execute = function (sql, ...args) {
              if (String(sql).includes("INSERT INTO owner_menu_changes")) {
                connection.execute = originalExecute;
                return Promise.reject(new Error("fixture audit failure"));
              }
              return originalExecute.call(connection, sql, ...args);
            };
            return connection;
          });
          try {
            const result = await request("/api/owner/menus/1", "PATCH", {
              name: "롤백 대상",
              price: 9999,
              revision: original.revision,
            });
            assert.equal(result.status, 500);
            const after = await menu("1");
            assert.equal(after.name, original.name);
            assert.equal(after.price, original.price);
            assert.equal(after.revision, original.revision);
            const [reportRows] = await pool.query("SELECT status FROM cafe_price_requests WHERE id=?", [pendingReport.data.id]);
            assert.equal(reportRows[0].status, "OPEN");
            const [resolutionRows] = await pool.query("SELECT request_id FROM owner_price_request_resolutions WHERE request_id=?", [pendingReport.data.id]);
            assert.equal(resolutionRows.length, 0);

            assert.equal(
              Number(
                (await pool.query("SELECT COUNT(*) n FROM menus"))[0][0].n
              ),
              Number(before[0].n)
            );
          } finally {
            if (intercepted) intercepted.execute = originalExecute;
            hook.mock.restore();
          }
        }
      );
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await pool.end();
    }
  }
);
