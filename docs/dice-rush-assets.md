# GLB và âm thanh bàn đua Dice Rush

## Asset trong workspace

| Tệp | Mesh hoặc nhóm | Mục đích |
| --- | --- | --- |
| `dice-rush-tile.glb` | `TileBase`, `TileFace` | Hai lớp khối bo góc. Web đặt màu theo skin board, thế giới và loại ô |
| `dice-rush-pawn.glb` | `PawnShell`, `PawnBelt` | Quân cờ thấp đa giác. Hai mesh dùng màu người chơi và viền sáng |
| `dice-rush-props.glb` | `BOOST`, `TRAP`, `COIN`, `MYSTERY` | Biểu tượng và chướng ngại trang trí ở góc ô. Ô thường dùng mặt bàn trống |

Tệp nằm tại `apps/web/public/models/`. Chúng được sinh từ hình học Three.js, không cần hình ảnh, phông chữ hay texture ngoài. Từ thư mục gốc chạy:

```sh
node apps/web/src/board-media/generate-models.mjs
```

## Thay model bằng Blender

1. Đặt gốc quân cờ ở điểm chạm mặt ô. Giữ hướng xuất glTF mặc định để trục `Y` là chiều cao. Áp dụng rotation và scale trước khi xuất.
2. Giữ bước lưới `1.38` đơn vị, chiều rộng tile tối đa `1.22`, mặt trên không vượt `Y = 0.15`. Giữ quân cờ cao khoảng `0.51` và đường kính dưới `0.46` để bốn người đứng chung ô vẫn phân biệt được.
3. Dùng vật liệu Principled BSDF và đúng tên mesh hoặc nhóm trong bảng. Chọn định dạng glTF Binary (`.glb`). Giữ tệp tự chứa, tối đa `128 KiB` mỗi model. Giữ mốc chân prop ở `Y = 0` và chừa chỗ cho pawn ở giữa ô.
4. Chạy test `pnpm exec vitest run apps/web/src/board-media`. Kiểm tra board với camera isometric, ngắt tải `/models/` trong trình duyệt rồi thử bắt đầu trận. Trong lúc tải, nếu tệp thiếu, sai định dạng hoặc quá thời gian tải, trình duyệt giữ hình học dự phòng.

## Âm thanh trận đấu

Âm thanh được tổng hợp bằng Web Audio từ kết quả roll, hiệu ứng ô, khiên và kết thúc trận do server gửi. Âm thanh của ô và khiên đi cùng thời điểm quân cờ chạm ô nếu người chơi bật tiếng. Người chơi bật lần đầu từ nút âm thanh. Lựa chọn được lưu trong trình duyệt và có thể tắt trong khi chơi.


## Chủ đề bàn và skin quân cờ

Màn **Đấu với bot** có bốn đường đua thật, mỗi đường có bản ngắn và dài. Hẻm Núi đi zíc zắc qua thác và tầng đá; Rừng Cổ Tích vòng hồ, qua đền rêu; Vương Quốc Băng leo qua sườn cao và có lối tắt băng; Miệng Núi Lửa xoắn ốc qua hồ dung nham. Chọn map trước trận hoặc dùng **Đổi bản đồ và skin → Bắt đầu trận mới**. Skin quân cờ vẫn đổi ngay, không cần tạo trận.

Máy chủ chọn đồ thị từ cặp map/độ dài và giữ cố định trong trận. Bản dài Hẻm Núi/Rừng/Băng/Núi Lửa có 83/81/80/80 ô; bản ngắn có 28/38/33/42 ô. Adventure và Multiplayer vẫn dùng cấu hình đường đua cũ. Mô phỏng từng map dài bằng `pnpm playtest:exact-finish --expedition --map=forest` (hoặc `canyon`, `frost`, `ember`).

`DioramaTerrain` dựng vách đá nhiều lớp và đường dốc từ chính các node/edge đang có; nền trời, mặt đá, nước và cây thay đổi theo chủ đề. `terrainHeight` dùng chung cho địa hình và chuyển động quân cờ để quân đi đúng cao độ. Các trạm gác, lều, cụm tinh thể và cây được đặt ở vai đường, không chiếm ô; cầu gỗ và các đảo phụ có thác chỉ là lớp trang trí. Các chi tiết tĩnh dùng chung một mesh. Đây là lớp hình ảnh, không thay cấu trúc đường đi, dữ liệu máy chủ hay luật. Ký hiệu ô dùng cùng hình vector và bảng màu tương phản cao trên bản đồ 3D, 2D, chú giải và thông báo hiệu ứng. Ô thường nhỏ hơn để tránh lẫn với ô hiệu ứng.

Sau khi bấm tung, xúc xắc 3D rơi vào khung bàn và dừng ở số do máy chủ xác nhận. Xúc xắc kép hiện cả mặt và số bước sau nhân đôi. Quân bắt đầu chuyển động khi số hiện ra; tùy chọn giảm chuyển động hiện ngay kết quả tĩnh. Đây là hiệu ứng hiển thị, không đổi kết quả hay thời hạn lượt.

Trong trận, dùng **+ / −** (70–275%) hoặc **cuộn chuột trực tiếp** trên bản đồ. Trên màn hình cảm ứng, **chụm/tách hai ngón** để thu nhỏ/phóng to bản đồ. Ở mức trên 100%, có thể kéo bàn bằng chuột hoặc một ngón tay. **Toàn cảnh** căn lại bàn ở 100%; **Nhìn gần quân cờ** đưa camera về quân ở 175%. Bản 2D vẫn hỗ trợ nút thu phóng. Chuyển động quân cờ bám theo từng ô máy chủ xác nhận, với một nhịp nhún khoảng 0,34 giây mỗi ô (bước dài tăng nhịp nhẹ). Bàn 3D thêm vòng sáng lúc đáp và camera gần bám theo chuyển động. Cả bản 2D và 3D bỏ chuyển động khi thiết bị bật giảm hiệu ứng.

Khi một ô thực sự kích hoạt, Tăng tốc phát mũi tên xanh, Bẫy có vòng nứt đỏ, Xu bắn đồng xu và hiện số nhận, Bí ẩn hé lộ kết quả với tia tím, Khiên có dấu chặn bẫy riêng. Ô đi ngang không kích hoạt. Bản 2D giữ cùng hiệu ứng theo ô; chế độ giảm chuyển động chỉ hiện nhãn tĩnh.

Quân cờ là bốn mô hình mini low-poly có dáng, đồ đội đầu và phụ kiện riêng: Kỵ Sĩ Vàng, Thợ Mỏ Tàn Lửa, Kiểm Lâm Ngọc Bích và Pháp Sư Sao Chổi. Bộ chọn trước trận dùng chính mô hình trên bàn để xem trước và xoay; biểu tượng SVG dùng khi không bật được 3D. Mỗi quân dùng một mesh thân và một mesh chi tiết phát sáng để giữ lượt dựng hình thấp. Adventure vẫn chọn phong cách theo thế giới và dùng skin đã trang bị. Pháp Sư Sao Chổi hiện là skin dùng thử ở chế độ bot, chưa nằm trong Cửa hàng. Bản dự phòng 2D giữ các màu chủ đề, biểu tượng ô và dáng quân cờ.
