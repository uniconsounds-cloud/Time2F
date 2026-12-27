'use strict';

const {
  fetchRoundSnapshot,
  sanitizeBuyerToken,
  sendJson,
} = require('../lib/supabase');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  }

  const roundId = String((req.query && req.query.roundId) || '').trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(roundId)) {
    return sendJson(res, 400, { error: 'INVALID_ROUND_ID', message: 'รหัสรอบขายไม่ถูกต้อง' });
  }

  const buyerToken = sanitizeBuyerToken((req.query && req.query.buyerToken) || '');

  try {
    const snapshot = await fetchRoundSnapshot(roundId, buyerToken);
    if (!snapshot) {
      return sendJson(res, 404, { error: 'ROUND_NOT_FOUND', message: 'ไม่พบรอบขายนี้' });
    }
    return sendJson(res, 200, snapshot);
  } catch (err) {
    console.error('[api/rounds] Error:', err.message);
    if (err.message === 'SUPABASE_NOT_CONFIGURED') {
      return sendJson(res, 500, {
        error: 'SUPABASE_NOT_CONFIGURED',
        message: 'ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล Supabase บนเซิร์ฟเวอร์',
      });
    }
    return sendJson(res, 500, {
      error: 'DATABASE_ERROR',
      message: 'ไม่สามารถโหลดข้อมูลรอบขายได้ กรุณาลองใหม่',
    });
  }
};
