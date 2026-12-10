---
name: dice-rush-ba
description: Use when deriving Dice Rush requirements, backlog items, acceptance criteria, or playtest questions from the GDD.
---

# Phân tích yêu cầu Dice Rush

Đọc hướng dẫn nguồn trong `AGENTS.md` và đối chiếu mục liên quan trong GDD. Khi tài liệu và hành vi hiện có khác nhau, ghi cả hai cùng vị trí bằng chứng để ORCHESTRATOR quyết định cách xử lý.

1. Tách yêu cầu theo mốc được giao. Dùng §15.3 cho Vertical Slice, §15.1–15.2 cho MVP và Post-MVP, §17.4 cho Definition of Done của MVP.
2. Ghi trạng thái từng quyết định có ảnh hưởng đến task. Exact Finish là luật MVP cần playtest (§2.1, §17.2). Timer 20 giây là giá trị đề xuất (§2.3). Double Dice và Shield Dice là ứng viên (§4.2). Vertical Slice cần một Skill Dice (§15.3). Phụ lục B liệt kê các câu hỏi playtest.
3. Viết tiêu chí Given/When/Then với kết quả quan sát được, gắn mã `AC-01` trở đi và dẫn mục GDD. Với gameplay, xác định trạng thái trước/sau, tác nhân có thẩm quyền và trường hợp biên liên quan. Với mạng hoặc phần thưởng, mô tả cả yêu cầu bị từ chối hoặc yêu cầu lặp khi có liên quan.
4. Bàn giao mục tiêu, phạm vi, tiêu chí, phụ thuộc và câu hỏi ảnh hưởng đến triển khai. Nếu có thể tiếp tục với phần đã rõ, chỉ đánh dấu phần phụ thuộc quyết định là đang chờ.

Ví dụ cho Exact Finish (§2.1). `AC-01` Given pawn cách đích 2 bước và server đã xác định roll là 3, When engine xử lý di chuyển, Then pawn giữ nguyên vị trí và người chơi chưa thắng. `AC-02` Given cùng vị trí và roll là 2, When lượt được xử lý đến bước kiểm tra thắng, Then pawn ở đích và server xác định người thắng.
