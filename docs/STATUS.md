# สถานะงาน Time2F

อัปเดตล่าสุด 26 ธ.ค. 2026
กระดานสถานะรวมของทุกฝ่าย โครงสร้างการสื่อสารอยู่ที่
`docs/communication-protocol.md` บันทึกส่งต่องานอยู่ที่ `docs/handoffs/`

## เสร็จแล้ว

- [x] ตัดสินใจใช้ชื่อและเพจเฟซบุ๊ก Time2F เดิมต่อ (25 ธ.ค. 2026)
- [x] แผนทำจริงและภาพรวมโครงสร้าง (`docs/time2f-plan-2026-12-25.md`,
      `docs/time2f-overall-architecture-2026-12-25.md`)
- [x] เช็กโดเมน time2f.co ว่าง ยังไม่ได้จดทะเบียน (25 ธ.ค. 2026)
- [x] สร้าง repo และเชื่อม JK เข้าถึงแล้ว วางโครงสร้างโฟลเดอร์ (26 ธ.ค. 2026)
- [x] ทดสอบวงจรแก้ อัป ตรวจครบ Gemini ใน Antigravity อัปงานขึ้น repo
      JK ดึงลงมาตรวจแล้ว (26 ธ.ค. 2026)
- [x] JK เขียนสเปกงานชิ้นที่ 1 หน้ารอบขายผู้ซื้อ
      (`docs/spec-01-buyer-round-page.md`)
- [x] Gemini เขียนโค้ดหน้ารอบขายผู้ซื้อตามสเปกชิ้นที่ 1 (`web/`, `server/`,
      `server/supabase-schema.sql`, `server/test.js`) และอัปเดตการตลาดแล้ว (26 ธ.ค. 2026)
- [x] ตัดสินใจแยก Organization บน Supabase ออกจาก EA ใช้แพลน Free ($0) ช่วงพัฒนา/ทดลอง
      และศุภกรสร้างโปรเจกต์ Time2F บน Supabase แล้ว (26 ธ.ค. 2026)
- [x] ศุภกรรัน SQL schema และเปิด `supabase_realtime` ให้ตาราง `claims` และ `items` แล้ว (27 ธ.ค. 2026)
- [x] Gemini ปรับโค้ดรองรับ Vercel + Supabase จริง (`vercel.json`, `api/`,
      `server/supabase-seed-demo.sql`, อัปเดต `web/app.js` ใช้ Supabase Realtime) (27 ธ.ค. 2026)

## ขั้นต่อไป

- [ ] ศุภกรรัน `server/supabase-seed-demo.sql` ใน Supabase SQL Editor เพื่อสร้างรอบ `demo`
- [ ] เชื่อม Vercel กับ GitHub ใส่ Environment Variables (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) และ Deploy
- [ ] ทดสอบบนมือถือจริงผ่านลิงก์ `*.vercel.app` (ลองกด F พร้อมกัน 2 เครื่อง)
- [ ] จดโดเมน time2f.co และผูกเข้า Vercel
- [ ] สร้างแอป Meta for Developers ขอสิทธิ์ล็อกอิน Facebook ส่ง App Review
- [ ] JK/Gemini ทำสเปกและโค้ดงานชิ้นที่ 2 หน้าสรุปผู้ซื้อและรหัสยืนยัน

## เกณฑ์ไปต่อหลังเปิดทดลอง

ผู้ขาย 5 รายเปิดรอบจริง 3 รายเปิดรอบสองเอง
ผู้ซื้อกด F อย่างน้อย 30% ของผู้เข้าชมรอบขาย
