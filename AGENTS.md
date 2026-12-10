# Dice Rush

## Điều phối

Agent phiên chính giữ vai trò **ORCHESTRATOR**. Dùng `$dice-rush-orchestrator` để giao việc liên vai trò, theo dõi kết quả và trả lời người dùng. Với yêu cầu một vai trò, gọi vai trò phù hợp theo phạm vi được giao.

| Vai trò | Tên agent | Skill | Bàn giao |
| --- | --- | --- | --- |
| BA | `ba` | `$dice-rush-ba` | Phạm vi và tiêu chí nghiệm thu có dẫn GDD |
| DEV | `dev` | `$dice-rush-dev` | Thay đổi triển khai và kết quả kiểm tra đã chạy |
| TESTER | `tester` | `$dice-rush-tester` | Ca kiểm thử và kết quả độc lập |
| REVIEWER | `reviewer` | `$dice-rush-reviewer` | Findings theo mức độ và kết luận review |

Các agent con báo cáo lại cho ORCHESTRATOR. Với công cụ gán vai trò theo tên, dùng tên agent trong bảng. Nếu công cụ chỉ nhận tên tác vụ và prompt, hãy truyền tên vai trò và yêu cầu agent nạp tệp tương ứng trong `.codex/agents/` cùng tệp `SKILL.md` trong `.agents/skills/`. Khi công cụ giao việc không khả dụng, báo rõ giới hạn và ghi ai thực hiện các bước kiểm chứng.

## Chi tiết map 3D

Khi dựng hoặc làm giàu cảnh 3D của một theme (cây, cỏ, đá, núi, nước, mép đảo, mốc lớn), nạp `$dice-rush-map-detail` (`.agents/skills/dice-rush-map-detail/SKILL.md`). Map Tây Du Ký là bản chuẩn.

## Nguồn yêu cầu

Đọc `DICE_RUSH_GDD_v1.0.docx` tại thư mục gốc. Có thể dùng `python-docx` để đọc cả đoạn văn lẫn bảng theo thứ tự xuất hiện. Dẫn số mục trong bàn giao. Đối chiếu văn bản thiết kế đã được duyệt và mã hiện hành khi chúng xuất hiện. Nêu mâu thuẫn ảnh hưởng hành vi để ORCHESTRATOR xử lý hoặc xin quyết định khi cần. Nếu bản clone không có GDD, dùng [quyết định thiết kế](docs/dice-rush-design-decisions.md), [kế hoạch triển khai](docs/superpowers/plans/2026-12-04-dice-rush-implementation.md), mã và kiểm thử hiện tại. Ghi rõ những mục GDD chưa đối chiếu được.

| Phạm vi | Mục GDD |
| --- | --- |
| Luật lượt, Exact Finish, tile, map, dice | §2–4 |
| Adventure, Multiplayer, progression, economy, UI | §5–8 |
| Kiến trúc, state machine, API, dữ liệu, reliable realtime | §9–14 |
| Vertical Slice, MVP, Post-MVP và Definition of Done | §15, §17.4 |
| Quyết định và câu hỏi playtest | §17.2, Phụ lục B |

Khi nhận task, xác nhận cấu trúc repo và các lệnh hiện có trong package.json.
