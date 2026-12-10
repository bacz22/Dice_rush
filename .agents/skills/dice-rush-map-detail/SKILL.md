---
name: dice-rush-map-detail
description: Use when building or enriching the 3D scenery of a Dice Rush board theme (trees, grass, rocks, karst peaks, water, island rim, landmark dioramas). The Tây Du Ký (journey) map is the reference implementation.
---

# Dựng chi tiết map Dice Rush (chuẩn: map Tây Du Ký)

Map chuẩn là theme `journey`. Đọc các tệp dưới đây trước khi làm map khác, rồi sao chép cách làm, không sao chép màu.

| Tệp | Vai trò |
| --- | --- |
| `apps/web/src/board-media/CanyonIsland.tsx` | Đảo nổi dùng chung: mặt đất, vách đá nhiều tầng, hồ, sông, thác, shader nước. Chọn bảng màu qua `IslandStyle` / `palettes`. |
| `apps/web/src/board-media/JourneyScenery.tsx` | Cảnh rải trên đảo: cây, cỏ, đá, núi đá, tháp, đình, đèn, sen, biển mây. Gộp thành 2 mesh. |
| `apps/web/src/board-media/JourneyTrials.tsx` | Các mốc lớn dựng bằng JSX có hoạt ảnh: Ngũ Hành Sơn, Hỏa Diệm Sơn, Bàn Tơ Động, Linh Sơn. |
| `apps/web/src/board-media/DioramaTerrain.tsx` | Màu đường, cầu gỗ, đặt mốc trên mặt đảo (`trialSites` lấy `surfaceHeight`). |
| `apps/web/src/BoardView.tsx` | Bật landscape, scenery, `TileBorders3D` theo `themeId`. |
| `apps/web/src/board-media/floating-tile-items.ts` | Danh sách theme có vật phẩm bay. |

## 1. Kiến trúc ba lớp

1. **Địa hình** (`createCanyonLandscape(board, spacing, lift, style)`): dựng một lần, trả về `surfaceHeight`, `isDry`, `outline`, `basins`, `spillways`. Mọi thứ khác đặt theo các hàm này.
2. **Cảnh rải** (`buildScenery`): hàng nghìn khối nhỏ. Mỗi khối đi qua `add(geometry, [x,y,z], color, yaw, variation)`. Hàm này đổi khối sang non-indexed, bỏ `uv`, tô màu theo từng đỉnh có nhiễu, và cuối cùng `mergeGeometries` gộp lại thành **một** mesh `meshStandardMaterial vertexColors flatShading`. Mây có mesh riêng, trong suốt và `depthWrite={false}`.
3. **Mốc lớn** (component JSX): vài chục mesh, được phép có `useFrame` để chạy hoạt ảnh và `pointLight` để phát sáng.

Không tạo mesh riêng cho từng cây hay khóm cỏ. Luôn gộp hình học.

## 2. Quy tắc đặt vật thể

- **`reserve(x, z, radius, margin, slope)`** chiếm chỗ cho mọi vật cao. Nó từ chối khi vật:
  - quá gần đường: `clearTrack < radius + margin`. Margin là 0.65 cho núi, 0.5 cho công trình, 0.3 cho cây, 0.2 cho bàn tay đá;
  - đè lên ô có cảnh (`placements`) hoặc lên vật đã đặt;
  - có điểm không khô (`isDry`);
  - nằm trên dốc lớn hơn `slope`.
  - Kết quả `y` lấy theo điểm thấp nhất trừ 0.04, để chân vật cắm xuống đất.
- **`blocked()`** chặn vùng của các mốc. Bán kính là `1.55 * scale` cho mỗi trial site, và 0.95 quanh công trình ở đích. Cỏ và hoa cũng phải gọi `blocked`.
- **Vật nhỏ** (cỏ, hoa, sỏi) không gọi `reserve`. Chỉ kiểm tra `isDry`, `clearTrack > .36`, `blocked`, và không nằm trong bán kính 0.9 của vật đã đặt.
- **Lấy điểm** bằng `atRim(index, inset)`: nội suy từ tâm ra `outline`. Inset từ 0.08 đến 0.96 phủ kín đảo.
- **Ngẫu nhiên tất định:** chỉ dùng `noise(seed)`, không dùng `Math.random`, để mọi người chơi thấy cùng một map.
- **Vật cao nằm phía sau** (sin của góc nhỏ hơn 0, xa camera), để không che bàn chơi.

## 3. Công thức chi tiết (thông số của map chuẩn)

Mọi vật đều có kích thước theo `s = site.radius / r0`, nên phóng to thu nhỏ không làm vỡ tỉ lệ.

### Cây
- **Tùng bonsai:**
  - Thân 3 đoạn `limb` (cylinder 6 mặt, thuôn 0.66), lệch ngẫu nhiên, có 4 rễ nổi (cone).
  - 4 cành ngang. Mỗi đầu cành là một tán gồm:
    - lớp đáy sẫm `#1f4a2c`, scale (1.4, 0.22, 1.15);
    - 5 mảng lá icosahedron detail 1, scale (1.3, 0.36, 1.1);
    - 4 chồi sáng `#6fae55`;
    - 6 lá kim cone nằm ngang ở mép.
- **Anh đào / đào:**
  - Thân chẻ 3 nhánh cộng một ngọn.
  - Mỗi đầu cành có:
    - lõi đậm (`#d77a9f`, hoặc `#3c7232` với đào);
    - 7 chùm nhỏ;
    - 4 điểm sáng (`#fff0f5`, hoặc `#8ccc63` với đào).
  - Anh đào có cánh hoa rơi (cylinder dẹt) trên cỏ; đào có 9 quả cam.
- **Mọc thành cụm:** 40 tâm cụm, mỗi cụm 4 cây cùng loại. Cây thứ 4 khác loại để phá đều.

### Cỏ và cây bụi
- **Khóm cỏ** (`tuft`):
  - 6 đến 9 lá cone 3 mặt, cao 0.08 đến 0.2.
  - Lá dời gốc lên rồi xoay quanh Z và X, để nghiêng như mọc từ đất.
  - 5 sắc xanh, từ `#4f8a37` đến `#a7c96a`.
- **Bụi** (`shrub`): 6 khối lá icosahedron cộng 4 quả mọng, đỏ `#d6403a` hoặc vàng `#f6e27a`.
- **Hoa dại:** 5 cuống, 5 màu.
- **Tỉ lệ rải:** 1700 lần thử. Cỏ 50%, hoa 18%, bụi 16%, đá 16%.

### Đá
- **Tảng đá** (`boulder`), mỗi tảng là một cụm gồm:
  - đá chính icosahedron detail 0, dẹt 0.62 đến 0.82;
  - một mảnh phụ 0.55r;
  - một dodecahedron 0.32r;
  - 3 viên sỏi;
  - một vệt vân sáng;
  - rêu phủ trên và rêu rủ bên hông;
  - một khóm cỏ ở chân.
- **Núi đá vôi** (`peak`):
  - 7 khối icosahedron thuôn lên trên (bán kính `1 - .62 t^1.1`).
  - Lệch dần theo x và z, tạo dáng cong.
  - Có gờ rêu, đỉnh có cây. Có bụi cây trên gờ và đá vụn quanh chân.
  - Núi xa đứng ngoài đảo, chân chìm ở y −4.6, có 3 cụm mây ôm chân.
- **Bảng màu đá:** 6 tông xám ấm, `#6f6a60` đến `#b4ad9a`. Vary `.1`.

### Mặt đất và mép đảo
- **Bảng màu mặt cỏ:** `light`, `dark`, `meadow` (mảng nắng) và `moss` (hõm râm). Trộn theo hai trường sin tần số thấp, cộng nhiễu ±5% trên từng đỉnh.
- **Vách đá:** 12 lớp `RockLayer` (spread, drop, shade). Lớp 0 và 1 là viền rêu, các lớp còn lại sáng tối xen kẽ, đáy tối nhất.
- **Mép đảo:** mỗi đoạn `outline` có 3 khóm cỏ ở inset 0.94 đến 0.97. Điểm chẵn có dây leo (cone lật ngược, dài 0.12 đến 0.44) và một búi rêu ở mép.

### Nước
- **Shader:** shader nước dùng chung cho hồ và sông (`waterMaterial`). Thác dùng `waterfallMaterial` với `flowCoordinate` có 4 thành phần (across, quãng đường, curtain, progress). Test e2e đếm thành phần `z`, nên không đổi ý nghĩa của nó.
- **Nguồn và thác ở Tây Du Ký:** Một nguồn ở chân Ngũ Hành Sơn (`style === 'journey'`) và một thác. Với theme khác, chọn số hồ và thác theo thiết kế của map.
- **Dòng chảy bám vách đá.** Khi nước hoặc dung nham qua mép đảo, nối liền lòng kênh với miệng thác trên mép đá. Dựng dải thác theo tiết diện mặt vách thực tế từ miệng đến chân vách, trên cả chiều rộng của dòng. Chừa khoảng hở nhỏ vừa đủ để hai bề mặt hiển thị rõ. Tham khảo `outline`, `terraces` và `cliffCurtain` trong `CanyonIsland.tsx`. Làm dốc đều lòng rãnh ở cửa thác nếu gờ đá che hoặc bẻ gấp dòng.
- **Kiểm tra từng thác.** Xem toàn cảnh và góc cận nhìn xiên dọc vách. Kiểm tra cả chỗ nối kênh với mép đá lẫn phần giữa dải thác để phát hiện khe hở hoặc đoạn bị vách che. Với địa hình sinh theo seed, kiểm tra thêm bố cục khác.
- **Hồ:** lá sen là cylinder dẹt `#4f9442`; hoa là cone hồng cộng nhụy vàng, cao hơn `waterY` 0.02 đến 0.1.

## 4. Mốc lớn (diorama)

- Mặt trước là −z, vì camera nhìn từ (−x, +y, −z). Chi tiết quan trọng (cửa, bùa, mạng nhện) đặt ở mặt trước.
- Kích thước cơ sở khoảng 2.6 × 1.9 đơn vị, nhân với `site.scale`. Nền đặt `y = surfaceHeight − .1*scale`.
- **Hình nhận diện trước, chi tiết sau:**
  - Ngũ Hành Sơn = bàn tay đá: ngón là `capsuleGeometry` 3 đốt lồng nhau, mỗi đốt cong thêm.
  - Bàn Tơ = vòm đá có lòng hang sáng tím.
  - Hỏa Diệm = các khối đá nhọn có khe dung nham.
  - Linh Sơn = 3 tầng nền, cầu thang, điện mái kép.
- **Lớp chi tiết** nên có: rêu, cây, đá vụn, đèn, cờ, chữ khắc dạng vạch, và một điểm sáng `meshBasicMaterial toneMapped={false}` cộng `pointLight` (cường độ 1.2 đến 2.2, distance 2.4 đến 3).
- **Hoạt ảnh nhẹ trong `useFrame`:** vòng hào quang xoay, lửa co giãn theo `sin`, opacity nhấp nháy, tàn lửa bay lên rồi lặp. Không tạo object mới trong vòng lặp.
- Giữ `name` của group (`five-peaks`, `silk-cave`, `linh-son-finish`...), vì e2e và camera dùng các tên này.
- Lấy cảm hứng từ truyện gốc. Không mô phỏng nhân vật, trang phục hay bối cảnh riêng của một bộ phim cụ thể.

## 5. Bật cho một map mới

1. Thêm `IslandStyle` và bảng màu vào `palettes` trong `CanyonIsland.tsx`, gồm `cliffs`, `meadow` và `moss`.
2. Trong `BoardView.tsx`:
   - tạo landscape cho `themeId`;
   - render scenery riêng của map (sao chép `JourneyScenery.tsx` rồi đổi bộ công thức và màu);
   - thêm theme vào điều kiện của `TileBorders3D`.
3. Thêm theme vào `floating-tile-items.ts` nếu map cần vật phẩm bay.
4. Chỉnh màu `road` và `shoulder` trong `DioramaTerrain.tsx` (biến kiểu `journeyIsle`).
5. Chọn mốc làm nguồn nước. Đặt số thác (`spillways.length`) theo style.

## 6. Kiểm chứng bằng mắt (bắt buộc)

1. Tạo trang xem thử tạm: `apps/web/tmp-preview/index.html` và `main.tsx`. Trong đó render `BoardView` với `createThemedDemoBoard('canyon','standard',7)`, `themeId` của map và `zoom={250}`. Trang này không cần đăng nhập hay server API.
2. Chạy Vite từ gốc repo: `node apps/web/node_modules/vite/bin/vite.js apps/web --host 127.0.0.1 --port 5180`. Chạy nền; nếu `pnpm` có sẵn thì dùng được.
3. Mở `http://127.0.0.1:5180/tmp-preview/index.html` bằng trình duyệt hoặc công cụ browser sẵn có (Playwright trong repo cũng được). Cửa sổ phải hiển thị, vì canvas ẩn có thể không vẽ. Chờ 7 đến 8 giây.
4. **Cận cảnh:** trong console trang, lấy store qua `_roots` của module `react-three_fiber`, tìm theo `performance.getEntriesByType('resource')`. Clone camera trực giao, đặt `cam.position = target + (−6, 5.5, −8)`, `cam.zoom` 130 đến 170, gọi `st.gl.render(st.scene, cam)` trong `requestAnimationFrame`. Chạy ngay sau khi tải trang mới, rồi chụp màn hình.
5. Xem cả toàn cảnh lẫn cận cảnh từng mốc (`five-peaks`, `flame-mountain`, `silk-cave`, `linh-son-finish`), sửa, rồi chụp lại.
6. **Dọn:** xóa `apps/web/tmp-preview`, dừng server Vite.
7. **Chạy kiểm tra:** `npx tsc --noEmit -p .` và `npx vitest run` trong `apps/web`. Báo rõ nếu không chụp được màn hình và ai cần xem bằng mắt.

Khi sửa tệp TSX dài bằng script, ghi script ra tệp tạm ngoài repo rồi chạy `python file.py`. Heredoc trong shell hay vỡ khi nội dung có dấu `'`.

## 7. Checklist chất lượng

- [ ] Không vật nào đè lên đường, ô có cảnh, mốc hay công trình ở đích.
- [ ] Không vật nào lơ lửng hoặc lún. Mốc đặt theo `surfaceHeight`.
- [ ] Cây mọc thành cụm, cỏ đủ dày nhưng không lấm tấm rối mắt ở toàn cảnh.
- [ ] Mỗi vật có ít nhất 3 tông màu (tối, chính, sáng) và `variation` lớn hơn 0.
- [ ] Mốc lớn nhận ra được hình dáng ở toàn cảnh, có điểm sáng và hoạt ảnh nhẹ.
- [ ] Từng thác nối liền kênh, bám sát vách từ mép đến chân đá và hiện rõ ở góc nhìn xiên.
- [ ] Tôn trọng `quality`, `paused` và `reducedMotion` khi thêm hoạt ảnh mới vào hệ thống hiệu ứng.
- [ ] Typecheck và unit test qua; đã chụp toàn cảnh và cận cảnh.
