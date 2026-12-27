'use strict';

const { sendJson } = require('./lib/supabase');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  }
  return sendJson(res, 200, { ok: true, serverNow: Date.now() });
};
