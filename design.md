# CỜ THÚ NGUYÊN TỐ 3D — *ELEMENTAL BEAST TACTICS*
## Tài Liệu Thiết Kế Game & Kiến Trúc Kỹ Thuật (Bước 1)

> **Phiên bản:** 1.0 (Chốt thiết kế trước khi triển khai code)  
> **Thể loại:** 1v1 PvP Auto-Battler + Phép Thuần Thú Sư Chủ Động (`Q / W / E`) + Chế độ Luyện Tập Solo vs Bot Thông Minh  
> **Hạ tầng mục tiêu:** Render Free (`0.1 CPU / 512 MB RAM`) — cùng 1 port Express + `ws` thuần  
> **Hiệu năng Client:** Mượt **60 FPS tuyệt đối trên laptop yếu (iGPU)**, 1 `<canvas>` Three.js thuần, Zero GC trong render loop  
> **Nguồn tài nguyên:** 100% file thật đối chiếu từ `shared_assets/ASSET_CATALOG.md`. **Cấm tuyệt đối** `pixelfx_raw/` và `kenney_raw/kenney_cube-pets_3.0/`.

---

## 0. Tổng Quan Dự Án & Quy Mô Thiết Kế

**Cờ Thú Nguyên Tố 3D (*Elemental Beast Tactics*)** kết hợp chiều sâu chiến thuật bàn cờ của Auto-Battler (kinh tế lãi suất, bể tướng dùng chung tranh bài, 7 Tộc × 6 Hệ, ghép 2★/3★ tiến hóa hình dáng 3D, trang bị ghép Ấn, Cổ Vật 3 bậc) với nhịp tương tác thời gian thực đầy kịch tính nhờ **3 Phép Thuần Thú Sư Chủ Động (`Q`, `W`, `E`)** có vùng cảnh báo **Telegraph 3D (`0.85s–1.1s`)** để đối thủ kịp đọc vị và phản xạ đỡ đòn.

| Hạng mục | Quy mô thiết kế | Ghi chú |
|---|---|---|
| Chế độ chơi | **2 chế độ** | 1v1 PvP trực tiếp (`/r/:roomId`) & Solo vs Bot Thông Minh (3 cấp độ) |
| Đấu trường | **1 bàn cờ `8 × 6` ô** + **Bench `8` ô/bên** | 1 góc camera cố định duy nhất, nhìn trọn 100% bàn cờ, hàng chờ & 2 Thú Đại Diện |
| Thời lượng mục tiêu | **8–12 phút (Round 11–15)** | Khởi đầu `80 HP`, Vòng Sinh Tử khi `HP <= 25`, Overtime giây `22` |
| Bể Tướng Shop | **`42` Linh Thú** | Chia 5 bậc: `10 (1G) / 10 (2G) / 9 (3G) / 8 (4G) / 5 (5G)` — lấp kín 42 ô `7 × 6` |
| Tiến hóa 3D | **`25` dòng Tiến Hóa** (`16` dòng 3 cấp + `9` dòng 2 cấp) | `17` tướng đơn hình (`4G–5G` & Bướm) tăng scale + hào quang `px_vfx1` |
| Model phụ trợ | `6` Triệu Hồi + `8` Avatar + `8` Quái PvE | Phân bổ hợp lý kho `123` file `.glb` của `animal_3D_raw/` |
| Hệ thống Tộc / Hệ | **`7` Tộc Sinh Thái × `6` Hệ Nguyên Tố** | Mỗi Tộc đúng 6 tướng, mỗi Hệ đúng 7 tướng, không trùng cặp nào |
| Phép Thuần Thú Sư | **`9` Phép** (`3 Q / 3 W / 3 E`) | Thanh Linh Lực `0–100`, Telegraph 3D + thưởng Phản Sóng |
| Trang Bị & Cổ Vật | **`6` Ấn → `15` Trang Bị ghép** + **`15` Cổ Vật** | Cổ Vật: `5` Bạc / `5` Vàng / `5` Kim Cương |
| Tổng Asset dự kiến copy | **`339` file** | `105` GLB thú + `55` Kenney + `44` `px_vfx1` + `82` `px_vfx2` + `53` `SFX_raw` |

---

## A. Vòng Lặp Trận Đấu 1v1 Kịch Tính (8–12 Phút) & Chế Độ Solo Vs Bot

### A.1. Hai Chế Độ Chơi & Phòng Chờ `/r/:roomId`

1. **Chế độ 1v1 PvP Trực Tiếp (`/r/:roomId`):**
   - Người chơi tạo phòng mới (tự sinh mã phòng 6 ký tự viết hoa không dấu, ví dụ `/r/A7K9M2`) và gửi link cho đối thủ.
   - Trong phòng chờ 3D: mỗi người nhập **Tên hiển thị (`2–16` ký tự)**, chọn **1 trong 8 Thú Đại Diện Thuần Thú Sư 3D** (chống trùng: khi P1 đã chọn 1 Avatar thì ô đó lập tức bị khóa ở phía P2 kèm nhãn tên P1).
   - Khi cả 2 bấm **Sẵn Sàng**, đếm ngược `3 → 2 → 1` kèm `zd_wave_horn.wav` để vào Round 1 (Vòng Cổ Vật đầu tiên).
   - **Chống rớt mạng (Reconnect Guard):** Cấp `reconnectToken` lưu ở `sessionStorage`. Khi rớt mạng, server giữ ghế **`45s`** (trong lúc đó tạm dừng đặt cược thêm nhưng trận đấu vẫn chạy bình thường theo đội hình hiện có; nếu hết `45s` không quay lại thì xử thua).
2. **Chế độ "Luyện Tập 1 mình (Đấu Bot Thông Minh)":**
   - Nút truy cập trực tiếp ngay trên trang chủ (không cần tạo link phòng), hỗ trợ chọn 3 mức độ:
     - **Tân Thủ:** Bot ưu tiên ghép `2★`, không giữ lãi suất tối ưu, phản xạ Phép `W` trễ (`0.75s`), không đổi đội hình khắc vị trí.
     - **Chiến Thuật (Mặc định):** Bot quản lý mốc lãi suất `10G/20G/30G`, chốt 1–2 Tộc/Hệ chính ở R1–R3, ghép Trang Bị theo vai trò, xếp Đỡ Đòn tuyến trước / Xạ Thủ tuyến sau, né Sát Thủ ở R6+, và đọc Telegraph `Q/E` của người chơi với phản xạ `0.45s`.
     - **Cao Thủ:** Bot tối ưu ngưỡng `50G` hoặc hyper-roll `1G–2G` theo Cổ Vật, chủ động **tranh bài** (giữ 1–2 bản sao tướng 4G/5G chủ lực của người chơi khi có chỗ trống trên Bench), kết hợp combo `E1 Hố Đen Trọng Lực → Q1 Thiên Thạch Viêm Long` vào cụm đông nhất và dùng `W1 Thánh Khiên` phản sóng chính xác (`0.25s`).

### A.2. HP Thuần Thú Sư, Công Thức Sát Thương & Vòng Sinh Tử

- **Máu khởi đầu:** Mỗi Thuần Thú Sư có **`80 HP`**.
- **Sát thương người chơi khi thua Round PvP (thiết kế để trận đấu khép lại kịch tính ở Round 11–15):**
  ```text
  PlayerDmg = BaseRoundDmg(r) + Σ UnitDmg(u)   (chỉ tính linh thú địch còn sống, KHÔNG tính Thú Triệu Hồi)
  ```
  - **Sát thương cơ bản theo Round `BaseRoundDmg(r)`:**
    | Giai đoạn Round | Round 1–2 | Round 4–6 | Round 8–10 | Round 12–14 | Round 15+ |
    |---|---:|---:|---:|---:|---:|
    | `BaseRoundDmg` | `3` | `5` | `8` | `11` | `15` |
  - **Sát thương cộng thêm theo từng Linh Thú còn sống `UnitDmg(u)`:**
    | Cấp Sao \ Bậc Vàng | `1G – 3G` | `4G – 5G` | Thú Triệu Hồi |
    |---|---:|---:|---:|
    | `1★` | `1` | `2` | `0` |
    | `2★` | `2` | `3` | `0` |
    | `3★` | `3` | `5` | `0` |
  - **Trường hợp Hòa** (hết `35s` mà hai bên vẫn còn thú sống): cả 2 người chơi cùng nhận `BaseRoundDmg(r)`.
  - **Thua Round Kho Báu PvE (R3 / R7 / R11):** Mất cố định `4 / 6 / 8 HP`, nhưng vẫn nhận tối thiểu **`1 Ấn Nguyên Tố` an ủi** để tránh lăn cầu tuyết quá nặng.
- **Vòng Sinh Tử (Sudden Death Atmosphere):** Ngay khi **bất kỳ** người chơi nào có **`HP <= 25`**, bầu trời chuyển sang `skybox-night.png`, đuốc và trụ tinh thể xung quanh đấu trường sáng rực, và nhạc nền chuyển mượt sang **`zd_bgm_boss_loop.wav`**.

### A.3. Bố Cục Đấu Trường 3D Duy Nhất (`8 × 6`), Hàng Chờ (`8` Ô) & 1 Góc Camera Cố Định

- **Lưới bàn cờ chính:** `8 cột (x = 0..7) × 6 hàng (z = 0..5)`. Mỗi ô vuông `1.6 × 1.6` đơn vị (`12.8 × 9.6`), tâm bàn cờ đặt tại `(0, 0, 0)`.
  - **P1 (Bên trái):** Sở hữu cột `x = 0..3` (đường viền phát sáng xanh ngọc `#22d3ee`).
  - **P2 (Bên phải):** Sở hữu cột `x = 4..7` (đường viền phát sáng hổ phách `#f59e0b`).
- **Hàng chờ (Bench):** **`8` ô** mỗi bên, bố trí thành cụm dọc **`2 cột × 4 hàng`** đặt đối xứng sát mép trái (P1: tâm `x ≈ -8.2`) và mép phải (P2: tâm `x ≈ +8.2`), cách mép bàn cờ `0.8` đơn vị để phân tách thị giác rõ ràng và **không bao giờ bị thanh Shop/HUD dưới đáy che khuất**.
- **Bệ Thú Đại Diện Thuần Thú Sư:** Đặt đối xứng ở 2 góc trên-ngoài bàn cờ (`(-8.4, 0, -4.6)` cho P1 và `(+8.4, 0, -4.6)` cho P2) dựng từ `spawn-round.glb` + `stairs.glb` + `banner.glb` + `tower-round-crystals.glb` (trụ pha lê biến sắc theo mức Linh Lực `0–100`). Phía trên mỗi Thú Đại Diện có tên, HP, Linh Lực và bong bóng Emote 2D (`kenney_emotes-pack`).
- **1 Góc Camera cố định duy nhất (chống chóng mặt & tối ưu Draw Call):**
  - `PerspectiveCamera(fov = 38, near = 0.5, far = 140)`
  - Vị trí: `(0, 15.5, 13.8)` — LookAt: `(0, 0, 0.8)`
  - Kiểm chứng bố cục khung hình `16:9` (`1280×720` trở lên): nhìn trọn 100% 48 ô giao tranh, 16 ô Bench, 2 bệ Thú Đại Diện, 2 trụ pha lê Linh Lực và chừa khoảng trống sạch phía dưới cho thanh Shop/Phép `Q/W/E`.

### A.4. Nhịp Mỗi Round & Luồng Pha Đấu

```mermaid
flowchart LR
    R_AUG["Vòng Cổ Vật (R1, R5, R9: 18s)"] --> PREP["Pha Chuẩn Bị (22s / Sẵn Sàng Space)"]
    PREP --> COMBAT["Pha Giao Tranh (tối đa 35s)"]
    COMBAT --> OT["Cuồng Nộ Overtime (từ giây 22s)"]
    OT --> RES["Tổng Kết Round & Trừ HP / Thưởng Vàng (3s)"]
    RES -->|"Round 3, 7, 11 tiếp theo"| PVE["Pha PvE Kho Báu (22s Chuẩn Bị + 35s Đánh Rương)"]
    RES -->|"Round 5, 9"| R_AUG
    RES -->|"Round thường"| PREP
    RES -->|"Có bên HP <= 0"| END["Kết Thúc Trận (Màn Vinh Danh / Đấu Lại)"]
```

1. **Vòng Cổ Vật (Round `1`, `5`, `9` — `18s`):** Hiển thị 3 Thẻ Cổ Vật Thuần Thú (hiệu ứng mở thẻ `card-reveal-flash`). Mỗi người chọn 1 thẻ và có `1` lần Đổi lại (Reroll) cho riêng vòng đó. Hết giờ tự chọn thẻ giữa.
2. **Pha Chuẩn Bị (`22s`, vào sớm sau `1.5s` ngay khi cả 2 bấm Sẵn Sàng `Space`):**
   - Shop 5 ô mở ngẫu nhiên từ **Bể Tướng Dùng Chung** (có nút Khóa Shop).
   - Roll lại Shop (`D`, tốn `2G`); Mua EXP (`G`, tốn `4G` = `+4 EXP`).
   - Kéo-thả hoặc click chọn để di chuyển/hoán đổi Linh Thú giữa `Bench (8 ô)` ↔ `Nửa sân nhà (4×6 ô)`.
   - Kéo-thả Ấn/Trang Bị vào thú (tối đa `3` món/thú); dùng **Búa Tách Trang Bị** nếu muốn tháo.
   - Đổi tự do **3 Phép Thuần Thú Sư (`Q`, `W`, `E`)** từ 3 lựa chọn mỗi nhóm; khóa bộ phép khi bắt đầu giao tranh.
   - Tự động đặt cờ cảnh báo nếu bàn cờ chưa đủ số lượng thú tối đa theo Cấp độ (khi bấm `Space` sẽ tự điền thêm thú từ Bench lên ô trống nếu muốn — tùy chọn gạt tắt).
3. **Pha Giao Tranh (`tối đa 35s`):**
   - Hai đội thú tự động chọn mục tiêu, di chuyển theo lưới (hỗ trợ bước chéo mượt), đánh thường, tích Mana và tung kỹ năng riêng.
   - **Tương tác chủ động:** Cả 2 Thuần Thú Sư canh thời điểm và tung `Q / W / E` trực tiếp lên mặt sân 3D.
   - **Tăng Tốc Cuồng Nộ (Overtime — kích hoạt từ giây `22.0`):** Cả 2 bên bùng VFX `enrage-flare` + âm `zd_boss_warning.wav`:
     - `+100%` Tốc Đánh, `+60%` Tốc Di Chuyển, `+100%` Mana nhận được.
     - `-50%` hiệu lực Hồi Máu & Tạo Khiên.
     - `+5` Linh Lực Thuần Thú/giây cộng thêm (tổng `+12/s`).

### A.5. Kinh Tế Chuẩn Auto-Battler, Cấp Độ & Bể Tướng Dùng Chung

#### 1. Bảng Thu Nhập Vàng Mỗi Round
| Nguồn vàng | Giá trị | Ghi chú |
|---|---|---|
| Vàng khởi đầu (Round 1) | **`6G`** | Thuần Thú Sư khởi đầu ở **Cấp `3`** (ra tối đa 3 thú) |
| Vàng cơ bản mỗi round | R1–R2: **`+5G`** / R3: **`+6G`** / R4+: **`+7G`** | Cộng vào đầu Pha Chuẩn Bị |
| Lãi suất tiết kiệm | **`+1G` mỗi `10G`**, tối đa **`+5G`** | Đạt mức tối đa tại `50G` (hiển thị 5 đồng xu `coin.glb` cạnh bệ Avatar) |
| Thắng Round PvP | **`+1G`** | Không tính khi thua hoặc Round PvE |
| Chuỗi Thắng / Chuỗi Thua | `2–3` trận: **`+1G`** / `4–5` trận: **`+2G`** / `6+` trận: **`+3G`** | Round Kho Báu PvE **không** làm ngắt chuỗi |

#### 2. Bảng Hoàn Vàng Khi Bán Linh Thú (`S` hoặc kéo vào thùng rác)
*(Trang bị trên thú tự động trả về kho trang bị khi bán thú.)*

| Bậc Giá | Bán `1★` | Bán `2★` *(3 bản)* | Bán `3★` *(9 bản)* |
|---|---:|---:|---:|
| **`1G`** | `1G` | `3G` | `9G` |
| **`2G`** | `2G` | `5G` | `17G` |
| **`3G`** | `3G` | `8G` | `26G` |
| **`4G`** | `4G` | `11G` | `35G` |
| **`5G`** | `5G` | `14G` | `44G` |

#### 3. Bảng Cấp Độ Thuần Thú Sư (`Lv 3 → Lv 9`) & Tỷ Lệ Ra Bậc Shop
*(Tự động nhận **`+2 EXP`** cuối mỗi round; nút Mua EXP phím `G` tốn **`4G` = `+4 EXP`**.)*

| Cấp Độ | Số Thú Tối Đa | EXP Lên Cấp Tiếp | Tỷ lệ `1G` | Tỷ lệ `2G` | Tỷ lệ `3G` | Tỷ lệ `4G` | Tỷ lệ `5G` |
|:---:|:---:|:---:|---:|---:|---:|---:|---:|
| **Lv 3** | `3` | `4` | `75%` | `25%` | `0%` | `0%` | `0%` |
| **Lv 4** | `4` | `8` | `55%` | `30%` | `15%` | `0%` | `0%` |
| **Lv 5** | `5` | `16` | `40%` | `35%` | `20%` | `5%` | `0%` |
| **Lv 6** | `6` | `24` | `25%` | `35%` | `28%` | `12%` | `0%` |
| **Lv 7** | `7` | `36` | `18%` | `28%` | `30%` | `20%` | `4%` |
| **Lv 8** | `8` | `52` | `12%` | `20%` | `28%` | `28%` | `12%` |
| **Lv 9** | `9` | `— (Tối đa)` | `8%` | `14%` | `22%` | `31%` | `25%` |

#### 4. Bể Tướng Dùng Chung 1v1 (`484` thẻ tổng)
| Bậc Vàng | Số Tướng Khác Nhau | Số Bản Sao / Tướng | Tổng Thẻ Trong Bể | Ý nghĩa tranh bài 1v1 |
|:---:|:---:|:---:|:---:|---|
| **`1G`** | `10` | `14` | `140` | Dễ ghép `2★/3★`, nhưng giữ `6` bản là chặn đứng `3★` địch |
| **`2G`** | `10` | `12` | `120` | Khung sườn giữa trận, tranh bài rõ rệt từ Round 4 |
| **`3G`** | `9` | `11` | `99` | Chủ lực mid-game; đối thủ cầm `3` bản làm khó lên `3★` |
| **`4G`** | `8` | `10` | `80` | Giữ `2` bản khóa ngay khả năng `3★` carry `4G` của địch |
| **`5G`** | `5` | `9` | `45` | Huyền thoại định đoạt cuối trận — ai lên `2★` trước áp đảo lớn |
| **Tổng** | **`42`** | — | **`484`** | Bán thú trả thẻ ngay lập tức về Bể Chung |

### A.6. Vòng Kho Báu PvE (Round `3`, `7`, `11`)

Ở các Round PvE, mỗi người chơi đánh một bản sao đội quái trung lập đứng bảo vệ **Rương Kho Báu** (`kenney_mini-dungeon/.../chest.glb`) ở nửa sân đối diện. Khi hạ hết quái, rương bật mở với VFX `chest-open` + cột sáng **`loot-beam`** thả vật phẩm bay về kho.

| Round | Đội Hình Quái Trung Lập | Phần Thưởng Thắng | An ủi nếu thua |
|:---:|---|---|---|
| **Round 3** | `2×` Bò Tây Tạng (`mint-animated-domestic-yak.glb`) + `1×` Cá Nhồng (`great-barracuda.glb`) | **`2` Ấn Nguyên Tố + `2G`** | `1` Ấn + `-4 HP` |
| **Round 7** | `1×` Thiết Giáp Ankylosaurus (`ankylosaurus.glb`) + `1×` Gấu Hang (`mint-animated-cave-bear.glb`) + `2×` Quái Dực Cổ (`mint-animated-pterodactyl-flying-reptile.glb`) | **`2` Ấn Nguyên Tố + `1` Búa Tách Trang Bị + `4G`** | `1` Ấn + `-6 HP` |
| **Round 11** | **`1×` BOSS Giganotosaurus** (`giganotosaurus.glb`) + `1×` Tê Giác Lông Xoăn (`woolly-rhinoceros.glb`) + `1×` Cự Kình Livyatan (`livyatan.glb`) | **`1` Trang Bị Hoàn Chỉnh + `2` Ấn Nguyên Tố + `6G`** | `1` Ấn + `-8 HP` |

*(Ngoài ra đầu Round 1 mỗi người được tặng sẵn `1` Ấn Nguyên Tố ngẫu nhiên + `1` Búa Tách Trang Bị để trải nghiệm sớm cơ chế lắp đồ.)*

---

## B. Bể Tướng 42 Linh Thú & Cơ Chế "Ghép Sao = Tiến Hóa Hình Dạng 3D"

### B.1. Quy Tắc Ghép Sao & Tiến Hóa 3D

- **Ghép tự động:** Sở hữu `3` bản giống nhau (kể cả khi đang trên sân lẫn trên Bench) sẽ tự động hợp nhất thành cấp sao kế tiếp với VFX `star-burst-pickup` + `level-up` và âm `zd_build_upgrade.wav` (`2★`) / `zd_build_upgrade_t3.wav` (`3★`) / `zd_build_upgrade_legend.wav` (tướng `5G`).
- **Hệ số sức mạnh theo cấp sao:**
  - **`1★`:** `1.00×` HP, `1.00×` STVL, scale chuẩn hóa theo bậc (`1.00×`).
  - **`2★`:** **`1.80×`** HP, **`1.80×`** STVL, Kỹ năng tăng **`1.5×–1.6×`**, scale `1.12×`.
  - **`3★`:** **`3.24×`** HP, **`3.24×`** STVL, Kỹ năng tăng **`2.5×–3.0×`**, scale `1.26×`.
- **Cơ chế Tiến Hóa Hình Dạng 3D (`25` dòng Tiến Hóa):**
  - Nhóm tướng **`1G–3G`** thuộc `16` dòng 3 cấp và `9` dòng 2 cấp khi lên `2★` / `3★` sẽ **hoán đổi sang model `.glb` tiến hóa ngầu hơn, lớn hơn cùng họ** (ví dụ: *Cá Piranha → Cá Kiếm → Cá Mập Đầu Búa*, *Gà Trống → Đà Điểu → Đại Bàng*, *Cáo Đỏ → Sói Đen → Sói Khổng Lồ Dire Wolf*).
- **Nhóm Huyền Thoại `4G–5G` & Tướng Đơn Hình (`17` tướng):**
  - Giữ nguyên dáng biểu tượng nhưng tăng kích thước rõ rệt (**`1.15×`** ở `2★`, **`1.32×`** ở `3★`), đồng thời bật vòng **Hào Quang 3D dưới chân** từ `px_vfx1/sheets/<element>/<element>_aura.png` (từ `2★`) và **Cổ Ấn xoay** `<element>_sigil.png` (riêng `5G` hoặc `3★`).
- **Quy tắc chuẩn hóa chỉ số:** `AP` gốc mọi tướng là `100` (tăng thêm nhờ Hệ/Trang bị/Cổ Vật; kỹ năng phép scale theo `AP%`). Giáp / Kháng Phép giảm sát thương theo công thức chuẩn: `DmgReduction = Resist / (100 + Resist)`.

### B.2. Ma Trận Phân Bổ 42 Linh Thú (`7 Tộc × 6 Hệ`) — Không Trùng Cặp

| Tộc \ Hệ | Hỏa | Băng | Lôi | Độc & Tự Nhiên | Hắc Ám | Thánh Quang |
|---|---|---|---|---|---|---|
| **Khủng Long** (6) | `dino_trex` **(5G)** | `dino_trike` **(2G)** | `dino_raptor` **(1G)** | `dino_dilo` **(2G)** | `dino_spino` **(4G)** | `dino_ptera` **(3G)** |
| **Đại Dương** (6) | `ocean_plesio` **(3G)** | `ocean_orca` **(4G)** | `ocean_piranha` **(3G)** | `ocean_stonefish` **(1G)** | `ocean_megalodon` **(5G)** | `ocean_turtle` **(1G)** |
| **Rừng Săn Mồi** (6) | `jungle_boar` **(1G)** | `jungle_bear` **(2G)** | `jungle_tiger` **(3G)** | `jungle_ape` **(4G)** | `jungle_wolf` **(1G)** | `jungle_saber` **(4G)** |
| **Cánh Bướm** (6) | `bfly_monarch` **(2G)** | `bfly_morpho` **(3G)** | `bfly_dragonfly` **(2G)** | `bfly_atlas` **(4G)** | `bfly_luna` **(3G)** | `bfly_swallow` **(1G)** |
| **Bầu Trời** (6) | `sky_condor` **(4G)** | `sky_penguin` **(1G)** | `sky_rooster` **(1G)** | `sky_hawk` **(2G)** | `sky_raven` **(3G)** | `sky_phoenix` **(5G)** |
| **Thảo Nguyên** (6) | `plains_rhino` **(2G)** | `plains_mammoth` **(5G)** | `plains_deer` **(3G)** | `plains_skunk` **(1G)** | `plains_hippo` **(4G)** | `plains_goat` **(2G)** |
| **Ảo Ảnh Hoạt Hình** (6) | `toon_chick` **(1G)** | `toon_goldfish` **(2G)** | `toon_trex` **(5G)** | `toon_elephant` **(4G)** | `toon_zebra` **(3G)** | `toon_raptor` **(2G)** |

> **Kiểm chứng cân bằng phân bổ:** Mỗi Tộc đúng **`6`** tướng; mỗi Hệ đúng **`7`** tướng; phân bố bậc vàng **`1G: 10 | 2G: 10 | 3G: 9 | 4G: 8 | 5G: 5` = `42` tướng**.

### B.3. Bảng Chi Tiết Toàn Bộ 42 Linh Thú

*(Lưu ý quy ước đường dẫn nguồn: giữ nguyên chữ hoa **`Jungle/`**, khoảng trắng **`bird on foot/`**, 1 chữ c **`racoon/`**, và **`mint-moving-red-fox.glb`** đúng như `ASSET_CATALOG.md`. Ký hiệu `HP` và `STVL` ghi theo thứ tự `1★ / 2★ / 3★`.)*

#### Tộc 1 — Khủng Long (`6` tướng | `13` file `.glb`)
| ID | Tên tiếng Việt | Bậc | Hệ | Vai trò | HP `1★/2★/3★` | STVL `1★/2★/3★` | Giáp/KP | Tầm | Tốc đánh | Mana | Kỹ Năng Riêng (`1★ / 2★ / 3★`) | Model `.glb` Tiến Hóa (`animal_3D_raw/...`) | VFX Kỹ Năng |
|---|---|---|---|---|---|---|---|---:|---:|---:|---|---|---|
| `dino_raptor` | **Răng Kiếm Raptor** | `1G` | Lôi | Sát Thủ | `580/1044/1879` | `55/99/178` | `25/25` | `1` | `0.80` | `20/60` | **Vuốt Sét Liên Hoàn:** Lao tới kẻ yếu máu nhất gần đó chém 2 nhát gây `140%/210%/320%` STVL phép Lôi và giật nảy 1 mục tiêu phụ. | `1★: dinosaur/troodon.glb` → `2★: dinosaur/velociraptor.glb` → `3★: dinosaur/feathered-velociraptor.glb` | `px_vfx1/sheets/lightning/lightning_strike.png`, `px_vfx2/effects/melee/dual-claw-rend/lit/grid/sprite-sheet.png` |
| `dino_dilo` | **Độc Long Phun Axit** | `2G` | Độc & Tự Nhiên | Pháp Sư | `600/1080/1944` | `50/90/162` | `25/30` | `3` | `0.70` | `30/75` | **Mưa Axit Tiền Sử:** Phun dịch độc tạo vùng `1.5` ô trong `4s`, gây `180/280/450` ST phép + `40%` giảm hồi máu. | `1★: dinosaur/dilophosaurus.glb` → `2★/3★: dinosaur/deinocheirus.glb` | `px_vfx2/effects/nature/poison-cloud/lit/grid/sprite-sheet.png`, `px_vfx2/effects/projectiles/poison-dart/lit/grid/sprite-sheet.png` |
| `dino_trike` | **Giáp Sừng Băng Giá** | `2G` | Băng | Đỡ Đòn | `860/1548/2786` | `52/94/168` | `45/35` | `1` | `0.62` | `35/85` | **Thành Lũy Băng Gai:** Tạo khiên `220/360/620` trong `4s` và tỏa vòng hàn khí gây `120/190/320` ST phép + Tê Cóng kẻ xung quanh `3s`. | `1★: dinosaur/einiosaurus.glb` → `2★: dinosaur/stegosaurus.glb` → `3★: dinosaur/triceratops.glb` | `px_vfx2/effects/ice/frost-nova/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/ice/ice_shield.png` |
| `dino_ptera` | **Dực Long Thánh Quang** | `3G` | Thánh Quang | Xạ Thủ | `720/1296/2333` | `72/130/233` | `28/30` | `4` | `0.78` | `20/70` | **Thánh Thương Giáng Trần:** Phóng thương ánh sáng xuyên 1 đường thẳng gây `185%/285%/430%` STVL và hồi `120/200/340` HP cho đồng minh thấp máu nhất trên đường bay. | `1★: dinosaur/rhamphorhynchus.glb` → `2★: dinosaur/tapejara.glb` → `3★: dinosaur/pteranodon.glb` | `px_vfx2/effects/projectiles/holy-lance-flight/lit/grid/sprite-sheet.png`, `px_vfx2/effects/holy/holy-smite/lit/grid/sprite-sheet.png` |
| `dino_spino` | **Cự Long Gai Spinosaurus** | `4G` | Hắc Ám | Đấu Sĩ | `1180/2124/3823` | `88/158/285` | `48/42` | `1` | `0.75` | `30/80` | **Trảm Hư Không:** Vung đuôi gai chém hình quạt `2` ô gây `300/480/860` ST phép Hắc Ám, xé giáp `25%` trong `5s` và hút `25%` sát thương thành HP. | `1★/2★/3★: dinosaur/spinosaurus.glb` *(+ `shadow_aura`)* | `px_vfx2/effects/melee/heavy-cleave/lit/grid/sprite-sheet.png`, `px_vfx2/effects/shadow/void-implosion/lit/grid/sprite-sheet.png` |
| `dino_trex` | **Bạo Chúa Hỏa Long T-Rex** | `5G` | Hỏa | Đấu Sĩ | `1450/2610/4698` | `112/202/363` | `55/48` | `1` | `0.76` | `40/95` | **Hơi Thở Diệt Thế:** Gầm làm Choáng `1.2s` quanh mình rồi phun lửa hình nón `3` ô gây `460/780/1550` ST phép Hỏa + Thiêu Đốt `6%/8%/12%` MaxHP trong `4s`. | `1★/2★/3★: dinosaur/tyrannosaurus-rex.glb` *(+ `fire_aura`, `fire_sigil`)* | `px_vfx2/effects/fire/fire-breath/lit/grid/sprite-sheet.png`, `px_vfx2/effects/explosions/fire-nova/lit/grid/sprite-sheet.png` |

#### Tộc 2 — Đại Dương (`6` tướng | `13` file `.glb`)
| ID | Tên tiếng Việt | Bậc | Hệ | Vai trò | HP `1★/2★/3★` | STVL `1★/2★/3★` | Giáp/KP | Tầm | Tốc đánh | Mana | Kỹ Năng Riêng (`1★ / 2★ / 3★`) | Model `.glb` Tiến Hóa (`animal_3D_raw/...`) | VFX Kỹ Năng |
|---|---|---|---|---|---|---|---|---:|---:|---:|---|---|---|
| `ocean_stonefish` | **Quỷ Ngư Kịch Độc** | `1G` | Độc & Tự Nhiên | Pháp Sư | `500/900/1620` | `44/79/143` | `22/28` | `3` | `0.68` | `25/65` | **Gai Độc Thủy Triều:** Bắn bong bóng kịch độc nổ vùng `1` ô gây `150/240/380` ST phép và gắn `2` tầng Nọc Độc ngay lập tức. | `1★: fish/stonefish.glb` → `2★: fish/mint-animated-porcupinefish.glb` → `3★: fish/mint-animated-anglerfish.glb` | `px_vfx1/sheets/poison/poison_nova.png`, `px_vfx2/effects/nature/poison-cloud/lit/grid/sprite-sheet.png` |
| `ocean_turtle` | **Thần Quy Thánh Quang** | `1G` | Thánh Quang | Đỡ Đòn | `740/1332/2398` | `42/76/136` | `40/35` | `1` | `0.60` | `30/75` | **Mai Rùa Hộ Thể:** Tạo khiên Thánh Quang `200/330/560` cho bản thân và `1` đồng minh gần nhất thấp máu nhất trong `4s`. | `1★: turtle/mint-animated-low-poly-sea-turtle.glb` → `2★/3★: turtle/mint-animated-leatherback-sea-turtle.glb` | `px_vfx2/effects/holy/shield-bubble/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/holy/holy_shield.png` |
| `ocean_piranha` | **Ngư Kiếm Lôi Điện** | `3G` | Lôi | Đấu Sĩ | `880/1584/2851` | `78/140/253` | `36/32` | `1` | `0.84` | `20/65` | **Xuyên Phá Lôi Kình:** Đâm lướt qua mục tiêu gây `210%/320%/490%` STVL, phóng sét lan tới `2/3/4` kẻ địch gây `120/200/350` ST phép. | `1★: fish/piranha-fish.glb` → `2★: fish/mint-animated-swordfish.glb` → `3★: shark/mint-animated-hammerhead-shark.glb` | `px_vfx2/effects/lightning/chain-lightning/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/lightning/lightning_strike.png` |
| `ocean_plesio` | **Hải Long Dung Nham** | `3G` | Hỏa | Pháp Sư | `760/1368/2462` | `64/115/207` | `30/36` | `3` | `0.72` | `35/80` | **Sóng Nhiệt Hải Uyên:** Triệu hồi đợt sóng hơi nước nóng rộng `2` ô đẩy lùi nhẹ và gây `250/400/690` ST phép Hỏa + Thiêu Đốt `3s`. | `1★: reptile/mint-animated-plesiosaurus.glb` → `2★: reptile/mint-animated-elasmosaurus.glb` → `3★: dinosaur/kronosaurus.glb` | `px_vfx2/effects/water/tidal-wave/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/fire/fire_nova.png` |
| `ocean_orca` | **Kình Băng Sát Thủ Orca** | `4G` | Băng | Sát Thủ | `1020/1836/3305` | `94/169/305` | `36/34` | `1` | `0.86` | `30/75` | **Hàm Răng Vĩnh Cửu:** Nhảy vọt ra tuyến sau địch, ngoạm mục tiêu gây `340/540/960` ST phép Băng và **Đóng Băng** `1.5s/2s/2.8s`. Nếu hạ gục được hoàn `30` Mana. | `1★/2★/3★: dolphin/mint-animated-orca.glb` *(+ `ice_aura`)* | `px_vfx2/effects/ice/ice-shatter/lit/grid/sprite-sheet.png`, `px_vfx2/effects/ice/freeze-encase/lit/grid/sprite-sheet.png` |
| `ocean_megalodon` | **Cự Sa Vực Thẳm Megalodon** | `5G` | Hắc Ám | Đấu Sĩ | `1520/2736/4925` | `108/194/350` | `58/50` | `1` | `0.74` | `35/90` | **Vực Thẳm Nuốt Chửng:** Há hàm tạo hố xoáy bóng tối kéo các địch trong `2` ô lại gần, cắn gây `480/820/1650` ST phép Hắc Ám; kết liễu tức thì địch dưới `15%/20%/30%` HP. | `1★/2★/3★: shark/mint-animated-megalodon-shark.glb` *(+ `shadow_aura`, `shadow_sigil`)* | `px_vfx2/effects/shadow/soul-harvest/lit/grid/sprite-sheet.png`, `px_vfx2/effects/shadow/void-rift/lit/grid/sprite-sheet.png` |

#### Tộc 3 — Rừng Săn Mồi (`6` tướng | `14` file `.glb`)
| ID | Tên tiếng Việt | Bậc | Hệ | Vai trò | HP `1★/2★/3★` | STVL `1★/2★/3★` | Giáp/KP | Tầm | Tốc đánh | Mana | Kỹ Năng Riêng (`1★ / 2★ / 3★`) | Model `.glb` Tiến Hóa (`animal_3D_raw/...`) | VFX Kỹ Năng |
|---|---|---|---|---|---|---|---|---:|---:|---:|---|---|---|
| `jungle_boar` | **Hỏa Trư Chiến Binh** | `1G` | Hỏa | Đấu Sĩ | `620/1116/2009` | `52/94/168` | `32/26` | `1` | `0.72` | `20/65` | **Húc Lửa Hoang Dã:** Lao húc đẩy nhẹ mục tiêu gây `175%/260%/400%` STVL, kèm tia lửa thiêu `60/100/170` ST phép. | `1★: Jungle/tasmanian-devil.glb` → `2★: Jungle/wild-boar.glb` → `3★: Jungle/bull.glb` | `px_vfx1/sheets/fire/fire_strike.png`, `px_vfx2/effects/impacts/ground-slam/lit/grid/sprite-sheet.png` |
| `jungle_wolf` | **Ma Lang Bóng Đêm** | `1G` | Hắc Ám | Sát Thủ | `560/1008/1814` | `58/104/188` | `24/24` | `1` | `0.82` | `15/55` | **Ảnh Lang Cắn Xé:** Dịch chuyển ra sau lưng mục tiêu yếu máu gây `165%/250%/380%` STVL Hắc Ám và tăng `30%` Hút Máu trong `3s`. | `1★: wolf/mint-moving-red-fox.glb` → `2★: wolf/black-wolf.glb` → `3★: Jungle/dire-wolf.glb` | `px_vfx2/effects/shadow/shadow-step/lit/grid/sprite-sheet.png`, `px_vfx2/effects/melee/dual-claw-rend/lit/grid/sprite-sheet.png` |
| `jungle_bear` | **Băng Hùng Hộ Vệ** | `2G` | Băng | Đỡ Đòn | `900/1620/2916` | `56/101/181` | `46/36` | `1` | `0.60` | `35/85` | **Gầm Tuyết Chấn Động:** Đập mạnh xuống đất gây `150/240/410` ST phép Băng quanh `1.5` ô, làm Choáng `1.2s/1.6s/2.2s` và tự hồi `140/230/380` HP. | `1★: bear/black-bear.glb` → `2★: bear/grizzly-bear.glb` → `3★: bear/mint-animated-kodiak-bear.glb` | `px_vfx2/effects/impacts/ground-slam/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/ice/ice_nova.png` |
| `jungle_tiger` | **Lôi Hổ Rừng Sâu** | `3G` | Lôi | Sát Thủ | `820/1476/2657` | `84/151/272` | `30/28` | `1` | `0.88` | `25/60` | **Vồ Sét Chí Mạng:** Tung `3` cú cào chớp nhoáng chắc chắn Chí Mạng (hệ số `130%/155%/195%` STVL mỗi cú) + Choáng `0.6s`. | `1★: Jungle/african-lioness.glb` → `2★: Jungle/jaguar.glb` → `3★: Jungle/tiger.glb` | `px_vfx2/effects/lightning/thunderclap/lit/grid/sprite-sheet.png`, `px_vfx2/effects/melee/dual-claw-rend/lit/grid/sprite-sheet.png` |
| `jungle_ape` | **Cổ Viên Độc Thần** | `4G` | Độc & Tự Nhiên | Đỡ Đòn | `1320/2376/4277` | `76/137/246` | `54/48` | `1` | `0.64` | `40/90` | **Dây Leo Đại Ngàn:** Đấm chấn mặt đất trói chân (`Root`) tối đa `3/4/6` địch trong `2.2` ô trong `1.6s/2.0s/2.8s`, gây `240/390/700` ST phép và hồi `10%` MaxHP. | `1★/2★/3★: Jungle/gigantopithecus.glb` *(+ `nature_aura`)* | `px_vfx2/effects/nature/vine-snare/lit/grid/sprite-sheet.png`, `px_vfx2/effects/impacts/ground-slam/lit/grid/sprite-sheet.png` |
| `jungle_saber` | **Kiếm Xỉ Thánh Thú** | `4G` | Thánh Quang | Đấu Sĩ | `1140/2052/3694` | `92/166/298` | `44/40` | `1` | `0.82` | `25/70` | **Nanh Thánh Trảm:** Tung đòn chém chữ thập ánh sáng gây `240%/360%/580%` STVL, tự nhận Khiên `280/460/840` và tăng `35%` Tốc Đánh trong `4s`. | `1★/2★/3★: Jungle/saber-toothed-cat.glb` *(+ `holy_aura`)* | `px_vfx1/sheets/holy/holy_strike.png`, `px_vfx2/effects/holy/holy-smite/lit/grid/sprite-sheet.png` |

#### Tộc 4 — Cánh Bướm (`6` tướng | `7` file `.glb`)
| ID | Tên tiếng Việt | Bậc | Hệ | Vai trò | HP `1★/2★/3★` | STVL `1★/2★/3★` | Giáp/KP | Tầm | Tốc đánh | Mana | Kỹ Năng Riêng (`1★ / 2★ / 3★`) | Model `.glb` Tiến Hóa (`animal_3D_raw/...`) | VFX Kỹ Năng |
|---|---|---|---|---|---|---|---|---:|---:|---:|---|---|---|
| `bfly_swallow` | **Phượng Điệp Thánh Quang** | `1G` | Thánh Quang | Hỗ Trợ | `490/882/1588` | `38/68/123` | `22/30` | `3` | `0.70` | `30/70` | **Phấn Hoa Chữa Lành:** Tạo vòng sáng chữa lành cho 2 đồng minh thấp máu nhất `160/260/430` HP và tăng `15%` Tốc Đánh trong `3s`. | `1★/2★/3★: butterfly/mint-animated-swallowtail-butterfly.glb` *(+ `holy_aura`)* | `px_vfx2/effects/holy/healing-circle/lit/grid/sprite-sheet.png`, `px_vfx2/effects/ui/heal-plus/lit/grid/sprite-sheet.png` |
| `bfly_monarch` | **Hỏa Điệp Vương** | `2G` | Hỏa | Pháp Sư | `580/1044/1879` | `52/94/168` | `24/32` | `4` | `0.74` | `25/65` | **Cầu Lửa Hoàng Điệp:** Phóng `2/2/3` cầu lửa đuổi mục tiêu, mỗi cầu gây `135/215/360` ST phép Hỏa và Thiêu Đốt `2s`. | `1★/2★/3★: butterfly/mint-animated-monarch-butterfly.glb` *(+ `fire_aura`)* | `px_vfx2/effects/projectiles/fireball-flight/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/fire/fire_orb.png` |
| `bfly_dragonfly` | **Chuồn Chuồn Tia Chớp** | `2G` | Lôi | Xạ Thủ | `590/1062/1912` | `60/108/194` | `24/28` | `3` | `0.86` | `15/55` | **Liên Xạ Điện Từ:** Bắn liền `3` tia chớp cực nhanh về phía mục tiêu, mỗi tia gây `75%/115%/175%` STVL phép Lôi (có thể Chí Mạng). | `1★: butterfly/mint-animated-blue-dragonfly.glb` → `2★/3★: butterfly/mint-animated-meganeura.glb` | `px_vfx2/effects/projectiles/lightning-bolt-flight/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/lightning/lightning_orb.png` |
| `bfly_morpho` | **Băng Điệp Morpho** | `3G` | Băng | Pháp Sư | `700/1260/2268` | `64/115/207` | `26/36` | `4` | `0.74` | `30/75` | **Mảnh Băng Vô Cực:** Tung cánh bắn `3/4/5` mảnh băng hình quạt gây `150/240/410` ST phép mỗi mảnh và cộng `2` tầng Tê Cóng. | `1★/2★/3★: butterfly/mint-animated-blue-morpho-butterfly.glb` *(+ `ice_aura`)* | `px_vfx2/effects/projectiles/ice-shard-flight/lit/grid/sprite-sheet.png`, `px_vfx2/effects/ice/frost-nova/lit/grid/sprite-sheet.png` |
| `bfly_luna` | **Nguyệt Nga Hắc Ám** | `3G` | Hắc Ám | Hỗ Trợ | `710/1278/2300` | `58/104/188` | `28/36` | `4` | `0.72` | `35/80` | **Khúc Ca Tắt Tiếng:** Phóng tia hắc ám về phía tướng địch nhiều Mana nhất, gây `210/340/590` ST phép, rút `20/30/45` Mana và **Câm Lặng `2.0s/2.6s/3.5s`**. | `1★/2★/3★: butterfly/mint-animated-luna-moth.glb` *(+ `shadow_aura`)* | `px_vfx2/effects/projectiles/shadow-bolt-flight/lit/grid/sprite-sheet.png`, `px_vfx2/effects/status/silenced/lit/grid/sprite-sheet.png` |
| `bfly_atlas` | **Độc Nga Khổng Lồ Atlas** | `4G` | Độc & Tự Nhiên | Pháp Sư | `920/1656/2981` | `76/137/246` | `32/42` | `4` | `0.76` | `40/85` | **Bão Phấn Độc Atlas:** Triệu hồi cơn bão phấn hoa độc phủ `2.5` ô trong `4s`, gây `110/180/320` ST phép/giây, giảm `25%` STVL/AP của địch trong vùng và tích Nọc Độc liên tục. | `1★/2★/3★: butterfly/mint-animated-atlas-moth.glb` *(+ `poison_aura`)* | `px_vfx2/effects/nature/pollen-drift/lit/grid/sprite-sheet.png`, `px_vfx2/effects/nature/poison-cloud/lit/grid/sprite-sheet.png` |

#### Tộc 5 — Bầu Trời (`6` tướng | `11` file `.glb`)
| ID | Tên tiếng Việt | Bậc | Hệ | Vai trò | HP `1★/2★/3★` | STVL `1★/2★/3★` | Giáp/KP | Tầm | Tốc đánh | Mana | Kỹ Năng Riêng (`1★ / 2★ / 3★`) | Model `.glb` Tiến Hóa (`animal_3D_raw/...`) | VFX Kỹ Năng |
|---|---|---|---|---|---|---|---|---:|---:|---:|---|---|---|
| `sky_penguin` | **Cánh Cụt Băng Hàn** | `1G` | Băng | Hỗ Trợ | `540/972/1750` | `42/76/136` | `28/28` | `2` | `0.68` | `25/65` | **Cầu Tuyết Bảo Vệ:** Ném tuyết gây `110/180/300` ST phép + Tê Cóng kẻ địch, đồng thời ban khiên `120/200/340` cho đồng minh phía trước. | `1★: penguin/mint-animated-adelie-penguin.glb` → `2★/3★: penguin/mint-animated-king-penguin.glb` | `px_vfx1/sheets/ice/ice_orb.png`, `px_vfx2/effects/ice/frost-nova/lit/grid/sprite-sheet.png` |
| `sky_rooster` | **Chiến Kê Phong Lôi** | `1G` | Lôi | Xạ Thủ | `500/900/1620` | `52/94/168` | `22/22` | `3` | `0.78` | `20/60` | **Phong Vũ Điện Kích:** Phóng lưỡi gió điện xuyên qua mục tiêu chính, gây `160%/240%/360%` STVL và giật sét `1/2/3` kẻ phía sau. | `1★: chicken/mint-animated-rooster.glb` → `2★: bird on foot/mint-animated-ostrich.glb` → `3★: bird/mint-animated-flying-bald-eagle.glb` | `px_vfx2/effects/wind/wind-blade/lit/grid/sprite-sheet.png`, `px_vfx2/effects/lightning/chain-lightning/lit/grid/sprite-sheet.png` |
| `sky_hawk` | **Độc Diều Thiên Không** | `2G` | Độc & Tự Nhiên | Xạ Thủ | `610/1098/1976` | `62/112/201` | `24/26` | `4` | `0.76` | `25/70` | **Mưa Lông Độc:** Bắn `3` lông độc vào mục tiêu xa nhất trong tầm, gây `125%/190%/290%` STVL + giảm `20%` Giáp/KP trong `4s`. | `1★: chicken/mint-animated-wild-turkey.glb` → `2★/3★: bird/flying-red-tailed-hawk.glb` | `px_vfx2/effects/projectiles/poison-dart/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/poison/poison_strike.png` |
| `sky_raven` | **Dạ Quạ Hắc Ám** | `3G` | Hắc Ám | Sát Thủ | `780/1404/2527` | `82/148/266` | `28/30` | `2` | `0.85` | `20/60` | **Dạ Tập Đột Kích:** Hóa bóng bay ra góc tối phía sau tuyến sau địch, gây `220%/330%/500%` STVL phép Hắc Ám và làm Mù `1.5s` (đánh trượt `40%`). | `1★: bird/mint-animated-bat.glb` → `2★/3★: bird on foot/mint-animated-common-raven.glb` | `px_vfx2/effects/shadow/shadow-step/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/shadow/shadow_strike.png` |
| `sky_condor` | **Cự Ưng Hỏa Diệm** | `4G` | Hỏa | Xạ Thủ | `940/1692/3046` | `96/173/311` | `32/34` | `4` | `0.82` | `30/75` | **Cuồng Phong Viêm Vũ:** Phất cánh tạo dải gió lửa dọc `4` ô xuyên tuyến đầu tới tuyến sau, gây `230%/350%/560%` STVL phép Hỏa và đẩy lùi nhẹ. | `1★/2★/3★: bird/andean-condor.glb` *(+ `fire_aura`)* | `px_vfx2/effects/fire/fire-breath/lit/grid/sprite-sheet.png`, `px_vfx2/effects/wind/wind-blade/lit/grid/sprite-sheet.png` |
| `sky_phoenix` | **Thánh Hỏa Phượng Hoàng** | `5G` | Thánh Quang | Pháp Sư | `1240/2232/4018` | `98/176/318` | `42/46` | `4` | `0.80` | `40/95` | **Niết Bàn Thánh Hỏa:** *Nội tại (1 lần/trận):* Khi tử trận hóa tro, hồi sinh sau `1.5s` với `55%/75%/100%` HP. *Kích hoạt:* Bùng nổ ánh lửa rộng `2.5` ô gây `420/740/1500` ST phép và hồi `260/440/900` HP cho đồng minh trong vùng. | `1★/2★/3★: bird/mint-animated-stylized-fantasy-phoenix.glb` *(+ `holy_aura`, `holy_sigil`)* | `px_vfx2/effects/fire/phoenix-burst/lit/grid/sprite-sheet.png`, `px_vfx2/effects/holy/resurrect/lit/grid/sprite-sheet.png` |

#### Tộc 6 — Thảo Nguyên (`6` tướng | `14` file `.glb`)
| ID | Tên tiếng Việt | Bậc | Hệ | Vai trò | HP `1★/2★/3★` | STVL `1★/2★/3★` | Giáp/KP | Tầm | Tốc đánh | Mana | Kỹ Năng Riêng (`1★ / 2★ / 3★`) | Model `.glb` Tiến Hóa (`animal_3D_raw/...`) | VFX Kỹ Năng |
|---|---|---|---|---|---|---|---|---:|---:|---:|---|---|---|
| `plains_skunk` | **Chồn Độc Thảo Nguyên** | `1G` | Độc & Tự Nhiên | Hỗ Trợ | `560/1008/1814` | `40/72/130` | `28/28` | `2` | `0.68` | `30/70` | **Khói Độc Hương Đồng:** Xả làn khói vừa gây `120/195/320` ST phép cho địch gần vừa hồi `120/200/350` HP cho đồng minh kề cạnh. | `1★: racoon/mint-animated-striped-skunk.glb` → `2★: racoon/mint-animated-raccoon.glb` → `3★: racoon/mint-animated-glyptodon.glb` | `px_vfx2/effects/nature/poison-cloud/lit/grid/sprite-sheet.png`, `px_vfx2/effects/nature/bloom-heal/lit/grid/sprite-sheet.png` |
| `plains_rhino` | **Hỏa Tê Thiết Giáp** | `2G` | Hỏa | Đấu Sĩ | `840/1512/2722` | `64/115/207` | `40/32` | `1` | `0.66` | `30/80` | **Xung Phong Nham Thạch:** Húc thẳng vào hàng trước gây `210/340/570` ST phép Hỏa + Hất Tung `0.9s/1.2s/1.7s` và để lại vết cháy `3s`. | `1★: pig/mint-animated-warthog.glb` → `2★: cattle/mint-animated-asian-water-buffalo.glb` → `3★: elephant/mint-animated-black-rhinoceros.glb` | `px_vfx2/effects/impacts/ground-slam/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/fire/fire_nova.png` |
| `plains_goat` | **Sơn Dương Thánh Ấn** | `2G` | Thánh Quang | Đỡ Đòn | `880/1584/2851` | `50/90/162` | `46/42` | `1` | `0.62` | `35/85` | **Khiêu Khích Thánh Ấn:** Bật hào quang Khiêu Khích kẻ địch trong `1.5` ô đánh vào mình `2.5s`, nhận `+35/55/90` Giáp/KP và Khiên `230/380/660`. | `1★: goat/mint-animated-merino-sheep.glb` → `2★: goat/mint-animated-angora-goat.glb` → `3★: goat/mint-animated-markhor.glb` | `px_vfx2/effects/holy/aegis-ward/lit/grid/sprite-sheet.png`, `px_vfx2/effects/status/taunt-aura/lit/grid/sprite-sheet.png` |
| `plains_deer` | **Lôi Lộc Linh Giác** | `3G` | Lôi | Xạ Thủ | `730/1314/2365` | `76/137/246` | `26/30` | `4` | `0.78` | `25/70` | **Sấm Sừng Ngàn Dặm:** Triệu hồi `2/3/4` tia sét đánh thẳng xuống các kẻ địch xa nhất gây `215/340/590` ST phép Lôi mỗi tia. | `1★: deer/mint-animated-scimitar-oryx.glb` → `2★: deer/mint-animated-reindeer.glb` → `3★: deer/mint-animated-irish-elk-megaloceros.glb` | `px_vfx2/effects/lightning/lightning-strike/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/lightning/lightning_nova.png` |
| `plains_hippo` | **Hà Mã U Minh** | `4G` | Hắc Ám | Đỡ Đòn | `1380/2484/4471` | `78/140/253` | `56/50` | `1` | `0.60` | `45/95` | **Chếch Hồn Bùn Đen:** Hút sinh khí của tối đa `3/4/5` kẻ địch xung quanh, gây `220/360/650` ST phép Hắc Ám và tự hồi `100%` lượng sát thương gây ra. | `1★/2★/3★: elephant/mint-animated-hippopotamus.glb` *(+ `shadow_aura`)* | `px_vfx2/effects/shadow/soul-harvest/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/shadow/shadow_shield.png` |
| `plains_mammoth` | **Thái Cổ Băng Ma Mút** | `5G` | Băng | Đỡ Đòn | `1680/3024/5443` | `94/169/305` | `66/58` | `1` | `0.58` | `45/100` | **Kỷ Băng Hà Chấn Địa:** Dậm ngà tạo bão tuyết `2.5` ô trong `4s`, gây `360/640/1300` ST phép Băng, **Đóng Băng `1.6s/2.2s/3.2s`** mọi địch xung quanh và dựng khiên `500/850/1600`. | `1★/2★/3★: elephant/mint-animated-woolly-mammoth.glb` *(+ `ice_aura`, `ice_sigil`)* | `px_vfx2/effects/ice/blizzard/lit/grid/sprite-sheet.png`, `px_vfx2/effects/impacts/ground-slam/lit/grid/sprite-sheet.png` |

#### Tộc 7 — Ảo Ảnh Hoạt Hình (`6` tướng | `11` file `.glb`)
| ID | Tên tiếng Việt | Bậc | Hệ | Vai trò | HP `1★/2★/3★` | STVL `1★/2★/3★` | Giáp/KP | Tầm | Tốc đánh | Mana | Kỹ Năng Riêng (`1★ / 2★ / 3★`) | Model `.glb` Tiến Hóa (`animal_3D_raw/...`) | VFX Kỹ Năng |
|---|---|---|---|---|---|---|---|---:|---:|---:|---|---|---|
| `toon_chick` | **Gà Con Hỏa Tiễn** | `1G` | Hỏa | Xạ Thủ | `480/864/1555` | `50/90/162` | `20/22` | `4` | `0.78` | `20/60` | **Pháo Hoa Đậu Đậu:** Bắn quả pháo bông nổ vui nhộn vùng `1` ô gây `145/235/390` ST phép Hỏa + đẩy nảy nhẹ. | `1★: cartoon/cartoon-baby-chick.glb` → `2★/3★: cartoon/cartoon-bird.glb` | `px_vfx2/effects/projectiles/fireball-flight/lit/grid/sprite-sheet.png`, `px_vfx2/effects/explosions/firework-burst/lit/grid/sprite-sheet.png` |
| `toon_goldfish` | **Cá Vàng Băng Chibi** | `2G` | Băng | Pháp Sư | `600/1080/1944` | `48/86/156` | `26/30` | `3` | `0.70` | `30/75` | **Bong Bóng Phồng To:** Phóng bong bóng băng khổng lồ bọc mục tiêu chính `1.3s/1.8s/2.4s`, khi vỡ nổ vùng `1.5` ô gây `185/295/500` ST phép Băng. | `1★: cartoon/cartoon-goldfish.glb` → `2★: cartoon/cartoon-angelfish.glb` → `3★: cartoon/cartoon-orca.glb` | `px_vfx1/sheets/water/water_nova.png`, `px_vfx2/effects/ice/frost-nova/lit/grid/sprite-sheet.png` |
| `toon_raptor` | **Raptor Nhí Thánh Quang** | `2G` | Thánh Quang | Sát Thủ | `680/1224/2203` | `68/122/220` | `28/26` | `1` | `0.82` | `20/60` | **Ú Òa Biến Hình:** Nhảy ra sau kẻ địch, gây `190%/280%/430%` STVL Thánh Quang và làm mục tiêu **Hóa Chibi** (`-30%` sát thương & phóng nhỏ) trong `2.5s`. | `1★: cartoon/cartoon-velociraptor.glb` → `2★/3★: cartoon/cartoon-allosaurus.glb` | `px_vfx2/effects/arcane/polymorph-poof/lit/grid/sprite-sheet.png`, `px_vfx1/sheets/holy/holy_strike.png` |
| `toon_zebra` | **Ngựa Vằn Bóng Ma** | `3G` | Hắc Ám | Đấu Sĩ | `880/1584/2851` | `78/140/253` | `36/34` | `1` | `0.78` | `25/70` | **Đầu Búa Phản Đòn:** Húc cực mạnh gây `220%/340%/520%` STVL chắc chắn Chí Mạng, sau đó tự biến mất thoáng `0.6s` (không thể bị nhắm) rồi tái xuất. | `1★: cartoon/cartoon-zebra.glb` → `2★/3★: cartoon/cartoon-pachycephalosaurus.glb` | `px_vfx2/effects/shadow/shadow-step/lit/grid/sprite-sheet.png`, `px_vfx2/effects/impacts/crit-hit/lit/grid/sprite-sheet.png` |
| `toon_elephant` | **Voi Béo Độc Dược** | `4G` | Độc & Tự Nhiên | Hỗ Trợ | `1160/2088/3758` | `66/119/214` | `46/46` | `2` | `0.68` | `35/85` | **Vòi Nước Kỳ Diệu:** Phun mưa màu sắc phủ `2` ô: hồi `260/430/780` HP + xóa `1` hiệu ứng xấu cho đồng minh, đồng thời gây `200/330/600` ST phép + Nọc Độc cho địch. | `1★/2★/3★: cartoon/cartoon-elephant.glb` *(+ `poison_aura`)* | `px_vfx2/effects/nature/bloom-heal/lit/grid/sprite-sheet.png`, `px_vfx2/effects/nature/poison-cloud/lit/grid/sprite-sheet.png` |
| `toon_trex` | **Đại Vương Ảo Ảnh T-Rex** | `5G` | Lôi | Pháp Sư | `1360/2448/4406` | `96/173/311` | `48/50` | `2` | `0.76` | `45/95` | **Rạp Xiếc Hỗn Mang:** Thả xuống sân **`1` Ảo Ảnh Thủy Quái Mosa** (`cartoon-mosasaurus.glb`) sao chép `65%/90%/140%` HP & STVL của nó, đồng thời giật sét biến nhỏ `3/4/5` địch gây `360/620/1250` ST phép Lôi! | `1★/2★/3★: cartoon/cartoon-t-rex.glb` *(+ `lightning_aura`, `arcane_sigil`)* | `px_vfx2/effects/arcane/polymorph-poof/lit/grid/sprite-sheet.png`, `px_vfx2/effects/lightning/thunderclap/lit/grid/sprite-sheet.png` |

### B.4. Phân Bổ Các Model Còn Lại Trong `animal_3D_raw/` (`22` file `.glb`)

#### 1. Thú Triệu Hồi (`6` file `.glb` — không trừ HP Thuần Thú Sư khi còn sống cuối trận)
| ID | Tên tiếng Việt | Nguồn kích hoạt | Chỉ số nền | Model `.glb` (`animal_3D_raw/...`) |
|---|---|---|---|---|
| `summon_wolf` | Sói Bóng Đêm | Tộc *Rừng Săn Mồi* (`4`/`6`) | `420/760` HP, `48/82` STVL, AS `0.90`, Range `1` | `wolf/wolf.glb` |
| `summon_ray` | Cá Đuối Hải Thần | Tộc *Đại Dương* (`4`/`6`) | `460/840` HP, `44/78` STVL, AS `0.80`, Range `2` | `shark/mint-animated-spotted-eagle-ray.glb` |
| `summon_eagle` | Linh Ưng Tốc Chiến | Tộc *Bầu Trời* (`6`) | `640` HP, `72` STVL, AS `1.05`, Range `3` | `bird/flying-bald-eagle.glb` |
| `summon_sheep` | Cừu Tuyết Hộ Mệnh | Tộc *Thảo Nguyên* (`4`/`6`) | `680/1150` HP, `36/58` STVL, Khiêu Khích 2s, Giáp `45` | `goat/mint-animated-dall-sheep.glb` |
| `summon_toon_spino` | Ảo Ảnh Spino Chibi | Tộc *Ảo Ảnh Hoạt Hình* (`2`/`4`/`6`) | Sao chép `45%/65%/95%` HP & STVL của tướng Ảo Ảnh mạnh nhất | `cartoon/cartoon-spinosaurus.glb` |
| `summon_toon_mosa` | Ảo Ảnh Thủy Quái Mosa | Kỹ năng `toon_trex` (`5G`) | Sao chép `65%/90%/140%` HP & STVL của `toon_trex` | `cartoon/cartoon-mosasaurus.glb` |

#### 2. Thú Đại Diện Thuần Thú Sư — Tactician Avatars (`8` file `.glb`, chống trùng tại `/r/:roomId`)
| ID | Tên hiển thị | Model `.glb` (`animal_3D_raw/...`) | Phong cách |
|---|---|---|---|
| `avatar_alpaca` | Alpaca Mây Trắng | `camel/mint-animated-alpaca.glb` | Đáng yêu, thân thiện |
| `avatar_giraffe` | Hươu Cao Cổ Tí Hon | `camel/mint-animated-baby-giraffe.glb` | Tươi sáng, ngộ nghĩnh |
| `avatar_pig` | Heo Hồng May Mắn | `pig/mint-animated-pink-pig.glb` | Phát tài, vui vẻ |
| `avatar_stoat` | Chồn Tuyết Nhanh Nhẹn | `racoon/mint-animated-winter-stoat.glb` | Tinh anh, lạnh lùng |
| `avatar_dolphin` | Cá Heo Hồng Ngọc | `dolphin/mint-animated-pink-river-dolphin.glb` | Dịu dàng, quý hiếm |
| `avatar_duck` | Vịt Gỗ Thợ Săn | `chicken/mint-animated-wood-duck.glb` | Cá tính, rực rỡ |
| `avatar_toon_turtle` | Rùa Biển Chibi | `cartoon/cartoon-sea-turtle.glb` | Hoạt hình đáng yêu |
| `avatar_toon_whale` | Cá Voi Xanh Chibi | `cartoon/cartoon-whale.glb` | Khổng lồ hiền hòa |

#### 3. Quái Vòng Kho Báu PvE (`8` file `.glb` — Round `3`, `7`, `11`)
| Round | ID | Tên quái | Vai trò PvE | HP / STVL | Model `.glb` (`animal_3D_raw/...`) |
|:---:|---|---|---|---|---|
| **R3** | `pve_yak` | Bò Tây Tạng Giữ Của (`×2`) | Đỡ đòn | `620 / 40` | `cattle/mint-animated-domestic-yak.glb` |
| **R3** | `pve_barracuda` | Cá Nhồng Săn Mồi (`×1`) | Sát thương nhanh | `480 / 56` | `fish/great-barracuda.glb` |
| **R7** | `pve_anky` | Thiết Giáp Ankylosaurus (`×1`) | Tank cứng | `1450 / 62` | `dinosaur/ankylosaurus.glb` |
| **R7** | `pve_cavebear` | Gấu Hang Cuồng Bạo (`×1`) | Đấu sĩ AoE | `1180 / 74` | `bear/mint-animated-cave-bear.glb` |
| **R7** | `pve_ptero` | Quái Dực Cổ (`×2`) | Bắn tầm xa | `720 / 60` | `reptile/mint-animated-pterodactyl-flying-reptile.glb` |
| **R11** | `pve_giga` | **BOSS Giganotosaurus** (`×1`) | Boss có Telegraph gầm | `3600 / 128` | `dinosaur/giganotosaurus.glb` |
| **R11** | `pve_woolly_rhino` | Tê Giác Lông Xoăn (`×1`) | Húc phá đội hình | `2100 / 92` | `Jungle/woolly-rhinoceros.glb` |
| **R11** | `pve_livyatan` | Cự Kình Livyatan (`×1`) | Sát thương phép lớn | `2300 / 108` | `fish/livyatan.glb` |

---

## C. 7 Tộc Sinh Thái × 6 Hệ Nguyên Tố (Cân Bằng & Vòng Tương Khắc)

### C.1. Bảng 7 Tộc Sinh Thái (Mốc Kích Hoạt `2 / 4 / 6`)

| Tộc Sinh Thái | Mốc `2` | Mốc `4` | Mốc `6` | Bản sắc chiến thuật |
|---|---|---|---|---|
| **Khủng Long** *(Bản Năng Tiền Sử)* | Giây `4`: Gầm nhận `+14%` MaxHP & `+15%` STVL | `+26%` MaxHP, `+28%` STVL, hồi `12%` MaxHP | `+42%` MaxHP, `+45%` STVL, hồi `20%` & **gầm lần 2 giây `12`** gây Choáng `1.4s` quanh `1.5` ô | Bùng nổ giữa giao tranh, áp đảo kèo dài |
| **Đại Dương** *(Thủy Triều Dâng Trào)* | Cả đội hồi `+6` Mana mỗi `2s` | `+11` Mana/2s + đầu trận triệu hồi **`1` Cá Đuối Hải Thần** | `+18` Mana/2s + **`2` Cá Đuối** + đầu trận thả **Sóng Thần** toàn sân gây `160` ST phép & đẩy lùi `1` ô | Xoay chiêu cực nhanh, kiểm soát tuyến đầu |
| **Rừng Săn Mồi** *(Đàn Sói Đi Săn)* | `+20%` Tốc Đánh, `+10%` Hút Máu | `+35%` Tốc Đánh, `+18%` Hút Máu + triệu hồi **`1` Sói Bóng Đêm** | `+55%` Tốc Đánh, `+28%` Hút Máu + **`2` Sói** + **Cuồng Nộ** (+25% STVL `4s`) mỗi khi hạ gục | Càn quét snowball, ám sát tuyến sau |
| **Cánh Bướm** *(Phấn Hoa Huyễn Ảnh)* | `+15%` Né Tránh, `+15` AP | `+25%` Né Tránh, `+30` AP, rải phấn giảm `15%` sát thương kẻ cận chiến | `+38%` Né Tránh, `+55` AP, giảm `25%` ST địch + **tự lướt an toàn** khi xuống dưới `40%` HP (1 lần) | Khó chạm, cấu rỉa phép dẻo dai |
| **Bầu Trời** *(Không Kích Tốc Hành)* | `+1` Tầm Đánh (Xạ Thủ/Pháp Sư), `+15%` cơ hội Đánh Kép | `+1` Tầm Đánh, `+30%` Đánh Kép + đòn thứ 4 tạo Lốc Nhỏ (`90` ST phép) | `+2` Tầm Đánh, `+45%` Đánh Kép + triệu hồi **`1` Linh Ưng Tốc Chiến** hỗ trợ từ xa | Bắn rỉa tầm cực xa, áp chế tướng chậm |
| **Thảo Nguyên** *(Bầy Đàn Kiên Cố)* | Khiên **`18%` MaxHP** đầu trận, `+15` Giáp/KP | Khiên **`30%` MaxHP**, `+30` Giáp/KP + triệu hồi **`1` Cừu Tuyết Hộ Mệnh** | Khiên **`46%` MaxHP**, `+50` Giáp/KP + **`2` Cừu** + **Phản `22%` sát thương cận chiến** | Bức tường thép chống dồn sát thương |
| **Ảo Ảnh Hoạt Hình** *(Đột Biến Biếm Họa)* | Triệu hồi **`1` Spino Chibi** (45% chỉ số tướng Ảo Ảnh mạnh nhất) | Spino Chibi **`65%`** chỉ số + mỗi `5s` **Bơm Bóng** phóng to `1` thú nhà (+25% HP & STVL `4s`) | **`2` Spino Chibi (95%)** + **1 lần né chết**: hóa Gà Con `1.0s` nổ pháo hoa (`280` ST phép quanh `1.5` ô) và sống lại với `35%` HP! | Độc bản vui nhộn, lật kèo đầy bất ngờ |

### C.2. Bảng 6 Hệ Nguyên Tố (Mốc Kích Hoạt `2 / 4 / 6`)

| Hệ Nguyên Tố | Mốc `2` | Mốc `4` | Mốc `6` | Cơ chế đặc trưng |
|---|---|---|---|---|
| **Hỏa** | Đòn/chiêu gây Thiêu Đốt `2.5%` MaxHP trong `3s` + giảm `30%` hồi máu | Thiêu Đốt `5%` MaxHP + `+20%` STVL/AP | Thiêu Đốt `8.5%` MaxHP + khi hạ gục địch **nổ lan** `18%` MaxHP mục tiêu | Khắc chế đội hình Tank & hồi máu |
| **Băng** | Đòn đánh gây Tê Cóng (`-18%` Tốc Đánh `2s`) | `-30%` Tốc Đánh + tích `4` tầng **Đóng Băng `1.2s`** | `-42%` Tốc Đánh + Đóng Băng `1.6s` & khi vỡ băng gây **`180` sát thương chuẩn** | Bẻ gãy đội hình Tốc Đánh cao |
| **Lôi** | `+18%` Tỷ Lệ Chí Mạng; chí mạng giật sét nảy **`2`** mục tiêu (`55` ST phép) | `+32%` Chí Mạng; sét nảy **`3`** mục tiêu (`110` ST phép) | `+50%` Chí Mạng; sét nảy **`5`** mục tiêu (`195` ST phép) & giảm `20%` Giáp/KP | Sát thương lan chuỗi bùng nổ |
| **Độc & Tự Nhiên** | Tích tối đa `5` tầng Nọc Độc (`14` ST/s/tầng) + cả đội hồi **`2.5%` HP/s** | Nọc Độc `26` ST/s + giảm `18%` Giáp/KP + hồi **`4.5%` HP/s** | Nọc Độc `42` ST/s + giảm `32%` Giáp/KP + hồi **`7.5%` HP/s** | Bào mòn & duy trì giao tranh dài |
| **Hắc Ám** | Xuyên **`20%`** Giáp/KP; kết liễu địch dưới **`10%`** HP | Xuyên **`35%`** Giáp/KP; kết liễu dưới **`15%`** HP + hồi `15%` HP | Xuyên **`52%`** Giáp/KP; kết liễu dưới **`22%`** HP + hồi `25%` HP & **`20` Mana** | Xé giáp, dứt điểm gọn gàng |
| **Thánh Quang** | **Thánh Hộ** dưới `50%` HP (1 lần): Khiên `20%` MaxHP + Thanh Tẩy + `+15%` STVL/AP `5s` | Khiên `35%` MaxHP + Thanh Tẩy + `+28%` STVL/AP | Khiên `55%` MaxHP + Thanh Tẩy + `+45%` STVL/AP & **hồi `25%` HP toàn đồng minh** khi 1 tướng Thánh Quang ngã xuống | Phản công ngược cực mạnh, giải khống chế |

### C.3. Vòng Tương Khắc Nguyên Tố

```mermaid
flowchart LR
    FIRE["Hỏa"] -->|"+12% sát thương"| POISON["Độc & Tự Nhiên"]
    POISON -->|"+12% sát thương"| LIGHTNING["Lôi"]
    LIGHTNING -->|"+12% sát thương"| ICE["Băng"]
    ICE -->|"+12% sát thương"| FIRE
    HOLY["Thánh Quang"] <-->|"+10% tương khắc lẫn nhau"| SHADOW["Hắc Ám"]
```

- Chỉ cộng thưởng khắc hệ cho **sát thương gây ra giữa 2 Linh Thú** (không nhân lên sát thương Phép Thuần Thú Sư `Q/W/E`).
- Tooltip mục tiêu và tia va chạm hiển thị mũi tên màu vàng nhẹ khi kích hoạt khắc hệ để người chơi dễ đọc vị.

---

## D. Hệ Thống 9 Phép Thuần Thú Sư Chủ Động (`Q`, `W`, `E`) — Tâm Điểm Tương Tác

### D.1. Cơ Chế Thanh Linh Lực Thuần Thú & Phản Xạ Counterplay

- **Thanh Linh Lực (`0–100`):** Khởi đầu mỗi Round Giao Tranh ở mức **`30`**.
  - Tự nạp theo thời gian: **`+7 / giây`** (`+12 / giây` khi bước vào Overtime từ giây `22`).
  - Thú nhà tung kỹ năng: **`+2`** Linh Lực.
  - Thú nhà ngã xuống: **`+6`** Linh Lực (hỗ trợ lật kèo).
- **Quy tắc trang bị 3 Phép:** Mỗi người mang đúng **1 Phép `Q` (Công / Khống Chế)** + **1 Phép `W` (Thủ / Cứu Nguy)** + **1 Phép `E` (Đột Biến Chiến Thuật)**. Tự do đổi giữa 3 phép mỗi nhóm trong Pha Chuẩn Bị, khóa khi vào Giao Tranh.
- **Cơ chế Đọc Vị & Phản Sóng (Telegraph & Counterplay):**
  - Mọi Phép **`Q`** và **`E`** luôn hiện **Vùng Cảnh Báo 3D (Telegraph)** trong **`0.85s–1.10s`** cho cả 2 người chơi thấy rõ hình dạng & hướng tác động (`px_vfx2/effects/telegraphs/`).
  - Mọi Phép **`W`** kích hoạt **tức thì (`0.10s`)** để kịp phản xạ cứu đội hình.
  - **Thưởng Phản Sóng:** Khi *`W1` Thánh Khiên Hộ Mệnh* chặn sát thương của Phép `Q` đối phương trong `0.8s` đầu, người phòng thủ lập tức được hoàn **`+15` Linh Lực** và bật chớp `perfect-parry-flash`!

### D.2. Bảng Chi Tiết 9 Phép Thuần Thú Sư

| Phím | ID | Tên Phép | Linh Lực | Hồi chiêu | Telegraph / Delay | Hình dạng & Bán kính | Hiệu ứng cụ thể | VFX Telegraph (`px_vfx2/...`) | VFX Thực Thi (`px_vfx1` / `px_vfx2`) |
|:---:|---|---|---:|---:|---:|---|---|---|---|
| **`Q1`** | `spell_q_meteor` | **Thiên Thạch Viêm Long** | `35` | `9s` | **`1.05s`** | Hình tròn, bán kính **`1.8` ô** | Giáng thiên thạch gây **`240` ST phép + `8%` MaxHP** (giảm `50%` trên mục tiêu Boss PvE) & Thiêu Đốt `3s`, hất tung `0.5s`. | `telegraphs/meteor-shadow`, `telegraphs/ground-crack-warn` | `fire/meteor-strike`, `explosions/fire-nova` |
| **`Q2`** | `spell_q_blizzard` | **Bão Tuyết Ngưng Đọng** | `30` | `8s` | **`0.90s`** | Hình tròn, bán kính **`2.0` ô** | Gây **`130` ST phép Băng**, **Đóng Băng `1.3s`**, sau đó làm chậm `-40%` Tốc Đánh trong `3.0s`. | `telegraphs/aoe-circle-warn` | `ice/blizzard`, `ice/freeze-encase`, `ice/ice-shatter` |
| **`Q3`** | `spell_q_cross_thunder` | **Thập Tự Lôi Phạt** | `32` | `8s` | **`0.85s`** | Hình **chữ thập** (dài `5` ô × rộng `1` ô mỗi cánh) | **Phá vỡ `100%` Khiên** địch trong vùng trước khi gây **`210` ST phép Lôi** & Câm Lặng `1.2s`. | `telegraphs/aoe-cross-warn` | `lightning/lightning-strike`, `lightning/thunderclap`, `lightning/emp-shock-ring` |
| **`W1`** | `spell_w_aegis` | **Thánh Khiên Hộ Mệnh** | `28` | `9s` | **`0.10s`** *(Tức thì)* | Hình tròn đồng minh, bán kính **`2.0` ô** | Dựng khiên **`300 + 8% MaxHP`** trong `3.0s` và giảm `40%` ST từ Phép `Q` địch. Kích hoạt **Phản Sóng (`+15` Linh Lực)** nếu đỡ trúng `Q`! | — *(Tức thì)* | `holy/aegis-ward`, `holy/shield-bubble`, `ui/shield-gain`, `impacts/perfect-parry-flash` |
| **`W2`** | `spell_w_cleanse` | **Suối Nguồn Thanh Tẩy** | `26` | `8s` | **`0.10s`** *(Tức thì)* | Hình tròn đồng minh, bán kính **`2.2` ô** | **Xóa mọi hiệu ứng xấu** (Choáng, Đóng Băng, Câm Lặng, Nọc Độc, Thiêu Đốt, Lời Nguyền), hồi **`220` HP** tức thì + `60 HP/s` trong `3s`. | — *(Tức thì)* | `holy/healing-circle`, `ui/debuff-cleanse`, `ui/heal-plus`, `nature/bloom-heal` |
| **`W3`** | `spell_w_rescue` | **Dịch Chuyển Cứu Thú** | `25` | `7s` | **`0.10s`** *(Tức thì)* | Chọn `1` thú đồng minh (click gần thú đó) | Dịch chuyển ngay thú nhà về ô an toàn phía sau (gần cột sân nhà nhất), hồi **`180` HP**, tặng **`+25` Mana** và **miễn chọn mục tiêu `1.0s`**. | — *(Tức thì)* | `arcane/blink-out`, `arcane/teleport-in`, `ui/respawn-shimmer` |
| **`E1`** | `spell_e_gravity` | **Hố Đen Trọng Lực** | `34` | `12s` | **`0.95s`** | Hình tròn, bán kính **`2.2` ô** | Kéo mạnh toàn bộ địch trong vùng về tâm hố đen trong `1.2s`, làm chậm `50%` và giảm `20%` Giáp/KP trong `3s` — mồi combo cực đẹp với `Q1/Q3`. | `telegraphs/aoe-circle-loop` | `arcane/gravity-well`, `wind/vacuum-pull` |
| **`E2`** | `spell_e_warhorn` | **Kèn Hiệu Cuồng Chiến** | `30` | `11s` | **`0.60s`** *(Buff)* | Hình **quạt** hướng về đội nhà (dài `4` ô, góc `70°`) | Ban cho đồng minh trong vùng **`+40%` Tốc Đánh, `+20%` STVL/AP** và **`+20` Mana** tức thì trong `4.5s`. | `telegraphs/aoe-cone-warn`, `telegraphs/boss-roar-wave` | `status/power-up-aura`, `status/haste` |
| **`E3`** | `spell_e_curse_rift` | **Vết Nứt Hắc Ám** | `30` | `10s` | **`0.90s`** | Hàng ngang/dọc **`1 × 6` ô** | Mở vết nứt **`4.5s`**: kẻ địch đứng trên giảm **`35%` sát thương gây ra**, giảm **`60%` hồi máu** và nhận `55` ST phép Hắc Ám/giây. | `telegraphs/aoe-line-warn` | `shadow/void-rift`, `shadow/curse`, `shadow/dark-mist` |

---

## E. Trang Bị Ấn Nguyên Tố (6 Cơ Bản → 15 Món Ghép) & 15 Cổ Vật Thuần Thú

### E.1. Quy Tắc Lắp & Ghép Trang Bị

- Mỗi Linh Thú đeo tối đa **`3` trang bị** (mỗi Ấn chưa ghép chiếm 1 ô; khi thả 1 Ấn khác hệ vào ô đang giữ 1 Ấn cơ bản → tự động hợp nhất thành **1 Trang Bị Hoàn Chỉnh** chiếm 1 ô).
- **Cấm ghép 2 Ấn trùng hệ** (hiển thị tooltip đỏ cảnh báo *"Hai Ấn cùng hệ không thể hợp nhất"* và trả Ấn về kho).
- **Búa Tách Trang Bị:** Kéo vào thú đang đeo đồ để tháo **toàn bộ** trang bị về kho (nguyên vẹn món đã ghép). Bán thú cũng tự trả đồ về kho.
- Hover chuột lên Ấn hoặc Trang Bị hiển thị công thức ghép đầy đủ + chỉ số cộng thêm.

### E.2. Bảng 6 Ấn Nguyên Tố Cơ Bản

| ID | Tên Ấn | Chỉ số cơ bản | Màu nhận diện |
|---|---|---|---|
| `sigil_fire` | **Ấn Hỏa** | `+12 STVL` | Đỏ cam `#f97316` |
| `sigil_ice` | **Ấn Băng** | `+150 HP` | Xanh băng `#38bdf8` |
| `sigil_lightning` | **Ấn Lôi** | `+15% Tốc Đánh` | Vàng sét `#eab308` |
| `sigil_poison` | **Ấn Độc** | `+15 AP` | Xanh lục `#22c55e` |
| `sigil_shadow` | **Ấn Hắc Ám** | `+15% Chí Mạng` | Tím sẫm `#a855f7` |
| `sigil_holy` | **Ấn Thánh Quang** | `+20 Giáp & +20 KP` | Vàng kem `#fde047` |

### E.3. Bảng Đầy Đủ 15 Trang Bị Hoàn Chỉnh (`C(6,2) = 15` cặp không trùng)

| # | ID | Cặp Ấn | Tên Trang Bị | Chỉ số tổng | Hiệu ứng nội tại đặc biệt |
|:---:|---|---|---|---|---|
| 1 | `item_frostfire_blades` | Hỏa + Băng | **Song Kiếm Băng Hỏa** | `+18 STVL, +220 HP` | Đòn đánh luân phiên Thiêu Đốt (`2% MaxHP`) & Tê Cóng (`-20%` Tốc Đánh). |
| 2 | `item_storm_rageblade` | Hỏa + Lôi | **Cuồng Đao Sấm Sét** | `+20 STVL, +25% AS` | Mỗi đòn đánh cộng dồn `+4%` Tốc Đánh (tối đa `10` tầng). |
| 3 | `item_magma_venom_staff` | Hỏa + Độc | **Trượng Dung Nham Độc** | `+18 STVL, +25 AP` | Kỹ năng gây thêm `45%` AP sát thương theo thời gian trong `3s` + giảm `35%` hồi máu. |
| 4 | `item_tyrant_bloodblade` | Hỏa + Hắc Ám | **Huyết Kiếm Bạo Chúa** | `+24 STVL, +20% Crit` | **`+22%` Hút Máu toàn phần**; dưới `40%` HP nhận khiên `250` (1 lần/trận). |
| 5 | `item_sunfire_aegis` | Hỏa + Thánh Quang | **Chiến Giáp Thái Dương** | `+18 STVL, +32 Giáp/KP` | Mỗi giây đốt `1` kẻ địch gần nhất `3%` MaxHP của mục tiêu (ưu tiên chưa cháy). |
| 6 | `item_static_buckler` | Băng + Lôi | **Khiên Tĩnh Điện** | `+240 HP, +22% AS` | Mỗi khi bị đánh `4` lần, phóng sét lan `3` địch gây `95` ST phép + `-20%` Tốc Đánh. |
| 7 | `item_elderwood_heart` | Băng + Độc | **Trái Tim Rừng Già** | `+320 HP, +20 AP` | Hồi **`4.5%` MaxHP mỗi `2s`** cho bản thân và tăng `15%` hiệu quả hồi máu nhận vào. |
| 8 | `item_frostveil_cloak` | Băng + Hắc Ám | **Áo Choàng Hàn Đêm** | `+250 HP, +20% Crit` | Miễn nhiễm **1 hiệu ứng khống chế đầu tiên** trong trận; khi xuống `40%` HP đóng băng kẻ gần nhất `1.2s`. |
| 9 | `item_holy_glacier_plate` | Băng + Thánh Quang | **Đại Giáp Băng Thánh** | `+300 HP, +35 Giáp/KP` | Đầu trận nhận Khiên bằng **`18%` MaxHP** tồn tại `8s`, giảm `20%` sát thương Chí Mạng nhận vào. |
| 10 | `item_tempest_scepter` | Lôi + Độc | **Quyền Trượng Bão Độc** | `+22% AS, +25 AP` | Kỹ năng nổ thêm tia sét độc vào `2` kẻ địch gần nhất (`110` ST phép + gắn `1` tầng Nọc Độc). |
| 11 | `item_shadowvolt_daggers` | Lôi + Hắc Ám | **Song Chủy Thủ Ảnh Lôi** | `+22% AS, +25% Crit` | Đòn đánh chí mạng giảm `15%` Giáp/KP mục tiêu `3s` và hồi thêm `4` Mana. |
| 12 | `item_seraph_wings` | Lôi + Thánh Quang | **Cánh Thần Tốc Chiến** | `+25% AS, +28 Giáp/KP` | Khởi đầu trận cộng **`+25` Mana** và `+25%` Tốc Di Chuyển trong `5s` đầu. |
| 13 | `item_soulbane_orb` | Độc + Hắc Ám | **Pháp Cầu Diệt Hồn** | `+28 AP, +20% Crit` | **Kỹ năng có thể Chí Mạng** và xuyên **`25%`** Kháng Phép mục tiêu. |
| 14 | `item_revival_chalice` | Độc + Thánh Quang | **Chén Thánh Hồi Sinh** | `+25 AP, +30 Giáp/KP` | Khi tung chiêu hồi **`160` HP** cho bản thân và `1` đồng minh thấp máu nhất. |
| 15 | `item_yinyang_crown` | Hắc Ám + Thánh Quang | **Vương Miện Âm Dương** | `+20% Crit, +30 Giáp/KP` | **Hội tụ 2 cực:** `+15%` STVL, `+15` AP và **`+15%` sát thương gây ra** (giảm `10%` ST nhận vào khi trên `50%` HP). |

### E.4. Bảng 15 Cổ Vật Thuần Thú (Augments — 3 Bậc Bạc / Vàng / Kim Cương)

*(Xuất hiện tại **Round `1`** [Bạc/Vàng], **Round `5`** [Vàng/Kim Cương], **Round `9`** [Vàng/Kim Cương].)*

| Bậc | ID | Tên Cổ Vật | Hiệu ứng cụ thể |
|:---:|---|---|---|
| **Bạc** | `aug_s_treasury` | **Kho Bạc Rừng Xanh** | Nhận ngay **`8G`** và tối đa lãi suất tăng thành **`+6G`** (tại `60G`). |
| **Bạc** | `aug_s_mana_flow` | **Linh Lực Tuôn Trào** | Bắt đầu giao tranh với **`45` Linh Lực** (thay vì `30`) và nạp thêm **`+1.5/s`**. |
| **Bạc** | `aug_s_anvil` | **Búa Rèn Nguyên Tố** | Nhận ngay **`1` Ấn Nguyên Tố ngẫu nhiên + `1` Búa Tách Trang Bị + `3G`**. |
| **Bạc** | `aug_s_sprout` | **Mầm Non Tiến Hóa** | Tất cả Linh Thú **`2★`** của bạn nhận thêm **`+140` HP** và **`+12` STVL**. |
| **Bạc** | `aug_s_vanguard` | **Tiên Phong Dũng Mãnh** | Linh Thú đặt ở `2` cột tuyến đầu nhận **`+25` Giáp/KP** và Khiên **`12%` MaxHP** đầu trận. |
| **Vàng** | `aug_g_emblem` | **Ấn Ký Đại Cổ Thần** | Chọn **`1` Ấn kích hoạt `+1` mốc Tộc hoặc Hệ** đang có nhiều tướng nhất trên sân + nhận `1` tướng `3G` thuộc Tộc/Hệ đó. |
| **Vàng** | `aug_g_spellmaster` | **Bậc Thầy Phép Thuần Thú** | Giảm **`20%`** tiêu hao Linh Lực và **`20%`** hồi chiêu cho cả 3 Phép `Q`, `W`, `E`. |
| **Vàng** | `aug_g_evolution` | **Tiến Hóa Đột Phá** | Mọi Linh Thú có tiến hóa 3D (`25` dòng) nhận **`+18%` Tốc Đánh & `+15%` AP** khi đạt `2★/3★`; nhận ngay `2` lượt Roll miễn phí. |
| **Vàng** | `aug_g_merchant` | **Thương Nhân Khéo Léo** | Nhận ngay **`+10 EXP`** và mỗi đầu round từ đây trở đi nhận **`1` lượt Roll miễn phí**. |
| **Vàng** | `aug_g_summoner` | **Hội Đồng Triệu Hồi** | Mọi Thú Triệu Hồi trên sân nhận **`+35%` MaxHP, `+30%` STVL** và khi ngã xuống hồi `120` HP cho đồng minh gần nhất. |
| **Kim Cương** | `aug_d_sovereign` | **Vương Quyền Thuần Thú Sư** | Tăng **`+1` giới hạn số thú ra sân** (tối đa **`10`** thú ở Lv 9!) + nhận ngay `1` Ấn ngẫu nhiên. |
| **Kim Cương** | `aug_d_golden` | **Kho Báu Hoàng Kim** | Nhận **`22G`**, **`1` Trang Bị Hoàn Chỉnh** ngẫu nhiên và `1` tướng `4G` ngẫu nhiên. |
| **Kim Cương** | `aug_d_cataclysm` | **Thiên Tai Song Trùng** | Phép **`Q`** của bạn gây thêm **`+35%` sát thương** và sau `0.5s` kích hoạt một dư chấn **`50%` sức mạnh** (có telegraph rõ). |
| **Kim Cương** | `aug_d_legend` | **Đỉnh Cao Huyền Thoại** | Nhận ngay **`1` tướng `5G` ngẫu nhiên**; mọi tướng `4G–5G` của bạn nhận **`+250` HP, `+25` AP & `+20%` STVL**. |
| **Kim Cương** | `aug_d_pact` | **Khế Ước Bất Diệt** | Lần đầu tiên HP của bạn tụt xuống **`<= 0`**, bạn **sống sót ở `1 HP`** (1 lần/trận), nhận **`+18G`** và **`+15` Linh Lực/s** trong `2` round tiếp theo! |

---

## F. Bảng Ánh Xạ Asset Đầy Đủ (Đối Chiếu 100% `ASSET_CATALOG.md`) & Bộ Phím Tắt

> **Tổng cộng dự kiến copy: `339` file** (`105` + `55` + `44` + `82` + `53` = `339`).  
> **CẤM TUYỆT ĐỐI:** `pixelfx_raw/` (`0` file) và `kenney_raw/kenney_cube-pets_3.0/` (`0` file).

### F.1. `shared_assets/animal_3D_raw/` → `client/public/assets/animals/` (`105` file `.glb`)

> [!WARNING]
> **Lưu ý phân biệt hoa/thường & ký tự đặc biệt trên Linux (Render):**
> - Thư mục nguồn **`Jungle/`** viết hoa chữ **`J`** → copy giữ nguyên hoặc chuẩn hóa sang `jungle/` và cập nhật đúng manifest. (Bảng dưới ghi chính xác 100% đường dẫn nguồn.)
> - Thư mục nguồn **`bird on foot/`** có **dấu cách** → copy đích chuẩn hóa URL-safe thành `bird-on-foot/`.
> - Thư mục nguồn **`racoon/`** có **1 chữ `c`**, nhưng file bên trong `mint-animated-raccoon.glb` có **2 chữ `c`**.
> - File cáo đỏ tên là **`mint-moving-red-fox.glb`** (`moving`, **không** phải `animated`).

| Nhóm | Số file | Danh sách đầy đủ đường dẫn nguồn (`shared_assets/animal_3D_raw/...`) |
|---|---:|---|
| **Khủng Long (6 tướng)** | `13` | `dinosaur/troodon.glb`, `dinosaur/velociraptor.glb`, `dinosaur/feathered-velociraptor.glb`, `dinosaur/dilophosaurus.glb`, `dinosaur/deinocheirus.glb`, `dinosaur/einiosaurus.glb`, `dinosaur/stegosaurus.glb`, `dinosaur/triceratops.glb`, `dinosaur/rhamphorhynchus.glb`, `dinosaur/tapejara.glb`, `dinosaur/pteranodon.glb`, `dinosaur/spinosaurus.glb`, `dinosaur/tyrannosaurus-rex.glb` |
| **Đại Dương (6 tướng)** | `13` | `fish/stonefish.glb`, `fish/mint-animated-porcupinefish.glb`, `fish/mint-animated-anglerfish.glb`, `turtle/mint-animated-low-poly-sea-turtle.glb`, `turtle/mint-animated-leatherback-sea-turtle.glb`, `fish/piranha-fish.glb`, `fish/mint-animated-swordfish.glb`, `shark/mint-animated-hammerhead-shark.glb`, `reptile/mint-animated-plesiosaurus.glb`, `reptile/mint-animated-elasmosaurus.glb`, `dinosaur/kronosaurus.glb`, `dolphin/mint-animated-orca.glb`, `shark/mint-animated-megalodon-shark.glb` |
| **Rừng Săn Mồi (6 tướng)** | `14` | `Jungle/tasmanian-devil.glb`, `Jungle/wild-boar.glb`, `Jungle/bull.glb`, `wolf/mint-moving-red-fox.glb`, `wolf/black-wolf.glb`, `Jungle/dire-wolf.glb`, `bear/black-bear.glb`, `bear/grizzly-bear.glb`, `bear/mint-animated-kodiak-bear.glb`, `Jungle/african-lioness.glb`, `Jungle/jaguar.glb`, `Jungle/tiger.glb`, `Jungle/gigantopithecus.glb`, `Jungle/saber-toothed-cat.glb` |
| **Cánh Bướm (6 tướng)** | `7` | `butterfly/mint-animated-swallowtail-butterfly.glb`, `butterfly/mint-animated-monarch-butterfly.glb`, `butterfly/mint-animated-blue-dragonfly.glb`, `butterfly/mint-animated-meganeura.glb`, `butterfly/mint-animated-blue-morpho-butterfly.glb`, `butterfly/mint-animated-luna-moth.glb`, `butterfly/mint-animated-atlas-moth.glb` |
| **Bầu Trời (6 tướng)** | `11` | `penguin/mint-animated-adelie-penguin.glb`, `penguin/mint-animated-king-penguin.glb`, `chicken/mint-animated-rooster.glb`, `bird on foot/mint-animated-ostrich.glb`, `bird/mint-animated-flying-bald-eagle.glb`, `chicken/mint-animated-wild-turkey.glb`, `bird/flying-red-tailed-hawk.glb`, `bird/mint-animated-bat.glb`, `bird on foot/mint-animated-common-raven.glb`, `bird/andean-condor.glb`, `bird/mint-animated-stylized-fantasy-phoenix.glb` |
| **Thảo Nguyên (6 tướng)** | `14` | `racoon/mint-animated-striped-skunk.glb`, `racoon/mint-animated-raccoon.glb`, `racoon/mint-animated-glyptodon.glb`, `pig/mint-animated-warthog.glb`, `cattle/mint-animated-asian-water-buffalo.glb`, `elephant/mint-animated-black-rhinoceros.glb`, `goat/mint-animated-merino-sheep.glb`, `goat/mint-animated-angora-goat.glb`, `goat/mint-animated-markhor.glb`, `deer/mint-animated-scimitar-oryx.glb`, `deer/mint-animated-reindeer.glb`, `deer/mint-animated-irish-elk-megaloceros.glb`, `elephant/mint-animated-hippopotamus.glb`, `elephant/mint-animated-woolly-mammoth.glb` |
| **Ảo Ảnh Hoạt Hình (6 tướng)** | `11` | `cartoon/cartoon-baby-chick.glb`, `cartoon/cartoon-bird.glb`, `cartoon/cartoon-goldfish.glb`, `cartoon/cartoon-angelfish.glb`, `cartoon/cartoon-orca.glb`, `cartoon/cartoon-velociraptor.glb`, `cartoon/cartoon-allosaurus.glb`, `cartoon/cartoon-zebra.glb`, `cartoon/cartoon-pachycephalosaurus.glb`, `cartoon/cartoon-elephant.glb`, `cartoon/cartoon-t-rex.glb` |
| **Thú Triệu Hồi** | `6` | `wolf/wolf.glb`, `shark/mint-animated-spotted-eagle-ray.glb`, `bird/flying-bald-eagle.glb`, `goat/mint-animated-dall-sheep.glb`, `cartoon/cartoon-spinosaurus.glb`, `cartoon/cartoon-mosasaurus.glb` |
| **Thú Đại Diện (Avatars)** | `8` | `camel/mint-animated-alpaca.glb`, `camel/mint-animated-baby-giraffe.glb`, `pig/mint-animated-pink-pig.glb`, `racoon/mint-animated-winter-stoat.glb`, `dolphin/mint-animated-pink-river-dolphin.glb`, `chicken/mint-animated-wood-duck.glb`, `cartoon/cartoon-sea-turtle.glb`, `cartoon/cartoon-whale.glb` |
| **Quái Kho Báu PvE** | `8` | `cattle/mint-animated-domestic-yak.glb`, `fish/great-barracuda.glb`, `dinosaur/ankylosaurus.glb`, `bear/mint-animated-cave-bear.glb`, `reptile/mint-animated-pterodactyl-flying-reptile.glb`, `dinosaur/giganotosaurus.glb`, `Jungle/woolly-rhinoceros.glb`, `fish/livyatan.glb` |
| **Tổng cộng** | **`105`** | **83 Playable/Evolution + 6 Summons + 8 Avatars + 8 PvE** |

### F.2. `shared_assets/kenney_raw/` (`55` file — tách riêng `Textures/colormap.png` từng pack!)

> [!IMPORTANT]
> Ba gói `kenney_mini-dungeon`, `kenney_tower-defense-kit`, và `kenney_platformer-kit` đều có file riêng tên là **`Textures/colormap.png`**. Tuyệt đối **không** copy chung một thư mục đích để tránh ghi đè texture khiến model bị sai màu! Riêng `kenney_nature-kit/Models/GLTF format/` không dùng `colormap.png` rời (vật liệu nhúng sẵn).

| Pack nguồn (`shared_assets/kenney_raw/...`) | Thư mục đích (`client/public/assets/...`) | Số file | Danh sách file chính xác | Ứng dụng trong game |
|---|---|---:|---|---|
| `kenney_mini-dungeon/Models/GLB format/` | `kenney/mini-dungeon/` | `11` | `chest.glb`, `column.glb`, `banner.glb`, `floor.glb`, `floor-detail.glb`, `stairs.glb`, `wall-half.glb`, `rocks.glb`, `stones.glb`, `coin.glb`, **`Textures/colormap.png`** | Rương Kho Báu PvE, trụ cột & cờ P1/P2, bậc bệ Avatar, sàn đá cổ, đồng xu lãi suất |
| `kenney_tower-defense-kit/Models/GLB format/` | `kenney/tower-defense-kit/` | `9` | `tile.glb`, `snow-tile.glb`, `detail-crystal.glb`, `detail-crystal-large.glb`, `selection-a.glb`, `selection-b.glb`, `spawn-round.glb`, `tower-round-crystals.glb`, **`Textures/colormap.png`** | Ô bàn cờ/Bench, vòng chọn ô kéo-thả, bệ tròn đứng của 2 Avatar, trụ pha lê Linh Lực |
| `kenney_nature-kit/Models/GLTF format/` | `kenney/nature-kit/` | `10` | `cliff_block_rock.glb`, `cliff_corner_rock.glb`, `tree_pineRoundA.glb`, `tree_oak.glb`, `tree_palm.glb`, `rock_largeA.glb`, `rock_tallB.glb`, `statue_obelisk.glb`, `statue_ring.glb`, `campfire_stones.glb` | Đảo nổi viền đá, cây/tượng trang trí 4 góc ngoài đấu trường *(không có `colormap.png` rời)* |
| `kenney_platformer-kit/Models/GLB format/` | `kenney/platformer-kit/` | `5` | `star.glb`, `jewel.glb`, `fence-low-straight.glb`, `fence-low-corner.glb`, **`Textures/colormap.png`** | Hàng rào thấp quanh Bench 8 ô, sao 3D / đá quý Ấn Nguyên Tố rơi cạnh rương |
| `kenney_skyboxes/Skyboxes/` | `kenney/skyboxes/` | `3` | `skybox-day.png`, `skybox-morning.png`, `skybox-night.png` | Bầu trời theo giai đoạn: Chuẩn bị/Đầu trận (`morning`), Giữa trận (`day`), Vòng Sinh Tử `HP <= 25` (`night`) |
| `kenney_emotes-pack/PNG/Vector/Style 1/` | `kenney/emotes/` | `8` | `emote_faceHappy.png`, `emote_laugh.png`, `emote_faceAngry.png`, `emote_faceSad.png`, `emote_exclamation.png`, `emote_heart.png`, `emote_star.png`, `emote_swirl.png` | Bong bóng biểu cảm nhanh trên đầu Thú Đại Diện 3D |
| `kenney_ui-audio/Audio/` | `audio/ui/` | `3` | `click1.ogg`, `rollover2.ogg`, `switch2.ogg` | Hover/Click nút UI, chuyển tab bộ 3 Phép |
| `kenney_interface-sounds/Audio/` | `audio/ui/` | `6` | `confirmation_002.ogg`, `select_002.ogg`, `drop_002.ogg`, `error_004.ogg`, `open_002.ogg`, `close_002.ogg` | Xác nhận Sẵn Sàng, chọn thẻ Cổ Vật, thả đồ, cảnh báo sai, mở/đóng bảng |
| **Tổng cộng `kenney_raw/`** | — | **`55`** | — | **0 file từ `kenney_cube-pets_3.0/`** |

### F.3. VFX Sprite-Sheets: `px_vfx1` (`44` file) + `px_vfx2` (`82` file) = `126` file `.png`

#### 1. `shared_assets/px_vfx1/sheets/` → `client/public/assets/vfx/px1/` (`44` file `.png`)
| Thư mục nguyên tố | Số file | Danh sách file chính xác |
|---|---:|---|
| `fire/` | `6` | `fire_aura.png`, `fire_nova.png`, `fire_orb.png`, `fire_shield.png`, `fire_sigil.png`, `fire_strike.png` |
| `ice/` | `6` | `ice_aura.png`, `ice_nova.png`, `ice_orb.png`, `ice_shield.png`, `ice_sigil.png`, `ice_strike.png` |
| `lightning/` | `6` | `lightning_aura.png`, `lightning_nova.png`, `lightning_orb.png`, `lightning_shield.png`, `lightning_sigil.png`, `lightning_strike.png` |
| `poison/` | `6` | `poison_aura.png`, `poison_nova.png`, `poison_orb.png`, `poison_shield.png`, `poison_sigil.png`, `poison_strike.png` |
| `shadow/` | `6` | `shadow_aura.png`, `shadow_nova.png`, `shadow_orb.png`, `shadow_shield.png`, `shadow_sigil.png`, `shadow_strike.png` |
| `holy/` | `6` | `holy_aura.png`, `holy_nova.png`, `holy_orb.png`, `holy_shield.png`, `holy_sigil.png`, `holy_strike.png` |
| `nature/` | `3` | `nature_aura.png`, `nature_nova.png`, `nature_sigil.png` |
| `arcane/` | `3` | `arcane_sigil.png`, `arcane_orb.png`, `arcane_nova.png` |
| `water/` | `2` | `water_nova.png`, `water_orb.png` |
| **Tổng `px_vfx1`** | **`44`** | — |

#### 2. `shared_assets/px_vfx2/effects/<cat>/<name>/lit/grid/sprite-sheet.png` → `client/public/assets/vfx/px2/<cat>/<name>.png` (`82` file `.png`)
*(Khi copy đổi tên phẳng `<cat>/<name>.png` để gọn URL; tất cả đều lấy từ nhánh `/lit/grid/sprite-sheet.png`.)*

| Nhóm `<cat>` | Số file | Danh sách `<name>` chính xác (`.../effects/<cat>/<name>/lit/grid/sprite-sheet.png`) |
|---|---:|---|
| `telegraphs` | `12` | `aoe-circle-warn`, `aoe-circle-loop`, `aoe-line-warn`, `aoe-cross-warn`, `aoe-cone-warn`, `aoe-ring-donut`, `meteor-shadow`, `danger-exclamation`, `enrage-flare`, `ground-crack-warn`, `boss-roar-wave`, `lock-on-reticle` |
| `ui` | `12` | `card-reveal-flash`, `loot-beam`, `chest-open`, `star-burst-pickup`, `level-up`, `coin-pickup`, `heal-plus`, `debuff-cleanse`, `shield-gain`, `guard-break`, `combo-flash`, `respawn-shimmer` |
| `fire` + `explosions` | `6` | `fire/fire-breath`, `fire/meteor-strike`, `fire/phoenix-burst`, `fire/flame-ring`, `explosions/fire-nova`, `explosions/firework-burst` |
| `ice` | `4` | `frost-nova`, `blizzard`, `freeze-encase`, `ice-shatter` |
| `lightning` | `4` | `chain-lightning`, `lightning-strike`, `thunderclap`, `emp-shock-ring` |
| `nature` | `4` | `poison-cloud`, `vine-snare`, `bloom-heal`, `pollen-drift` |
| `shadow` | `6` | `void-rift`, `void-implosion`, `soul-harvest`, `shadow-step`, `curse`, `dark-mist` |
| `holy` | `5` | `holy-smite`, `aegis-ward`, `shield-bubble`, `healing-circle`, `resurrect` |
| `arcane` + `water` + `wind` | `7` | `arcane/gravity-well`, `arcane/polymorph-poof`, `arcane/teleport-in`, `arcane/blink-out`, `water/tidal-wave`, `wind/wind-blade`, `wind/vacuum-pull` |
| `melee` + `impacts` | `8` | `melee/dual-claw-rend`, `melee/heavy-cleave`, `impacts/ground-slam`, `impacts/crit-hit`, `impacts/hit-spark`, `impacts/death-poof`, `impacts/perfect-parry-flash`, `impacts/shockwave-ring` |
| `projectiles` | `6` | `fireball-flight`, `ice-shard-flight`, `lightning-bolt-flight`, `shadow-bolt-flight`, `holy-lance-flight`, `poison-dart` |
| `status` | `8` | `burning-aura`, `frozen-chill`, `poisoned`, `stun-stars`, `silenced`, `taunt-aura`, `power-up-aura`, `haste` |
| **Tổng `px_vfx2`** | **`82`** | **100% VFX trong Mục A, B, D, E đều nằm trọn trong 82 file này** |

#### 3. Phương Án 3D Hóa Sprite-Sheet Trên Three.js (`Vfx3DEngine` — Zero GC)
| Kỹ thuật 3D | Hình học Three.js | Material / Blending | Ứng dụng tiêu biểu |
|---|---|---|---|
| **Ground Decal** | `PlaneGeometry` xoay `-PI/2`, đặt `y = 0.04` | `MeshBasicMaterial`, `transparent`, `depthWrite: false`, `AdditiveBlending` | Toàn bộ `telegraphs/`, `<el>_aura`, `<el>_sigil`, `healing-circle`, `poison-cloud`, `void-rift` |
| **3D Pillar / Crossed-Plane** | `CylinderGeometry` mở 2 đầu hoặc 2 mặt phẳng giao chữ `X` dựng đứng | `DoubleSide`, `AdditiveBlending`, cuộn UV `offset.y` | `loot-beam`, `lightning-strike`, `meteor-strike`, `resurrect`, `level-up`, `teleport-in` |
| **3D Shield Dome** | `SphereGeometry` bán cầu / cầu mỏng `12×8` segments | `DoubleSide`, `depthWrite: false`, xoay UV liên tục | `aegis-ward`, `shield-bubble`, `holy_shield`, `ice_shield`, `freeze-encase` |
| **Oriented Ribbon / Arc** | `PlaneGeometry` xoay theo vector hướng mục tiêu | `depthWrite: false`, dịch chuyển theo quỹ đạo tuyến tính / parabol | `aoe-line-warn`, `aoe-cone-warn`, `fire-breath`, `tidal-wave`, `wind-blade`, 6 `projectiles/` |
| **Camera-Facing Billboard** | `Sprite` hoặc `Quad` quay về camera | `AdditiveBlending` / `NormalBlending`, scale ease-out | `hit-spark`, `crit-hit`, `stun-stars`, `heal-plus`, `star-burst-pickup`, `card-reveal-flash` |

### F.4. `shared_assets/SFX_raw/` → `client/public/assets/audio/` (`53` file `.wav`: `13` BGM + `40` SFX)

#### 1. Nhạc Nền — BGM (`13` file `.wav`)
| Nguồn (`shared_assets/SFX_raw/...`) | Tên đích sạch | Giai đoạn phát trong trận |
|---|---|---|
| `background_music/bgm_loop_1.wav` | `bgm/bgm_loop_1.wav` | Phòng chờ `/r/:roomId` & Round Cổ Vật |
| `background_music/bgm_loop_2.wav` | `bgm/bgm_loop_2.wav` | Pha Chuẩn Bị (Round 1–5) |
| `background_music/bgm_loop_3.wav` | `bgm/bgm_loop_3.wav` | Pha Chuẩn Bị (Round 6–10) |
| `background_music/bgm_loop_4.wav` | `bgm/bgm_loop_4.wav` | Pha Chuẩn Bị (Round 11+) |
| `background_music/bgm_loop_Arcade_Synth-Pop_1.wav` | `bgm/bgm_synth_1.wav` | Giao tranh Early Game (nút chuyển bài `N`) |
| `background_music/bgm_loop_Arcade_Synth-Pop_2.wav` | `bgm/bgm_synth_2.wav` | Giao tranh Early Game (playlist xoay vòng) |
| `background_music/bgm_loop_Tribal_Jungle_Groove_1.wav` | `bgm/bgm_jungle_1.wav` | Giao tranh Round 2–6 (đúng chất rừng thú) |
| `background_music/bgm_loop_Tribal_Jungle_Groove_2.wav` | `bgm/bgm_jungle_2.wav` | Vòng Kho Báu PvE R3 & R7 |
| `background_music/bgm_loop_Heroic_Orchestral_1.wav` | `bgm/bgm_orchestral_1.wav` | Giao tranh Mid/Late Game (R7–R10) |
| `background_music/bgm_loop_Heroic_Orchestral_2.wav` | `bgm/bgm_orchestral_2.wav` | Giao tranh Cao Trào (R11+) |
| `background_music/bgm_loop_Upbeat_Action_Rock_1.wav` | `bgm/bgm_rock_1.wav` | Giao tranh Tốc Độ Cao (playlist xoay vòng) |
| `background_music/bgm_loop_Upbeat_Action_Rock_1 (2).wav` | `bgm/bgm_rock_2.wav` | Giao tranh Tốc Độ Cao *(đổi tên URL-safe bỏ dấu cách/ngoặc)* |
| **`zd_bgm_boss_loop.wav`** | **`bgm/bgm_boss_loop.wav`** | **Vòng Sinh Tử (`HP <= 25`) & Boss Kho Báu R11** |

#### 2. Hiệu Ứng Âm Thanh — SFX (`40` file `.wav`)
| Nhóm sự kiện | Số file | Danh sách file nguồn chính xác (`shared_assets/SFX_raw/...`) |
|---|---:|---|
| **Kinh tế, Shop & Đặt thú** | `9` | `buy 1.wav`, `payfee 1.wav`, `dice 1.wav`, `build 1.wav`, `zd_build_place.wav`, `move.wav`, `error 1.wav`, `zd_coop_gold_send.wav`, `zd_farm_harvest.wav` |
| **Tiến hóa, Cổ Vật & Tộc/Hệ** | `5` | `zd_build_upgrade.wav` (`2★`), `zd_build_upgrade_t3.wav` (`3★`), `zd_build_upgrade_legend.wav` (`5G`), `zd_tech_research.wav` (Cổ Vật/Lên cấp), `zd_coop_synergy.wav` (kích mốc Tộc/Hệ) |
| **Đòn đánh & Kỹ năng Nguyên tố** | `12` | `zd_atk_melee_slash.wav`, `zd_atk_bow.wav`, `zd_atk_fireball.wav`, `zd_atk_frost_cast.wav`, `zd_atk_ice_shatter.wav`, `zd_atk_lightning.wav`, `zd_atk_chef_splash.wav`, `zd_atk_sniper_crit.wav`, `zd_atk_cannon_boom.wav`, `zd_atk_elephant_horn.wav`, `zd_enemy_lion_roar.wav`, `zd_enemy_pop.wav` |
| **Phép Thuần Thú Sư (`Q/W/E`) & Cảnh báo** | `8` | `zd_boss_warning.wav` (Telegraph/Overtime), `zd_ult_carrot_meteor.wav` (`Q1`), `zd_ult_unicorn_storm.wav` (`Q2/Q3`), `zd_boss_shield_up.wav` (`W1`), `zd_boss_shield_break.wav` (Phá khiên `Q3`/Phản Sóng), `zd_boss_stomp.wav` (`E1`), `zd_rally_flag.wav` (`E2`), `zd_ult_sync_zoo.wav` (`W2/W3/E3`) |
| **Nhịp Round, Sát thương HP & Thắng/Thua** | `6` | `zd_gate_hit.wav` (trừ HP người chơi), `zd_wave_horn.wav` (bắt đầu Round), `win 1.wav`, `zd_victory_fanfare.wav`, `loss 1.wav`, `zd_defeat_sting.wav` |
| **Tổng cộng `SFX_raw/`** | **`53`** | **`13` BGM + `40` SFX** |

### F.5. Bảng Bộ Phím Tắt Laptop Không Xung Đột

| Phím | Chức năng | Ghi chú an toàn UX |
|:---:|---|---|
| **`1` – `5`** | Mua ô Cửa Hàng tương ứng `1..5` | Không xung đột cụm tay trái `Q/W/E/D/G/S` |
| **`Q` / `W` / `E`** | Kích hoạt / nhắm **3 Phép Thuần Thú Sư** | Bấm lần 1 hiện vùng nhắm 3D, click trái thả phép; có tùy chọn Quick-Cast |
| **`D`** | Roll lại Cửa Hàng (`-2G`) | Khóa an toàn nếu đang chọn Cổ Vật |
| **`G`** | Mua EXP lên cấp Thuần Thú Sư (`-4G`) | Tự vô hiệu hóa khi đã đạt Lv `9` |
| **`S`** | Bán Linh Thú đang trỏ chuột | **Chống bán nhầm:** thú `3★` yêu cầu giữ `Shift + S` hoặc bấm xác nhận nhanh |
| **`Space`** | Bấm / Hủy **Sẵn Sàng** (vào giao tranh sớm) | Thêm `preventDefault()` tránh cuộn trang trình duyệt |
| **`M` / `N`** | `M`: Bật/Tắt nhạc nền (Mute BGM) · `N`: Đổi bài BGM kế | Giữ độc lập SFX khi tắt BGM |
| **`F`** | Bật / Tắt Toàn màn hình (Fullscreen) | Tự đồng bộ resize viewport Three.js |
| **`Esc`** | Hủy nhắm phép / hủy kéo-thả / đóng modal | Ưu tiên cao nhất để thoát mọi trạng thái trỏ |

---

## G. Kiến Trúc Kỹ Thuật & Kế Hoạch Kiểm Thử Cân Bằng

### G.1. Cấu Trúc Monorepo 3 Gói (`shared/`, `server/`, `client/`)

```text
elemental-beast-tactics/
├── package.json              # Scripts gốc: build, start, dev, test, balance
├── design.md                 # Tài liệu thiết kế này
├── shared/                   # Pure TypeScript — KHÔNG import Three.js hay Node fs
│   └── src/
│       ├── data/             # beasts.ts (42+6+8+8), traits.ts (7+6), spells.ts (9), items.ts (6+15), augments.ts (15)
│       ├── sim/              # Deterministic 10 Hz Combat Engine, Synergy Resolver, Economy, AI Bot
│       ├── protocol.ts       # WebSocket message types & Delta Snapshot schema
│       └── constants.ts      # BOARD 8x6, BENCH 8, HP 80, Overtime 22s, Pool counts
├── server/                   # Express + ws thuần cùng 1 port (process.env.PORT || 3000)
│   └── src/
│       ├── index.ts          # Static client/dist/, /health, WS upgrade
│       ├── roomManager.ts    # /r/:roomId, max 20 rooms, reconnect 45s, auto GC 60s
│       ├── botController.ts  # 3 cấp độ Bot (Tân Thủ / Chiến Thuật / Cao Thủ)
│       └── snapshotEncoder.ts# Delta encoding giảm băng thông < 15 KB/s/client
└── client/                   # Vite + TypeScript + 1 <canvas> Three.js thuần + HUD overlay
    ├── public/assets/        # 339 file asset được copy bằng script tự động
    └── src/
        ├── scene/            # ArenaBuilder (InstancedMesh), CameraRig cố định, SkyboxRig
        ├── engine/           # ModelCache (LRU 28), BeastActor (SkeletonUtils+Box3), Vfx3DEngine (Zero GC)
        ├── input/            # Raycaster mặt phẳng y=0 (tách khỏi render loop) + KeyboardRouter
        ├── audio/            # AudioEngine (BGM playlist + SFX pool + Mute/Next)
        ├── net/              # WebSocket client + 10Hz→60FPS interpolation buffer
        └── ui/               # HUD nhẹ (Shop, Trait bar, Q/W/E, Item bag, Augment cards, Lobby)
```

### G.2. Ngân Sách Render Free (`0.1 CPU / 512 MB RAM`) & 60 FPS Laptop Yếu (iGPU)

| Lớp tối ưu | Giải pháp kỹ thuật bắt buộc | Mục tiêu định lượng |
|---|---|---|
| **Server Render Free** | Express + `ws` thuần cùng 1 port, không nạp GLB/PNG phía server, tick **`10 Hz`** (`100 ms/tick`), Delta Snapshot chỉ gửi trường thay đổi + VFX event queue. Tự dọn phòng trống sau `60s`, giới hạn tối đa `20` phòng song song. | **`< 2 MB` RAM/phòng**, **`< 1.5 ms` CPU/tick**, băng thông `< 15 KB/s/client` |
| **WebGL & Ánh sáng** | `1 <canvas>` Three.js thuần, `pixelRatio = Math.min(window.devicePixelRatio, 1.5)`, **tắt hoàn toàn real-time ShadowMap** (thay bằng **Blob Shadow decal** tròn 1 quad dưới mỗi thú), chỉ dùng `1 HemisphereLight + 1 DirectionalLight`. | **`< 90` Draw Calls**, **`60 FPS`** ổn định trên Intel UHD / Iris Xe |
| **Dựng Arena** | Các ô lưới `8×6`, `16` ô Bench, cột/hàng rào/đá lặp lại gộp bằng **`InstancedMesh`**. | Chỉ `~10–14` Draw Calls cho toàn bộ môi trường |
| **Nhân vật 3D & Animation** | Clone template bằng **`SkeletonUtils.clone(gltf.scene)`**, đo **`Box3().setFromObject(model)`** chuẩn hóa chiều cao mục tiêu theo bậc/sao và hạ đáy **`y = 0`** (`pos.y -= box.min.y`). Phát clip qua **`AnimationMixer`** (fallback nhún/nghiêng procedural cho model không có clip). | Không lệch xương, không thú bay lơ lửng/chìm sàn |
| **Bounded LRU Model Cache** | Bộ nhớ đệm template `.glb` tối đa **`28` mục** (`maxEntries = 28`). Khi vượt ngưỡng và template không đang hiện diện trên sân/bench/avatar, lập tức gọi `geometry/material/texture.dispose()`. | Khóa VRAM **`< 250 MB`**, không sập tab Chrome yếu |
| **`Vfx3DEngine` Object Pool Zero GC** | Khởi tạo sẵn pool cố định: `48` Ground Decal, `24` Pillar/Cross, `16` Shield Dome, `64` Billboard, `32` Projectile. Cập nhật frame sprite-sheet trực tiếp qua `tex.offset.set(col/cols, 1 - (row+1)/rows)` — **tuyệt đối không `new THREE.*` trong `requestAnimationFrame`**. | Zero GC spike, `0` khựng khung hình lúc nổ combo |
| **Input & Raycasting** | Tách hoàn toàn khỏi render loop: chỉ tính giao cắt khi nhận `pointermove/pointerdown/pointerup`, dùng toán học thuần **`THREE.Plane(new THREE.Vector3(0,1,0), 0)`** + `ray.intersectPlane()` (O(1), **không** raycast qua tam giác GLB). | Độ trễ chọn ô / thả phép `< 1 ms` |
| **Interpolation** | Bộ đệm `2` snapshot gần nhất (`100ms` window): client lerp vị trí `(x, z)` và slerp góc quay hướng mục tiêu ở tần số màn hình `60 Hz`. | Chuyển động mượt mà dù server chạy `10 Hz` |

### G.3. Kế Hoạch Bộ Kiểm Thử Toàn Diện (`npm test` & `npm run balance`)

1. **Unit Test Logic (`shared` & `server`):**
   - Kiểm thử ghép `1★→2★→3★` & đổi `modelPath` tiến hóa ở đúng mốc cho cả `25` dòng Tiến Hóa.
   - Kiểm thử **Bể Tướng Dùng Chung**: mua/bán hoàn trả đúng số lượng thẻ, khóa tỷ lệ Shop `Lv 3..9`, lãi suất `10G..50G`, chuỗi thắng/thua không bị PvE ngắt, bảng hoàn vàng `1G–5G`.
   - Kiểm thử **6 → 15 Trang Bị ghép**: mọi cặp khác hệ ra đúng 1 món trong 15 món, cặp trùng hệ bị từ chối rõ ràng, giới hạn `3` món/thú, Búa Tách tháo đồ không mất.
   - Kiểm thử **7 Tộc × 6 Hệ**: kích hoạt đúng mốc `2/4/6`, vòng khắc hệ (`+12%` / `+10%`), giới hạn triệu hồi không trừ HP Thuần Thú Sư.
   - Kiểm thử **9 Phép Thuần Thú Sư**: trừ đúng Linh Lực, telegraph delay `0.85s–1.05s`, `W1 Thánh Khiên` kích hoạt **Phản Sóng `+15` Linh Lực** khi đỡ trúng `Q`, `Q3 Thập Tự Lôi Phạt` phá sạch khiên trước khi gây sát thương, `Overtime` kích hoạt chính xác từ giây `22.0`.
2. **Asset Verification Test (`verify-assets`):**
   - Đối chiếu 100% mọi đường dẫn trong manifest (`beasts.ts`, `arena.ts`, `vfx.ts`, `audio.ts`) tồn tại thật trên đĩa với **chữ hoa/thường chính xác tuyệt đối** (đảm bảo chạy sạch trên Linux Render).
   - Khẳng định `0` tham chiếu tới `pixelfx_raw/` hoặc `kenney_cube-pets_3.0/`.
   - Khẳng định `kenney/mini-dungeon/`, `kenney/tower-defense-kit/`, và `kenney/platformer-kit/` mỗi thư mục giữ `Textures/colormap.png` riêng biệt không bị ghi đè.
3. **Simulation Stress Test:**
   - Chạy đồng thời **`10` phòng 1v1** (đầy đủ 15 round + spam `Q/W/E` + Overtime) ở tốc độ tối đa không sleep.
   - Tiêu chí đạt: CPU trung bình **`< 8 ms/tick`**, đỉnh heap **`< 120 MB`** (dư gấp 4× so với trần `512 MB` của Render Free), **100%** trận giao tranh kết thúc `<= 35s` không vòng lặp vô hạn.
4. **Headless 1v1 Auto-Battle Balance Simulator (`npm run balance`):**
   - Chạy **`500+` trận tự động** (Bot vs Bot có thể truyền `--seed` tái lặp, phủ đều 7 Tộc, 6 Hệ, 9 Phép và 15 Cổ Vật), xuất bảng báo cáo Markdown/JSON gồm:
     - **Thời lượng trận trung bình:** mục tiêu nằm trong **`Round 11.0 – 14.5`** (tỷ lệ kết thúc trước R9 `< 5%`, kéo quá R17 `< 3%`).
     - **Tỷ lệ thắng 7 Tộc Sinh Thái:** dải cân bằng mục tiêu **`45% – 55%`**.
     - **Tỷ lệ thắng 6 Hệ Nguyên Tố:** dải cân bằng mục tiêu **`45% – 55%`**.
     - **Tỷ lệ thắng & độ phổ biến 9 Phép (`Q/W/E`):** dải mục tiêu **`43% – 57%`** (không có phép "phế" hay "bắt buộc phải chọn").
     - Cảnh báo tự động nếu bất kỳ Tộc/Hệ/Phép nào vượt ngưỡng để hiệu chỉnh chỉ số trước khi mở bản chơi chính thức.

---

*Tài liệu này là nguồn sự thật duy nhất (Single Source of Truth) cho Bước 2 (Dựng Monorepo + Copy Asset + Core Simulation + Balance Check).*
