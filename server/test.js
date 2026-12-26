'use strict';

const assert = require('node:assert/strict');
process.env.DISABLE_PERSISTENCE = '1';
process.env.DEMO_OPEN_DELAY_SEC = '60';

const { createServer, state } = require('./index.js');

async function jsonPost(url, payload) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return { status: res.status, body: await res.json() };
}

async function run() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Before open time: F must be rejected by server (409 ROUND_NOT_OPEN)
    const early = await jsonPost(`${baseUrl}/api/rounds/demo/items/a01/claim`, {
      buyerName: 'Buyer Early',
      buyerToken: 'token-early-001',
    });
    assert.equal(early.status, 409, 'Expected 409 before round opens');
    assert.equal(early.body.error, 'ROUND_NOT_OPEN');
    console.log('✓ Rejects claim before round open time');

    // 2. Open the round on the server and validate missing name
    state.rounds.demo.opensAt = Date.now() - 1000;
    const missingName = await jsonPost(`${baseUrl}/api/rounds/demo/items/a01/claim`, {
      buyerName: '   ',
      buyerToken: 'token-noname-001',
    });
    assert.equal(missingName.status, 400);
    assert.equal(missingName.body.error, 'BUYER_NAME_REQUIRED');
    console.log('✓ Rejects claim without buyer Facebook name');

    // 3. Two devices press F concurrently on stock=1 item (a01)
    const [r1, r2] = await Promise.all([
      jsonPost(`${baseUrl}/api/rounds/demo/items/a01/claim`, {
        buyerName: 'สมชาย ใจดี',
        buyerToken: 'token-buyer-001',
      }),
      jsonPost(`${baseUrl}/api/rounds/demo/items/a01/claim`, {
        buyerName: 'สมหญิง น่ารัก',
        buyerToken: 'token-buyer-002',
      }),
    ]);

    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);

    const statuses = [r1.body.claim.status, r2.body.claim.status].sort();
    assert.deepEqual(statuses, ['waitlist', 'won'], 'One must win and one must be waitlist #1');

    const waitlistClaim = [r1.body.claim, r2.body.claim].find((c) => c.status === 'waitlist');
    assert.equal(waitlistClaim.waitlistPosition, 1, 'Second concurrent buyer must be waitlist #1');
    console.log('✓ Two concurrent claims: 1 won, 1 waitlist #1 (no duplicate winner)');

    // 4. Duplicate claim by same buyer is idempotent
    const winner = [
      { token: 'token-buyer-001', claim: r1.body.claim },
      { token: 'token-buyer-002', claim: r2.body.claim },
    ].find((entry) => entry.claim.status === 'won');

    const dup = await jsonPost(`${baseUrl}/api/rounds/demo/items/a01/claim`, {
      buyerName: 'กดซ้ำ',
      buyerToken: winner.token,
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.body.duplicate, true);
    assert.equal(dup.body.claim.status, 'won');
    console.log('✓ Duplicate claim by same buyer is idempotent');

    // 5. Refresh persistence: GET round with buyerToken returns saved myClaim & soldOut=true
    const refreshRes = await fetch(
      `${baseUrl}/api/rounds/demo?buyerToken=${encodeURIComponent(winner.token)}`
    );
    assert.equal(refreshRes.status, 200);
    const snapshot = await refreshRes.json();
    const a01 = snapshot.items.find((i) => i.id === 'a01');
    assert.equal(a01.remaining, 0);
    assert.equal(a01.soldOut, true);
    assert.equal(a01.waitlistCount, 1);
    assert.equal(a01.myClaim.status, 'won');
    console.log('✓ Refresh returns persisted buyer claim and sold-out state');

    console.log('\nAll server tests passed.');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
