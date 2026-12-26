-- Time2F Supabase Schema (งานชิ้นที่ 1: หน้ารอบขายผู้ซื้อ)
-- ใช้สำหรับย้ายจากเซิร์ฟเวอร์จำลองใน server/index.js ไปยัง Supabase เมื่อตั้งโปรเจกต์แล้ว
-- หลักการ: ฐานข้อมูลตัดสินลำดับการกด F แบบ Atomic ด้วย SELECT ... FOR UPDATE

create table if not exists public.rounds (
  id text primary key,
  shop_name text not null,
  title text not null,
  note text not null default '',
  opens_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.items (
  id text primary key,
  round_id text not null references public.rounds(id) on delete cascade,
  code text not null,
  name text not null,
  price integer not null check (price >= 0),
  stock integer not null check (stock >= 1),
  image_url text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (round_id, code)
);

create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  round_id text not null references public.rounds(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  buyer_token text not null,
  buyer_name text not null,
  status text not null check (status in ('won', 'waitlist')),
  position integer not null check (position >= 1),
  waitlist_position integer,
  created_at timestamptz not null default now(),
  unique (item_id, buyer_token),
  unique (item_id, position)
);

create index if not exists idx_items_round_id on public.items(round_id, sort_order);
create index if not exists idx_claims_item_id on public.claims(item_id, position);
create index if not exists idx_claims_buyer on public.claims(round_id, buyer_token);

-- Atomic F-claim function: guarantees two concurrent requests on the same item
-- always receive deterministic sequential positions (1 = won, 2 = waitlist #1, etc.)
create or replace function public.claim_item(
  p_round_id text,
  p_item_id text,
  p_buyer_token text,
  p_buyer_name text
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_round public.rounds%rowtype;
  v_item public.items%rowtype;
  v_existing public.claims%rowtype;
  v_next_pos integer;
  v_status text;
  v_waitlist_pos integer;
  v_inserted public.claims%rowtype;
begin
  select * into v_round
  from public.rounds
  where id = p_round_id;

  if not found then
    return jsonb_build_object('error', 'ROUND_NOT_FOUND');
  end if;

  if now() < v_round.opens_at then
    return jsonb_build_object(
      'error', 'ROUND_NOT_OPEN',
      'serverNow', floor(extract(epoch from now()) * 1000),
      'opensAt', floor(extract(epoch from v_round.opens_at) * 1000)
    );
  end if;

  -- Lock the item row so concurrent claims serialize strictly.
  select * into v_item
  from public.items
  where id = p_item_id and round_id = p_round_id
  for update;

  if not found then
    return jsonb_build_object('error', 'ITEM_NOT_FOUND');
  end if;

  select * into v_existing
  from public.claims
  where item_id = p_item_id and buyer_token = p_buyer_token;

  if found then
    return jsonb_build_object(
      'duplicate', true,
      'claim', to_jsonb(v_existing)
    );
  end if;

  select coalesce(max(position), 0) + 1 into v_next_pos
  from public.claims
  where item_id = p_item_id;

  if v_next_pos <= v_item.stock then
    v_status := 'won';
    v_waitlist_pos := null;
  else
    v_status := 'waitlist';
    v_waitlist_pos := v_next_pos - v_item.stock;
  end if;

  insert into public.claims (
    round_id, item_id, buyer_token, buyer_name, status, position, waitlist_position
  ) values (
    p_round_id, p_item_id, p_buyer_token, trim(p_buyer_name), v_status, v_next_pos, v_waitlist_pos
  )
  returning * into v_inserted;

  return jsonb_build_object(
    'duplicate', false,
    'claim', to_jsonb(v_inserted)
  );
end;
$$;
