'use strict';

(() => {
  const STORAGE_TOKEN_KEY = 'time2f_buyer_token';
  const STORAGE_NAME_KEY = 'time2f_buyer_name';

  const roundMatch = window.location.pathname.match(/^\/r\/([a-zA-Z0-9_-]+)/);
  const roundId = roundMatch ? roundMatch[1] : 'demo';

  function getOrCreateBuyerToken() {
    try {
      const existing = localStorage.getItem(STORAGE_TOKEN_KEY);
      if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
        return existing;
      }
      const token =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `t2f_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(STORAGE_TOKEN_KEY, token);
      return token;
    } catch {
      return `t2f_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    }
  }

  function loadBuyerName() {
    try {
      return (localStorage.getItem(STORAGE_NAME_KEY) || '').trim();
    } catch {
      return '';
    }
  }

  function saveBuyerName(name) {
    try {
      localStorage.setItem(STORAGE_NAME_KEY, name);
    } catch {
      // Ignore storage errors (e.g. private browsing restrictions)
    }
  }

  const state = {
    buyerToken: getOrCreateBuyerToken(),
    buyerName: loadBuyerName(),
    round: null,
    serverOffsetMs: 0,
    isOpen: false,
    submittingItemIds: new Set(),
    pendingItemId: null,
    eventSource: null,
    realtimeChannel: null,
    refreshTimer: null,
    pollTimer: null,
    toastTimer: null,
  };

  const els = {
    liveBadge: document.getElementById('liveBadge'),
    liveText: document.getElementById('liveText'),
    shopName: document.getElementById('shopName'),
    roundTitle: document.getElementById('roundTitle'),
    roundNote: document.getElementById('roundNote'),
    countdownCard: document.getElementById('countdownCard'),
    countdownLabel: document.getElementById('countdownLabel'),
    openTimeText: document.getElementById('openTimeText'),
    countdownTimer: document.getElementById('countdownTimer'),
    countdownHint: document.getElementById('countdownHint'),
    buyerCard: document.querySelector('.buyer-card'),
    buyerNameForm: document.getElementById('buyerNameForm'),
    buyerNameInput: document.getElementById('buyerNameInput'),
    buyerSavedRow: document.getElementById('buyerSavedRow'),
    buyerSavedName: document.getElementById('buyerSavedName'),
    editNameBtn: document.getElementById('editNameBtn'),
    buyerNameError: document.getElementById('buyerNameError'),
    summaryStrip: document.getElementById('summaryStrip'),
    wonCountText: document.getElementById('wonCountText'),
    waitlistCountText: document.getElementById('waitlistCountText'),
    itemCountText: document.getElementById('itemCountText'),
    itemsList: document.getElementById('itemsList'),
    toast: document.getElementById('toast'),
  };

  function getServerNow() {
    return Date.now() + state.serverOffsetMs;
  }

  function formatPrice(price) {
    return `฿${Number(price).toLocaleString('th-TH')}`;
  }

  function formatOpenTime(ts) {
    try {
      return new Date(ts).toLocaleString('th-TH', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function formatCountdown(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (hours > 0) {
      return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
  }

  function showToast(message, variant = '') {
    clearTimeout(state.toastTimer);
    els.toast.textContent = message;
    els.toast.className = variant ? `toast is-${variant}` : 'toast';
    els.toast.hidden = false;
    state.toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 3200);
  }

  function setLiveStatus(connected) {
    els.liveBadge.classList.toggle('is-live', connected);
    els.liveText.textContent = connected ? 'อัปเดตสด' : 'กำลังเชื่อมต่อ';
  }

  function renderBuyerNameSection(forceEdit = false) {
    const hasName = Boolean(state.buyerName);
    if (hasName && !forceEdit) {
      els.buyerNameForm.hidden = true;
      els.buyerSavedRow.hidden = false;
      els.buyerSavedName.textContent = state.buyerName;
      els.editNameBtn.hidden = false;
      els.buyerCard.classList.remove('needs-attention');
    } else {
      els.buyerNameForm.hidden = false;
      els.buyerSavedRow.hidden = true;
      els.editNameBtn.hidden = true;
      els.buyerNameInput.value = state.buyerName;
    }
  }

  function renderCountdown() {
    if (!state.round) return;
    const remainingMs = state.round.opensAt - getServerNow();
    const nowOpen = remainingMs <= 0;
    const wasOpen = state.isOpen;
    state.isOpen = nowOpen;

    els.openTimeText.textContent = `เปิด ${formatOpenTime(state.round.opensAt)} น.`;

    if (nowOpen) {
      els.countdownCard.classList.remove('is-waiting');
      els.countdownCard.classList.add('is-open');
      els.countdownLabel.textContent = 'สถานะรอบขาย';
      els.countdownTimer.textContent = 'เปิดให้กด F แล้ว!';
      els.countdownHint.textContent = 'กดแล้วเห็นผลทันทีว่าได้สินค้าหรืออยู่คิวสำรอง';
    } else {
      els.countdownCard.classList.remove('is-open');
      els.countdownCard.classList.add('is-waiting');
      els.countdownLabel.textContent = 'เปิดให้กด F ใน';
      els.countdownTimer.textContent = formatCountdown(remainingMs);
      els.countdownHint.textContent = 'ปุ่ม F จะเปิดพร้อมกันทุกเครื่องเมื่อถึงเวลา';
    }

    if (wasOpen !== nowOpen) {
      renderItems();
    }
  }

  function renderSummary() {
    if (!state.round) return;
    let won = 0;
    let waitlist = 0;
    for (const item of state.round.items) {
      if (item.myClaim?.status === 'won') won += 1;
      if (item.myClaim?.status === 'waitlist') waitlist += 1;
    }
    if (won > 0 || waitlist > 0) {
      els.summaryStrip.hidden = false;
      els.wonCountText.textContent = String(won);
      els.waitlistCountText.textContent = String(waitlist);
    } else {
      els.summaryStrip.hidden = true;
    }
  }

  function createItemCard(item) {
    const card = document.createElement('article');
    card.className = 'item-card';
    card.dataset.itemId = item.id;

    const myClaim = item.myClaim;
    if (myClaim?.status === 'won') card.classList.add('my-won');
    if (myClaim?.status === 'waitlist') card.classList.add('my-waitlist');

    // Top section
    const top = document.createElement('div');
    top.className = 'item-top';

    const thumb = document.createElement('div');
    thumb.className = 'item-thumb';
    thumb.style.backgroundColor = item.color || '#f1f5f9';
    thumb.style.color = item.accent || '#334155';

    const thumbCode = document.createElement('span');
    thumbCode.className = 'thumb-code';
    thumbCode.textContent = item.code;

    const thumbLabel = document.createElement('span');
    thumbLabel.className = 'thumb-label';
    thumbLabel.textContent = item.label || '';

    thumb.append(thumbCode, thumbLabel);

    const info = document.createElement('div');
    info.className = 'item-info';

    const badges = document.createElement('div');
    badges.className = 'item-badges';

    const codeBadge = document.createElement('span');
    codeBadge.className = 'code-badge';
    codeBadge.textContent = item.code;

    const stockBadge = document.createElement('span');
    stockBadge.className = item.soldOut ? 'stock-badge is-soldout' : 'stock-badge';
    stockBadge.textContent = item.soldOut
      ? 'หมดแล้ว'
      : `เหลือ ${item.remaining}/${item.stock}`;

    badges.append(codeBadge, stockBadge);

    const name = document.createElement('h3');
    name.className = 'item-name';
    name.textContent = item.name;

    const meta = document.createElement('div');
    meta.className = 'item-meta';

    const price = document.createElement('span');
    price.className = 'item-price';
    price.textContent = formatPrice(item.price);

    meta.append(price);

    if (item.waitlistCount > 0) {
      const wlNote = document.createElement('span');
      wlNote.className = 'item-waitlist-note';
      wlNote.textContent = `คิวสำรอง ${item.waitlistCount} คน`;
      meta.append(wlNote);
    }

    info.append(badges, name, meta);
    top.append(thumb, info);

    // Actions row
    const actions = document.createElement('div');
    actions.className = 'item-actions';

    const statusText = document.createElement('span');
    statusText.className = 'my-status';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'f-btn';
    const isSubmitting = state.submittingItemIds.has(item.id);

    if (myClaim?.status === 'won') {
      statusText.classList.add('is-won');
      statusText.textContent = 'คุณได้สินค้าชิ้นนี้';
      btn.classList.add('is-won');
      btn.textContent = 'ได้แล้ว ✓';
      btn.disabled = true;
    } else if (myClaim?.status === 'waitlist') {
      statusText.classList.add('is-waitlist');
      statusText.textContent = `คุณอยู่คิวที่ ${myClaim.waitlistPosition}`;
      btn.classList.add('is-waitlist');
      btn.textContent = `คิวที่ ${myClaim.waitlistPosition}`;
      btn.disabled = true;
    } else if (!state.isOpen) {
      statusText.classList.add('is-none');
      statusText.textContent = 'ยังไม่เปิดรับ F';
      btn.classList.add('is-locked');
      btn.textContent = 'รอเปิดรอบ';
      btn.disabled = true;
    } else if (item.soldOut) {
      statusText.classList.add('is-none');
      statusText.textContent = 'สินค้าหมดแล้ว';
      btn.classList.add('is-soldout');
      btn.textContent = 'หมดแล้ว';
      btn.disabled = true;
    } else if (isSubmitting) {
      statusText.classList.add('is-none');
      statusText.textContent = 'กำลังส่งคำขอ...';
      btn.classList.add('is-ready', 'is-submitting');
      btn.textContent = 'กำลังกด F...';
      btn.disabled = true;
    } else {
      statusText.classList.add('is-none');
      statusText.textContent = 'พร้อมให้กด F';
      btn.classList.add('is-ready');
      btn.textContent = 'กด F';
      btn.disabled = false;
      btn.addEventListener('click', () => handleClaim(item.id));
    }

    actions.append(statusText, btn);
    card.append(top, actions);
    return card;
  }

  function renderItems() {
    if (!state.round) return;
    els.itemCountText.textContent = `${state.round.items.length} รายการ`;
    const fragment = document.createDocumentFragment();
    for (const item of state.round.items) {
      fragment.append(createItemCard(item));
    }
    els.itemsList.innerHTML = '';
    els.itemsList.append(fragment);
    renderSummary();
  }

  function renderRoundHeader() {
    if (!state.round) return;
    document.title = `${state.round.shopName} — Time2F`;
    els.shopName.textContent = state.round.shopName;
    els.roundTitle.textContent = state.round.title;
    if (state.round.note) {
      els.roundNote.textContent = state.round.note;
      els.roundNote.hidden = false;
    } else {
      els.roundNote.hidden = true;
    }
  }

  async function fetchRound() {
    const res = await fetch(
      `/api/rounds/${encodeURIComponent(roundId)}?buyerToken=${encodeURIComponent(
        state.buyerToken
      )}`,
      { cache: 'no-store' }
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'ไม่สามารถโหลดข้อมูลรอบขายได้');
    }
    const data = await res.json();
    state.serverOffsetMs = data.serverNow - Date.now();
    state.round = data;
    state.isOpen = getServerNow() >= data.opensAt;
    renderRoundHeader();
    renderCountdown();
    renderItems();
  }

  function connectEvents() {
    if (state.eventSource) {
      state.eventSource.close();
    }
    const source = new EventSource(`/api/rounds/${encodeURIComponent(roundId)}/events`);
    state.eventSource = source;

    source.onopen = () => {
      setLiveStatus(true);
    };

    source.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type !== 'round_update' || !state.round) return;
        state.serverOffsetMs = msg.serverNow - Date.now();
        state.round.opensAt = msg.opensAt;

        // Preserve each item's personal myClaim while updating live stock counts
        const updatesById = new Map(msg.items.map((it) => [it.id, it]));
        state.round.items = state.round.items.map((current) => {
          const updated = updatesById.get(current.id);
          if (!updated) return current;
          return {
            ...current,
            remaining: updated.remaining,
            wonCount: updated.wonCount,
            waitlistCount: updated.waitlistCount,
            soldOut: updated.soldOut,
          };
        });
        renderCountdown();
        renderItems();
      } catch {
        // Ignore malformed events
      }
    };

    source.onerror = () => {
      setLiveStatus(false);
    };
  }

  function promptForBuyerName(itemId) {
    state.pendingItemId = itemId;
    renderBuyerNameSection(true);
    els.buyerCard.classList.add('needs-attention');
    els.buyerNameError.textContent = 'กรุณากรอกชื่อเฟซบุ๊กก่อนกด F';
    els.buyerNameError.hidden = false;
    els.buyerCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => els.buyerNameInput.focus(), 180);
  }

  async function handleClaim(itemId) {
    if (!state.buyerName) {
      promptForBuyerName(itemId);
      return;
    }
    if (state.submittingItemIds.has(itemId)) return;

    state.submittingItemIds.add(itemId);
    renderItems();

    try {
      const res = await fetch(
        `/api/rounds/${encodeURIComponent(roundId)}/items/${encodeURIComponent(itemId)}/claim`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            buyerName: state.buyerName,
            buyerToken: state.buyerToken,
          }),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (data.serverNow) {
        state.serverOffsetMs = data.serverNow - Date.now();
      }

      if (!res.ok) {
        showToast(data.message || 'กด F ไม่สำเร็จ กรุณาลองใหม่', 'error');
        renderCountdown();
        return;
      }

      // Merge updated item snapshot returned by server
      if (state.round && data.item) {
        state.round.items = state.round.items.map((it) =>
          it.id === itemId ? data.item : it
        );
      }

      if (data.claim?.status === 'won') {
        showToast(`สำเร็จ! คุณได้สินค้า ${data.item.code} แล้ว`, 'won');
      } else if (data.claim?.status === 'waitlist') {
        showToast(
          `สินค้า ${data.item.code} เต็มแล้ว คุณอยู่คิวสำรองที่ ${data.claim.waitlistPosition}`,
          'waitlist'
        );
      }
    } catch {
      showToast('การเชื่อมต่อขัดข้อง กรุณาลองกดอีกครั้ง', 'error');
    } finally {
      state.submittingItemIds.delete(itemId);
      renderItems();
    }
  }

  // Events
  els.buyerNameForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const cleaned = els.buyerNameInput.value.trim().replace(/\s+/g, ' ').slice(0, 60);
    if (!cleaned) {
      els.buyerNameError.textContent = 'กรุณากรอกชื่อที่ใช้ในเฟซบุ๊ก';
      els.buyerNameError.hidden = false;
      els.buyerNameInput.focus();
      return;
    }
    state.buyerName = cleaned;
    saveBuyerName(cleaned);
    els.buyerNameError.hidden = true;
    renderBuyerNameSection(false);
    showToast(`บันทึกชื่อ "${cleaned}" แล้ว`);

    if (state.pendingItemId) {
      const targetId = state.pendingItemId;
      state.pendingItemId = null;
      if (state.isOpen) {
        handleClaim(targetId);
      }
    }
  });

  els.editNameBtn.addEventListener('click', () => {
    renderBuyerNameSection(true);
    els.buyerNameInput.focus();
  });

  function scheduleRefresh() {
    clearTimeout(state.refreshTimer);
    state.refreshTimer = setTimeout(() => {
      fetchRound().catch(() => {
        setLiveStatus(false);
      });
    }, 180);
  }

  function startPollingFallback(intervalMs = 3500) {
    if (state.pollTimer) return;
    state.pollTimer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      fetchRound().catch(() => {
        // Ignore transient network errors
      });
    }, intervalMs);
  }

  async function connectSupabaseRealtime(supabaseUrl, supabaseAnonKey) {
    try {
      const { createClient } = await import(
        'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'
      );
      const client = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const channel = client
        .channel(`time2f-round-${roundId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'claims',
            filter: `round_id=eq.${roundId}`,
          },
          () => scheduleRefresh()
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'items',
            filter: `round_id=eq.${roundId}`,
          },
          () => scheduleRefresh()
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            setLiveStatus(true);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            setLiveStatus(false);
            startPollingFallback(4000);
          }
        });

      state.realtimeChannel = channel;
    } catch {
      setLiveStatus(false);
      startPollingFallback(3500);
    }
  }

  async function setupRealtime() {
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      if (!res.ok) throw new Error('config fetch failed');
      const config = await res.json();

      if (config.mode === 'supabase' && config.supabaseUrl && config.supabaseAnonKey) {
        await connectSupabaseRealtime(config.supabaseUrl, config.supabaseAnonKey);
        return;
      }
      if (config.mode === 'supabase_polling') {
        setLiveStatus(true);
        startPollingFallback(3000);
        return;
      }
    } catch {
      // Default to local SSE mode below
    }
    connectEvents();
  }

  async function init() {
    renderBuyerNameSection(false);
    try {
      await fetchRound();
      setupRealtime();
      setInterval(renderCountdown, 250);
    } catch (err) {
      els.shopName.textContent = 'ไม่พบรอบขาย';
      els.itemsList.innerHTML = `<div class="error-card">${err.message}</div>`;
      setLiveStatus(false);
    }
  }

  init();
})();
