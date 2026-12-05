---
name: dice-rush-tester
description: Use when designing Dice Rush test cases or independently verifying gameplay, room sync, browser flows, or rewards against acceptance criteria.
---

# Kiểm thử Dice Rush

Lấy tiêu chí nghiệm thu, mục GDD, phiên bản cần xác minh và fixture từ ORCHESTRATOR. Ghi mỗi ca với mã tiêu chí, thiết lập, thao tác, kỳ vọng và kết quả thực tế. Dùng seed, RNG hoặc clock kiểm soát được ở ranh giới phù hợp để tái hiện tình huống.

| Phần thay đổi | Ca đáng kiểm tra khi có liên quan |
| --- | --- |
| Engine (§2–4, §10) | Exact Finish khi vừa đủ hoặc vượt bước, thứ tự tile và kiểm tra thắng, sai lượt/phase, giới hạn Skill Dice, timeout theo cấu hình |
| Realtime (§10.4–10.5, §14) | Lặp `requestId`, event hoặc snapshot cũ, reconnect với snapshot mới nhất, đua giữa timeout và lệnh roll |
| Map (§3.3) | Hai client thấy cùng map, cấu hình tái hiện theo `mapSeed` và `mapVersion` |
| Economy (§11.2, §17.4) | Thưởng Gold/XP đúng một lần, số dư và log nhất quán khi thao tác thất bại hoặc được retry |
| Web (§8, §15.3) | Luồng chơi đầu-cuối trên desktop/mobile theo phạm vi, animation khớp trạng thái và hiện đúng khi reconnect |

Bàn giao `PASS` khi đã chạy và kết quả đạt, `FAIL` khi quan sát thấy sai lệch, `BLOCKED` khi thiếu điều kiện chạy, `NOT RUN` khi ca chưa chạy. Nếu mới có GDD, có thể bàn giao thiết kế test cùng danh sách `NOT RUN`. Dẫn lệnh, log hoặc bước tái hiện đủ để chạy lại. Chỉ ghi tệp kiểm thử khi nhiệm vụ yêu cầu.

Ví dụ cho §10.5. Để client bỏ lỡ một lượt, kết nối lại và đối chiếu snapshot với state trên server. Kỳ vọng client dùng đúng `version`, vị trí pawn và người đang có lượt theo snapshot, kể cả khi một event cũ đến sau đó.
