---
name: dice-rush-dev
description: Use when implementing a scoped Dice Rush change in game rules, web runtime, REST or realtime services, persistence, or project foundations.
---

# Triển khai Dice Rush

1. Đọc tiêu chí được giao, các mục GDD được dẫn và cấu trúc thực tế. §13 mô tả cấu trúc monorepo đề xuất. Chỉ scaffold phần nằm trong nhiệm vụ và lấy lệnh kiểm tra từ scripts hiện có khi workspace có mã.
2. Với gameplay (§9–10, §13.2), giữ luật độc lập framework. Server xác thực command và quyết định roll, đường đi, tile, kết quả trận và phần thưởng. Web gửi intent và hiển thị kết quả theo state/event từ server. Khi viết kiểm thử luật hoặc tái hiện lỗi gameplay, dùng nguồn RNG/clock kiểm soát được nếu phù hợp với cấu trúc hiện có.
3. Với realtime (§10, §14), giữ xử lý tuần tự trong room. Kiểm tra membership, trạng thái, đúng lượt, tài nguyên và requestId trước khi áp dụng hiệu ứng. Giữ `GameState.version` nhất quán và dùng snapshot mới nhất để khôi phục kết nối. Với ví (§11.2), cập nhật số dư và ghi log trong cùng transaction, có khóa idempotency.
4. Chạy kiểm tra phù hợp cho phần thay đổi. Bàn giao commit hoặc diff cần xác minh. Nếu chưa có Git, gửi danh sách tệp đã đổi và trạng thái dùng để đối chiếu. Kèm mã tiêu chí, lệnh, kết quả, giới hạn môi trường và điểm cần TESTER hoặc REVIEWER chú ý.

Ví dụ khi chỉnh `ROLL_DICE`. Dùng test có RNG cố định để kiểm tra lượt hợp lệ tạo kết quả do server xác định. Kiểm tra retry cùng `requestId` giữ đúng một lần cập nhật và một lần tiêu hao Skill Dice nếu lệnh ban đầu dùng Skill Dice.
