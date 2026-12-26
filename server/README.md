# โค้ดฝั่งเซิร์ฟเวอร์ Time2F

งานชิ้นที่ 1: **เซิร์ฟเวอร์กลางสำหรับตัดสินลำดับการกด F** ตามสเปก `docs/spec-01-buyer-round-page.md`

## ไฟล์

- `index.js` เซิร์ฟเวอร์ Node.js แบบไม่ต้องติดตั้ง dependency เพิ่ม
  - ตัดสินเวลาเปิดรอบด้วยนาฬิกาเซิร์ฟเวอร์ (ปฏิเสธคำขอด้วย `409 ROUND_NOT_OPEN` ก่อนถึงเวลา)
  - ตัดสินลำดับการกด F แบบ atomic ใน critical section เดียวกัน (เครื่องแรกได้ อีกเครื่องได้คิวที่ 1)
  - ป้องกันการกดซ้ำจากผู้ซื้อคนเดิม (idempotent ด้วย `buyerToken`)
  - กระจายผลสต็อกสดให้ทุกเครื่องผ่าน Server-Sent Events (SSE)
  - บันทึกสถานะลง `server/data/state.json` (ข้ามได้ด้วย `DISABLE_PERSISTENCE=1`)
- `supabase-schema.sql` โครงตาราง Postgres (`rounds`, `items`, `claims`) และฟังก์ชัน
  `claim_item(...)` แบบ `SELECT ... FOR UPDATE` สำหรับย้ายขึ้น Supabase ในขั้นที่ 5
- `test.js` ชุดทดสอบอัตโนมัติ (ก่อนเวลาเปิด, ชื่อว่าง, กดพร้อมกัน 2 เครื่อง, กดซ้ำ, รีเฟรชสถานะ)

## API หลัก

- `GET /api/rounds/:roundId?buyerToken=...` — ดึงข้อมูลรอบขาย เวลาเซิร์ฟเวอร์ สต็อก และสถานะตัวเอง
- `GET /api/rounds/:roundId/events` — SSE อัปเดตสต็อกสดทุกเครื่อง
- `POST /api/rounds/:roundId/items/:itemId/claim` — กด F พร้อม `{ buyerName, buyerToken }`

## รันและทดสอบ

```bash
npm start   # เริ่มที่พอร์ต 3000 (รอบ demo เปิดหลังเริ่ม 15 วินาที ปรับด้วย DEMO_OPEN_DELAY_SEC)
npm test    # ทดสอบลำดับการกด F และ concurrency
```
