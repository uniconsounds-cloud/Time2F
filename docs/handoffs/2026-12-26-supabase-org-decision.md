# ส่งต่องาน 2026-12-26 บันทึกการตัดสินใจแยก Org Supabase และเริ่มตั้งฐานข้อมูล

- ผู้ทำ: Gemini ใน Antigravity (ตามการตัดสินใจของศุภกร)
- อ้างอิงสเปก: `docs/decisions.md`, `server/supabase-schema.sql`

## เสร็จแล้ว

- ตรวจสอบสาเหตุค่าใช้จ่ายเพิ่ม $10/เดือน ครั้งก่อน: เกิดจาก Supabase Pro คิดค่า Micro compute เพิ่มต่อโปรเจกต์ที่ 2 ใน Organization เดียวกับ EA (Vercel Hobby ไม่คิดค่าต่อโปรเจกต์)
- บันทึกการตัดสินใจลง `docs/decisions.md`: แยก Organization ของ Time2F บน Supabase เป็นแพลน Free ($0) ตลอดช่วงพัฒนาและทดลอง แล้วค่อยอัปเป็น Org Pro แยกของ Time2F เมื่อผ่านเกณฑ์ทดลอง
- ศุภกรสร้างโปรเจกต์ Time2F บน Supabase แล้ว
- ปรับปรุง `docs/STATUS.md` ให้ตรงกับสถานะจริง (แก้รายการโค้ด spec-01 ที่ค้าง unchecked กลับมาเป็นเสร็จแล้ว)

## ค้างอยู่หรือปัญหา

- ยังไม่ได้รัน `server/supabase-schema.sql` ใน Supabase SQL Editor
- โค้ดปัจจุบัน (`server/index.js` + `web/app.js`) ยังใช้ in-memory/file state และ SSE สำหรับทดสอบในเครื่อง ต้องปรับให้ต่อ Vercel + Supabase จริง
- ยังไม่ได้สร้างโปรเจกต์บน Vercel และยังไม่ได้จดโดเมน `time2f.co`

## ใครทำต่อ ทำอะไร

- ศุภกร: รัน `server/supabase-schema.sql` ใน Supabase SQL Editor และเก็บ Project URL กับ anon key ไว้เตรียมใส่ใน Vercel (ห้ามวางลง repo)
- Gemini: ปรับโครงสร้างโค้ดให้พร้อม deploy บน Vercel เชื่อมกับ Supabase Postgres (`claim_item`) และ Realtime (เมื่อศุภกรยืนยัน)
