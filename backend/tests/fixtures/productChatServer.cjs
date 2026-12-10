// 구조화 출력이라 값이 없는 근거 필드도 null로 채워 옵니다.
function claudeOutput() {
  return {
    conditions: { maxPrice: 5000, purpose: null, tastes: ['DECAF'] },
    evidence: { maxPrice: '5천 원 이하', purpose: null, tastes: '디카페인' },
    unresolved: [],
  };
}

if (require.main === module) {
  const { app } = require('../../dist/app');
  const { pool } = require('../../dist/config/db');
  const { llm } = require('../../dist/common/llm');
  llm.extract = async () => claudeOutput();
  const server = app.listen(0, '127.0.0.1', () => process.send(server.address().port));
  process.once('disconnect', () => {
    server.closeAllConnections();
    server.close(() => pool.end());
  });
}

module.exports = { claudeOutput };
