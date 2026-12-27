# ส่งต่องาน 2026-12-27 เชื่อม Vercel และ Supabase จริง

- ผู้ทำ: Gemini ใน Antigravity (ต่อจากศุภกรตั้งค่า Supabase)
- อ้างอิงสเปก: `docs/spec-01-buyer-round-page.md`, `server/supabase-schema.sql`

## เสร็จแล้ว

- ศุภกรรัน `server/supabase-schema.sql` และเพิ่มตาราง `claims`, `items` เข้า `supabase_realtime` ใน Supabase แล้ว
- เพิ่มไฟล์สำหรับ deploy บน Vercel แบบ zero-build:
  - `vercel.json` (redirect `/` → `/r/demo`, rewrite `/r/:roundId` → `/web/index.html` และ static assets)
  - `api/lib/supabase.js` (REST/RPC helper ใช้ `SUPABASE_SERVICE_ROLE_KEY` ฝั่ง server เท่านั้น ไม่ส่งคีย์ลับออก browser)
  - `api/health.js`, `api/config.js` (ส่งเฉพาะ public `supabaseUrl`/`supabaseAnonKey`)
  - `api/rounds/[roundId].js` (รวมยอดสต็อก/คิวและคืนเฉพาะ `myClaim` ของผู้ซื้อที่ส่ง `buyerToken` มา)
  - `api/rounds/[roundId]/items/[itemId]/claim.js` (เรียก RPC `claim_item` แบบ atomic)
- เพิ่ม `server/supabase-seed-demo.sql` สำหรับสร้าง/รีเซ็ตรอบทดลอง `demo` ใน Supabase
- อัปเดต `web/app.js` ให้สลับอัตโนมัติระหว่างโหมด `local` (SSE) และ `supabase` (Realtime + fallback polling)
- อัปเดต `server/index.js` เพิ่ม `GET /api/config` คืน `{ mode: 'local' }`
- ตรวจ syntax ทุกไฟล์ผ่านและรัน `npm test` ผ่านครบ

## ค้างอยู่หรือปัญหา

- ยังไม่ได้รัน `server/supabase-seed-demo.sql` บน Supabase
- ยังไม่ได้สร้างโปรเจกต์บน Vercel และใส่ Environment Variables

## ใครทำต่อ ทำอะไร

- ศุภกร:
  1. รัน `server/supabase-seed-demo.sql` ใน Supabase SQL Editor
  2. สร้างโปรเจกต์บน Vercel (บัญชี Hobby) เชื่อม repo `uniconsounds-cloud/Time2F`
  3. ใส่ Environment Variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` แล้วกด Deploy
  4. ทดสอบบนมือถือจริงผ่าน `https://xxx.vercel.app/r/demo`
- Gemini: รอผลทดสอบบนมือถือจริง และเตรียมทำสเปก/โค้ดงานชิ้นที่ 2 หน้าสรุปผู้ซื้อและรหัสยืนยัน
