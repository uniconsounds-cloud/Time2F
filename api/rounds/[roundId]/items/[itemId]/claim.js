'use strict';

const {
  callClaimItem,
  fetchRoundSnapshot,
  sanitizeBuyerName,
  sanitizeBuyerToken,
  formatClaim,
  sendJson,
  parseRequestBody,
} = require('../../../../lib/supabase');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  }

  const roundId = String((req.query && req.query.roundId) || '').trim();
  const itemId = String((req.query && req.query.itemId) || '').trim();

  if (!/^[a-zA-Z0-9_-]+$/.test(roundId) || !/^[a-zA-Z0-9_-]+$/.test(itemId)) {
    return sendJson(res, 400, { error: 'INVALID_ID', message: 'ข้อมูลสินค้าไม่ถูกต้อง' });
  }

  const body = parseRequestBody(req);
  if (!body) {
    return sendJson(res, 400, { error: 'INVALID_JSON', message: 'ข้อมูลที่ส่งมาไม่ถูกต้อง' });
  }

  const buyerName = sanitizeBuyerName(body.buyerName);
  const buyerToken = sanitizeBuyerToken(body.buyerToken);

  if (!buyerName) {
    return sendJson(res, 400, {
      error: 'BUYER_NAME_REQUIRED',
      message: 'กรุณากรอกชื่อที่ใช้ในเฟซบุ๊กก่อนกด F',
    });
  }
  if (!buyerToken) {
    return sendJson(res, 400, {
      error: 'BUYER_TOKEN_INVALID',
      message: 'ไม่พบรหัสเครื่อง กรุณารีเฟรชหน้าแล้วลองใหม่',
    });
  }

  try {
    const result = await callClaimItem({
      roundId,
      itemId,
      buyerToken,
      buyerName,
    });

    if (!result || result.error) {
      const code = result ? result.error : 'CLAIM_FAILED';
      if (code === 'ROUND_NOT_OPEN') {
        return sendJson(res, 409, {
          error: 'ROUND_NOT_OPEN',
          message: 'ยังไม่ถึงเวลาเปิดรอบขาย',
          serverNow: result.serverNow || Date.now(),
          opensAt: result.opensAt,
        });
      }
      if (code === 'ROUND_NOT_FOUND') {
        return sendJson(res, 404, { error: code, message: 'ไม่พบรอบขายนี้' });
      }
      if (code === 'ITEM_NOT_FOUND') {
        return sendJson(res, 404, { error: code, message: 'ไม่พบสินค้านี้' });
      }
      return sendJson(res, 400, { error: code, message: 'กด F ไม่สำเร็จ กรุณาลองใหม่' });
    }

    // Fetch updated item snapshot so client gets accurate remaining/waitlist counts
    const snapshot = await fetchRoundSnapshot(roundId, buyerToken);
    const updatedItem = snapshot
      ? snapshot.items.find((it) => it.id === itemId) || null
      : null;

    return sendJson(res, 200, {
      duplicate: Boolean(result.duplicate),
      claim: formatClaim(result.claim),
      item: updatedItem,
      serverNow: (snapshot && snapshot.serverNow) || Date.now(),
    });
  } catch (err) {
    console.error('[api/claim] Error:', err.message);
    return sendJson(res, 500, {
      error: 'CLAIM_ERROR',
      message: 'ไม่สามารถบันทึกการกด F ได้ กรุณาลองใหม่',
    });
  }
};
