# 🎬 3D Travel Recap Video (สไตล์ Mult.dev)

แอนิเมชันสรุปการเดินทาง 22 ช่วง เรนเดอร์เป็น **`travel_recap.mp4`** ขนาด 1080×1920 (9:16 สำหรับ TikTok/Reels) ที่ 30fps ยาว 41 วินาที

## สิ่งที่อยู่ในวิดีโอ

- **แผนที่และกล้อง:** แผนที่เวกเตอร์โทนขาว-เทาอ่อน-ฟ้าพาสเทล ข้อมูลจาก Natural Earth 1:50m มีเส้นแบ่งมณฑล/จังหวัด แม่น้ำ และทะเลสาบ กล้องเอียง 45° แบบ perspective และเลื่อนตามยานพาหนะอย่างนุ่มนวล ซูมเข้าเมื่อเดินทางในประเทศ และซูมออกเมื่อบินข้ามประเทศ
- **ยานพาหนะ:** ภาพ SVG 2.5D ที่วาดเองใน `js/vehicles.js` มีเฉดแสงเงาและเงาตกกระทบ หันหัวตามทิศทางที่วิ่งตลอดเวลา
  - ✈️ เครื่องบินสีขาวคาดแถบน้ำเงิน-แดง ลอยเหนือพื้นพร้อมเงาจางบนแผนที่ เส้นทางเป็นเส้นประไล่สีส้มไปแดง
  - 🚄 รถไฟหัวกระสุนสีขาวคาดฟ้า วิ่งแนบพื้น เส้นทางเป็นเส้นประสีฟ้า
  - 🚐 รถตู้สีขาว-เขียว วิ่งแนบพื้น เส้นทางเป็นเส้นประสีเขียว
- **ป้ายและการ์ด:**
  - ป้ายชื่อเมืองเป็นกล่องสีขาวมุมมน เด้งขึ้นเมื่อเดินทางถึง
  - ด้านบนมีหัวข้อ "My 2026 Travel Recap" พร้อม "Leg n / 22" และแถบความคืบหน้าแยกสีตามพาหนะ
  - การ์ด glassmorphism ด้านล่างแสดงเส้นทาง (เช่น "Dali → Lijiang") วิธีเดินทางภาษาไทย ระยะทางสะสมที่นับขึ้นแบบเรียลไทม์ และจำนวนประเทศกับเมืองสะสมแบบไม่นับซ้ำ
  - ตอนจบมีการ์ดสรุป
  - ไม่มีปุ่มควบคุมใด ๆ บนภาพ

ระยะทางเป็นระยะเส้นตรงระหว่างใจกลางเมือง รวม 23,644 km เส้นทางรถไฟและรถตู้บนแผนที่เป็นเส้นโค้งจำลอง ไม่ใช่แนวรางหรือถนนจริง

## เรนเดอร์ใหม่

### ใช้ Playwright + FFmpeg (แนะนำบนคอม)

```bash
cd recap-video/render
npm install
npx playwright install chromium
node render.mjs                 # ใช้ FFmpeg + libx264 → ../travel_recap.mp4
node render.mjs --fps 60        # 60fps
node render.mjs --encoder webcodecs   # ไม่ต้องมี FFmpeg
```

สคริปต์เรนเดอร์ทีละเฟรมตามลำดับ ไม่ได้อัดหน้าจอ วิดีโอจึงไม่กระตุกและไม่มีเฟรมหาย ไม่ว่าเครื่องจะเร็วหรือช้า

### ในเบราว์เซอร์

- เปิด `index.html` เพื่อดูพรีวิวแบบเล่นวน
- เปิด `index.html?export=1` เพื่อเรนเดอร์และดาวน์โหลด `travel_recap.mp4` ใช้ได้บน Chrome/Edge ที่รองรับ WebCodecs

## แก้เส้นทาง

แก้ไฟล์ `js/route.js` ส่วน `places` เก็บชื่อและพิกัดของแต่ละเมือง ส่วน `legs` คือรายการ `[จาก, ไป, พาหนะ]` โดยพาหนะเป็น `plane`, `hsr` หรือ `van` แก้หัวข้อวิดีโอได้ที่ `title` ความยาววิดีโอปรับได้ที่ `TIMING` และ `travelSeconds()` ใน `js/timeline.js`

## โครงสร้าง

```
index.html            หน้าเว็บ (canvas 1080×1920)
travel_recap.mp4      วิดีโอที่เรนเดอร์แล้ว
js/route.js           เส้นทาง 22 ช่วง
js/timeline.js        จังหวะเวลา + สถิติสะสม
js/camera.js          Web Mercator + กล้องเอียง 45°
js/vehicles.js        SVG ยานพาหนะ
js/renderer.js        วาดแต่ละเฟรม
js/encoder.js         WebCodecs H.264
js/mp4-muxer.js       เขียนไฟล์ MP4 (ไม่ต้องใช้ไลบรารีภายนอก)
js/map-data.js        แผนที่ (สร้างโดย tools/build_data.py)
js/fonts-data.js      ฟอนต์ Kanit แบบฝัง (สร้างโดย tools/build_data.py)
render/render.mjs     สคริปต์ Playwright + FFmpeg
tests/                unit tests:  node --test tests/
```

## เครดิต

- ข้อมูลแผนที่: [Natural Earth](https://www.naturalearthdata.com/) (public domain)
- ฟอนต์: [Kanit](https://fonts.google.com/specimen/Kanit) โดย Cadson Demak (SIL Open Font License, ดู `fonts/OFL.txt`)
