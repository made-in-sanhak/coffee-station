// 운영 전용 명령. .env를 읽지 않으며 기본 동작은 읽기 전용 계획 확인이다.
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const mysql = require("mysql2/promise");
const { migrateAuth } = require("./migrate-auth.cjs");
const { haengsinSeedParts } = require("./haengsin-seed.cjs");
const SQL = path.resolve(__dirname, "../sql");
const migrations = [
  "007_caffeine_intakes",
  "008_menu_option_caffeine",
  "010_owner_option_caffeine",
  "001_recommendation_quota",
  "007_owner_invites",
  "008_owner_management",
  "009_meetups",
  "010_user_purchases",
  "011_commerce",
  "012_ocr_budget",
  "013_caffeine_coach",
  "014_receipt_coupons",
  "015_service_completion",
  "016_commerce_deal_closure",
  "017_regular_orders",
  "018_review_deletion",
  "019_menu_caffeine_presence",
  "020_test_store_caffeine",
];
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

function options(args) {
  const result = {
    apply: false,
    seed: false,
    maintenance: false,
    seedConfirmed: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--apply") result.apply = true;
    else if (arg === "--refresh-haengsin") result.seed = true;
    else if (arg === "--maintenance-confirmed") result.maintenance = true;
    else if (arg === "--seed-only-data-confirmed") result.seedConfirmed = true;
    else if (["--confirm-db", "--backup-id"].includes(arg)) {
      const value = args[++i];
      if (!value || value.startsWith("--"))
        throw Error("확인 인자 값이 필요합니다.");
      result[arg === "--confirm-db" ? "database" : "backup"] = value;
    } else throw Error("알 수 없는 인자: " + arg);
  }
  if (
    result.apply &&
    (!result.database ||
      !result.backup ||
      !result.maintenance ||
      (result.seed && !result.seedConfirmed))
  )
    throw Error(
      "적용에는 --confirm-db, --backup-id, --maintenance-confirmed가 필요하며 시드에는 --seed-only-data-confirmed도 필요합니다."
    );
  return result;
}

function connectionSettings(values) {
  for (const name of [
    "DB_HOST",
    "DB_NAME",
    "DB_USER",
    "DB_PASSWORD",
    "DB_SSL_CA_FILE",
  ])
    if (!values[name]) throw Error(name + " 환경변수를 별도 주입해 주세요.");
  const port = Number(values.DB_PORT || 3306);
  if (
    !/^[A-Za-z0-9_]{1,64}$/.test(values.DB_NAME) ||
    ["mysql", "sys", "information_schema", "performance_schema"].includes(
      values.DB_NAME.toLowerCase()
    )
  )
    throw Error("애플리케이션 DB 이름을 확인해 주세요.");
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("DB_PORT를 확인해 주세요.");
  return {
    host: values.DB_HOST,
    port,
    database: values.DB_NAME,
    user: values.DB_USER,
    password: values.DB_PASSWORD,
    caFile: values.DB_SSL_CA_FILE,
  };
}

// 초기 네 테이블의 알려진 열·PK가 다르면 CREATE IF NOT EXISTS로 숨기지 않는다.
async function checkBase(conn, base) {
  for (const table of ["brands", "cafes", "menus", "menu_prices"]) {
    const [rows] = await conn.query(
      "SELECT COLUMN_NAME name,COLUMN_TYPE type,IS_NULLABLE nullable,COLUMN_KEY key_kind FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=?",
      [table]
    );
    if (!rows.length) continue;
    const [[metadata]] = await conn.query(
      "SELECT ENGINE engine FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name=?",
      [table]
    );
    if (metadata?.engine !== "InnoDB")
      throw Error(table + "은 InnoDB가 아닙니다.");
    const definition = base.match(
      new RegExp(
        "CREATE TABLE IF NOT EXISTS " + table + " \\(([\\s\\S]*?)\\) ENGINE"
      )
    )?.[1];
    if (!definition) throw Error("기본 스키마 정의를 찾을 수 없습니다.");
    const expected = [
      ...definition.matchAll(
        /`(\w+)`\s+(BIGINT|VARCHAR\(\d+\)|DECIMAL\(\d+,\s*\d+\)|TINYINT\(1\)|INT|DATE|DATETIME)\s+(NOT NULL|NULL)/g
      ),
    ];
    for (const [, name, type, nullable] of expected) {
      const row = rows.find((r) => r.name === name);
      const normalized = (s) => s.toLowerCase().replace(/\s/g, "");
      if (
        !row ||
        normalized(row.type) !== normalized(type) ||
        row.nullable !== (nullable === "NULL" ? "YES" : "NO")
      )
        throw Error(
          `${table}.${name} 구조가 기준과 다릅니다. 별도 보완 migration이 필요합니다.`
        );
    }
    const pk = definition.match(/PRIMARY KEY \((\w+)\)/)?.[1];
    if (!rows.some((row) => row.name === pk && row.key_kind === "PRI"))
      throw Error(table + " 기본 키가 다릅니다.");
  }
}

function refreshSql(seed) {
  const baseRefresh = `
-- 명시적으로 승인된 DEMO 가격만 ID를 유지하며 갱신한다.
-- 초기 로컬 수집 시드는 COLLECTED일 수 있다. 승인한 행신 범위만 시연 출처로 전환한다.
UPDATE menu_prices p JOIN hs_store_ids s ON s.cafe_id=p.cafe_id
SET p.source='DEMO' WHERE p.source='COLLECTED' AND p.owner_verified=0;
UPDATE menu_prices p JOIN hs_store_ids s ON s.cafe_id=p.cafe_id
JOIN menus m ON m.menu_id=p.menu_id
JOIN hs_prices h ON h.store_code=s.store_code AND h.menu_name=m.standard_name
 AND LOWER(IF(TRIM(p.size)='기본','regular',TRIM(p.size)))=LOWER(IF(h.size_label='기본','regular',h.size_label))
 AND UPPER(TRIM(p.option_name))=h.temperature
SET p.price=h.price_won,p.size=h.size_label,p.option_name=h.temperature,p.sale_status='ON_SALE',p.price_scope=IF(h.price_basis IN ('third_party_brand_price','unverified'),'BRAND','STORE'),p.verified_at=CURRENT_DATE(),p.updated_at=NOW()
WHERE p.source='DEMO' AND p.owner_verified=0 AND m.brand_id IS NULL AND m.is_decaf=0 AND h.price_basis<>'unverified';
UPDATE menu_prices p JOIN hs_store_ids s ON s.cafe_id=p.cafe_id
JOIN cafes c ON c.cafe_id=p.cafe_id JOIN menus m ON m.menu_id=p.menu_id AND m.brand_id=c.brand_id
JOIN hs_extra_prices h ON h.store_code=s.store_code AND h.menu_name=m.standard_name
 AND LOWER(IF(TRIM(p.size)='기본','regular',TRIM(p.size)))=LOWER(IF(h.size_label='기본','regular',h.size_label))
 AND UPPER(TRIM(p.option_name))=h.temperature
SET p.price=h.price_won,p.size=h.size_label,p.option_name=h.temperature,p.sale_status='ON_SALE',p.price_scope='STORE',p.verified_at=CURRENT_DATE(),p.updated_at=NOW()
WHERE p.source='DEMO' AND p.owner_verified=0;
UPDATE cafes c JOIN hs_stores s ON s.cafe_id=c.cafe_id AND s.cafe_name=c.name
SET c.address=s.address,c.latitude=s.latitude,c.longitude=s.longitude WHERE c.owner_id IS NULL;
`;
  const copiedRefresh = `
UPDATE menu_prices p JOIN cafes target ON target.cafe_id=p.cafe_id
JOIN hs_stores h ON h.cafe_id=target.cafe_id
JOIN cafes base ON base.brand_id=target.brand_id AND base.cafe_id IN (9001,9002,9003,9004,9005,9006,9007,9008)
JOIN menu_prices original ON original.cafe_id=base.cafe_id AND original.menu_id=p.menu_id
 AND LOWER(IF(TRIM(original.size)='기본','regular',TRIM(original.size)))=LOWER(IF(TRIM(p.size)='기본','regular',TRIM(p.size)))
 AND UPPER(TRIM(original.option_name))=UPPER(TRIM(p.option_name)) AND original.source='DEMO'
SET p.price=original.price,p.size=original.size,p.option_name=original.option_name,p.sale_status=original.sale_status,p.price_scope='BRAND',p.verified_at=CURRENT_DATE(),p.updated_at=NOW()
WHERE p.cafe_id NOT IN (9001,9002,9003,9004,9005,9006,9007,9008) AND p.source='DEMO' AND p.owner_verified=0;
`;
  const copyMarker =
    "-- 새 지점에는 같은 브랜드의 기준 지점에서 시연 메뉴·가격을 복사합니다.";
  if (!seed.includes(copyMarker) || seed.split("COMMIT;").length !== 2)
    throw Error("시드 형식 변경: 갱신 도구를 재검토해 주세요.");
  return seed
    .replace(copyMarker, baseRefresh + "\n" + copyMarker)
    .replace("COMMIT;", copiedRefresh + "\nCOMMIT;");
}

async function seedPreflight(conn, seed) {
  // 시드에 명시된 고정 매장 ID만 대상. 다른 지역이나 개발용 점주 매장은 포함하지 않는다.
  const stores = [...seed.matchAll(/\('HS\d{3}', (\d+),/g)].map((m) =>
    Number(m[1])
  );
  if (!stores.length || new Set(stores).size !== stores.length)
    throw Error("행신 매장 목록을 확인할 수 없습니다.");
  const ids = stores.join(",");
  const [available] = await conn.query(
    "SELECT table_name name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('cafes','menu_prices','owner_menu_changes')"
  );
  const existing = new Set(available.map((row) => row.name));
  if (!existing.has("cafes") && !existing.has("menu_prices")) return;
  if (!existing.has("cafes") || !existing.has("menu_prices"))
    throw Error(
      "매장·가격 테이블이 일부만 있습니다. 기존 구조를 확인해 주세요."
    );
  const ownerHistory = existing.has("owner_menu_changes")
    ? `(SELECT COUNT(*) FROM owner_menu_changes WHERE cafe_id IN (${ids}))`
    : "0";
  const [[row]] = await conn.query(`SELECT
    (SELECT COUNT(*) FROM cafes WHERE cafe_id IN (${ids}) AND owner_id IS NOT NULL) owners,
    (SELECT COUNT(*) FROM menu_prices WHERE cafe_id IN (${ids}) AND (source NOT IN ('DEMO','COLLECTED') OR owner_verified<>0)) protected_prices,
    ${ownerHistory} owner_changes,
    (SELECT COUNT(*) FROM (SELECT cafe_id,menu_id,LOWER(IF(TRIM(size)='기본','regular',TRIM(size))),UPPER(TRIM(option_name)) FROM menu_prices WHERE cafe_id IN (${ids}) GROUP BY 1,2,3,4 HAVING COUNT(*)>1) duplicate_options) duplicates`);
  if (Object.values(row).some((v) => Number(v) !== 0))
    throw Error(
      "행신 대상에 점주 연결/변경, 보호할 가격 또는 중복 옵션이 있습니다. 자동 갱신을 중단합니다."
    );
}

async function deploymentHistory(conn) {
  const [exists] = await conn.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='deployment_schema_steps'"
  );
  if (!exists.length) return [];
  const [history] = await conn.query(
    "SELECT id,checksum,status FROM deployment_schema_steps"
  );
  const incomplete = history.find((row) => row.status !== "APPLIED");
  if (incomplete)
    throw Error(
      "미완료 적용 단계: " + incomplete.id + ". 복구·대조 후 진행해 주세요."
    );
  return history;
}

async function deploy(conn, opts, log = console.log, sqlDirectory = SQL) {
  const file = (name) => fs.readFile(path.join(sqlDirectory, name), "utf8");
  const [[identity]] = await conn.query(
    "SELECT DATABASE() name, VERSION() version"
  );
  if (!identity.name || (opts.apply && identity.name !== opts.database))
    throw Error("확인한 DB와 실제 대상이 다릅니다.");
  if (!/^8\./.test(identity.version))
    throw Error("MySQL 8.x에서만 검증한 적용 도구입니다.");
  const [tables] = await conn.query(
    "SELECT table_name name FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'"
  );
  const names = new Set(tables.map((t) => t.name));
  if (
    ["community_accounts", "auth_users", "auth_sessions"].some((t) =>
      names.has(t)
    )
  )
    throw Error("이전 로컬 계정 구조는 이 도구의 적용 대상이 아닙니다.");
  const history = await deploymentHistory(conn);
  // 새 DB용 schema.sql은 계속 발전한다. 이미 배포된 v1의 입력은 고정한다.
  const base = await file("deployment/production-base-v1.sql");
  // 최초 적용 전만 v1 열 정의와 비교한다. 후속 ALTER가 적용된 현재 구조를 되돌리지 않는다.
  const baseApplied = history.some(
    (row) => row.id === "production-base-v1" && row.status === "APPLIED"
  );
  if (!baseApplied) await checkBase(conn, base);
  const done = names.has("app_migrations")
    ? new Set(
        (await conn.query("SELECT id FROM app_migrations"))[0].map((r) => r.id)
      )
    : new Set();
  const steps = [
    { id: "production-base-v1", sql: base },
    {
      id: "006_community_schema",
      sql: await file("migrations/006_community_schema.sql"),
    },
    {
      id: "005_unified_auth",
      sql: await file("migrations/005_unified_auth.sql"),
      auth: true,
    },
    ...(await Promise.all(
      migrations.map(async (id) => ({
        id,
        sql: await file(`migrations/${id}.sql`),
      }))
    )),
  ];
  // 인증 래퍼 변경도 체크섬에 반영한다.
  steps.find((s) => s.auth).sql += await fs.readFile(
    path.join(__dirname, "migrate-auth.cjs"),
    "utf8"
  );
  if (opts.seed) {
    const [seed, menuDetails] = haengsinSeedParts(await file("seeds/haengsin.sql"), "menus");
    steps.push({
      id: "production-haengsin-refresh-v1",
      sql: refreshSql(seed),
      seed,
    });
    // v1 원문은 이미 적용한 DB의 체크섬과 같아야 한다. 보완 전에도 점주 변경을 검사한다.
    const [caffeine, supplement] = haengsinSeedParts(await file("seeds/haengsin_caffeine.sql"), "caffeine");
    steps.push(
      { id: "production-haengsin-caffeine-v1", sql: caffeine, seed },
      { id: "production-haengsin-menus-v2", sql: menuDetails, seed },
      { id: "production-haengsin-caffeine-v2", sql: supplement, seed }
    );
  }
  for (const step of steps) {
    step.checksum = sha(step.sql);
    const previous = history.find((row) => row.id === step.id);
    if (
      previous &&
      (previous.status !== "APPLIED" || previous.checksum !== step.checksum)
    )
      throw Error(
        "미완료 또는 내용이 변경된 적용 단계: " +
          step.id +
          ". 복구·대조 후 새 migration을 준비해 주세요."
      );
    step.skip = !!previous || done.has(step.id);
    if (step.skip) {
      const required = [
        ...step.sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g),
      ].map((m) => m[1]);
      for (const table of required)
        if (!names.has(table))
          throw Error(
            `적용 기록과 실제 테이블이 다릅니다: ${step.id}/${table}`
          );
    }
  }
  const pendingSeed = steps.find((step) => step.seed && !step.skip);
  if (pendingSeed) await seedPreflight(conn, pendingSeed.seed);
  log(
    JSON.stringify({
      database: identity.name,
      mode: opts.apply ? "apply" : "plan",
      steps: steps.map((s) => ({
        id: s.id,
        action: s.skip ? "skip" : "apply",
      })),
    })
  );
  if (!opts.apply) return;
  const [[lock]] = await conn.query(
    "SELECT GET_LOCK(CONCAT('coffee-deploy:',MD5(DATABASE())),0) locked"
  );
  if (!lock.locked) throw Error("다른 운영 적용 작업이 실행 중입니다.");
  try {
    // 계획 이후 다른 적용자가 실패했을 수 있다. DDL/이력 쓰기 전에 전체를 재확인한다.
    await deploymentHistory(conn);
    await conn.query(
      "CREATE TABLE IF NOT EXISTS app_migrations(id VARCHAR(100) PRIMARY KEY,applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB"
    );
    await conn.query(
      "CREATE TABLE IF NOT EXISTS deployment_schema_steps(id VARCHAR(100) PRIMARY KEY,checksum CHAR(64) NOT NULL,status VARCHAR(10) NOT NULL,backup_reference VARCHAR(255) NOT NULL,applied_at TIMESTAMP NULL) ENGINE=InnoDB"
    );
    for (const step of steps) {
      if (step.skip) continue;
      // 계획 확인과 잠금 획득 사이에 다른 적용자가 끝냈다면 완료 기록을 재확인한다.
      const [[current]] = await conn.query(
        "SELECT checksum,status FROM deployment_schema_steps WHERE id=?",
        [step.id]
      );
      if (current) {
        if (current.status !== "APPLIED" || current.checksum !== step.checksum)
          throw Error("동시 적용 기록 불일치: " + step.id);
        continue;
      }
      if (step.seed) await seedPreflight(conn, step.seed);
      await conn.execute(
        "INSERT INTO deployment_schema_steps(id,checksum,status,backup_reference) VALUES(?,?,'STARTED',?)",
        [step.id, step.checksum, opts.backup]
      );
      log("적용 시작: " + step.id);
      if (step.auth) await migrateAuth(conn);
      else await conn.query(step.sql);
      await conn.execute("INSERT IGNORE INTO app_migrations(id) VALUES(?)", [
        step.id,
      ]);
      await conn.execute(
        "UPDATE deployment_schema_steps SET status='APPLIED',applied_at=CURRENT_TIMESTAMP WHERE id=?",
        [step.id]
      );
      log("적용 완료: " + step.id);
    }
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    await conn
      .query("SELECT RELEASE_LOCK(CONCAT('coffee-deploy:',MD5(DATABASE())))")
      .catch(() => {});
  }
}

async function main(args = process.argv.slice(2), values = process.env) {
  const opts = options(args);
  const { caFile, ...settings } = connectionSettings(values);
  const conn = await mysql.createConnection({
    ...settings,
    ssl: {
      ca: await fs.readFile(caFile, "utf8"),
      rejectUnauthorized: true,
      verifyIdentity: true,
    },
    multipleStatements: true,
    timezone: "+09:00",
  });
  try {
    // 인증서 검증 없는 연결을 허용하지 않는다.
    const [[tls]] = await conn.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
    if (!tls.Value) throw Error("TLS 연결이 아닙니다.");
    await deploy(conn, opts);
  } finally {
    await conn.end();
  }
}
if (require.main === module)
  main().catch((error) => {
    console.error("운영 DB 준비 중단:", error.message);
    process.exitCode = 1;
  });
module.exports = {
  main,
  deploy,
  options,
  connectionSettings,
  refreshSql,
  checkBase,
  seedPreflight,
};
