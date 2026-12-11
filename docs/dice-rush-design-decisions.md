# Quyết định thiết kế Dice Rush D01–D17

Áp dụng cho Vertical Slice và MVP theo phạm vi từng mục. Đây là đặc tả triển khai dựa trên [GDD v1.0](../DICE_RUSH_GDD_v1.0.docx) và [backlog](superpowers/plans/2026-12-04-dice-rush-implementation.md). Các con số ghi **giả thuyết playtest** là giá trị mặc định để triển khai và đo. Thay đổi luật ảnh hưởng trận chỉ áp dụng cho trận mới, qua cấu hình có version.

## D01 · Vòng đời một lượt

GDD §2, §3.2, §10.1. Server là bên duy nhất chuyển phase. Một người chơi chỉ thao tác gameplay với pawn đang có lượt và còn quyền điều khiển.

| Phase | Hành vi |
| --- | --- |
| `WAITING`, `STARTING` | Phòng chờ đủ điều kiện. Khi bắt đầu, khóa danh sách slot, seed, cấu hình và thứ tự lượt cho trận |
| `TURN_START` | Tăng số lượt, đặt người hiện tại và mở cửa sổ hành động |
| `WAITING_ROLL` | Nhận một `ROLL_DICE` hợp lệ từ người chơi hiện tại hoặc hành động thay thế do server tạo theo D02/D09 |
| `ROLLING` | Kiểm tra quyền và tiêu hao Skill Dice trong cùng lần áp dụng, lấy kết quả RNG phía server |
| `MOVING` | Server tính path, giữ bước còn lại. Tạm dừng ở `WAITING_PATH` nếu cần người chơi chọn nhánh |
| `WAITING_PATH` | Nhận `CHOOSE_PATH` hợp lệ hoặc chọn nhánh mặc định khi hết hạn theo D05, rồi quay lại `MOVING` |
| `TILE_EVENT` | Chỉ xử lý ô đáp khi pawn vừa di chuyển. Kiểm tra khiên, áp dụng hiệu ứng, xử lý di chuyển bổ sung và gom thưởng hợp lệ theo D04 |
| `TURN_END` | Ghi thưởng trong trận, rồi kiểm tra thắng Exact Finish. Nếu chưa thắng, xét giới hạn lượt rồi mới chuyển sang người kế tiếp |
| `FINISHED`, `ABANDONED` | Trạng thái cuối. `ABANDONED` áp dụng theo D09. Cả hai từ chối command gameplay mới |

Exact Finish áp dụng cả roll và bước tiến từ tile. Nếu không có đường hợp lệ tiêu hết số bước mà không chạm Finish quá sớm, pawn giữ nguyên tại điểm bắt đầu đợt di chuyển. Một roll đứng yên vì vượt đích vẫn tiêu lượt và tiêu lần dùng skill, nếu roll đó đã được chấp nhận. Coin trong trận được ghi trước khi kiểm tra thắng. Kết thúc trận không tự cộng tiền vào ví nếu không qua luồng thưởng của mode.

**Ca nghiệm thu** — Cách đích 2, roll 2 thì thắng khi kết lượt. Roll 3 thì đứng yên, không kích hoạt lại tile đang đứng và chuyển lượt. Đến đích đúng bằng Boost cũng thắng khi kết lượt.

## D02 · Timeout và giới hạn lượt

GDD §2.3, Phụ lục B. **Giả thuyết playtest**. `WAITING_ROLL` mặc định 20 giây cho Slice, Adventure, Private Room và Quick Match. Adventure dùng 24 lượt toàn trận làm mặc định khi stage thiếu cấu hình. Slice dùng 24 lượt toàn trận. Multiplayer dùng `12 × số slot tham gia`, tính cả bot. Map/stage có thể cấu hình giới hạn riêng. Một lượt có thể gồm nhiều lần chọn nhánh và chỉ tính một lần vào giới hạn.

- Server xếp `ROLL_DICE` và timeout trong cùng hàng đợi room. Command hợp lệ phải được room owner nhận và xếp trước `deadlineAt`. Từ đúng `deadlineAt`, server dùng Normal Dice. Timeout gắn với match, lượt và phase, nên callback cũ mất hiệu lực sau khi phase thay đổi. Lượt đã bắt đầu được xử lý hết trước khi xét giới hạn.
- Adventure hết giới hạn mà chưa Exact Finish thì thất bại. Slice và Multiplayer hết giới hạn thì xếp theo số cạnh tiến ngắn nhất còn lại tới Finish, ít hơn đứng trước. Nếu bằng nhau, đồng hạng và giữ thứ tự slot để hiển thị ổn định. Không tuyên bố người thắng theo Exact Finish khi chưa có pawn đến đích. Coin/XP của Adventure theo D07.

**Ca nghiệm thu** — Roll nhận ở `deadlineAt - 1 ms` được xử lý nếu hợp lệ. Roll ở đúng hạn bị từ chối và chỉ auto-roll có tác dụng. Lượt cuối về đích đúng vẫn thắng trước khi xét bảng xếp hạng.

## D03 · Skill Dice cho Vertical Slice

GDD §4, §10.3, §15.3. Chọn **Double Dice**. Mỗi slot được cấp một lần dùng khi bắt đầu trận. Server lấy một kết quả đều 1–6, sau đó nhân đôi thành 2–12. Người chơi chọn bằng `ROLL_DICE` với `diceType: "DOUBLE"`. Server trừ quyền dùng một lần cùng với việc chấp nhận roll, kể cả khi vượt đích. Normal Dice dùng `diceType: "NORMAL"` và không giới hạn. MVP không có handler `USE_SKILL` riêng, tương thích bằng lỗi `UNSUPPORTED_COMMAND` nếu client gửi.

**Ca nghiệm thu** — RNG trả 3 thì Double đi 6 bước nếu có path hợp lệ. Retry cùng `requestId` trả kết quả cũ. Yêu cầu mới khi hết lượt Double bị từ chối và state giữ nguyên.

## D04 · Tile và chuỗi hiệu ứng

GDD §3, §15.1. Giá trị dưới đây là **giả thuyết playtest** cho board mẫu; tách khỏi logic xử lý để map có thể cấu hình. Finish là ô Normal.

| Tile | Giá trị board mẫu |
| --- | --- |
| Normal | Kết lượt sau khi kiểm tra trạng thái |
| Boost | Tiến thêm 2 bước, áp dụng Exact Finish và lựa chọn nhánh như roll |
| Trap | Lùi 2 node theo lịch sử các node đã đi của pawn. Lùi tối đa về Start. Trap bị chặn nếu còn Shield |
| Coin | Thêm 1 `runCoin` vào bộ đếm của pawn trong trận |
| Mystery | Server chọn đều 1 trong 3 outcome `BOOST_1`, `TRAP_1`, `COIN_1`. Pool và thứ tự enum được giữ theo version |

Mỗi lần đáp ô khác vị trí bắt đầu đợt di chuyển có thể kích hoạt tile. Kiểm tra thắng sau toàn bộ chuỗi. Dừng kích hoạt sau 3 tile trong một lượt hoặc khi đáp lại một node đã kích hoạt trong lượt, giữ nguyên vị trí cuối đã tính. Khiên chỉ bị trừ ở hiệu ứng Trap thực sự có thể làm pawn lùi. Tile và slot biến thể hợp lệ phải tránh Start, Finish và nút chọn nhánh. Hai board có cùng seed, cấu hình và version tạo cùng biến thể. RNG biến thể board dùng seed, RNG lăn dice và Mystery do server cấp riêng khi xử lý lượt.

**Ca nghiệm thu** — Boost → Coin tăng đúng 1 `runCoin`. Chuỗi Boost–Trap quay về tile đã dùng dừng ở vị trí đáp cuối và kết lượt. Boost vượt đích đứng yên, giữ bộ đếm thưởng.

## D05 · Chọn nhánh

GDD §3.3, §10.3. Graph đi tới có hướng và không có chu trình. Di chuyển lùi theo lịch sử pawn. Trước mỗi đợt tiến, server xét đường đi có thể tiêu hết bước mà không chạm Finish quá sớm. Một edge tương ứng một bước. Khi đến node có từ hai edge đi tiếp khả thi và còn bước, server vào `WAITING_PATH`, giữ `nodeId`, `remainingSteps`, `allowedPathIds` và deadline. Một edge khả thi thì tự đi. Hết bước tại node nhánh thì kết đợt di chuyển. Nếu thiếu đường khả thi ngay từ đầu, áp dụng đứng yên theo D01. `pathId` là mã edge ra trực tiếp tại node hiện tại. Snapshot trong lúc chờ ghi vị trí node hiện tại, lựa chọn đang mở và dữ liệu để server khôi phục path của đợt di chuyển.

Có **8 giây chờ chọn nhánh cộng dồn mỗi lượt**, mốc thử nghiệm. Mỗi cửa sổ có `selectionId` và dùng phần thời gian còn lại làm deadline; thời gian xử lý giữa các cửa sổ không tính vào ngân sách chờ. Chỉ pawn hiện tại được chọn edge trong `allowedPathIds`. Khi hết hạn hoặc bot đang điều khiển, server lấy edge khả thi đầu tiên theo `priority` tăng dần, rồi theo ID để phá hòa. Biến thể map không làm đổi hệ priority trong một trận. Áp dụng cả cho bước bổ sung từ Boost.

**Ca nghiệm thu** — Còn 3 bước, một nhánh chạm Finish sau 2 bước và nhánh kia có đường tiêu đủ 3 bước. Server tự chọn nhánh khả thi. Khi có hai nhánh khả thi, giữ đúng 3 bước trong lúc chờ và áp dụng được lựa chọn trước hạn.

## D06 · Hợp đồng command, event và snapshot

GDD §10, §12.1, §14. `protocolVersion: 1`. Các ID và `requestId` ở dạng chuỗi, trong đó `requestId` là UUID do client tạo một lần cho mỗi thao tác. Thời gian dùng epoch milliseconds UTC. Danh tính gắn với phiên xác thực, room membership và quyền điều khiển được kiểm tra tại server. `turnNumber` và `expectedVersion` lấy từ state gần nhất.

```json
{"protocolVersion":1,"roomId":"room-1","matchId":"match-1","requestId":"2983d27f-495c-4e15-b360-9032c6ee7c83","turnNumber":4,"expectedVersion":17,"type":"ROLL_DICE","diceType":"DOUBLE"}
```

`CHOOSE_PATH` dùng cùng envelope với `pathId` và `selectionId` của cửa sổ hiện tại. Timer chọn nhánh dùng `selectionId` để tránh callback cũ áp dụng nhầm ở lần rẽ kế tiếp. `EMOTE` thuộc luồng hiển thị ngoài trạng thái gameplay, kiểm tra membership và không tăng `GameState.version`.

```json
{"ok":true,"requestId":"2983d27f-495c-4e15-b360-9032c6ee7c83","version":18}
```

```json
{"ok":false,"requestId":"2983d27f-495c-4e15-b360-9032c6ee7c83","code":"STALE_STATE","version":18}
```

Mã lỗi gồm `INVALID_PAYLOAD`, `UNSUPPORTED_PROTOCOL`, `UNSUPPORTED_COMMAND`, `FORBIDDEN`, `MATCH_ENDED`, `NOT_YOUR_TURN`, `INVALID_PHASE`, `STALE_STATE`, `DEADLINE_PASSED`, `SKILL_UNAVAILABLE`, `INVALID_PATH` và `REQUEST_ID_CONFLICT`. Kiểm tra quyền trước khi trả kết quả đã lưu. Khóa dedup là `(matchId, actorId, requestId)`. Retry cùng payload nhận ACK cũ ngay cả khi trận đã kết thúc. Dùng lại ID với payload khác nhận conflict. State đầu ra và kết quả dedup của command đã chấp nhận phải khôi phục được cùng nhau sau restart. Các yêu cầu bị từ chối do điều kiện thay đổi được đánh giá lại khi gửi một thao tác mới với ID mới.

- `game:event` gửi một batch cho mỗi lần commit state, với `{protocolVersion,roomId,matchId,version,events,state}`. `events` là danh sách kết quả có thứ tự như `DICE_ROLLED`, `PLAYER_MOVED`, `TILE_TRIGGERED`, `PLAYER_PROTECTED`, `PLAYER_FINISHED`, `TURN_CHANGED`. `state` là state công khai sau commit, gồm phase, version, lượt, deadline, vị trí, quyền dùng skill, lựa chọn nhánh và kết quả khi có. Board graph được gửi ở snapshot, cùng `mapSeed` và `mapVersion`. Giữ batch ngoài thông tin xác thực hoặc nội bộ RNG.
- `game:snapshot` gửi `{protocolVersion,roomId,matchId,version,state,board}` với dữ liệu đầy đủ để dựng lại trận; có ở `game:start` và sau yêu cầu `game:reconnect` đã xác thực. `room:state` là state lobby, tách khỏi version trận. DEMO HTTP có thể dùng cùng envelope/ACK.
- Client chỉ tiếp nhận đúng match. Bỏ batch có `version <= localVersion`. Batch kế tiếp có `version = localVersion + 1` thì cập nhật state, animation theo danh sách event. Nếu có gap, yêu cầu snapshot và tạm ngừng gửi command gameplay. Snapshot bằng hoặc mới hơn thay thế state và hủy animation cũ. Khi đã rehydrate, tiếp tục batch mới từ version đã nhận. ACK báo kết quả xử lý, UI đồng bộ từ batch/snapshot.

**Ca nghiệm thu** — Cùng ID và payload gửi hai lần chỉ nhận một lần thay đổi state. Từ local v17, gặp v19 thì lấy snapshot v20, bỏ v19 tới muộn và tiếp tục v21. Client khác match hoặc mất quyền không nhận dữ liệu từ endpoint này.

## D07 · Sao, mở khóa và thưởng Adventure

GDD §5.1, §6.1, §11.2, §17.4. Adventure MVP là một pawn chơi solo. Stage đầu tiên mở sẵn. Lần đầu thắng một stage sẽ mở stage tiếp theo trong thứ tự nội dung, kể cả khi chuyển world. Có thể chơi lại stage đã mở. Mỗi stage cấu hình `maxTurns`, `twoStarTurnLimit`, `threeStarMinRunCoins`, `firstWinGold`, `firstWinXp`, `repeatWinGold` và `repeatWinXp`. Ngưỡng hai sao phải nhỏ hơn hoặc bằng `maxTurns`. Người thiết kế stage xác nhận số coin mục tiêu đạt được trên map.

| Kết quả server xác nhận | Sao |
| --- | --- |
| Hết lượt hoặc bỏ trận mà chưa Exact Finish | 0 |
| Exact Finish, vượt ngưỡng lượt hai sao | 1 |
| Exact Finish trong hoặc đúng ngưỡng lượt hai sao | 2 |
| Đạt hai sao và `runCoins` đạt ngưỡng ba sao | 3 |

Tính lượt người chơi đã bắt đầu, gồm auto-roll và lượt về đích. Lưu `bestStars = max` và `bestWinTurns = min` độc lập qua các lần thắng. **Giả thuyết playtest cho stage đầu** — 24 lượt tối đa, 14 lượt cho hai sao, 2 `runCoins` cho ba sao, thưởng thắng đầu 30 Gold/20 XP, thắng lại 10 Gold/10 XP. Các stage sau có cấu hình riêng. Thua hoặc bỏ trận không cấp Gold/XP. `runCoins` dùng cho mục tiêu trong trận, Gold cấp theo bảng thưởng stage. Chốt kết quả, tiến trình, Gold và XP trong cùng transaction theo `matchId`. Khóa tiến trình stage để hai kết quả cùng lúc chỉ một trận nhận thưởng thắng đầu. `finish` chỉ trả kết quả server xác nhận.

**Ca nghiệm thu** — 14 lượt và 2 `runCoins` cho 3 sao, 15 lượt và 2 coin cho 1 sao. Thắng 3 sao ở 14 lượt, thắng lại 2 sao ở 12 lượt thì best là 3 sao và 12 lượt. Retry hoàn tất trận giữ nguyên Gold/XP đã nhận.

### Hành trình Adventure từ sảnh

Thung lũng Xanh và Vương quốc Băng thuộc cùng một hành trình được lưu trên server. Giao diện chỉ dựng bàn của vùng hiện tại. Lối đèo ở cuối thung lũng che điểm chuyển cảnh, rồi mở ra đầu vùng băng. Lối đèo không thêm ô chơi hoặc tiêu thêm bước. Nếu còn bước trong lượt, quân cờ đi tiếp ngay ở vùng mới. Phần thưởng qua vùng do server ghi một lần và lưu cùng tiến trình. Tải lại giữ vùng và vị trí đã lưu. Chỉ đích cuối Vương quốc Băng mở kết quả hành trình.

## D08 · Energy

GDD §7.2, §11.2, §12. **Giả thuyết playtest** — tài khoản mới có 10 Energy, tối đa 10, mỗi lần bắt đầu stage mất 1, hồi 1 mỗi 20 phút theo giờ server. Dưới cap, bảo toàn phần thời gian lẻ; khi chạm cap, bỏ thời gian dư. Tiêu từ trạng thái đầy bắt đầu chu kỳ hồi mới. Áp dụng hồi đã đến hạn trước khi kiểm tra đủ Energy. Multiplayer không tiêu Energy.

`start` kiểm tra quyền mở stage và thao tác theo khóa `(playerId, requestId)`. Ghi debit, ledger và bản ghi khởi tạo trận bền vững trong cùng transaction. Lỗi trước commit rollback tất cả. Nếu mạng hoặc runtime lỗi sau commit, retry cùng payload trả cùng match và tiếp tục khởi tạo từ bản ghi cũ. Giữ tối đa một trận Adventure chưa kết thúc cho mỗi người. Trận đã tạo nhưng người dùng bỏ không được hoàn Energy. Hai client đồng thời được xử lý nhất quán theo khóa ví/người chơi.

Khi mở lại Adventure, UI cho tiếp tục trận đang hoạt động hoặc gửi yêu cầu bỏ trận. Bỏ trận phải do người sở hữu yêu cầu, ghi `ABANDONED` một lần và giải phóng slot Adventure. Nếu trận đã kết thúc trước yêu cầu bỏ, trả kết quả cũ. Mất mạng tự nó không bỏ trận.

**Ca nghiệm thu** — 19:59 chưa hồi, 20:00 hồi 1. Hai lệnh tranh Energy cuối chỉ một lệnh thành công. Retry sau mất phản hồi không trừ lần hai. Lỗi trước commit không để lại trận hoặc debit.

## D09 · Reconnect và bot tiếp quản

GDD §2.3, §5.4, §10.5, §14. **Giả thuyết playtest** — trong Multiplayer, người chơi có 45 giây từ lúc server nhận mất kết nối. Timer lượt vẫn chạy. Chỉ reconnect xác thực thành công trước hạn mới kết thúc lần mất kết nối hiện tại, lấy snapshot mới nhất và khôi phục quyền ở phase còn hợp lệ. Kết nối hụt lần tiếp theo tạo cửa sổ mới từ lúc server phát hiện disconnect mới.

- Tới đúng hạn, hoặc chủ động bỏ trận, slot chuyển sang bot đến hết trận nếu vẫn còn người chơi thật kết nối hoặc còn quyền reconnect. Bot giữ pawn và số lượt skill còn lại, hành động ở phase hợp lệ tiếp theo với cùng luật. Các lệnh reconnect, timeout và đổi quyền đi qua cùng room owner. Người bị bot thay có thể xem kết quả cuối nếu vẫn có membership lịch sử.
- Khi tất cả người thật đã chủ động rời hoặc hết quyền reconnect, ghi `ABANDONED` một lần và dừng timer. Trận đã `FINISHED` trả trạng thái cuối và giữ kết quả. Lobby dùng quy tắc riêng ở D15. Adventure và demo khôi phục phiên theo match đang lưu; bot takeover và cửa sổ 45 giây của mục này áp dụng cho Multiplayer.

**Ca nghiệm thu** — Reconnect ở thời điểm dưới 45 giây nhận quyền hiện hành và snapshot. Từ đúng hạn không lấy lại quyền khi bot đã được phân công. Hai sự kiện tranh quyền ở cùng lượt không tạo roll thứ hai.

## D10 · Quick Match

GDD §5.3–5.4, §12, Phụ lục B. Một queue MVP, FIFO theo thời điểm join server, phá hòa bằng thứ tự ghi. **Giả thuyết playtest**. Đủ 4 người thật thì ghép ngay. Có 2–3 người và người chờ lâu nhất đạt 10 giây thì ghép tất cả người thật đang hợp lệ. Chỉ còn 1 người ở mốc 30 giây thì ghép thêm một bot để đủ 2 pawn. Ưu tiên người thật đã đợi tại thời điểm ghép. Sau ghép, chuyển thẳng vào trận.

Mỗi người có tối đa một entry hoặc một trận Multiplayer đang hoạt động. Join lặp trả cùng entry hoặc match. Claim các entry và ghi kết quả ghép theo một thao tác nguyên tử hoặc bản ghi reservation bền vững có thể retry. Cancel thắng trước reservation thì xóa entry. Sau reservation, cancel trả trạng thái ghép đang xử lý hoặc match đã tạo. Tạo trận theo ID reservation để retry không tạo hai trận. Energy giữ nguyên.

**Ca nghiệm thu** — 4 người trước mốc 10 giây ghép ngay. 2 người ở đúng 10 giây ghép với 2 pawn. Một người ở 30 giây ghép đúng 1 bot. Hai worker cạnh tranh không cấp cùng người cho hai trận.

## D11 · Shield Dice cho MVP

GDD §4.2–4.3, §15.1. Giữ Double ở D03, thêm **Shield Dice**. Trận MVP cấp mỗi slot một lần Double và một lần Shield, cùng định mức cho người và bot, độc lập tài khoản và cosmetic. `ROLL_DICE` với `diceType: "SHIELD"` thực hiện một roll 1–6 và cấp một Shield trước khi di chuyển. Khiên tồn tại tới khi chặn lần Trap đầu tiên có thể làm pawn lùi, kể cả Trap do Mystery, hoặc đến cuối trận. Khiên tối đa một charge. Shield vẫn tiêu lượt dùng nếu roll vượt đích, charge được giữ đến khi dùng. Timeout luôn roll Normal.

**Ca nghiệm thu** — Shield roll vào Trap thì không lùi và hết charge. Đáp Coin giữ charge. Retry và lệnh bị từ chối giữ đúng số lượt dùng. Kiểm tra hai slot người/bot có cùng cấp phát ban đầu.

## D12 · Tiêu chí closed beta

GDD §8, §15.4, §16, §17.4. Ma trận mục tiêu gồm Chrome, Edge và Firefox trên Windows, Safari trên macOS, Chrome trên Android thật và Safari trên iPhone thật. Dùng bản stable tại ngày kiểm thử, ghi OS, trình duyệt và model. Thiết bị cảm ứng ở tư thế dọc có thể đăng nhập và sẽ thấy lời nhắc xoay ngang khi vào game. Khi xoay dọc giữa trận, game chặn thao tác và vòng đời trận vẫn theo giờ server. Xoay ngang để tiếp tục. Mỗi nhóm chạy ít nhất một luồng Adventure hoàn chỉnh và một luồng Multiplayer có reconnect.

| Hạng mục | Ngưỡng nghiệm thu thử nghiệm |
| --- | --- |
| Tải staging | 100 kết nối đồng thời trong 15 phút, 20 phòng × 4 người và 20 người dùng luân phiên nghe kết quả Quick Match. Ghi cấu hình hạ tầng, workload và số mẫu |
| Realtime | p95 từ gửi roll hợp lệ đến nhận state ≤ 500 ms; p95 từ socket khôi phục đến snapshot ≤ 2 giây; p95 từ đủ điều kiện D10 đến có match ≤ 2 giây |
| Độ tin cậy | Tỷ lệ lỗi kỹ thuật dưới 1% trên các thao tác thử nghiệm, không phát hiện lệch state bền vững hoặc thưởng trùng. Chạy đủ §17.4, Adventure/Private Room/Quick Match và checkout shop Gold |
| Dữ liệu sản phẩm | Đo stage start/finish/fail, match start/finish, tỷ lệ disconnect, completion và retention D1/D7/D30 theo cohort đủ tuổi. Các chỉ số retention dùng để đánh giá beta khi đủ dữ liệu |

Baseline là staging một instance. Nếu beta chạy nhiều instance, cần qua `M33` trước khi mở beta và đo lại tải trên topology đó. Chỉ số tính trên client và server phải ghi rõ điểm bắt đầu/kết thúc. Tách lỗi kỹ thuật khỏi các từ chối nghiệp vụ dự kiến trong báo cáo.

**Ca nghiệm thu** — Báo cáo có kết quả cho từng browser/thiết bị, số mẫu và percentile, cùng bằng chứng cho các mục §17.4. Các ca chặn luồng chính có kết quả pass trước khi phát hành beta.

## D13 · Daily Quest

GDD §6.2, §11.2, §15.1, §16.2. Reset **00:00 UTC** theo server. UI hiển thị giờ reset hoặc đếm ngược theo giờ địa phương. Quest thuộc ngày UTC khi server chấp nhận hành động. Hai quest MVP dưới đây dùng Adventure, ngưỡng và thưởng là **giả thuyết playtest**.

| Quest | Tiến độ | Thưởng |
| --- | --- | --- |
| Tung dice 20 lần | Một roll hợp lệ do người chơi chủ động gửi, tính theo kết quả server. Auto-roll và bot không tăng tiến độ | 25 Gold |
| Thắng 2 trận Adventure | Hai matchId khác nhau đã được server xác nhận thắng. Chơi lại cùng stage vẫn tính | 50 Gold |

Claim chủ động trong ngày đã làm quest. Request claim mang `questId` và `periodId` để retry sau reset vẫn truy được kết quả đã ghi. Dedupe tiến độ theo ID event server. Ghi claim và cập nhật ví/ledger trong cùng transaction theo `(playerId, questId, periodId)`. Quest chưa đạt hoặc hết kỳ khi chưa claim không cấp thưởng.

**Ca nghiệm thu** — Sự kiện ngay trước và đúng 00:00 UTC vào hai kỳ khác nhau. Roll retry giữ nguyên tiến độ. Claim đồng thời chỉ thưởng một lần và retry claim cũ sau reset trả kết quả cũ.

## D14 · Shop cosmetic Gold trong MVP

GDD §6.3, §7.4, §11.2, §15.1, §15.4. `P01`–`P04` thuộc MVP trước closed beta. Mỗi nhóm Pawn/Dice/Board có một skin mặc định miễn phí và một SKU mua trực tiếp bằng Gold. Giá **giả thuyết playtest** lần lượt là 100 / 150 / 250 Gold theo Pawn / Dice / Board. Catalog trong server giữ giá và phiên bản hiển thị. Gem, IAP, ads và phần thưởng trả phí ngẫu nhiên thuộc phạm vi sau MVP hoặc đặc tả riêng.

Người chơi xác nhận theo giá đang hiển thị. Nếu giá đã thay đổi, server trả trạng thái giá mới để người chơi xác nhận lại. Server lấy giá từ catalog. Debit, ledger và ownership ghi nguyên tử theo requestId và khóa duy nhất của quyền sở hữu. Mua không tự equip. Người chơi trang bị riêng qua inventory. Cosmetic giữ nguyên stats, RNG và quyền dùng Skill Dice.

**Ca nghiệm thu** — Thiếu tiền hoặc giá thay đổi không tạo debit. Hai request mua cùng SKU chỉ tạo một ownership và một debit. Dice skin mới giữ kết quả roll với cùng fixture RNG.

## D15 · Private Room

GDD §5.3–5.4, §8, §12, §14. Lobby có `WAITING → STARTING → ACTIVE → CLOSED`. `ACTIVE` giữ liên kết đến trận bắt đầu. Người tạo là host. Thành viên vào bằng room code ở `WAITING`, giữ một slot và chỉ đổi ready của mình. Host được thêm/gỡ bot và gửi start. Bot sẵn sàng mặc định. Khi roster đổi, reset ready của người thật. Cần 2–4 pawn, tối thiểu một người thật và tất cả người thật đã kết nối, đã ready để start. Host + bot là tổ hợp hợp lệ. Khi start được chấp nhận, khóa roster và tạo một match. DB hoặc room owner tuần tự hóa start và leave. Nếu chưa commit tạo trận và start thất bại, mở lại `WAITING` với roster hiện hành.

Host rời trước start thì chuyển quyền cho thành viên thật còn ở phòng có thời điểm join sớm nhất, hòa thì theo slot. Nếu người được chuyển quyền đang trong thời gian giữ slot, người đó có thể reconnect trong hạn hoặc quyền chuyển tiếp khi hết hạn. Mất kết nối lobby giữ slot **30 giây** theo server, mốc thử nghiệm. Tới hạn xử lý như leave. Khi mất kết nối, hủy ready của slot để start không dùng xác nhận cũ. Phòng đóng khi hết người thật. Sau start, áp dụng D09; đóng lobby sau khi trận kết thúc hoặc bị bỏ. Energy không đổi.

**Ca nghiệm thu** — Non-host không start được. Host rời thì người đủ thứ tự nhận quyền. Host + bot chỉ tạo một trận khi gửi start hai lần. Start tranh với leave cho kết quả nhất quán với thứ tự server nhận.

## D16 · Progression mở rộng

GDD §5.1, §6.1–6.4, §15.1. MVP giữ stage progress, sao, XP, Daily Quest, thành tựu và Collection trang bị. Chọn 6 Achievement cho MVP, đo từ trận Adventure đã hoàn tất và lưu tiến trình. **Giả thuyết playtest** — tự cấp 50 Gold cho mỗi Achievement đúng một lần, khóa `(playerId, achievementId)`, lưu `unlockedAt` và `rewardedAt`. Danh sách thể hiện tiến độ và đã nhận, không có nút claim riêng cho Achievement.

| Achievement | Điều kiện |
| --- | --- |
| Về đích lần đầu | Có một trận thắng Adventure |
| Ba sao đầu tiên | Có ít nhất một stage với best 3 sao |
| Khám phá ba màn | Thắng 3 stage khác nhau |
| Hoàn thành world đầu | Thắng tất cả stage thuộc world đầu tiên của bộ nội dung MVP |
| Khám phá mười màn | Thắng 10 stage khác nhau |
| Mười hai sao | Tổng best stars của các stage đạt 12 |

Boss Stage vào bản mở rộng Adventure sau MVP. Daily Login và Weekly Quest vào bản cập nhật retention sau MVP. Collection Album vào bản mở rộng Collection sau MVP. Mỗi nhóm cần đặc tả riêng trước khi triển khai. Inventory, equip và các skin theo D14 giữ trong MVP.

**Ca nghiệm thu** — Replay cùng stage không tăng số stage đã thắng. Kết quả sao thấp hơn không giảm tổng best stars. Hai xử lý đồng thời chỉ thưởng một lần cho cùng Achievement.

## D17 · Nội dung Adventure và thành tựu v2

GDD §3.3, §5.1, §6.1–6.2, §16.2. Quyết định này được người dùng duyệt ngày 2026-12-10, theo khuyến nghị Q1–Q15 trong [phân tích](dice-rush-adventure-levels-achievements-analysis.md) (mục 8). D17 sửa D07 và D16 ở những điểm ghi dưới đây. D08 giữ nguyên.

**Soạn màn**
- **Q1:** Màn được soạn dưới dạng dữ liệu có kiểu trong `packages/game-config`, kèm CLI kiểm tra và đồng bộ vào DB. Sau MVP làm thêm tool xem và soạn chỉ dành cho dev, xuất ra JSON. Không làm editor cho người chơi.
- **Q13:** Tool soạn màn chỉ có trong bản build dev, cộng một flag staging cho nhóm thiết kế màn.
- **Q2:** Mỗi stage khai báo `layout.kind`, nhận giá trị `procedural` hoặc `authored`.
  - Chiến dịch MVP giữ board procedural, nhưng tham số theo từng stage: theme, độ dài, độ khó.
  - Board soạn tay dành cho màn đặc biệt hoặc boss.
  - Trận lưu kèm seed và phiên bản generator.
- **Q4:** MVP giữ 2 world, mỗi world thêm tối đa 2 stage. Theme khai báo trong dữ liệu.
- **Q6:** Độ khó là nhãn 1–5. Mỗi nhãn gắn với một dải tỷ lệ thắng mô phỏng, dùng làm cổng CI. Bot trong Adventure để sau MVP.
- **Q5, sửa D07:** Mở khóa theo điều kiện `unlock` ghi rõ trong dữ liệu. Mặc định là thắng stage trước, có thể thêm cổng sao cho world. Người chơi giữ nguyên quyền đã mở theo luật cũ.
- **Q15:** Giữ D08, mỗi lần bắt đầu stage trừ 1 Energy. Chưa có `energyCost` theo stage.

**Thành tựu**
- **Q3:** Journey có metric thành tựu riêng `JOURNEY_COMPLETED`. Sau này mới gộp Journey vào mô hình stage.
- **Q7:** Giữ cách tự cấp thưởng của D16, không có nút nhận. Màn kết quả hiển thị toast thành tựu vừa mở.
- **Q8, sửa D16:** Danh mục MVP có 10 nhóm thành tựu, xem tier ở Q9. Giữ 6 thành tựu Adventure, thêm các nhóm:
  - Collector: sở hữu N cosmetic;
  - Competitor: thắng N trận multiplayer;
  - Strategist: dùng N Skill Dice.

  Nhóm Lucky và Social để sau MVP.
- **Q9 (sửa ngày 2026-12-11, người dùng duyệt khi nghiệm thu PR 5):** Nội dung tier đưa vào MVP. Danh mục có 10 thẻ, gồm 17 định nghĩa thành tựu. Mỗi tier là một id riêng. 6 thành tựu cũ giữ nguyên id, target và 50 Gold, được xếp làm tier BRONZE.

  | Nhóm | BRONZE | SILVER | GOLD | DIAMOND |
  | --- | --- | --- | --- | --- |
  | `explorer-stars` | `twelve-stars` 12 sao | 20 sao, 100 Gold | 30 sao, 150 Gold + frame `starlight` | — |
  | `competitor-wins` | `competitor-wins-3` 3 trận | 10 trận, 100 Gold | 25 trận, 150 Gold | 50 trận, 250 Gold + frame `champion` |
  | `strategist-skill` | `strategist-skill-10` 10 lượt | 50 lượt, 100 Gold | 150 lượt, 150 Gold | — |

  Cơ chế thành tựu ẩn đã có, nhưng chưa có thành tựu ẩn nào. Khi chưa mở, tên, mô tả, category, phần thưởng và nhóm đều bị che. Thành tựu ẩn không được thuộc nhóm tier và không được thưởng frame. Các ngưỡng tier là giả thuyết, cần playtest.
- **Q10, sửa D16:** Thưởng Gold, riêng 1–2 thành tựu mốc lớn thưởng thêm avatar frame. Theo PR 5, đó là `starlight` và `champion`, gắn vào các tier mới để không đổi thưởng của thành tựu đã phát.
  - Bốn frame `plain`, `gold`, `jade`, `ice` vẫn miễn phí.
  - Frame thưởng phải sở hữu mới dùng được. Server trả 403 `FRAME_NOT_OWNED` nếu chưa sở hữu.
  - Người chơi đã sở hữu frame thì nhận 200 Gold quy đổi. Giá trị này là giả thuyết playtest, ghi ledger với reason `ACHIEVEMENT_FRAME_DUPLICATE`.
  - Gem vẫn hoãn theo D14.
- **Q11:** Định nghĩa thành tựu đặt trong code `game-config`, có version.
- **Q12:** Cấp hồi tố bằng hai cách: backfill khi deploy và reconcile ở sự kiện progression kế tiếp. `GET /achievements` không ghi dữ liệu.
- **Q14:** Giữ Weekly Quest đã có trong mã. Đây là lệch so với lịch của D16, được chấp nhận và không mở rộng thêm.

**Ca nghiệm thu:** theo ADV-LB-01…18 và ACH-01…17 trong tài liệu phân tích. Các ca gắn nhãn "chờ Q…" nay áp dụng theo lựa chọn ở trên. Ca `energyCost = 2` của ADV-LB-12 không áp dụng.
