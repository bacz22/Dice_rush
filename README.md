# Dice Rush

Dice Rush là trò đua cờ theo lượt. Mỗi ván mới sinh một đường đua trên server. Người chơi đăng nhập để vào sảnh, bắt đầu với Rừng Cổ Tích và Kỵ Sĩ Vàng, rồi tích vàng để mua skin và lưu trang bị.

## Chạy game cục bộ

Cần Node.js 20.19+ và pnpm 10.18.3 theo `package.json`. Chạy `pnpm --version` để kiểm tra. Nếu dùng Corepack, bật shim bằng `corepack enable pnpm` để cả Turbo và Playwright gọi đúng phiên bản pnpm trong các tiến trình con.

```sh
pnpm install --frozen-lockfile
pnpm db:generate
pnpm dev
```

Mở [Dice Rush trên localhost](http://localhost:5173). Web dùng proxy Vite tới NestJS ở cổng 3000. Tạo tài khoản hoặc đăng nhập, rồi tại sảnh chọn **Đấu với bot**, **Adventure** hoặc **Nhiều người**. Game cần PostgreSQL để đăng nhập, lưu vàng và trang bị. Nhấn **Trận mới** sẽ tạo tuyến khác, không cần đổi skin.

## PostgreSQL, Redis và Adventure

Khởi động Docker Desktop hoặc Docker Engine. Sao chép `.env.example` thành `.env` và dùng cấu hình phát triển cục bộ đó cho Prisma.

```sh
docker compose up -d --wait postgres redis
pnpm db:migrate
pnpm content:sync
```

`pnpm content:sync` ghi world và stage Adventure từ `packages/game-config/src/adventure.ts` vào DB. Lệnh kiểm tra nội dung trước khi ghi, chạy nhiều lần không đổi gì thêm. Stage bị bỏ khỏi cấu hình được ẩn bằng `enabled = false`, không bị xóa. `pnpm content:check` chỉ kiểm tra nội dung, không cần DB.

Khi đổi thứ tự world hoặc stage, sửa `sortOrder` và giữ nguyên `id` đã phát hành để tiến trình và lịch sử trận tiếp tục trỏ đến đúng stage.

Stage procedural có thể đặt `theme` và `length` riêng trong `layout`. Stage authored khai báo board cùng các `TILE_SLOTS` tùy chọn trong `layout.variation`. Tăng `board.version` khi sửa bàn authored hoặc các quy tắc biến thể của bàn.

Điều kiện `unlock` của màn và world dùng `STAGE_WON` theo ID màn hoặc `TOTAL_STARS_AT_LEAST` theo tổng sao tốt nhất từng màn, kể cả sao đã đạt ở màn retire. Người chơi cần đạt mọi điều kiện áp dụng. Stage không khai báo `unlock` dùng màn còn bật gần nhất phía trước. `unlock: []` mở màn khi đã đủ điều kiện của world. Chiến dịch có stage đang bật cần ít nhất một màn mà tài khoản mới có thể vào ngay.

Khi nâng cấp từ luật mở khóa D07, chạy migration sau khi API cũ đã ngừng cập nhật tiến trình Adventure. Đưa server hỗ trợ D17 vào hoạt động trước khi đồng bộ cấu hình mở khóa mới. Migration ghi nhận quyền hiện có theo D07. Mỗi lần đồng bộ tiếp theo lưu quyền đủ điều kiện trước khi áp dụng cấu hình mới.

Khi nâng phiên bản bộ sinh bản đồ, triển khai server và đồng bộ nội dung trong cùng đợt. Mỗi bản server chỉ tạo trận mới với phiên bản bộ sinh đi kèm.

Chạy `pnpm achievements:backfill` sau migration, `pnpm content:sync` và khi mọi server đã chạy bản hỗ trợ D17. Lệnh cấp các mốc còn thiếu từ tiến trình, quyền sở hữu và lịch sử trận đã lưu. Server cũng kiểm tra lịch sử ở sự kiện tiến trình kế tiếp nếu tài khoản chưa được xử lý. Có thể chạy lại lệnh sau khi gián đoạn. Hai luồng dùng cùng khóa sự kiện để chỉ tính mỗi sự kiện một lần và giữ nguyên phần thưởng đã cấp.

Competitor tính trận multiplayer thắng khi người chơi đã có ít nhất một lượt tung tay hợp lệ. Strategist tính các lượt dùng Skill Dice trong những chế độ lưu trận, gồm Adventure, Journey và multiplayer.

Truy cập `/api/health` trên cổng 3000 để kiểm tra server hoặc `/api/health/ready` để kiểm tra PostgreSQL và Redis. Nếu một dịch vụ hạ tầng dừng, endpoint readiness báo lỗi còn liveness vẫn có thể hoạt động.

Adventure có năm stage ở Thung lũng Xanh và năm stage ở Vương quốc Băng. Thắng stage mở chặng kế tiếp. Mỗi lần vào chặng sinh tuyến mới nhưng giữ nguyên mục tiêu sao, giới hạn lượt và cơ chế ô đặc biệt. Người chơi cũ đã mở quân Tàn Lửa vẫn giữ quyền sở hữu. Mức mặc định là 100 XP mỗi level. Daily Quest làm mới lúc 00:00 UTC theo giờ server.

## Multiplayer và Cửa hàng

- Vào `/multiplayer` sau khi đăng nhập. Trong **Phòng riêng**, người tạo chia sẻ mã cho người chơi khác. Khi tất cả đã sẵn sàng, chủ phòng bắt đầu trận. **Ghép trận nhanh** đưa người chơi đủ điều kiện thẳng vào trận. Multiplayer không trừ Energy.
- Đăng nhập và hoàn thành ván có tham gia để nhận vàng; người thắng nhận nhiều hơn. Khách chơi thử, người bỏ trận hoặc để máy tự chơi không tích vàng. Phần thưởng được ghi một lần cho mỗi trận.
- Vào **Cửa hàng** để xem mẫu và mua bằng vàng. Mở bảng **Túi đồ** ngay trong sảnh hoặc Cửa hàng rồi bấm **Trang bị**. Bộ đang trang bị sẽ dùng ở ván kế tiếp. Skin bản đồ đổi cảnh trên máy người chơi và giữ nguyên luật đua chung. Xem [cách tạo đường đua](docs/procedural-race.md).
- Cuộn bảng **Cửa hàng** để xem lần lượt Gacha, Tài nguyên, Pass và các skin mua trực tiếp. Liên kết từ Túi đồ mở phần skin và chọn sẵn vật phẩm.
- Nút **Nhiệm vụ** ở sảnh hiển thị tiến trình hai nhiệm vụ ngày. Bảng nổi chứa cả nhiệm vụ ngày và tuần. Nhiệm vụ tuần thử nghiệm yêu cầu 60 lượt tung thủ công trong Adventure để nhận 75 vàng và làm mới vào thứ Hai lúc 00:00 UTC.
- **Gacha** có banner Nhân vật và Xúc xắc, giá 150 vàng mỗi lượt hoặc 1.200 vàng cho 10 lượt. Mỗi vật phẩm trong banner có cơ hội bằng nhau. Vật phẩm trùng đổi thành 50 vàng.
- Bản thử nghiệm cho xem quảng cáo mô phỏng để nhận tối đa 3 xúc xắc mỗi lượt trong giới hạn ví, 3 lượt mỗi ngày UTC. Gói vàng thử cộng 1.200 vàng một lần cho mỗi tài khoản. VIP và Adventure Pass ghi nhận quyền sở hữu mô phỏng. VIP thêm nút tự tung và tốc độ trình diễn ×2 trong Adventure. Pass hiện lưu quyền sở hữu.
- Một server cục bộ có thể chạy Multiplayer với PostgreSQL dù Redis chưa chạy. Khi dùng nhiều server, bật `MULTIPLAYER_REQUIRE_REDIS=1` và trỏ mọi instance tới cùng Redis. Ca trình duyệt một instance không chứng minh kết quả nhiều instance.

## Trang quản trị

Trang `/admin` dùng một tài khoản quản trị duy nhất cấu hình qua biến môi trường của server. Đặc tả nằm ở [docs/dice-rush-admin-spec.md](docs/dice-rush-admin-spec.md).

1. Chạy `pnpm db:migrate` để tạo bảng `admin_sessions`, `admin_audit_logs` và cột khóa tài khoản.
2. Sinh hash mật khẩu (12–128 ký tự). Lệnh hỏi mật khẩu mà không hiện ký tự; cũng nhận mật khẩu qua stdin:

   ```sh
   pnpm admin:hash
   ```

3. Thêm vào `.env` của server: `ADMIN_EMAIL=ops@example.com` và `ADMIN_PASSWORD_HASH=scrypt$...` (giữ nguyên chuỗi; khi đặt qua shell hãy bọc trong nháy đơn vì có ký tự `$`).
4. Khởi động lại server rồi mở `/admin`.

Thiếu một trong hai biến, hoặc hash sai định dạng, thì mọi `/api/admin/*` trả 404 và server ghi một dòng cảnh báo; game vẫn chạy bình thường. Phiên quản trị hết hạn sau 8 giờ. Đăng nhập sai 5 lần trong 15 phút từ cùng IP sẽ bị khóa tạm; bộ đếm giữ trong bộ nhớ nên chỉ đúng với một instance server.

Khi server chạy sau reverse proxy, đặt `TRUST_PROXY` bằng số proxy phía trước (vd `TRUST_PROXY=1`) để IP trong audit và giới hạn đăng nhập lấy từ `X-Forwarded-For`. Mặc định không bật: server bỏ qua `X-Forwarded-For` và dùng địa chỉ kết nối. Lưu ý Vite dev proxy làm mọi yêu cầu có cùng IP `127.0.0.1`.

## Kiểm tra

```sh
pnpm typecheck
pnpm content:check
pnpm test
pnpm build
pnpm exec playwright install chromium
```

Playwright tự mở server và web thử nghiệm trên cổng 3100 và 5174. Phiên dev thông thường vẫn có thể chạy trên cổng 3000 và 5173.

Để chạy test Adventure và test giao dịch với PostgreSQL, tạo một lần DB kiểm thử riêng rồi chạy migration trên DB đó. Ví dụ PowerShell, với các container ở trên đã chạy:

```powershell
docker compose exec -T postgres createdb -U dice_rush dice_rush_test
$env:DICE_RUSH_TEST_DATABASE_URL = 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public'
$diceRushPreviousDatabase = $env:DATABASE_URL
try {
  $env:DATABASE_URL = $env:DICE_RUSH_TEST_DATABASE_URL
  pnpm db:migrate
  pnpm content:sync
} finally {
  $env:DATABASE_URL = $diceRushPreviousDatabase
}
pnpm test
pnpm test:e2e
```

Bỏ dòng `createdb` nếu DB kiểm thử đã tồn tại. Vitest bỏ qua các nhóm tích hợp PostgreSQL nếu biến `DICE_RUSH_TEST_DATABASE_URL` chưa được đặt.

### Kết quả thử Exact Finish

Chạy lại bằng `pnpm playtest:exact-finish`. Với 1.000 trận mô phỏng trên board mẫu, 948 trận có pawn về đích đúng và 52 trận hết giới hạn lượt. Trung bình mỗi trận có 12,63 lượt tính cả bot. Khi pawn cách đích tối đa ba cạnh, 3.043 trong số 4.171 lượt roll kết thúc ở cùng vị trí lúc bắt đầu. Có 656 trận gặp ít nhất một lượt như vậy.

Giữ Exact Finish cho Vertical Slice vì phần lớn trận vẫn kết thúc bằng việc về đích trong giới hạn 24 lượt. Tỷ lệ đứng yên gần đích là điểm cần đo trong playtest với người chơi. Mô phỏng sử dụng ưu tiên nhánh cố định và người chơi mô phỏng dùng Double ở lượt đầu, nên số liệu mô tả hành vi luật trên board mẫu.

## Tài liệu

- [Quyết định thiết kế D01–D17](docs/dice-rush-design-decisions.md)
- [Backlog triển khai](docs/superpowers/plans/2026-12-04-dice-rush-implementation.md)
