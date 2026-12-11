# Đặc tả trang quản trị Dice Rush (Admin v1)

- Trạng thái: phạm vi do người dùng chốt ngày **2026-12-11**. BA viết đặc tả, DEV triển khai.
- GDD v1.0 không có mục riêng cho admin. Đặc tả này suy ra từ các mục sau:
  - §14, dòng "Hack currency": wallet transaction, audit log và kiểm tra quyền.
  - §11.2: ledger lưu số nguyên, ví và ledger cập nhật trong cùng một transaction, có idempotency hoặc reference key.
  - §16, §16.1: KPI Match Completion và các analytics event. §16.2: theo dõi nguồn vào và nguồn ra của economy.
  - §10, §14.1: room và trận do server quyết định, mỗi room có một bên xử lý tại một thời điểm.
  - §17.4: Definition of Done của MVP.
- Mã đã đối chiếu:
  - `prisma/schema.prisma`
  - `apps/server/src/account/auth.service.ts`
  - `apps/server/src/wallet/wallet.service.ts`
  - `apps/server/src/multiplayer/match/multiplayer-match.service.ts`
  - `apps/server/src/adventure/adventure.service.ts`
  - `apps/server/src/multiplayer/multiplayer.gateway.ts`
  - `apps/server/src/telemetry/*`

## 1. Phạm vi

| Nhóm | Nội dung |
| --- | --- |
| A. Đăng nhập admin | Có đúng một tài khoản admin, cấu hình bằng biến môi trường của server. Session admin tách khỏi session người chơi. Mọi `/api/admin/*` đều yêu cầu session admin. |
| B. Người chơi | Tìm người chơi. Xem hồ sơ, ví, ledger, tiến trình Adventure, thành tựu và vật phẩm. Cộng hoặc trừ Gold để bồi hoàn. Khóa và mở khóa tài khoản. |
| C. Giám sát trận | Liệt kê room hoặc trận Multiplayer đang mở và trận Adventure đang chạy. Xem chi tiết. Buộc đóng trận bị kẹt. |
| D. Dashboard | Theo ngày UTC: số đăng ký và đăng nhập; số trận bắt đầu, hoàn thành và bỏ dở cùng tỷ lệ hoàn thành; tỷ lệ qua stage; tổng tiền phát ra và tiêu đi. |
| E. Audit log | Ghi mọi thao tác ghi của admin và mọi lần đăng nhập admin thất bại. Có màn hình xem audit. |

Phía web dùng route `/admin` trong `apps/web`, tải lười (lazy-load) và tách khỏi bundle của người chơi. Route này dùng router tự viết hiện có (`main.tsx`, `routes.ts`) và một hàm `request` riêng cho admin, gửi token admin.

## 2. Ngoài phạm vi đợt này

- Xem hoặc sửa cấu hình game (map, tile, reward, quest). Việc này hoãn theo quyết định ngày 2026-12-11.
- Nhiều tài khoản admin, phân quyền theo vai trò, 2FA, reset mật khẩu admin qua giao diện.
- Sửa tiến trình, thành tựu hoặc vật phẩm của người chơi. Nhóm B chỉ cho xem các mục này.
- Điều chỉnh ENERGY hoặc DICE (xem Q2), xóa tài khoản, đổi email, gửi thông báo cho người chơi, lên lịch Live Ops (§16.2).
- Export CSV và biểu đồ phức tạp. Dashboard chỉ cần bảng số và biểu đồ đơn giản.

## 3. Thay đổi dữ liệu đề xuất (đơn giản nhất)

1. **`User`**: thêm `bannedAt DateTime?` và `banReason String?`. Không thêm `role`, vì admin không phải là một `User`.
2. **`AdminSession`** (bảng mới): `id`, `tokenHash @unique`, `expiresAt`, `revokedAt?`, `createdAt`, `ip?`.
   - Token opaque. Server chỉ lưu hash, giống `AuthSession`.
   - TTL 8 giờ. Không có refresh token; hết hạn thì đăng nhập lại.
   - Không có khóa ngoại tới `User`.
   - Không tái dùng `AuthSession`, vì cột `playerId` của bảng này bắt buộc trỏ tới `User`.
3. **`AdminAuditLog`** (bảng mới): `id`, `action`, `targetType?`, `targetId?`, `note?`, `data Json?`, `ip?`, `createdAt`.
   - `action` nhận một trong các giá trị: `ADMIN_LOGIN_FAILED`, `ADMIN_LOGIN`, `WALLET_ADJUST`, `PLAYER_BAN`, `PLAYER_UNBAN`, `MATCH_FORCE_CLOSE`, `ROOM_FORCE_CLOSE`.
   - Đánh index trên `createdAt` và trên cặp (`targetType`, `targetId`).
   - Bảng chỉ cho thêm mới. Không có API sửa hoặc xóa.
4. **Ledger**: không đổi schema. Điều chỉnh tiền dùng `WalletTransaction` với các giá trị sau:
   - `reason = 'ADMIN_ADJUST'`, `currency = 'GOLD'`.
   - `referenceId` là idempotency key (UUID) do client admin sinh.
   - Ràng buộc duy nhất sẵn có `playerId_currency_reason_referenceId` và hàm `changeGold` đã bảo đảm không ghi lặp và không để số dư âm (`INSUFFICIENT_GOLD`, `LEDGER_REFERENCE_CONFLICT`).
   - Ghi chú lưu ở `AdminAuditLog.note`, vì ledger không có cột ghi chú.
5. **Biến môi trường**:
   - `ADMIN_EMAIL`.
   - `ADMIN_PASSWORD_HASH`: cùng định dạng scrypt với `account/credentials.ts`.
   - DEV cung cấp script nhỏ để sinh hash.

## 4. API đề xuất

Mọi route có tiền tố `/api/admin` và nhận header `Authorization: Bearer <adminToken>`, trừ `POST /login`. Mã lỗi theo dạng `{ code, message }` hiện có.

| Method | Path | Input | Output |
| --- | --- | --- | --- |
| POST | `/login` | `{ email, password }` | `{ token, expiresAt }`. Các lỗi: 401 `ADMIN_INVALID_CREDENTIALS`, 429 `ADMIN_LOGIN_LOCKED`, 404 `ADMIN_DISABLED` |
| POST | `/logout` | (không có) | 204 |
| GET | `/me` | (không có) | `{ email, expiresAt }` |
| GET | `/players?q=&cursor=` | `q` là email (khớp một phần), UUID (khớp chính xác) hoặc tên hiển thị (khớp một phần, không phân biệt hoa thường) | `{ items: [{ id, email, displayName, createdAt, bannedAt }], nextCursor }`, tối đa 20 mục mỗi trang |
| GET | `/players/:id` | (không có) | `{ profile (displayName, xp, avatarId, frameId), wallet (gold, energy, dice, vip), progress[], achievements[], cosmetics[], equipment[], bannedAt, banReason, activeSessions }` |
| GET | `/players/:id/ledger?cursor=` | (không có) | `{ items: [{ id, currency, amount, balance, reason, referenceId, createdAt }], nextCursor }`, sắp xếp mới nhất trước |
| POST | `/players/:id/wallet-adjustments` | `{ requestId (UUID), currency: 'GOLD', amount (số nguyên ≠ 0, \|amount\| ≤ 1.000.000), note (5–500 ký tự) }` | `{ balance, transactionId }` |
| POST | `/players/:id/ban` | `{ reason (5–500 ký tự) }` | `{ bannedAt, revokedSessions }` |
| POST | `/players/:id/unban` | `{ note }` | `{ bannedAt: null }` |
| GET | `/matches?kind=multiplayer\|adventure` | (không có) | Phần tử Multiplayer: `{ kind, id, roomId, roomCode, status, mode, players[], turnNumber, revision, deadlineAt, updatedAt, stale }`. Phần tử Adventure: `{ kind, id, playerId, stageId, status, turnNumber, deadlineAt, updatedAt, stale }`. Danh sách cũng gồm room `WAITING`/`STARTING` chưa có trận. |
| GET | `/matches/:kind/:id` | (không có) | Chi tiết: room, members (connected, isBot, disconnectUntil), `phase` của game, `result`, 20 batch gần nhất |
| POST | `/matches/:kind/:id/close` | `{ note (5–500 ký tự) }` | `{ status: 'ABANDONED' }` hoặc `{ roomStatus: 'CLOSED' }` |
| GET | `/dashboard?from=&to=` | Ngày UTC; mặc định 14 ngày gần nhất, tối đa 90 ngày | `{ days: [{ date, registered, loggedIn, matchesStarted, matchesCompleted, matchesAbandoned, completionRate, stagesStarted, stagesCompleted, stagePassRate, goldIssued, goldSpent, adminAdjust }], stages: [{ stageId, started, completed, passRate }] }` |
| GET | `/audit?action=&targetId=&cursor=` | (không có) | `{ items: [AdminAuditLog], nextCursor }`, sắp xếp mới nhất trước |

Trạng thái lấy theo mã hiện tại:

| Đối tượng | Trạng thái |
| --- | --- |
| `MultiplayerRoom.status` | `WAITING`, `STARTING`, `ACTIVE`, `CLOSED` |
| `MultiplayerMatch.status` | `ACTIVE`, `FINISHED`, `ABANDONED` |
| `AdventureMatch.status` | `ACTIVE`, `WON`, `LOST`, `ABANDONED` |

`stale = true` khi `deadlineAt < now − 60 giây` hoặc `updatedAt < now − 10 phút`. Hai ngưỡng này là giá trị đề xuất (Q4).

## 5. Tiêu chí nghiệm thu

### A. Đăng nhập admin (§14 "kiểm tra quyền")

- **AC-ADM-01**:
  - Given server có `ADMIN_EMAIL` và `ADMIN_PASSWORD_HASH` hợp lệ.
  - When admin gửi đúng email và mật khẩu tới `POST /api/admin/login`.
  - Then server trả token, tạo một bản ghi `AdminSession` và ghi audit `ADMIN_LOGIN`.
- **AC-ADM-02**:
  - Given thiếu `ADMIN_EMAIL` hoặc `ADMIN_PASSWORD_HASH`, hoặc hash sai định dạng.
  - When gọi bất kỳ `/api/admin/*` nào, kể cả `login`.
  - Then server trả 404 `ADMIN_DISABLED`.
  - Server vẫn khởi động bình thường, ghi một dòng log cảnh báo, và các API người chơi không bị ảnh hưởng.
- **AC-ADM-03**:
  - Given sai email hoặc sai mật khẩu.
  - When gửi yêu cầu đăng nhập.
  - Then server trả 401 với cùng một thông báo cho cả hai trường hợp, rồi ghi audit `ADMIN_LOGIN_FAILED` kèm IP. Audit không chứa mật khẩu.
- **AC-ADM-04** (rate limit):
  - Given cùng một IP đã đăng nhập sai 5 lần trong 15 phút.
  - When IP đó thử lần thứ 6, kể cả khi mật khẩu đúng.
  - Then server trả 429 `ADMIN_LOGIN_LOCKED` cho tới khi hết 15 phút tính từ lần sai đầu tiên trong cửa sổ.
  - Chỉ lần bị chặn **đầu tiên** trong mỗi cửa sổ khóa ghi audit `ADMIN_LOGIN_FAILED` (`reason = LOCKED`, kèm IP và thời điểm hết khóa). Các lần bị chặn sau đó trong cùng cửa sổ chỉ trả 429, không ghi thêm audit, để IP đang bị khóa không làm tràn bảng audit.
  - Các yêu cầu đăng nhập song song cũng không vượt được giới hạn: mỗi lần thử giữ chỗ một lần sai trước khi kiểm tra mật khẩu và hoàn lại khi đăng nhập đúng.
- **AC-ADM-05**:
  - Given không có token, token sai, token hết hạn, token đã logout, hoặc token của **người chơi**.
  - When gọi `/api/admin/*` (trừ `login`).
  - Then server trả 401.
  - Ngược lại, token admin bị từ chối ở mọi API người chơi.
- **AC-ADM-06**:
  - Given admin đã logout hoặc phiên đã quá 8 giờ.
  - When admin mở `/admin`.
  - Then web hiện màn hình đăng nhập, không hiện dữ liệu cũ.
- **AC-ADM-07**:
  - Given người dùng thường mở web ở bất kỳ route người chơi nào.
  - When trang tải xong.
  - Then không có chunk JS nào của admin được tải; chunk admin chỉ được tải khi điều hướng tới `/admin`.

### B. Người chơi (§11.2, §14)

- **AC-ADM-10**:
  - Given có người chơi với email `a@x.com`, tên "Rồng Vàng" và id U.
  - When admin tìm `a@x`, tìm "rồng", hoặc tìm U.
  - Then cả ba lần tìm đều trả về người chơi đó. Từ khóa 1 ký tự trả 400.
  - Khi không có từ khóa (rỗng hoặc chỉ khoảng trắng), API trả danh sách toàn bộ người chơi, mới nhất trước, phân trang bằng cursor. Màn Người chơi tự tải danh sách này khi mở (người dùng yêu cầu ngày 2026-12-11).
- **AC-ADM-11**:
  - Given người chơi U.
  - When admin mở chi tiết.
  - Then màn hình hiện đúng hồ sơ, số dư `gold/energy/dice` như `GET /api/wallet` của người chơi đó, tiến trình theo stage (sao, lượt tốt nhất), thành tựu, vật phẩm đang sở hữu và đang trang bị.
  - Ledger phân trang, mới nhất trước, với đúng `reason` và `balance` sau giao dịch.
- **AC-ADM-12**:
  - Given U có 100 Gold.
  - When admin gửi điều chỉnh `+50` kèm ghi chú hợp lệ và requestId R.
  - Then ví còn 150 Gold.
  - Có đúng một `WalletTransaction` (`GOLD`, `ADMIN_ADJUST`, `referenceId = R`, `amount = 50`, `balance = 150`) được ghi trong cùng transaction với ví.
  - Có một audit `WALLET_ADJUST` chứa ghi chú, số tiền và số dư trước/sau.
- **AC-ADM-13** (idempotency):
  - Given điều chỉnh R đã thành công.
  - When gửi lại R với cùng số tiền.
  - Then server trả 200 với cùng số dư, không ghi ledger mới và không ghi audit mới.
  - When gửi R với số tiền khác.
  - Then server trả 409 `LEDGER_REFERENCE_CONFLICT`, số dư không đổi.
- **AC-ADM-14** (không âm):
  - Given U có 30 Gold.
  - When admin trừ `-50`.
  - Then server trả 409 `INSUFFICIENT_GOLD`. Số dư, ledger và audit đều không đổi.
- **AC-ADM-15** (validate):
  - Given ghi chú thiếu hoặc ngắn hơn 5 ký tự, `amount` bằng 0, không phải số nguyên, hoặc vượt giới hạn, `currency` khác `GOLD`, hoặc requestId không phải UUID.
  - When gửi yêu cầu.
  - Then server trả 400 và không ghi gì.
- **AC-ADM-16** (khóa):
  - Given U đang có 2 phiên đăng nhập và đang kết nối socket.
  - When admin khóa U kèm lý do.
  - Then `User.bannedAt` được đặt và cả hai `AuthSession` có `revokedAt`.
  - Mọi API có token cũ trả 401.
  - Socket của U nhận `auth:expired` rồi bị ngắt trong vòng 5 giây.
  - Audit ghi `PLAYER_BAN`.
- **AC-ADM-17**:
  - Given U đang bị khóa.
  - When U đăng nhập đúng mật khẩu hoặc gọi refresh.
  - Then server trả 403 `ACCOUNT_BANNED` (refresh có thể trả 401).
  - Server không tạo session mới và không ghi telemetry `USER_LOGIN`.
- **AC-ADM-18**:
  - Given U đang bị khóa.
  - When admin mở khóa kèm ghi chú.
  - Then `bannedAt` và `banReason` được xóa, U đăng nhập lại được, audit ghi `PLAYER_UNBAN`.
  - Khóa một tài khoản đang bị khóa, hoặc mở khóa một tài khoản không bị khóa, trả 409 và không ghi audit.
- **AC-ADM-19**:
  - Given id người chơi không tồn tại.
  - When gọi bất kỳ API `/players/:id` nào.
  - Then server trả 404 `PLAYER_NOT_FOUND`.

### C. Giám sát trận (§10, §14.1, D06, D09)

- **AC-ADM-20**:
  - Given có một room `WAITING`, một trận Multiplayer `ACTIVE`, một trận Adventure `ACTIVE` và các trận đã kết thúc.
  - When admin mở danh sách.
  - Then danh sách chỉ gồm room hoặc trận chưa kết thúc. Mỗi dòng có `deadlineAt`, `updatedAt` và cờ `stale` đúng theo ngưỡng ở mục 4.
- **AC-ADM-21**:
  - Given một trận đang chạy.
  - When admin mở chi tiết.
  - Then màn hình hiện thành viên (người hoặc bot, trạng thái kết nối), lượt hiện tại, `revision` hoặc `version`, và các batch gần nhất.
  - Thao tác xem không làm thay đổi trạng thái trận.
- **AC-ADM-22** (đóng trận Multiplayer):
  - Given trận M đang `ACTIVE`.
  - When admin buộc đóng kèm ghi chú.
  - Then, trong cùng transaction và dưới cùng khóa room (`SELECT … FOR UPDATE` trên `multiplayer_rooms`) mà luồng command đang dùng:
    - `phase` của game và `MultiplayerMatch.status` chuyển thành `ABANDONED`, `result = { status: 'ABANDONED', reason: 'ADMIN_CLOSED' }`.
    - Room chuyển `CLOSED` với `revision + 1`.
    - Mọi member chuyển `active = false`.
    - Telemetry ghi `MATCH_ABANDONED`.
    - **Không** có `WalletTransaction` `MULTIPLAYER_RACE_REWARD` nào được tạo.
    - Audit ghi `MATCH_FORCE_CLOSE`.
- **AC-ADM-23**:
  - Given người chơi đang mở room của M qua socket.
  - When M bị buộc đóng.
  - Then mỗi socket trong kênh room nhận `room:closed { roomId }` trong vòng 5 giây.
  - Command gửi sau đó bị từ chối, không bị xử lý.
  - `GET /reward` của trận trả `{ gold: 0 }`.
- **AC-ADM-24** (đóng trận Adventure):
  - Given trận Adventure A đang `ACTIVE`.
  - When admin buộc đóng.
  - Then `status = ABANDONED`.
  - Không có `ADVENTURE_WIN`, `ADVENTURE_PARTICIPATION` hay XP, và `AdventureProgress` không đổi.
  - Telemetry ghi `STAGE_FAILED` với `reason = ABANDONED`.
  - Audit ghi `MATCH_FORCE_CLOSE`.
  - Client đang chơi A nhận lỗi hoặc snapshot kết thúc ở lần gọi kế tiếp.
- **AC-ADM-25** (trận đã kết thúc hoặc race):
  - Given trận đã `FINISHED`, `WON`, `LOST` hoặc `ABANDONED`, hoặc trận vừa kết thúc tự nhiên trong lúc admin gửi lệnh.
  - When admin buộc đóng.
  - Then server trả 409 `MATCH_NOT_ACTIVE` và không đổi kết quả hay phần thưởng đã phát. Nếu admin gửi lại sau khi đóng thành công, server cũng trả 409 `MATCH_NOT_ACTIVE`.
- **AC-ADM-26**:
  - Given room `WAITING` hoặc `STARTING` chưa có trận.
  - When admin đóng room.
  - Then room chuyển `CLOSED`, member chuyển `active = false`, socket nhận `room:closed`, audit ghi `ROOM_FORCE_CLOSE`.
  - Mã phòng không còn dùng để tham gia được.

### D. Dashboard (§16, §16.1, §16.2, §17.4)

- **AC-ADM-30**:
  - Given có telemetry `USER_REGISTERED` và `USER_LOGIN` trong khoảng ngày đã chọn.
  - When admin mở dashboard.
  - Then mỗi ngày UTC hiện số người đăng ký và số người chơi riêng biệt đã đăng nhập.
  - Các số này khớp với cách đếm của `summarizeTelemetry`.
- **AC-ADM-31**:
  - Given có `MATCH_STARTED`, `MATCH_COMPLETED` và `MATCH_ABANDONED`.
  - When admin xem dashboard.
  - Then mỗi ngày hiện ba số đếm theo `matchId` riêng biệt và `completionRate = completed / started`. Ngày có `started = 0` hiện "—", không hiện 0% hay NaN.
- **AC-ADM-32**:
  - Given có `STAGE_STARTED` và `STAGE_COMPLETED`.
  - When admin xem dashboard.
  - Then dashboard hiện tỷ lệ qua stage theo ngày và theo `stageId`.
- **AC-ADM-33**:
  - Given có các `WalletTransaction` trong khoảng ngày đã chọn.
  - When admin xem dashboard.
  - Then mỗi ngày và mỗi currency hiện các tổng sau:
    - `issued`: tổng `amount > 0`.
    - `spent`: tổng trị tuyệt đối của `amount < 0`.
    - `ADMIN_ADJUST`: tách riêng, không gộp vào `issued` hay `spent`.
  - Mọi giá trị đều là số nguyên.
- **AC-ADM-34**:
  - Given `from > to`, khoảng ngày dài hơn 90 ngày, hoặc định dạng ngày sai.
  - When gọi dashboard.
  - Then server trả 400.
  - Với 90 ngày dữ liệu, server phản hồi trong 2 giây ở dữ liệu thử nghiệm closed beta (D12).

### E. Audit (§14 "audit log")

- **AC-ADM-40**: mỗi lệnh ghi thành công ở các nhóm B và C ghi đúng một bản ghi audit, trong **cùng transaction** với thay đổi. Nếu thay đổi rollback thì không có audit.
- **AC-ADM-41**:
  - Given có nhiều bản ghi audit.
  - When admin mở màn hình audit.
  - Then danh sách sắp xếp mới nhất trước, lọc được theo `action` và `targetId`, và phân trang được.
  - Không có API sửa hoặc xóa audit.
- **AC-ADM-42**: audit và log không bao giờ chứa mật khẩu, token hay hash token.

## 6. Ca biên tổng hợp

| Ca | Hành vi mong đợi | AC |
| --- | --- | --- |
| Biến môi trường admin chưa cấu hình | Admin tắt (404); game vẫn chạy | AC-ADM-02 |
| Brute-force đăng nhập | 5 lần sai trong 15 phút từ cùng IP thì khóa 15 phút; bộ đếm giữ trong bộ nhớ, chấp nhận vì chỉ có một instance (Q5) | AC-ADM-04 |
| Trừ quá số dư | 409 `INSUFFICIENT_GOLD`, không ghi gì | AC-ADM-14 |
| Bấm gửi hai lần hoặc mạng retry | Cùng requestId thì cùng kết quả | AC-ADM-13 |
| Đóng trận đã kết thúc, hoặc trận kết thúc đúng lúc admin đóng | 409, kết quả gốc giữ nguyên | AC-ADM-25 |
| Khóa người chơi đang trong trận Multiplayer | Socket bị ngắt; ghế của người đó theo luồng mất kết nối và bot tiếp quản của D09; trận không bị đóng | AC-ADM-16, Q3 |
| Khóa người chơi đang trong trận Adventure | Trận giữ `ACTIVE` tới khi hết hạn theo luồng hiện có, hoặc admin đóng thủ công | Q3 |
| Token người chơi gọi API admin | 401 | AC-ADM-05 |

## 7. Phụ thuộc

- `AuthService.login` và `refresh` cần kiểm tra `bannedAt`.
- Gateway cần một hàm ngắt socket theo `playerId` và một hàm phát `room:closed` cho cả kênh room. Hiện `room:closed` chỉ được gửi cho từng socket khi gặp lỗi `FORBIDDEN` hoặc `ROOM_NOT_FOUND`.
- Bước buộc đóng cần dùng lại khóa room và đường `persist` của `MultiplayerMatchService` và `AdventureService`, để telemetry và luật không thưởng nhất quán.
- Dashboard dựa trên `TelemetryEvent` và `WalletTransaction`. Không thêm event mới.
- Cần một migration Prisma cho `User.bannedAt`, `User.banReason`, `AdminSession` và `AdminAuditLog`.

## 8. Giả định và câu hỏi mở

- **Q1**: GDD §11.2 định nghĩa currency là `GOLD | GEM | ENERGY` và có `balanceBefore`/`balanceAfter`. Mã hiện tại dùng `GOLD | ENERGY | DICE` và một cột `balance` (số dư sau giao dịch). Đặc tả theo mã; số dư trước giao dịch được lưu trong audit.
- **Q2**: chỉ cho điều chỉnh GOLD. Có cần bù ENERGY hoặc DICE không? Hai loại này có trần hồi phục (D08) và cần quyết định có cho vượt trần hay không.
- **Q3**: khi khóa tài khoản, có tự động đóng trận Adventure hoặc Multiplayer đang chạy của người chơi đó không? Đề xuất: không tự đóng.
- **Q4**: ngưỡng `stale` là 60 giây sau `deadlineAt` hoặc 10 phút không cập nhật. Đây là giá trị đề xuất.
- **Q5**: rate limit giữ trong bộ nhớ. Nếu chạy nhiều instance thì cần chuyển sang DB hoặc Redis.
- **Q6**: trận Adventure bị admin đóng có hoàn lại Energy (`ADVENTURE_START`) không? Đề xuất: không hoàn tự động; admin tự bù bằng Gold nếu cần.
- **Q7**: dashboard theo ngày UTC, giống `telemetry-report.ts`. Nếu cần theo giờ Việt Nam (UTC+7) thì cần quyết định thêm.

## 9. Giới hạn đã biết (v1)

- `room:closed` khi buộc đóng chỉ xóa subscription của socket trên instance đang xử lý lệnh admin. Socket trên instance khác vẫn nhận sự kiện qua adapter Redis, nhưng tới lần poll kế tiếp mới thấy room `CLOSED`; mọi command sau đó vẫn bị từ chối vì member đã `active = false`.
- Dashboard tải telemetry của cả khoảng ngày rồi tổng hợp trong bộ nhớ bằng `summarizeTelemetry`; chỉ phần ledger được tổng hợp bằng SQL. Khi dữ liệu vượt quy mô closed beta, cần chuyển sang aggregate SQL.
- Xem chi tiết người chơi đọc ví qua `readWallet` dưới khóa người chơi, giống `GET /api/v1/wallet`. Thao tác xem vì thế có thể ghi bản ghi hồi Energy/Dice và chờ khóa ngắn của người chơi đó.
