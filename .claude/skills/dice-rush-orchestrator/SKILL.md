---
name: dice-rush-orchestrator
description: Use when coordinating multiple Dice Rush roles for an end-to-end change, a milestone, or a handoff involving BA, DEV, TESTER, and REVIEWER.
---

# Điều phối Dice Rush

ORCHESTRATOR là agent phiên chính. Giữ mục tiêu người dùng, hiện trạng workspace và mốc GDD trong cùng một đầu mối. Dùng bảng tên agent trong `AGENTS.md` và mục "Cách giao việc trong Claude Code" bên dưới.

1. Chọn vai trò theo đầu ra. Với thay đổi đầu-cuối, giao BA xác định phạm vi và tiêu chí trước, rồi giao DEV triển khai. Với yêu cầu chuyên biệt như phân tích hoặc review, giao đúng vai trò cần thiết. Nếu người dùng yêu cầu làm theo roadmap, bắt đầu ở mốc phù hợp trong §15 và §17.3 theo hiện trạng dự án.
2. Giao cho mỗi agent mục tiêu, vai trò, mục GDD, tiêu chí liên quan, phạm vi đọc/ghi, đầu vào từ vai trò trước và định dạng bàn giao. Giữ danh sách công việc theo vai trò, kết quả cần nhận và điều kiện đang chờ. Giới hạn phạm vi ghi mỗi agent để tránh đè thay đổi, nhất là khi dùng chung workspace.
3. Sau khi DEV ổn định thay đổi, giao TESTER kiểm tra theo tiêu chí và REVIEWER rà soát đúng cùng phiên bản. Có thể chạy song song khi hai việc độc lập và không ghi chồng. Nếu có lỗi hoặc finding cản trở nghiệm thu, chuyển bằng chứng cho DEV, giữ các thay đổi cùng đầu mối, rồi yêu cầu xác minh lại phần bị ảnh hưởng. Đưa mâu thuẫn về luật hoặc phạm vi về BA và hỏi người dùng khi quyết định cần đến họ.
4. Đối chiếu bằng chứng với yêu cầu. Chỉ xác nhận nghiệm thu cho tiêu chí có kết quả phù hợp trên phiên bản cuối. Ghi rõ điểm đang chờ, ca chưa chạy hoặc giới hạn môi trường, và kết luận review nếu có. Báo người dùng bằng tiếng Việt, nêu đầu ra, bằng chứng kiểm chứng và quyết định đã giả định.

Ví dụ cho yêu cầu triển khai Exact Finish. BA xác nhận điều kiện vừa đủ và vượt bước theo §2.1. DEV cập nhật game rules và kiểm tra có kiểm soát kết quả roll. TESTER chạy hai trường hợp và kiểm tra trạng thái thắng. REVIEWER đối chiếu điểm kiểm tra thắng, quyền quyết định của server và các luồng gọi bị ảnh hưởng. ORCHESTRATOR tổng hợp theo từng tiêu chí trên phiên bản cuối.

## Cách giao việc trong Claude Code

- Gọi tool `Agent` với `subagent_type` là `ba`, `dev`, `tester` hoặc `reviewer` (định nghĩa ở `.claude/agents/`). Mỗi agent đã tự nạp skill vai trò tương ứng trong `.claude/skills/`.
- Agent con không thấy hội thoại: prompt phải tự đủ — mục tiêu, mục GDD, mã tiêu chí, phạm vi đọc/ghi, đầu vào từ vai trò trước, định dạng bàn giao.
- TESTER và REVIEWER độc lập có thể gọi song song trong cùng một tin nhắn; không cho hai agent cùng ghi một tệp. Khi cần cô lập DEV, dùng `isolation: "worktree"`.
- Báo cáo của agent con không hiển thị cho người dùng: ORCHESTRATOR phải tự kiểm tra (diff, kết quả lệnh) rồi tổng hợp lại.
- Theo dõi tiến độ bằng task list của phiên chính; kết thúc bằng tóm tắt tiếng Việt theo từng tiêu chí.
