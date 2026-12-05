// 통합 테스트 자식 프로세스. 외부 OCR 호출 없이 별도 DB 풀에서 한도만 예약한다.
process.env.NODE_ENV = "test";
const { reserveOcrAttempts } = require("../../dist/modules/receipts/ocrBudget");
const { pool } = require("../../dist/config/db");
async function main() {
  const attempts = await Promise.allSettled(
    Array.from({ length: 6 }, () =>
      reserveOcrAttempts(process.env.TEST_BUDGET_MONTH, 5, 1)
    )
  );
  process.send(
    attempts.map((x) => (x.status === "fulfilled" ? 200 : x.reason.status))
  );
}
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
