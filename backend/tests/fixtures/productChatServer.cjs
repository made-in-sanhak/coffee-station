function geminiResponse() {
  return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{
    text: JSON.stringify({
      conditions: { maxPrice: 5000, purpose: null, tastes: ['DECAF'] },
      evidence: { maxPrice: '5천 원 이하', tastes: '디카페인' },
      unresolved: [],
    }),
  }] } }] });
}

if (require.main === module) {
  const { app } = require('../../dist/app');
  const { pool } = require('../../dist/config/db');
  global.fetch = async () => geminiResponse();
  const server = app.listen(0, '127.0.0.1', () => process.send(server.address().port));
  process.once('disconnect', () => {
    server.closeAllConnections();
    server.close(() => pool.end());
  });
}

module.exports = { geminiResponse };
