# Kế hoạch triển khai Dice Rush

**Mục tiêu** — Từ workspace có GDD, xây một trận chơi được trên trình duyệt, sau đó mở rộng thành MVP Adventure và Multiplayer.

**Kiến trúc dự kiến** — `apps/web` hiển thị và gửi yêu cầu, `apps/server` quyết định luật và trạng thái. Đặt luật thuần trong `packages/game-rules`, hợp đồng trong `packages/shared-types` và dữ liệu board trong `packages/game-config`. Dùng `prisma/` cho mô hình và migration. Đây là các đường dẫn dự kiến theo GDD §13.

**Stack đề xuất trong GDD §9 và §13** — pnpm workspace, Turborepo, TypeScript, React, React Three Fiber/Three.js, NestJS, Socket.IO, PostgreSQL/Prisma và Redis. Tài sản 3D dùng GLB/glTF. Chốt phiên bản và lệnh chạy ở `F01`.

**Nguồn** — [DICE RUSH GDD v1.0](../../../DICE_RUSH_GDD_v1.0.docx), trọng tâm §15, §17 và Phụ lục B.

## Cách giao task

- Mỗi dòng là một task có thể giao riêng. Cột **Đạt khi** là tiêu chí nghiệm thu của mã task ở cùng dòng. Cột **Sau** ghi phụ thuộc trực tiếp. Các task có đầu vào sẵn và phạm vi ghi độc lập có thể làm song song.
- BA phụ trách `Dxx` và nội dung màn chơi. DEV triển khai từng thay đổi và chạy kiểm tra liên quan. TESTER xác minh hành vi. REVIEWER rà đúng phiên bản đã kiểm tra. ORCHESTRATOR giữ thứ tự và kết quả bàn giao. Khi triển khai, dùng `subagent-driven-development` hoặc `executing-plans` theo cách làm đã chọn cho đợt đó.
- Giữ các luật xuyên suốt. Server quyết định roll, lượt, vị trí và thưởng. Cosmetic chỉ đổi hình thức. Multiplayer 2–4 người và không tiêu Energy. Ưu tiên kiểm thử luật với RNG/clock cố định, tích hợp qua API/socket, rồi kiểm tra luồng trình duyệt trên các mốc tích hợp.
- Workspace hiện có GDD và cấu hình agent. Vì vậy bảng dùng đường dẫn dự kiến và kết quả quan sát được. `F01` sẽ cung cấp lệnh test/build thực tế để dùng trong từng bàn giao.

## Quyết định thiết kế đã chốt

D01–D16 đã có [đặc tả triển khai và ca nghiệm thu](../../dice-rush-design-decisions.md). Các giá trị cân bằng được đánh dấu giả thuyết trong đặc tả.

| ID | Một quyết định | Đạt khi | GDD |
| --- | --- | --- | --- |
| D01 | Vòng đời của một lượt | Có bảng phase, người được phép thao tác và thứ tự xử lý tile, di chuyển bổ sung, thưởng, kiểm tra thắng | §2, §3.2, §10.1 |
| D02 | Timeout và giới hạn lượt | Có cấu hình theo mode, cách xử lý hết thời gian, lệnh tới cùng lúc và xếp hạng khi hết lượt. 20 giây là giá trị đề xuất | §2.3, Phụ lục B |
| D03 | Skill Dice của Vertical Slice | Chọn một skill, ghi hiệu ứng, cách cấp/tiêu hao và cách gửi qua `ROLL_DICE` hoặc `USE_SKILL` | §4, §10.3, §15.3 |
| D04 | Tile và giới hạn chuỗi hiệu ứng | Có bảng 5 tile MVP, giá trị dùng cho board mẫu, pool Mystery và điều kiện dừng chuỗi | §3, §15.1 |
| D05 | Chọn nhánh | Chốt phase nhận `CHOOSE_PATH`, cách giữ số bước còn lại và hành vi khi người chơi không chọn | §3.3, §10.3 |
| D06 | Hợp đồng command/event/snapshot | Có mẫu payload, lỗi, requestId, cách nhận biết dữ liệu cũ và tiếp tục sync | §10, §12.1, §14 |
| D07 | Tiêu chí Adventure | Chốt cấu hình sao, điều kiện mở stage và phần thưởng theo stage | §5.1, §6.1 |
| D08 | Cân bằng Energy | Chốt cap, chi phí, hồi phục và xử lý stage start thất bại. Mốc 10, 1 và 20 phút là giả thuyết | §7.2, Phụ lục B |
| D09 | Chính sách reconnect | Chốt thời gian chờ, điều kiện bot tiếp quản và điều kiện bỏ trận | §2.3, §10.5 |
| D10 | Chính sách Quick Match | Chốt điều kiện tạo trận, thời gian chờ và thời điểm bù bot | §5.3, Phụ lục B |
| D11 | Skill Dice thứ hai của MVP | Xác nhận loại, giới hạn dùng và điều kiện cấp công bằng ở multiplayer | §4.2–4.3, §15.1 |
| D12 | Tiêu chí beta | Có danh sách trình duyệt/thiết bị, ngưỡng tải và các chỉ số cần đo. Ngưỡng do nhóm chốt | §8, §15.4, §16 |
| D13 | Luật nhiệm vụ hằng ngày | Chốt mốc reset, điều kiện tăng tiến độ và cơ chế nhận thưởng | §6.2, §15.1 |
| D14 | Phạm vi shop trong MVP | Xác nhận mốc có shop cosmetic Gold, phạm vi catalog và việc hoãn Gem | §7, §15.1, §15.4 |
| D15 | Vòng đời Private Room | Chốt quyền host, ready, bot slot và cách xử lý khi host rời | §5.3, §8, §12 |
| D16 | Phạm vi progression mở rộng | Chốt mốc cho Boss Stage, Daily Login, Weekly Quest, Collection Album và nhận thưởng Achievement | §5.1, §6, §15.1 |

## 1. Foundation và Vertical Slice

GDD §2–4, §8–10, §13 và §15.3. Mốc này có một board khoảng 25–30 node với hai nhánh, hai pawn, Normal Dice, một Skill Dice và năm tile. Bot cơ bản là lựa chọn trong kế hoạch cho đối thủ của bản chơi mẫu.

| ID | Task | Sau | Đạt khi |
| --- | --- | --- | --- |
| F01 | Tạo workspace TypeScript | — | Cài được từ lockfile, có lệnh build/test thống nhất và kiểm tra workspace chạy được |
| F02 | Tạo entry point web | F01 | React render được một route trên trình duyệt |
| F03 | Tạo entry point server | F01 | NestJS khởi động và health endpoint trả thành công |
| F04 | Khởi tạo môi trường PostgreSQL | F03 | Prisma kết nối DB local và áp dụng được migration mẫu |
| F05 | Khởi tạo môi trường Redis | F03 | Server kết nối Redis local và health check phân biệt được trạng thái lỗi kết nối |
| F06 | Tạo kiểm tra CI | F01 | CI chạy lệnh build, kiểm tra kiểu và test của workspace |
| V01 | Khai báo hợp đồng trạng thái trận | F01, D01 | Các package dùng chung kiểu `GameState` và `PlayerState`, gồm phase, lượt, vị trí và version |
| V02 | Khai báo hợp đồng command/event | V01, D06 | Command và event của slice dùng chung schema, có ca từ chối payload sai |
| V03 | Kiểm tra cấu hình graph board | F01 | Từ chối node trùng, edge trỏ sai và board thiếu đường từ start đến finish |
| V04 | Tạo board mẫu | V03 | Fixture có 25–30 node, hai nhánh và các tile cơ bản theo §15.3 |
| V05 | Sinh biến thể theo seed | V03, D04 | Cùng cấu hình, seed và version tạo cùng board, topology cố định được giữ nguyên |
| V06 | Khởi tạo trận hai pawn | V01, V04 | Trận bắt đầu với hai pawn ở start và lưu cấu hình board cùng seed/version |
| V07 | Chuyển phase và người chơi | V06, D01 | Phase chuyển đúng bảng, lượt luân phiên và `FINISHED` là trạng thái cuối |
| V08 | Tạo nguồn Normal Dice phía server | F03 | Roll luôn trong 1–6, dùng RNG server, test thay được nguồn RNG |
| V09 | Di chuyển theo graph | V03, V07 | Roll cố định đi đúng số bước trên đường đơn và trả đường đi cho client |
| V10 | Xử lý Exact Finish | V09 | Cách đích 2 bước, roll 2 đến đích, roll 3 giữ nguyên vị trí |
| V11 | Xử lý lựa chọn nhánh | V09, D05 | Lựa chọn edge hợp lệ tiếp tục đúng số bước, edge khác bị từ chối |
| V12 | Xử lý lượt đáp ô Normal | V09, D04 | Đáp Normal giữ nguyên vị trí và chuyển tới bước kế tiếp theo phase |
| V13 | Xử lý tile Boost | V12 | Đáp Boost tiến thêm đúng số bước cấu hình |
| V14 | Xử lý tile Trap | V12 | Bẫy áp dụng đúng hiệu ứng đã chốt và giữ trạng thái nhất quán |
| V15 | Xử lý tile Coin | V12 | Server ghi nhận coin vào kết quả trận. Ví lâu dài do `A20` xử lý |
| V16 | Xử lý tile Mystery | V12 | Kết quả thuộc pool của board và tái hiện được bằng RNG cố định |
| V17 | Điều phối chuỗi tile | V13, V14, V15, V16 | Pha xử lý theo thứ tự `D01` và dừng tại giới hạn `D04` |
| V18 | Chốt thắng cuối lượt | V07, V10, V17 | Sau khi xử lý hiệu ứng, pawn hợp lệ ở đích có `winnerId` và trận chuyển `FINISHED` |
| V19 | Áp dụng Skill Dice đầu tiên | V08, V17, D03 | Lượt hợp lệ áp dụng đúng hiệu ứng và trừ lượt dùng một lần |
| V20 | Xác thực lệnh gameplay | V02, V19 | Từ chối sai người, sai phase, thiếu lượt skill hoặc command quá hạn, giữ nguyên state |
| V21 | Chống xử lý command trùng | V20 | Gửi lại cùng requestId chỉ tạo một kết quả và một tác động |
| V22 | Xử lý bot cơ bản | V08, V11, V20 | Bot chơi một lượt qua cùng luật và cùng nguồn roll với người chơi |
| V23 | Mở trận demo trên server | F03, V05, V06, V18, V22 | Service khởi tạo trận dùng lại được cho các mode. Entry point demo trả snapshot có hai pawn và board đã sinh |
| V24 | Gửi lệnh và nhận kết quả demo | V21, V23 | Trang demo có bề mặt gọi hành động và nhận state/version do server trả. Transport demo là quyết định kỹ thuật của slice |
| V25 | Hiển thị board isometric và pawn | F02, V04 | Camera cố định và hai pawn hiển thị ở các node trong snapshot |
| V26 | Hiển thị HUD lượt và xúc xắc | V24, V25 | Người đúng lượt gửi roll/skill từ HUD và nút phản ánh phase hiện tại |
| V27 | Animate di chuyển theo kết quả server | V24, V25 | Pawn đi theo path từ server và kết thúc đúng node đã xác nhận |
| V28 | Hiển thị kết quả tile | V17, V24, V27 | Người chơi nhìn thấy hiệu ứng tile tương ứng với event nhận được |
| V29 | Hiển thị lựa chọn nhánh | V11, V24, V25 | UI hiện nhánh hợp lệ và gửi đúng lựa chọn người chơi |
| V30 | Hiển thị kết quả trận | V18, V24, V26 | Màn kết quả hiển thị người thắng theo state cuối |
| V31 | Nghiệm thu Vertical Slice | V28, V29, V30 | Từ trình duyệt, mở trận, tung dice, đi nhánh, kích hoạt tile và thắng hoặc thua bot trong một luồng hoàn chỉnh |
| V32 | Playtest Exact Finish | V31 | Có quan sát số lượt chờ gần đích và quyết định giữ hoặc điều chỉnh luật sau playtest |

**Kết quả mốc** — F01–F06 và V01–V31 đã triển khai. Xác minh cài từ lockfile, typecheck, build, 24 test Vitest và 4 ca Chromium. Migration mẫu có hiệu lực, Redis trả `PONG`, readiness cho kết quả 200 khi hai dịch vụ hoạt động và 503 khi Redis không kết nối. Workflow CI có trong workspace và các lệnh của workflow đã được kiểm tra cục bộ.

**V32** — Đã chạy 1.000 trận mô phỏng. Giữ Exact Finish cho Vertical Slice và ghi kết quả gần đích trong [README](../../../README.md). Cảm nhận khi chờ roll gần đích cần được kiểm chứng với người chơi.

## 2. Tài khoản, Adventure và phần thưởng MVP

GDD §5–8, §11–12, §15.1 và §17.4. Các task tài khoản/dữ liệu có thể bắt đầu khi Foundation sẵn sàng.

| ID | Task | Sau | Đạt khi |
| --- | --- | --- | --- |
| A01 | Tạo mô hình tài khoản và hồ sơ | F04 | Migration tạo `users` và `player_profiles` với quan hệ một-một |
| A02 | Đăng ký tài khoản | A01 | API tạo tài khoản và hồ sơ, từ chối định danh trùng |
| A03 | Đăng nhập | A02 | Thông tin hợp lệ tạo session, sai mật khẩu bị từ chối |
| A04 | Làm mới session | A03 | Session còn hợp lệ làm mới được, refresh token hết hạn hoặc bị thu hồi bị từ chối |
| A05 | Đọc hồ sơ hiện tại | A03 | `/auth/me` và `/players/me` dùng cùng nguồn hồ sơ và trả dữ liệu đúng người đăng nhập |
| A06 | Sửa hồ sơ hiện tại | A05 | PATCH lưu trường được phép và trả hồ sơ đã cập nhật |
| A07 | Tạo màn đăng ký | F02, A02 | Form hiển thị lỗi hợp lệ và đưa người dùng tới luồng đăng nhập sau khi tạo tài khoản |
| A08 | Tạo màn đăng nhập | F02, A03 | Đăng nhập thành công mở lobby, lỗi được hiển thị để người dùng thử lại |
| A09 | Khôi phục session trên web | A04, A08 | Reload giữ phiên hợp lệ, phiên hết hạn đưa về đăng nhập |
| A10 | Tạo lobby chính | A05, A09 | Lobby hiển thị profile và cho vào các mode được mở theo mốc |
| A11 | Lưu cấu hình world/stage | F04, V04 | Stage tham chiếu map version và có mục tiêu có thể đọc được từ DB |
| A12 | API danh sách world | A11, A03 | `/adventure/worlds` trả world theo thứ tự nội dung |
| A13 | API chi tiết stage | A11, A03 | Endpoint trả cấu hình stage được yêu cầu và mã lỗi cho stage không tồn tại |
| A14 | Lưu tiến trình stage | A11, D07 | Chơi lại chỉ cập nhật sao tốt nhất và số lượt tốt nhất theo quy tắc đã chốt |
| A15 | Tính quyền mở stage | A14, D07 | Sau khi đạt điều kiện của stage trước, stage kế tiếp mở đúng cho người đó |
| A16 | Tạo màn Adventure Map | A10, A12, A13, A15 | Chọn world và xem stage khóa/mở, sao và mục tiêu |
| A17 | Lưu ví và nhật ký giao dịch | F04, A01 | Số dư integer, cập nhật và log cùng transaction, khóa tham chiếu chống trùng |
| A18 | Tính hồi phục Energy | A17, D08 | Clock cố định xác minh lần hồi phục, giới hạn cap và thời gian tích lũy |
| A19 | Bắt đầu Adventure stage | A15, A18, V23 | Server tạo trận đúng stage, trừ Energy một lần và từ chối nếu bị khóa hoặc thiếu Energy |
| A20 | Trao Gold theo kết quả Adventure | A17, V18, D07 | Kết quả hợp lệ ghi Gold đúng một lần kể cả khi retry |
| A21 | Tính số sao | V18, D07 | Fixture hoàn thành và đạt/chưa đạt mục tiêu phụ cho đúng mức 1–3 sao |
| A22 | Cộng XP và lên level | A01, D07 | Phần thưởng XP cộng một lần theo trận và level thay đổi đúng ngưỡng cấu hình |
| A23 | Kết thúc Adventure trên server | A14, A19, A20, A21, A22 | `/adventure/matches/:id/finish` xác minh kết quả server, lưu tiến trình và chịu được retry hoặc gián đoạn giữa các lần ghi |
| A24 | Hiển thị kết quả Adventure | A23, V30 | UI hiện sao, Gold, XP đã được server xác nhận và cập nhật tiến trình khi quay lại |
| A25 | Khai báo world thứ nhất | A11, D07 | Có theme, metadata và danh sách stage dự kiến của world thứ nhất |
| A26 | Khai báo world thứ hai | A11, D07 | Có theme, metadata và danh sách stage dự kiến của world thứ hai. Hai danh sách có tổng 10–12 stage |
| A27 | API số dư ví | A17, A03 | `/wallet` trả Gold/Energy của người đang đăng nhập |
| A28 | API lịch sử ví | A17, A03 | `/wallet/transactions` trả lịch sử đúng chủ ví theo thứ tự ổn định |
| A29 | Theo dõi Daily Quest | A23, D13 | Hành động server hợp lệ tăng tiến độ trong đúng ngày, xử lý trùng giữ nguyên tiến độ |
| A30 | Nhận thưởng Daily Quest | A17, A29 | Hoàn thành đủ điều kiện mới nhận thưởng và mỗi quest chỉ nhận một lần mỗi kỳ |
| A31 | Hiển thị nhiệm vụ hằng ngày | A10, A29, A30 | UI hiển thị tiến độ và phản hồi nhận thưởng đã xác nhận |
| A32 | Theo dõi Achievement | A23, D16 | Sáu thành tựu cập nhật theo tiến trình server và tự cấp Gold đúng một lần mỗi thành tựu |
| A33 | Hiển thị Achievement | A10, A32 | Người chơi thấy trạng thái và tiến độ từ API thành tựu |
| A34 | Lưu quyền sở hữu cosmetic | A01, F04 | Dữ liệu phân biệt item đã sở hữu với item đang equip |
| A35 | Đọc inventory | A03, A34 | `/inventory` trả item và trạng thái equip của tài khoản hiện tại |
| A36 | Trang bị cosmetic | A34 | Server chỉ cho equip item sở hữu đúng loại và giữ đúng quy tắc slot |
| A37 | Hiển thị Collection | A10, A35, A36 | Duyệt, xem trước và equip Pawn/Dice/Board cosmetic cơ bản |
| A38 | Áp dụng cosmetic trong trận | A36, V25 | Pawn, dice và board lấy skin đúng slot, luật và xác suất roll giữ nguyên |
| A40 | Mở gameplay từ Adventure Map | A16, A19, V24 | Chọn stage hợp lệ mở đúng trận trên server. Stage khóa hoặc thiếu Energy có phản hồi tại màn chọn |
| A41 | Tiếp tục hoặc bỏ trận Adventure | A19, A40, D08 | Mở lại trận đang hoạt động hoặc bỏ trận đúng một lần để mở stage mới. Không hoàn Energy và giữ kết quả đã kết thúc |
| A39 | Nghiệm thu Adventure | A07, A24, A25, A26, A37, A38, A41 | Tài khoản mới chơi trọn stage, tải lại vẫn thấy tiến trình, Gold/XP được ghi đúng một lần và cosmetic equip hiển thị. Toàn bộ stage đã có ca nghiệm thu riêng |

**Kết quả mốc** — A01–A41 đã triển khai. Ca Chromium đăng ký và đăng nhập, tải lại để tiếp tục trận, hoàn thành chặng, tải lại để kiểm tra sao và chặng đã mở, trang bị Tàn Lửa rồi bỏ chặng kế tiếp. Ca PostgreSQL đối chiếu dữ liệu migration với cả 10 stage đã kiểm tra đường đạt ba sao. Các ca giao dịch kiểm tra bắt đầu đồng thời, khôi phục trận, claim nhiệm vụ, thưởng lần đầu và thắng lại, cùng việc thu hồi phiên khi refresh và logout trùng thời điểm.

**Chia nội dung theo stage.** `A25` và `A26` là một checklist cho mỗi world. Khi chốt danh sách, tạo một task `A25-Sxx` hoặc `A26-Sxx` cho từng stage. Mỗi task sở hữu một cấu hình map/mục tiêu và có ca chơi hoàn tất, xác minh ngưỡng sao riêng. Hai task world chỉ giữ phần metadata và tổng số stage.

## 3. Multiplayer MVP

GDD §2.3, §5.3–5.4, §8–10, §12, §14 và §15.1. Private Room hoàn tất luồng trước khi Quick Match tái sử dụng cơ chế tạo trận.

| ID | Task | Sau | Đạt khi |
| --- | --- | --- | --- |
| M01 | Lưu phòng và membership | F04, A01, D15 | Có room code duy nhất, host và slot cho 2–4 người |
| M02 | Tạo Private Room | M01, A03 | Tạo phòng cho người đã đăng nhập và trả room code |
| M03 | Tham gia bằng room code | M01 | Code hợp lệ cho người chơi vào đúng một slot, phòng đầy hoặc code sai bị từ chối |
| M04 | Đọc thông tin phòng | M01 | Thành viên nhận danh sách slot và trạng thái phòng của mình |
| M05 | Rời phòng | M01, D15 | Rời phòng giải phóng đúng slot, xử lý host theo chính sách |
| M06 | Cập nhật ready | M01, D15 | Chỉ thành viên đổi được ready của mình |
| M07 | Đặt bot vào slot phòng | M01, V22, D15 | Host cấu hình bot trong giới hạn slot |
| M08 | Xác thực socket | A03, F03 | Socket nhận danh tính hợp lệ từ server và từ chối kết nối hết quyền |
| M09 | Đồng bộ trạng thái room | M04, M08, D06 | `room:join` yêu cầu membership, `room:state` phản ánh thay đổi ready và slot |
| M10 | Bắt đầu trận từ room | M06, M07, M09, V23 | Host đủ điều kiện tạo đúng một trận 2–4 người và gửi `game:start`, Energy giữ nguyên |
| M11 | Xử lý command qua socket | M10, V21 | Input đi qua xác thực membership và luật server. Hai client thấy cùng `game:event` |
| M12 | Chuẩn hóa snapshot/version | M11, D06 | State thay đổi tăng version và các client nhận cùng board, seed và map version |
| M13 | Xử lý thứ tự cập nhật phía client | M12 | Event hoặc snapshot cũ giữ nguyên state mới hơn, mất đồng bộ dẫn đến lấy snapshot mới |
| M14 | Tuần tự hóa thay đổi trong room | M11 | Hai hành động đến đồng thời áp dụng theo thứ tự nhất quán, cùng lượt tối đa một roll hợp lệ |
| M15 | Áp dụng timeout lượt | M14, D02 | Clock chạm hạn thực hiện đúng chính sách, roll gửi sát hạn cùng timeout chỉ một hành động có tác dụng |
| M16 | Áp dụng giới hạn tổng lượt | M14, D02 | Trận kết thúc theo giới hạn map và xếp hạng đúng quy tắc tie-break đã chốt |
| M17 | Lưu snapshot tại mốc quan trọng | M12, F04 | Có thể lưu và tải state/version tại các mốc theo §14.2 |
| M18 | Khôi phục room sau restart | M17, M14 | Sau restart, room tiếp tục đúng lượt và retry yêu cầu cũ giữ nguyên kết quả đã ghi |
| M19 | Khôi phục session trận khi reconnect | M12, D09 | Người thuộc room nhận snapshot mới nhất, kể cả khi đã lỡ nhiều event |
| M20 | Áp dụng chính sách disconnect | M19, M15, D09 | Reconnect trong hạn lấy lại quyền đúng quy tắc, hết hạn xử lý bot hoặc bỏ trận theo cấu hình |
| M21 | Hiển thị trạng thái reconnect | M13, M19, V25 | UI đồng bộ lại và tiếp tục lượt, dữ liệu cũ tới sau snapshot không làm pawn lùi |
| M22 | Màn tạo Private Room | M02, A10 | Người chơi tạo phòng và sao chép code |
| M23 | Màn vào Private Room | M03, A10 | Nhập code vào đúng phòng, code sai hoặc phòng đầy có thông báo |
| M24 | Màn lobby phòng | M05, M06, M07, M09, M10, M22, M23 | Hiển thị live đầy đủ slot/ready/bot, hành động theo quyền, vào trận khi có sự kiện start |
| M35 | Nối web gameplay với socket trận | M11, M13, M24, V29, V30 | HUD gửi command vào đúng room, board nhận state/event của socket và màn kết quả dùng state cuối |
| M25 | Nghiệm thu Private Room | M16, M18, M20, M21, M35 | Chạy trọn một trận ở biên 2 và 4 người, xác nhận một lần roll/timeout và một lần reconnect |
| M26 | Vào hàng đợi Quick Match | F05, A03, D10 | Mỗi người có tối đa một mục chờ và lệnh lặp trả trạng thái hiện tại |
| M27 | Hủy hàng đợi | M26 | Hủy trước khi ghép loại người chơi khỏi queue, xử lý đúng nếu đã ghép |
| M28 | Ghép nhóm thành một trận | M26, M27, M10 | Ghép nhóm theo chính sách, một người chỉ thuộc một kết quả ghép, không trừ Energy |
| M29 | Bù bot cho Quick Match | M28, M07, D10 | Sau thời gian cấu hình, số bot bổ sung đúng để đủ người |
| M30 | Hiển thị tìm trận và hủy | A10, M28, M29 | UI hiện đang tìm, hủy hoặc chuyển sang room đã ghép với trạng thái đúng |
| M31 | Lưu kết quả trận multiplayer | M16, M17 | Lưu kết quả và người tham gia một lần, truy xuất lại được sau restart |
| M32 | Áp dụng Skill Dice thứ hai | V19, V20, D11 | Skill thứ hai đúng luật, giới hạn dùng kiểm tra được, chính sách cấp áp dụng công bằng trong trận |
| M33 | Điều phối một owner khi nhiều instance | F05, M14, M18 | Kiểm tra hai instance tranh cùng room chỉ một owner áp dụng lệnh, phục hồi đọc từ snapshot bền vững |
| M34 | Nghiệm thu Quick Match | M25, M30, M31, M32 | Hai client vào queue, được ghép, hoàn tất trận và có một kết quả chung |

`M33` áp dụng trước kiểm thử beta nhiều instance. Một instance local có thể chứng minh đường chơi trước khi làm task này.

**Kết quả Multiplayer cục bộ** — Đã chạy ba ca Chromium của `M25` và `M34`: Private Room 2 người (timeout, tải lại và tung Shield Dice), Private Room 4 người và Quick Match (hủy, vào lại hàng đợi, ghép hai người và có kết quả chung). Kiểm thử PostgreSQL bao gồm khóa tranh chấp giữa worker và lưu kết quả. Ca `M33` chạy hai máy chủ cục bộ cùng Redis và PostgreSQL. Hai yêu cầu tung cùng lượt chỉ áp dụng một lần. Gửi lại yêu cầu đã nhận qua máy chủ còn lại trả cùng kết quả. Đóng máy chủ thứ nhất giữ kết nối ở máy chủ thứ hai, cho phép client mới khôi phục trận và người chơi thực hiện lượt tiếp theo. `P20` vẫn cần kiểm thử tải trên staging.

## 4. Shop, polish, telemetry và beta

GDD §7–8, §14–16 và §17.4. Shop Gold thuộc mốc closed beta theo `D14`.

| ID | Task | Sau | Đạt khi |
| --- | --- | --- | --- |
| P01 | Đọc catalog shop | A34, D14 | `/shop` trả cosmetic có giá Gold và trạng thái khả dụng |
| P02 | Mua cosmetic bằng Gold | P01, A17 | Wallet và ownership cập nhật nguyên tử, mua lặp hoặc thiếu tiền giữ đúng số dư |
| P03 | Hiển thị danh mục shop | A10, P01 | Duyệt item, xem trước hình thức và giá trước khi mua |
| P04 | Xác nhận mua trên web | P02, P03 | Hiển thị kết quả server và cập nhật sở hữu/số dư khi thành công |
| P05 | Tạo quy trình nhận asset GLB | F02 | Model mẫu nạp đúng scale/trục, có hướng dẫn export và fallback khi thiếu asset |
| P06 | Hoàn thiện asset board | P05, V25 | Bộ tile và chướng ngại MVP hiển thị được với camera isometric |
| P07 | Hoàn thiện asset pawn | P05, V25 | Pawn hiển thị rõ ràng cho đủ slot người chơi và phân biệt được skin |
| P08 | Làm animation roll | V26, P05 | Animation dừng đúng mặt server đã xác định |
| P09 | Gắn âm thanh gameplay | V28 | Âm thanh bám event và người dùng tắt được |
| P10 | Tối ưu bố cục mobile | V26, M21 | HUD và camera trên màn nhỏ còn đủ chỗ để chọn dice, nhánh và thấy pawn |
| P11 | Tối ưu bố cục desktop | V26, M21 | Board và sidebar hiển thị đầy đủ trên viewport đã chốt |
| P12 | Hiển thị trạng thái lỗi và chờ | A10, M21, M30 | Loading, chờ người chơi, lỗi mạng và bỏ trận có trạng thái UI theo luồng tương ứng |
| P13 | Chuẩn hóa schema analytics | F01, D12 | Event có tên, thuộc tính, định danh liên kết và qui tắc loại dữ liệu nhạy cảm |
| P14 | Đo funnel Adventure | P13, A23 | Ghi nhận bắt đầu, hoàn thành, thất bại và đo được tỷ lệ hoàn thành stage |
| P15 | Đo funnel Multiplayer | P13, M31 | Ghi nhận tạo/vào/bắt đầu/kết thúc trận và đo tỷ lệ hoàn thành hoặc rớt kết nối |
| P16 | Đo người chơi quay lại | P13, A03 | Từ sự kiện đăng ký/đăng nhập tính được D1 và dữ liệu cần thiết cho D7/D30 |
| P17 | Ghi log kỹ thuật trận | M11, M19 | Tra được lỗi theo room/match/requestId mà log không chứa thông tin xác thực |
| P18 | Kiểm thử trình duyệt desktop | D12, A39, M34, P11, P12 | Ma trận desktop đã chọn có kết quả cho Adventure và Multiplayer |
| P19 | Kiểm thử trình duyệt mobile | D12, A39, M34, P10, P12 | Ma trận mobile đã chọn có kết quả chơi, xoay màn hình và reconnect |
| P20 | Đo tải phòng và queue | D12, M34, P17 | Có kết quả độ trễ, tỷ lệ lỗi và ngưỡng tải đạt/không đạt. Nếu chạy nhiều instance, yêu cầu `M33` |
| P21 | Xác minh invariants gameplay | V21, M18, M25 | Test xác nhận sai phase/sai người bị từ chối, duplicate không cộng tác động và server giữ quyền quyết định roll |
| P22 | Xác minh invariants kinh tế | A23, A30, A32, P02 | Test retry và xử lý đồng thời xác nhận thưởng stage/quest/achievement và mua SKU không tạo tác động trùng, thất bại giữa giao dịch giữ dữ liệu nhất quán |
| P23 | Kiểm tra phục hồi triển khai beta | M18, P17 | Môi trường beta có quy trình migration, rollback và kiểm tra khôi phục DB/snapshot trên dữ liệu thử |
| P24 | Nghiệm thu closed beta | A31, A33, A39, M25, M34, P04, P06, P07, P08, P09, P14, P15, P16, P18, P19, P20, P21, P22, P23 | Có bằng chứng cho từng mục §17.4, checkout shop Gold, kết quả hiệu năng/UI và danh sách vấn đề ảnh hưởng buổi beta |

**Kiểm tra trước beta cục bộ** — Typecheck, build, 96 ca Vitest với PostgreSQL thử nghiệm và 10 ca Playwright Chromium đạt. Ca Shop mua vật phẩm giá 100 Gold, trừ đúng một lần và giữ sở hữu sau tải lại. Ca mobile mô phỏng chạm trên viewport 390×844 và 844×390, tải lại phòng và trận, rồi tung dice thành công. Đây là kiểm tra cục bộ, không thay cho ma trận thiết bị thật (`P18–P19`), tải staging (`P20`) hoặc diễn tập khôi phục (`P23`). Chưa đóng `P24`.

## 5. Post-MVP và nội dung cần đặc tả

GDD §5–7, §14.3, §15.2 và §16. Mỗi dòng ở đây là một task đặc tả, sau đó BA chia thành các task build có thể nghiệm thu riêng. Ưu tiên dựa trên kết quả beta và playtest.

| ID | Task | Đạt khi |
| --- | --- | --- |
| X01 | Đặc tả Ranked | Chốt xếp hạng, Trophy, mùa giải và nguyên tắc cân bằng |
| X02 | Đặc tả seasonal leaderboard | Chốt bảng xếp hạng, kỳ reset và cách hiển thị tie-break |
| X03 | Đặc tả Battle Pass | Chốt tuyến free/premium, điểm tiến độ và claim |
| X04 | Đặc tả event theo mùa | Chốt mô hình lịch, điều kiện tham gia và phần thưởng. Mỗi event như Ice Race có task riêng |
| X05 | Đặc tả guild và tính năng xã hội | Chọn một luồng thành viên đầu tiên và quy tắc quyền/quản trị |
| X06 | Đặc tả tournament | Chốt đăng ký, bracket và cách ghi kết quả trận |
| X07 | Đặc tả trading/marketplace | Chốt quy tắc sở hữu, khóa item và tính nhất quán giao dịch |
| X08 | Đặc tả tile mới | Chốt hiệu ứng, tương tác với shield và giới hạn chuỗi cho từng tile trước khi triển khai |
| X09 | Đặc tả Skill Dice mới | Chốt xác suất, lượt dùng và ca cân bằng cho từng skill |
| X10 | Đặc tả replay | Chốt định dạng event lưu, version tương thích và cách tái tạo trận |
| X11 | Đặc tả spectating | Chốt quyền xem, độ trễ và luồng update cho khán giả |
| X12 | Đặc tả rewarded ads | Dựa trên retention/economy, chốt xác minh server, giới hạn ngày, claim một lần và vị trí quảng cáo ngoài lượt |
| X13 | Đặc tả IAP và Gem | Dựa trên retention/economy, chốt quy trình xác minh provider, webhook idempotent, hoàn tiền và ghi mã giao dịch |

## Bàn giao và kiểm tra các luồng có rủi ro hồi quy

| Tình huống | Task có bằng chứng |
| --- | --- |
| Đi vượt đích, đi tiếp sau chọn nhánh hoặc tile tạo chuỗi | V10, V11, V17, V31 |
| Roll đến sát deadline, gửi lặp hoặc hai server xử lý cùng phòng | V21, M14, M15, M33, P21 |
| Reconnect sau nhiều lượt, nhận event cũ hoặc restart | M13, M18, M19, M21, M25 |
| Start/finish Adventure bị retry, claim thưởng trùng hoặc ghi ví thất bại | A17, A19, A23, A30, P22 |
| HUD che board hoặc mất kết nối trên màn nhỏ | P10, P12, P19 |

**Bắt đầu được ngay** — `F01`. Khi có workspace TypeScript, `F02`, `F03`, `V01` và `V03` có thể chạy song song. Mốc chơi được đầu tiên là `V31`, sau đó nghiệm thu `A39`, `M25`, `M34` và `P24`.
