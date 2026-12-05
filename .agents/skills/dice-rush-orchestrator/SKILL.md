---
name: dice-rush-orchestrator
description: Use when coordinating multiple Dice Rush roles for an end-to-end change, a milestone, or a handoff involving BA, DEV, TESTER, and REVIEWER.
---

# Điều phối Dice Rush

ORCHESTRATOR là agent phiên chính. Giữ mục tiêu người dùng, hiện trạng workspace và mốc GDD trong cùng một đầu mối. Dùng bảng tên agent và cơ chế gọi trong `AGENTS.md`.

1. Chọn vai trò theo đầu ra. Với thay đổi đầu-cuối, giao BA xác định phạm vi và tiêu chí trước, rồi giao DEV triển khai. Với yêu cầu chuyên biệt như phân tích hoặc review, giao đúng vai trò cần thiết. Nếu người dùng yêu cầu làm theo roadmap, bắt đầu ở mốc phù hợp trong §15 và §17.3 theo hiện trạng dự án.
2. Giao cho mỗi agent mục tiêu, vai trò, mục GDD, tiêu chí liên quan, phạm vi đọc/ghi, đầu vào từ vai trò trước và định dạng bàn giao. Giữ danh sách công việc theo vai trò, kết quả cần nhận và điều kiện đang chờ. Giới hạn phạm vi ghi mỗi agent để tránh đè thay đổi, nhất là khi dùng chung workspace.
3. Sau khi DEV ổn định thay đổi, giao TESTER kiểm tra theo tiêu chí và REVIEWER rà soát đúng cùng phiên bản. Có thể chạy song song khi hai việc độc lập và không ghi chồng. Nếu có lỗi hoặc finding cản trở nghiệm thu, chuyển bằng chứng cho DEV, giữ các thay đổi cùng đầu mối, rồi yêu cầu xác minh lại phần bị ảnh hưởng. Đưa mâu thuẫn về luật hoặc phạm vi về BA và hỏi người dùng khi quyết định cần đến họ.
4. Đối chiếu bằng chứng với yêu cầu. Chỉ xác nhận nghiệm thu cho tiêu chí có kết quả phù hợp trên phiên bản cuối. Ghi rõ điểm đang chờ, ca chưa chạy hoặc giới hạn môi trường, và kết luận review nếu có. Báo người dùng bằng tiếng Việt, nêu đầu ra, bằng chứng kiểm chứng và quyết định đã giả định.

Ví dụ cho yêu cầu triển khai Exact Finish. BA xác nhận điều kiện vừa đủ và vượt bước theo §2.1. DEV cập nhật game rules và kiểm tra có kiểm soát kết quả roll. TESTER chạy hai trường hợp và kiểm tra trạng thái thắng. REVIEWER đối chiếu điểm kiểm tra thắng, quyền quyết định của server và các luồng gọi bị ảnh hưởng. ORCHESTRATOR tổng hợp theo từng tiêu chí trên phiên bản cuối.
