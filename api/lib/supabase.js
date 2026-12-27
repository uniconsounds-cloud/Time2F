'use strict';

const ITEM_STYLES = [
  { color: '#fef3c7', accent: '#b45309' },
  { color: '#e0f2fe', accent: '#0369a1' },
  { color: '#dcfce7', accent: '#15803d' },
  { color: '#f3e8ff', accent: '#7e22ce' },
  { color: '#ffe4e6', accent: '#be123c' },
  { color: '#f1f5f9', accent: '#334155' },
];

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const serverKey = serviceKey || anonKey;
  return { url, serviceKey, anonKey, serverKey };
}

function assertConfigured() {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.serverKey) {
    const err = new Error('SUPABASE_NOT_CONFIGURED');
    err.statusCode = 500;
    throw err;
  }
  return cfg;
}

async function supabaseFetch(path, options = {}) {
  const { url, serverKey } = assertConfigured();
  const res = await fetch(`${url}${path}`, {
    ...options,
    headers: {
      apikey: serverKey,
      Authorization: `Bearer ${serverKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const err = new Error(
      (data && (data.message || data.error_description || data.error)) ||
        `Supabase HTTP ${res.status}`
    );
    err.statusCode = res.status;
    err.details = data;
    throw err;
  }
  return data;
}

function sanitizeBuyerName(name) {
  if (typeof name !== 'string') return '';
  return name.trim().replace(/\s+/g, ' ').slice(0, 60);
}

function sanitizeBuyerToken(token) {
  if (typeof token !== 'string') return '';
  const trimmed = token.trim();
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(trimmed)) return '';
  return trimmed;
}

function styleForIndex(idx) {
  return ITEM_STYLES[idx % ITEM_STYLES.length];
}

function formatClaim(c) {
  if (!c) return null;
  return {
    id: c.id,
    status: c.status,
    position: c.position,
    waitlistPosition: c.waitlist_position,
    buyerName: c.buyer_name,
    createdAt: Date.parse(c.created_at) || Date.now(),
  };
}

function buildItemSnapshot(item, claimsForItem, buyerToken, idx = 0) {
  const wonCount = claimsForItem.filter((c) => c.status === 'won').length;
  const waitlistCount = claimsForItem.filter((c) => c.status === 'waitlist').length;
  const remaining = Math.max(0, item.stock - wonCount);
  const myClaimRaw = buyerToken
    ? claimsForItem.find((c) => c.buyer_token === buyerToken) || null
    : null;
  const palette = styleForIndex(idx);

  return {
    id: item.id,
    code: item.code,
    name: item.name,
    price: item.price,
    stock: item.stock,
    remaining,
    wonCount,
    waitlistCount,
    soldOut: remaining === 0,
    color: palette.color,
    accent: palette.accent,
    label: item.code,
    imageUrl: item.image_url || null,
    myClaim: formatClaim(myClaimRaw),
  };
}

async function fetchRoundSnapshot(roundId, buyerToken = '') {
  const rounds = await supabaseFetch(
    `/rest/v1/rounds?id=eq.${encodeURIComponent(roundId)}&select=id,shop_name,title,note,opens_at&limit=1`
  );
  if (!Array.isArray(rounds) || rounds.length === 0) {
    return null;
  }
  const round = rounds[0];

  const [items, claims] = await Promise.all([
    supabaseFetch(
      `/rest/v1/items?round_id=eq.${encodeURIComponent(
        roundId
      )}&select=id,round_id,code,name,price,stock,image_url,sort_order&order=sort_order.asc,code.asc`
    ),
    supabaseFetch(
      `/rest/v1/claims?round_id=eq.${encodeURIComponent(
        roundId
      )}&select=id,item_id,buyer_token,buyer_name,status,position,waitlist_position,created_at`
    ),
  ]);

  const claimsByItem = new Map();
  for (const claim of Array.isArray(claims) ? claims : []) {
    if (!claimsByItem.has(claim.item_id)) {
      claimsByItem.set(claim.item_id, []);
    }
    claimsByItem.get(claim.item_id).push(claim);
  }

  const now = Date.now();
  const opensAt = Date.parse(round.opens_at);
  return {
    id: round.id,
    shopName: round.shop_name,
    title: round.title,
    note: round.note || '',
    opensAt,
    serverNow: now,
    isOpen: now >= opensAt,
    items: (Array.isArray(items) ? items : []).map((item, idx) =>
      buildItemSnapshot(item, claimsByItem.get(item.id) || [], buyerToken, idx)
    ),
  };
}

async function callClaimItem({ roundId, itemId, buyerToken, buyerName }) {
  return supabaseFetch('/rest/v1/rpc/claim_item', {
    method: 'POST',
    body: JSON.stringify({
      p_round_id: roundId,
      p_item_id: itemId,
      p_buyer_token: buyerToken,
      p_buyer_name: buyerName,
    }),
  });
}

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function parseRequestBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return {};
}

module.exports = {
  getSupabaseConfig,
  fetchRoundSnapshot,
  callClaimItem,
  sanitizeBuyerName,
  sanitizeBuyerToken,
  formatClaim,
  sendJson,
  parseRequestBody,
};
