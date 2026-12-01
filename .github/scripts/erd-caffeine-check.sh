#!/usr/bin/env bash
# ERD를 적용한 임시 DB에서 카페인 값의 저장·거부를 확인합니다. (ERD check 전용)
set -uo pipefail

failed=0
run_sql() {
  docker exec -e MYSQL_PWD=erd-check-local "$MYSQL_CONTAINER" \
    mysql -h 127.0.0.1 -u erd_check -N coffee_erd_check -e "$1" 2>&1
}

run_sql "
  INSERT INTO users (user_id, kakao_id, nickname, terms_agreed_at) VALUES (1, 'erd-check', 'erd-check', NOW());
  INSERT INTO caffeine_intake_requests (request_id, user_id, idempotency_key, request_hash) VALUES (1, 1, 'k', REPEAT('0', 64));
  INSERT INTO receipts (receipt_id, user_id, input_method, paid_at, total_amount) VALUES (1, 1, 'MANUAL', NOW(), 0);
" || { echo '준비 데이터를 넣지 못했습니다.'; exit 1; }

# 이름, 1잔 함량, 합계, 수량, 기대 결과(저장된 값 또는 REJECT)
check_intake() {
  local output actual
  output=$(run_sql "
    START TRANSACTION;
    INSERT INTO caffeine_intakes
      (request_id, user_id, source, menu_name, quantity, label_caffeine_mg, caffeine_mg, total_caffeine_mg, consumed_at, consumed_date)
      VALUES (1, 1, 'MANUAL', 'check', $4, $2, $2, $3, NOW(), CURDATE());
    SELECT CONCAT_WS('/', IFNULL(label_caffeine_mg, 'NULL'), IFNULL(caffeine_mg, 'NULL'), IFNULL(total_caffeine_mg, 'NULL'))
      FROM caffeine_intakes;
    ROLLBACK;")
  actual=$output
  # 다른 오류를 거부로 잘못 판단하지 않도록 해당 CHECK 이름까지 확인합니다.
  if [[ $output == *"ERROR 3819"*"chk_ci_total"* ]]; then actual=REJECT; fi
  report "$1" "$5" "$actual"
}

report() {
  if [[ $3 == "$2" ]]; then
    echo "ok   $1: $3"
  else
    echo "FAIL $1: expected=$2 actual=$3"
    failed=1
  fi
}

check_intake '소수 함량 1잔' 0.300 0.300 1 '0.300/0.300/0.300'
check_intake '소수 함량 3잔' 0.300 0.900 3 '0.300/0.300/0.900'
check_intake '최대 함량·수량' 3000 300000 100 '3000.000/3000.000/300000.000'
check_intake '확인된 0mg' 0 0 2 '0.000/0.000/0.000'
check_intake '일치하는 합계' 100 200 2 '100.000/100.000/200.000'
check_intake '양쪽 NULL' NULL NULL 1 'NULL/NULL/NULL'
check_intake '합계만 NULL' 100 NULL 1 REJECT
check_intake '함량만 NULL' NULL 100 1 REJECT
check_intake '맞지 않는 합계' 100 201 2 REJECT

report '구매 기록의 소수 함량' '0.300' "$(run_sql "
  START TRANSACTION;
  INSERT INTO purchases (user_id, receipt_id, menu_name_raw, unit_price, quantity, amount, match_status, caffeine_mg, purchased_at)
    VALUES (1, 1, 'check', 0, 1, 0, 'MATCHED', 0.300, NOW());
  SELECT caffeine_mg FROM purchases;
  ROLLBACK;")"

exit "$failed"
