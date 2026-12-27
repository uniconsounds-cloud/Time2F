-- Time2F Seed Demo Round (รันใน Supabase SQL Editor หลังรัน supabase-schema.sql)
-- สร้างรอบขายตัวอย่าง 'demo' สำหรับทดสอบบน Vercel + Supabase จริง
-- สามารถรันซ้ำได้เมื่อต้องการรีเซ็ตรอบทดลอง (ล้างการกด F ของรอบ demo และตั้งเวลาเปิดใหม่ +1 นาที)

insert into public.rounds (id, shop_name, title, note, opens_at)
values (
  'demo',
  'Time2F Demo Shop',
  'รอบเปิดทดลอง การ์ด & ของสะสมแฟนด้อม',
  'กรอกชื่อเฟซบุ๊กก่อนกด F ครั้งแรก รอเปิดพร้อมกันทุกเครื่อง',
  now() + interval '1 minute'
)
on conflict (id) do update set
  shop_name = excluded.shop_name,
  title = excluded.title,
  note = excluded.note,
  opens_at = excluded.opens_at;

insert into public.items (id, round_id, code, name, price, stock, sort_order)
values
  ('a01', 'demo', 'A01', 'การ์ดโฮโลแกรม รุ่นพิเศษ (Limited)', 350, 1, 1),
  ('a02', 'demo', 'A02', 'พวงกุญแจอะคริลิก คอลเลกชันหน้าหนาว', 190, 3, 2),
  ('b01', 'demo', 'B01', 'สติกเกอร์เซ็ต 5 แผ่น กันน้ำ', 120, 5, 3),
  ('b02', 'demo', 'B02', 'โปสการ์ดพร้อมซองใส (ไซส์ 4×6 นิ้ว)', 90, 2, 4)
on conflict (id) do update set
  code = excluded.code,
  name = excluded.name,
  price = excluded.price,
  stock = excluded.stock,
  sort_order = excluded.sort_order;

delete from public.claims where round_id = 'demo';
