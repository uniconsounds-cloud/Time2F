'use strict';

const { getSupabaseConfig, sendJson } = require('./lib/supabase');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  }

  const { url, anonKey } = getSupabaseConfig();
  if (url && anonKey) {
    // Public config only: NEVER expose SUPABASE_SERVICE_ROLE_KEY to the browser.
    return sendJson(res, 200, {
      mode: 'supabase',
      supabaseUrl: url,
      supabaseAnonKey: anonKey,
    });
  }

  return sendJson(res, 200, {
    mode: 'supabase_polling',
  });
};
