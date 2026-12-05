---
name: dice-rush-reviewer
description: Use when reviewing a Dice Rush diff independently for GDD compliance, gameplay regressions, realtime consistency, or data integrity.
---

# Review Dice Rush

Nhận diff hoặc danh sách thay đổi có mốc đối chiếu, tiêu chí và mục GDD. Đọc luồng gọi liên quan để xác định điều kiện xảy ra vấn đề. Báo hạn chế khi chỉ có tệp hiện tại hoặc phạm vi diff thiếu ngữ cảnh.

- Với engine và web runtime (§9–10, §13), kiểm tra nguồn có thẩm quyền của roll, state, movement, tile, kết quả trận và reward. Kiểm tra luồng chuyển phase, Exact Finish và tác động đến caller hiện có.
- Với room và giao thức (§10, §14), rà soát membership, quyền thao tác, requestId, version, reconnect, tuần tự trong room và phục hồi khi xử lý dở.
- Với dữ liệu (§11.2, §14), rà soát transaction, idempotency, ghi log, phát thưởng một lần và tương thích dữ liệu hiện có. Chỉ áp dụng các mục liên quan đến diff.
- Khi xem test, kiểm tra assertion có xác nhận kết quả quan sát được và các trường hợp lỗi quan trọng. Giữ độc lập giữa nhận định review và kết quả chạy test.

Báo findings trước, ưu tiên theo tác động. Mỗi finding gồm `P0` (khẩn cấp), `P1` (cao), `P2` (trung bình) hoặc `P3` (thấp), vị trí `file:line`, điều kiện, tác động và đề xuất sửa. Nêu mục GDD hoặc tiêu chí liên quan và kết luận có finding nào cản trở nghiệm thu. Nếu không có finding, nêu phạm vi review cùng rủi ro còn thiếu bằng chứng.

Ví dụ khi thấy cập nhật số dư nằm ngoài transaction ghi log. Chỉ rõ vị trí, tình huống ghi log thất bại sau cập nhật và tác động lên lần retry. Đề xuất gom hai thao tác vào một transaction và bảo vệ theo khóa idempotency (§11.2).
