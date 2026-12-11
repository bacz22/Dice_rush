# Phân tích: Trình xây dựng màn Adventure và Hệ thống thành tựu

Vai trò: BA · Ngày: 2026-12-10 · Nhánh: `codex/dice-rush-update` (commit `c71e57b`)
Yêu cầu gốc: "tôi muốn làm chức năng xây dựng các màn chơi cho phần adventure và hệ thống các thành tựu".

Nguồn đã đối chiếu: `DICE_RUSH_GDD_v1.0.docx` (đọc toàn bộ đoạn văn và bảng bằng `python-docx`, §1–§17 và Phụ lục A–B), `docs/dice-rush-design-decisions.md` (D01–D16), `docs/superpowers/plans/2026-12-04-dice-rush-implementation.md`, mã và kiểm thử hiện tại.

Tài liệu này chỉ phân tích. Chưa có quyết định nào ở mục 8 được coi là đã chốt.

---

## 0. Cấu trúc repo và lệnh hiện có

- Monorepo pnpm + Turborepo: `apps/server` (NestJS + Prisma), `apps/web` (React + R3F/Vite), `packages/{game-config,game-rules,shared-types}`, `prisma/` (schema + 9 migration), `e2e/` (Playwright), `scripts/`.
- Script gốc (`package.json`): `dev`/`build`/`typecheck` (turbo), `test` = `vitest run` (gom `apps/**` và `packages/**` theo `vitest.config.ts`), `test:e2e` = `playwright test`, `playtest:exact-finish`, `db:generate` = `prisma generate`, `db:migrate` = `prisma migrate deploy`.
- Test DB thật cần `DICE_RUSH_TEST_DATABASE_URL` (vd. `apps/server/test/adventure-postgres.test.ts:11`). Nếu thiếu biến này, các test đó bị bỏ qua.
- Hiện chưa có script nào để kiểm tra, mô phỏng hoặc đồng bộ nội dung màn chơi.

---

## 1. Hiện trạng mã

### 1.1 Màn chơi Adventure (level)

**Đã có**

| Thành phần | Bằng chứng | Ghi chú |
| --- | --- | --- |
| Định nghĩa world/stage dạng tuple trong code | `packages/game-config/src/adventure.ts:3-17` (10 stage: 5 `green`, 5 `ice`), `:19-32` | Mỗi tuple gồm `[title, description, seed, maxTurns, twoStarTurnLimit, threeStarMinRunCoins, firstWinGold, firstWinXp]`. `repeatWinGold/Xp` gán cứng bằng 10 (`:30`). Ice được xoay tọa độ bằng code (`:27`). `ice-4` có version 2 gán cứng (`:26`) |
| Sinh board từ seed | `packages/game-config/src/index.ts:73-98` (`createDemoBoard`) | Mọi stage đều dùng chung một khung 22+6 node; chỉ 8 slot tile đổi theo seed (`variantSlots`) |
| Kiểm tra hợp lệ board | `packages/game-config/src/index.ts:13-62` (`validateBoard`) | Kiểm tra ID trùng, start/finish, DAG, khả năng đi tới đích, node rẽ nhánh phải là Normal, `tileConfig` |
| Lưu DB | `prisma/schema.prisma:135-166` (`AdventureWorld`, `AdventureStage` với `board Json`, `mapVersion`, các ngưỡng sao và thưởng) | Không có cột theme, độ khó, điều kiện mở khóa, chi phí Energy hay trạng thái bật/tắt |
| Đưa nội dung vào DB | `prisma/migrations/20261204140000_adventure_mvp/migration.sql:239-250` (INSERT viết tay), `20261204141500_balance_crystal_gate/migration.sql` (UPDATE board `ice-4`) | Mỗi lần sửa nội dung phải viết tay một migration SQL. `adventure-postgres.test.ts:47-54` khẳng định dữ liệu DB bằng `adventureWorlds` |
| Tiến trình, sao, mở khóa | `apps/server/src/adventure/adventure-domain.ts:14-37`; `adventure.service.ts:131-137, 299-316` | Sao tính theo D07. Mở khóa tuyến tính trên thứ tự toàn cục: stage N mở khi stage N-1 có `wins>0` |
| API | `adventure.controller.ts:12-72`: `GET worlds`, `GET stages/:id`, `POST stages/:id/start` (có `requestId`), `GET matches/active|:id|:id/updates`, `POST matches/:id/commands|finish|abandon` | Khớp GDD §12 và có thêm các endpoint cho trận |
| Thưởng thắng | `adventure.service.ts:303-316` | Gold qua `changeGold` có khóa `(playerId, currency, reason, referenceId)` (`schema.prisma:116`). XP tăng trực tiếp trên `playerProfile` |
| Kiểm thử nội dung | `packages/game-rules/test/adventure-content.test.ts:36-48` | Mô phỏng 150 seed để chứng minh mỗi stage có đường đạt 3 sao, nhưng chạy trên `stage.board` (`:13`) |
| UI | `apps/web/src/adventure/AdventureHub.tsx:59-70` (gọi là `legacyMap`), `Screens.tsx` (`StageList`), `AdventureGoals.tsx:16-21` (mục tiêu 1–3 sao) | Màn chọn world/stage nằm ở `/adventure`. Luồng chính từ sảnh là Journey |
| Hành trình (Journey) | `journey.service.ts:44-63`, `packages/game-config/src/journey.ts:6-34` | Ghép cứng `green-1` và `ice-1` (`journey.service.ts:49`) thành một bàn hai vùng. Mỗi người chơi có một journey (`schema.prisma:204`, `playerId @unique`) |

**Phát hiện quan trọng**

1. **Board đã soạn không được dùng khi chơi thật.** `adventure.service.ts:141-146` thay `stage.board` bằng `createProceduralRaceBoard(stage.worldId === 'ice' ? 'frost' : 'forest', 'standard', seed, { campaign: true })` và chỉ giữ lại `id` và `tileConfig`. Hệ quả:
   - Kiểm thử "đạt được 3 sao" (`adventure-content.test.ts:13`) và test Postgres (`adventure-postgres.test.ts:39`, `createBoard: (authored) => authored`) đều kiểm tra board đã soạn, không kiểm tra board người chơi thực sự gặp.
   - `mapVersion` trả cho client (`stageDto`, `adventure.service.ts:53-56`) là version của board đã soạn, không phải `proceduralRaceVersion = 2` (`procedural-race.ts:9`).
   - Các cột `seed`, `nodes` và `edges` của stage trong DB chỉ còn tác dụng với Journey.
2. **Theme gán cứng theo `worldId`** (`adventure.service.ts:142`). Web có 8 theme hình ảnh (`apps/web/src/board-media/style-catalog.ts:65-70`: forest, canyon, frost, ember, dragon, future, journey, tet), nhưng các theme này được chọn bằng cosmetic board skin phía client, không theo stage.
3. **Mục tiêu sao bị khóa vào ba trường cố định** (`adventure-domain.ts:3-10, 14-24`): giới hạn lượt và số `runCoins`. Chưa có kiểu "nhiệm vụ phụ" tổng quát như GDD §5.1 gợi ý.
4. **Mở khóa tuyến tính theo vị trí** (`adventure-domain.ts:34-37`) đúng với quyết định đã duyệt **D07** ("lần đầu thắng một stage sẽ mở stage tiếp theo trong thứ tự nội dung, kể cả khi chuyển world"), nên đây không phải khiếm khuyết. Điểm cần lưu ý chỉ phát sinh khi trình soạn màn cho phép chèn hoặc đổi thứ tự stage: cách tính theo vị trí có thể làm người chơi mất quyền vào stage đã mở (rủi ro R2). Mọi đề xuất đổi luật mở khóa đều là đổi D07 và cần duyệt (M11, Q5).
5. **Chưa có công cụ soạn màn nào**: không có editor, CLI validate, seed script hay mô phỏng cân bằng. Không có vai trò admin (không tìm thấy `admin` hoặc `role` trong `apps/server/src`).

### 1.2 Thành tựu

**Đã có**

| Thành phần | Bằng chứng | Ghi chú |
| --- | --- | --- |
| Danh mục 6 thành tựu trong code | `apps/server/src/progression/policy.ts:24-31` | `first-finish`, `three-star`, `three-stages`, `first-world`, `ten-stages`, `twelve-stars`; khớp D16 |
| Thưởng cố định | `policy.ts:33` (`achievementReward = 50`) | Chỉ có Gold. Không có tier hay cosmetic |
| Tính tiến độ | `policy.ts:35-45`, `progression.service.ts:90-97` | Tính lại từ `AdventureProgress` mỗi lần đọc và không lưu tiến độ. `first-world` lấy "world có `sortOrder` nhỏ nhất" trong DB |
| Mở khóa và cấp thưởng | `progression.service.ts:67-79` (`recordWin`) | Chỉ chạy khi thắng stage Adventure (`adventure.service.ts:324`). `createMany ... skipDuplicates` + ledger `reason='ACHIEVEMENT'`, `referenceId=<achievementId>` bảo đảm idempotent |
| Lưu trữ | `schema.prisma:235-244` (`PlayerAchievement`: `unlockedAt`, `rewardedAt` không null) | Không có cột tiến độ, tier hay version định nghĩa |
| API | `progression.controller.ts:30-35` (`GET /api/v1/achievements`), `progression.service.ts:44-55` | Trả `{id,name,description,progress,target,rewardGold,unlockedAt,rewardedAt}`. Không có endpoint claim (D16: tự cấp) |
| UI | `apps/web/src/adventure/Screens.tsx:161-185` (`AchievementScreen`), `achievement-dialog.css`, `lobby-preview/LobbyPreview.tsx:450-456` (dialog ở sảnh), `AdventureHub.tsx:66,257` | Có danh sách, thanh tiến độ, "x/y đã mở" và "Đã cộng vào ví". Chưa có toast khi mở khóa, nhóm, tier hay ẩn |
| Kiểm thử | `apps/server/test/progression-policy.test.ts`, `account-progression-db.test.ts:305-318`, `e2e/achievements-lobby.spec.ts`, `e2e/hub-menus.spec.ts` | Có ca "trả thưởng đúng một lần" |

**Còn thiếu hoặc lệch**

1. **Chỉ có nguồn sự kiện Adventure stage.** Journey (luồng chính từ sảnh) cố ý không ghi `AdventureProgress` và không mở thành tựu (`journey-postgres.test.ts:130-131`; `journey.service.ts:156-161` chỉ gọi `recordQuestWin`). Multiplayer chỉ cộng Gold (`apps/server/src/multiplayer/match/multiplayer-match.service.ts:355-370`) và không gọi progression. Vì vậy các nhóm Competitor, Social, Strategist, Lucky và Collector trong GDD §6.2 chưa có dữ liệu nguồn.
2. **Không cấp hồi tố.** Thành tựu chỉ được đánh giá trong `recordWin`. Nếu thêm định nghĩa mới, người chơi đã đủ điều kiện chỉ nhận được ở lần thắng kế tiếp.
3. **Chưa phát telemetry `ACHIEVEMENT_UNLOCKED`** (GDD §16.1); `telemetry.ts:7-15` không có kiểu sự kiện này.
4. **Định nghĩa thành tựu nằm cứng trong server**, trái với hướng "điều chỉnh reward/quest qua config" ở GDD §16.2. Client không dùng chung được định nghĩa.
5. Khung avatar (`ProfileFrame`, `schema.prisma:58-63`) hiện cho chọn tự do (`account/profile-update.ts:23-24`), chưa có khái niệm sở hữu. Muốn dùng frame làm phần thưởng thì phải thêm ownership.

---

## 2. Đối chiếu GDD

| Mục GDD | Nội dung liên quan |
| --- | --- |
| §1.2, §1.3 | "Collection & Progression: thế giới, màn chơi, thành tựu…"; "tile, map theme và obstacle được cấu hình hóa để tạo màn mới mà không viết lại engine" |
| §2.3 | Adventure có thể chơi cùng bot hoặc solo. Giới hạn tổng lượt cấu hình theo map |
| §3.1–3.4 | 5 tile MVP; Hybrid = Fixed Layout + Procedural Variation; server lưu `mapSeed` và `mapVersion`; `BoardMapConfig` có `variationRules` |
| §5.1 | World, Stage (mục tiêu chính + nhiệm vụ phụ), Star 1–3, Boss Stage, Reward (Gold, XP, vật phẩm, fragment, tiến độ achievement) |
| §5.2 | 6 world gợi ý: Green Valley, Ice Kingdom, Lava World, Candy Land, Sky Island, Dark Forest |
| §6.1 | Theo dõi World (stage mở khóa, số hoàn thành), Stage (best star, best turn, số lần hoàn thành), Achievement (tiến độ, trạng thái nhận thưởng, thời điểm mở khóa) |
| §6.2 | Nhóm Explorer, Lucky, Collector, Competitor, Strategist, Social; tier Bronze/Silver/Gold/Diamond; thưởng Gold, title, avatar frame, cosmetic; tránh thưởng sức mạnh trong Ranked |
| §7.1–7.4 | Gem có nguồn "achievement giới hạn"; Energy 1/stage; guardrail không bán sức mạnh |
| §8 | Adventure Map gồm world selector, stage nodes, star progress, reward preview. Có màn Achievement |
| §9.3, §14 | Server-authoritative cho reward; chống giả mạo phần thưởng; idempotency |
| §11, §11.1–11.2 | Bảng `worlds, stages, board_maps, board_tiles, tile_effects`; `achievements, player_achievements, player_statistics`; Stage tham chiếu Board Map; map config có version; mọi giao dịch có idempotency key |
| §12 | `GET /adventure/worlds`, `GET /adventure/stages/:id`, `POST …/start`, `POST /adventure/matches/:id/finish`, `GET /achievements` |
| §15.1 | MVP: Adventure 2 world, 10–12 stage; Achievement 5–10 |
| §15.2 | Post-MVP: event system đầy đủ, nhiều Skill Dice và tile phức tạp |
| §16.1–16.2 | `STAGE_*`, `ACHIEVEMENT_UNLOCKED`; quản lý map theo version; reward qua config; feature flag |
| §17.2 | Hybrid map; Adventure Energy |
| §17.4 | Chơi trọn stage và lưu tiến trình; nhận Gold/XP đúng một lần; không tự khai báo thắng |
| Phụ lục B | Câu hỏi về thời lượng trận và Energy ảnh hưởng tham số màn |

**Mục GDD không đối chiếu được hoặc GDD chưa đặc tả** (không phải do thiếu tệp):

- §3.4 chỉ nêu tên `BoardNode`, `BoardEdge` và `VariationRule`, không định nghĩa chi tiết. Cấu trúc `VariationRule` chưa có nguồn để đối chiếu.
- §5.1 không định nghĩa cơ chế Boss Stage hay danh mục "nhiệm vụ phụ".
- §6.2 không nêu ngưỡng tier, điều kiện cụ thể của Lucky/Strategist/Social hay mô hình nhận thưởng (tự cấp hay bấm nhận).
- §11 chỉ liệt kê tên bảng, không có cột.
- §12 không có endpoint nhận thưởng thành tựu hay quản trị nội dung.
- GDD không đề cập editor màn chơi (dev-only, admin hay người chơi). Khuyến nghị ở mục 3 dựa trên §1.3 và §16.2.

---

## 3. Phạm vi đề xuất và khuyến nghị cách soạn màn

### 3.1 Các phương án soạn màn

| PA | Mô tả | Ưu | Nhược |
| --- | --- | --- | --- |
| A | **Data-driven trong `packages/game-config`**: mỗi màn là một bản ghi TS/JSON có kiểu, kèm CLI `content:validate`/`content:simulate` và bước đồng bộ vào DB sinh tự động | Review qua Git, có version, chạy được trong CI, dùng chung type cho server/web/test, khớp §1.3 và §16.2. Công sức thấp nhất | Người soạn phải sửa file; chưa xem trực quan được |
| B | A + **trình xem/soạn dev-only** trong web (route chỉ có ở build dev hoặc sau feature flag) để dựng board, xem 3D, chạy mô phỏng sao rồi **xuất JSON** về PA A | Thiết kế màn nhanh, thấy ngay; không đổi mô hình bảo mật production | Cần thêm UI; phải giữ cho tool không lọt vào bundle production |
| C | **Admin CMS**: nội dung lưu trong DB, sửa qua API admin và có hiệu lực ngay | Live-ops không cần deploy | Cần vai trò admin, audit, publish/rollback và kiểm tra trên server. Hiện chưa có hạ tầng nào cho các phần này |
| D | **Editor cho người chơi (UGC)** | Tăng nội dung | Cần moderation, chống lạm dụng phần thưởng, chia sẻ và lưu trữ. Ngoài phạm vi GDD v1.0 |

**Khuyến nghị**: MVP làm **PA A** (bắt buộc), rồi **PA B** ngay sau MVP hoặc khi người thiết kế màn cần (chỉ xuất JSON, không ghi DB). C để sau khi có live-ops (§16.2, §15.2). D không làm.

### 3.2 Bàn chơi trong định nghĩa màn

Hiện có xung đột giữa GDD (§3.3, layout cố định + biến thể) và mã (procedural hoàn toàn theo world). Đề xuất kiểu hợp nhất cho trường `layout`:

- `{ kind: 'procedural', generator, length, options, generatorVersion }`: một công thức sinh board, giữ cách làm hiện tại (mỗi lần chơi một layout mới).
- `{ kind: 'authored', board, variation? }`: layout soạn tay theo §3.3. Phần `variation` chọn tile cho các slot theo seed, như `createDemoBoard` đã làm.

Server **phải** tạo board từ `layout` của stage. Bỏ nhánh `worldId === 'ice'` cứng. Kiểm thử mô phỏng phải chạy trên đúng loại board mà runtime dùng. Chọn loại nào cho chiến dịch MVP là câu hỏi Q2.

### 3.3 MVP và sau MVP

| Hạng mục | MVP (§15.1, §17.4) | Sau MVP (§15.2) |
| --- | --- | --- |
| Định nghĩa màn | `StageDefinition` có kiểu; 2 world, 10–12 stage; theme, độ khó (nhãn + tham số), mục tiêu sao, thưởng, điều kiện mở khóa (mặc định giữ luật tuyến tính D07). Mỗi lần start trừ 1 Energy theo D08 | Boss Stage, mục tiêu phụ tùy biến, bot trong Adventure, event stage |
| Công cụ | CLI validate + simulate + sinh migration/seed idempotent; test CI | Trình xem/soạn dev-only (PA B); admin CMS (PA C) |
| Runtime | Server dựng board từ `layout`; lưu `stageVersion` và `mapVersion` thật vào trận | `variationRules` mở rộng (obstacle/shortcut bật tắt) |
| Thành tựu | **Mặc định theo D16 đã duyệt**: 6 thành tựu đo từ trận Adventure, tự cấp 50 Gold, không có nút claim; chuyển định nghĩa sang config, thêm hồi tố, telemetry và toast khi mở. **Chỉ khi người dùng duyệt đổi D16 (M13, Q8/Q10)**: mở rộng lên 8–10 thành tựu với Collector, Competitor và avatar frame | Tier Bronze→Diamond, title/frame/cosmetic, Lucky/Social, thành tựu ẩn, Gem |

---

## 4. Tiêu chí nghiệm thu

Quy ước: "server" là API NestJS có thẩm quyền; "CI" là `pnpm test`. Ca có dấu (*) phụ thuộc vào quyết định ở mục 8.

### 4.1 Trình xây dựng màn (ADV-LB)

- **ADV-LB-01** (§3.3, §3.4, §1.3) Given một định nghĩa stage có board với edge treo, start trùng finish hoặc có chu trình, When chạy `content:validate` hoặc `pnpm test`, Then lệnh thất bại và báo đúng `stageId` cùng lý do; không có migration hay seed nào được sinh.
- **ADV-LB-02** (§5.1, D07) Given stage có `twoStarTurnLimit > maxTurns` hoặc ngưỡng xu ba sao lớn hơn tổng số ô Coin có thể đạt, When validate, Then thất bại với mã lỗi ngưỡng sao.
- **ADV-LB-03** (§5.1, §17.1) Given một stage hợp lệ, When `content:simulate` chạy N seed cố định trên **chính board runtime** dựng từ `layout`, Then có ít nhất một chiến lược đạt 3 sao, và tỷ lệ thắng hoặc số lượt trung vị nằm trong dải độ khó khai báo. **Phụ thuộc Q6**: trước khi Q6 chốt dải số theo độ khó, CI chỉ bắt buộc vế "có ít nhất một chiến lược đạt 3 sao"; vế dải tỷ lệ thắng chỉ được bật sau khi Q6 có quyết định.
- **ADV-LB-04** (§3.3, §9.3) Given stage `layout.kind = 'authored'`, When người chơi `POST /adventure/stages/:id/start`, Then node và edge trong snapshot khớp board đã soạn (cộng biến thể theo seed của trận) và `mapVersion` trong snapshot bằng version khai báo.
- **ADV-LB-05** (§3.3) Given stage `layout.kind = 'procedural'` với theme `frost`, When start, Then board được sinh bằng generator và theme của stage (không suy ra từ `worldId`), và `mapVersion` bằng `generatorVersion`.
- **ADV-LB-06** (§3.3, §10.5) Given cùng `layout`, seed và version, When dựng board hai lần, Then hai board giống hệt nhau. Given gửi lại start với cùng `requestId`, Then nhận lại cùng trận và cùng board, Energy chỉ bị trừ một lần.
- **ADV-LB-07** (§11, §16.2) Given bộ nội dung version K, When chạy bước đồng bộ nội dung hai lần liên tiếp trên cùng DB, Then lần hai không thay đổi gì và dữ liệu world/stage trong DB bằng config. Given config **đổi thứ tự** hai stage trong cùng world (hoặc đổi `sortOrder` world), When sync, Then sync hoàn tất trong một transaction, không vi phạm `@@unique([worldId, sortOrder])` hay `AdventureWorld.sortOrder @unique`, và thứ tự trong DB khớp config. Given một stage bị bỏ khỏi config nhưng đã có `AdventureProgress` hoặc `AdventureMatch`, When sync, Then stage được **retire** (`enabled = false`) chứ không bị xóa; tiến trình, ledger và lịch sử trận vẫn còn.
- **ADV-LB-08** (§11.2 "map config có version", §16.2) Given một trận đang chạy trên stage version 1, When deploy stage version 2, Then trận đó tiếp tục và kết thúc theo board, ngưỡng sao và thưởng của version 1; trận mới dùng version 2.
- **ADV-LB-09** (§5.1, §6.1, §12) Given stage yêu cầu "đã thắng stage X" và người chơi chưa thắng X, When start, Then server trả 403 `STAGE_LOCKED`, không trừ Energy và không tạo trận.
- **ADV-LB-10** (*Q5, đổi D07) (§6.1, §16.2) Given người chơi đã mở hoặc đã chơi stage S, When chèn stage mới trước S trong thứ tự nội dung, Then S vẫn mở với người chơi đó.
- **ADV-LB-17** (*Q5, đổi D07) (§6.1, §16.2) Given người chơi đã mở stage S theo luật D07 (đã thắng stage liền trước), When deploy luật mở khóa mới khắt khe hơn cho S (vd. thêm `TOTAL_STARS_AT_LEAST`), Then S vẫn mở với người chơi đó; luật mới chỉ áp dụng cho stage họ chưa mở.
- **ADV-LB-18** (§6.1, §16.2, D16) Given stage X nằm giữa chuỗi và bị retire (`enabled = false`), When người chơi xem danh sách và start, Then X không hiện và start trả 404; stage kế tiếp X mở theo stage còn bật gần nhất phía trước (người đã có quyền thì giữ quyền). Thành tựu `ten-stages` và `first-world` vẫn giữ trạng thái đã mở; với người chưa mở, `first-world` tính trên các stage đang bật của world đó, còn `ten-stages` vẫn đếm cả stage đã retire mà người chơi đã thắng trước đó.
- **ADV-LB-11** (§5.1, §7.1, §17.4) Given thưởng thắng đầu và thắng lại khai báo trong định nghĩa stage, When server xác nhận thắng lần đầu rồi thắng lại, Then Gold/XP lần lượt bằng giá trị thắng đầu và thắng lại; gọi lại `finish` không cấp thêm.
- **ADV-LB-12** (§7.2, D08) Given người chơi có 0 Energy, When start một stage đã mở, Then server trả 409 `INSUFFICIENT_ENERGY` (mã hiện tại ở `apps/server/src/wallet/wallet.service.ts:82`), không tạo trận, không ghi ledger và số dư không đổi. Mỗi lần start trừ đúng 1 Energy theo D08. `energyCost` khác 1 theo từng stage là **đề xuất đổi D08** (M12, Q15); nếu được duyệt, thêm ca: stage có `energyCost = 2`, người chơi có 1 Energy thì nhận cùng mã 409 và không có thay đổi nào.
- **ADV-LB-13** (§9.3, §14) Given client gửi body start có thêm `board`, `maxTurns` hoặc `rewards`, When start, Then server **bỏ qua** các trường đó (giữ hành vi hiện tại: `start` chỉ đọc `requestId`, `adventure.service.ts:115`), trận được tạo từ cấu hình phía server, và snapshot không chứa giá trị client gửi lên.
- **ADV-LB-14** (§8) Given người chơi mở Adventure Map, When tải `GET /adventure/worlds`, Then mỗi stage hiển thị trạng thái khóa/mở, best stars, nhãn độ khó, mục tiêu 1–3 sao và preview thưởng lấy từ API; stage bị tắt không xuất hiện.
- **ADV-LB-15** (§12) Given `stageId` không tồn tại hoặc đang tắt, When `GET /adventure/stages/:id` hoặc start, Then trả 404 và không trừ Energy.
- **ADV-LB-16** (*Q1, PA B) Given build production, When truy cập route trình xem/soạn màn, Then route không tồn tại và mã của tool không có trong bundle production.

### 4.2 Thành tựu (ACH)

- **ACH-01** (§6.2, §12, §15.1) Given người chơi đã đăng nhập, When `GET /api/v1/achievements`, Then nhận mọi thành tựu đang bật (5–10 cho MVP), mỗi mục có `id, name, description, category, target, progress ≤ target, reward, status, unlockedAt`. Không có Bearer token thì nhận 401.
- **ACH-02** (§6.1, §16.1) Given tiến độ một thành tựu đang ở `target-1`, When server xác nhận sự kiện đủ điều kiện (vd. thắng stage), Then trong cùng transaction có đúng một bản ghi `player_achievements` với `unlockedAt`, đúng một ledger thưởng, và một telemetry `ACHIEVEMENT_UNLOCKED`.
- **ACH-03** (§11.2, §14) Given hai lần hoàn tất trận chạy đồng thời và cả hai đều đủ điều kiện cho cùng thành tựu, When cả hai commit, Then chỉ có một bản ghi mở khóa và một giao dịch ví với `reason = 'ACHIEVEMENT'`, `referenceId = <achievementId>` (khóa duy nhất `(playerId, currency, reason, referenceId)`, `schema.prisma:116`).
- **ACH-04** (§9.3, §14) Given client gửi request có trường `progress` hoặc `unlocked`, When gọi bất kỳ endpoint thành tựu nào, Then server không thay đổi tiến độ. Không có endpoint nào nhận tiến độ do client khai báo.
- **ACH-05** (§10.4) Given server ghi nhận một sự kiện đếm (roll, dùng Skill Dice, thắng multiplayer) với `eventKey`, When cùng sự kiện đó được xử lý lại (retry hoặc replay), Then bộ đếm không tăng thêm.
- **ACH-06** (§6.1, D16) Given người chơi thắng lại một stage đã thắng hoặc thắng với số sao thấp hơn, When cập nhật tiến độ, Then số stage đã thắng không tăng và tổng best stars không giảm.
- **ACH-07** (§16.2) Given một định nghĩa thành tựu mới được deploy và người chơi đã thỏa điều kiện trước đó, When chạy reconcile hoặc backfill (khi deploy, hoặc ở sự kiện progression kế tiếp, theo Q12), Then thành tựu được mở và thưởng được cấp đúng một lần.
- **ACH-08** (*Q7) (§6.1, §11.2) Nếu chọn mô hình bấm nhận: Given thành tựu ở trạng thái `CLAIMABLE`, When `POST /achievements/:id/claim` với `requestId`, Then thưởng được cấp một lần và trạng thái thành `CLAIMED`. Retry cùng `requestId` trả biên nhận cũ. Thành tựu chưa đạt trả 409 `NOT_COMPLETED`; `id` lạ trả 404; dùng cùng `requestId` cho payload khác trả 409 `REQUEST_ID_CONFLICT`.
- **ACH-09** (§6.2, §7.4) Given một định nghĩa thành tựu thưởng Skill Dice, Energy trong Ranked hoặc vật phẩm tăng sức mạnh, When validate nội dung, Then CI thất bại.
- **ACH-10** (*Q10) (§6.3) Given thưởng là một cosmetic người chơi chưa sở hữu, When thành tựu mở, Then quyền sở hữu được ghi một lần và vật phẩm không tự trang bị. Nếu người chơi đã sở hữu vật phẩm đó, áp dụng quy tắc thay thế đã chốt (vd. đổi sang Gold).
- **ACH-11** (*Q9) (§6.2) Given nhóm thành tựu có tier Bronze/Silver/Gold, When tiến độ vượt ngưỡng Silver, Then Bronze và Silver cùng mở còn Gold vẫn khóa. Mỗi tier là một `AchievementDefinition` có `id` riêng (vd. `competitor-wins-bronze`), nên có một bản ghi `player_achievements` và một giao dịch `referenceId = <id của tier>`. Hai tier dùng chung một bộ đếm `PlayerStat` theo `metric`.
- **ACH-12** (§8, §16.1) Given trận Adventure kết thúc và có thành tựu vừa mở, When client nhận kết quả `finish`, Then payload kết quả có `unlockedAchievements` và màn kết quả hiển thị thông báo. Danh sách thành tựu sau khi tải lại khớp với dữ liệu server.
- **ACH-13** (*Q8, đổi D16) (§5.3, §6.2) Given trận multiplayer kết thúc `FINISHED` có người thắng là người thật, When server chốt kết quả, Then chỉ người thắng tăng bộ đếm Competitor. Trận `ABANDONED` và bot không tạo tiến độ. Chỉ số Social chỉ tăng khi Private Room có từ 2 người thật trở lên.
- **ACH-14** (*Q3) (§5.1) Given người chơi hoàn thành Journey, When server ghi `JOURNEY_MAP_COMPLETED`, Then tiến độ thành tựu cập nhật theo quy tắc đã chốt ở Q3. Nếu Q3 chọn "không tính", hành vi hiện tại phải được ghi rõ trong mô tả thành tựu.
- **ACH-15** (*Q9) (§6.2) Given thành tựu ẩn chưa mở, When `GET /achievements`, Then API không lộ tên hoặc điều kiện thật; UI hiển thị placeholder.
- **ACH-16** (*Q8, đổi D16) (§10.4, §14) Given trận multiplayer đã chuyển `ACTIVE → FINISHED` và đã ghi tiến độ Competitor, When việc chốt trận chạy lại (retry sau lỗi mạng, deadline worker, hoặc hai instance cùng xử lý), Then bộ đếm không tăng lần hai. Việc ghi tiến độ chỉ xảy ra trong cùng transaction với bước chuyển trạng thái (điều kiện `row.status === 'ACTIVE'` hiện ở `apps/server/src/multiplayer/match/multiplayer-match.service.ts:343`), và `PlayerStatEvent` dùng `eventKey = matchId`.
- **ACH-17** (*Q8, đổi D16) (§14, §14.1) Given một trận multiplayer có 2–4 người thật cùng kết thúc, đồng thời một người trong đó đang mua shop hoặc chốt Adventure, When server ghi Gold, bộ đếm và thành tựu cho từng người, Then các khóa hàng người chơi được lấy theo một thứ tự ổn định (khóa room trước, sau đó người chơi sắp xếp theo `playerId` như `awardGold` đang làm ở `multiplayer-match.service.ts:362-363`), và không có deadlock hay giao dịch bị hủy trong kiểm thử chạy song song.

---

## 5. Mô hình dữ liệu đề xuất

### 5.1 Type định nghĩa nội dung (`packages/game-config`, dùng chung type qua `shared-types`)

```ts
type VisualTheme = 'forest' | 'canyon' | 'frost' | 'ember' | 'dragon' | 'future' | 'journey' | 'tet';
type Difficulty = 1 | 2 | 3 | 4 | 5;

type VariationRule =                                   // GDD §3.3–3.4
  | { kind: 'TILE_SLOTS'; slotNodeIds: string[]; tilePool: TileKind[] }   // tổng quát hóa createDemoBoard
  | { kind: 'TOGGLE_EDGE'; edgeId: string; chance: number };              // sau MVP (shortcut bật/tắt)

type StageLayout =
  | { kind: 'procedural'; generator: 'race'; theme: RaceTheme; length: RaceLength;
      options: { campaign: true }; generatorVersion: number }
  | { kind: 'authored'; board: Board; variation: VariationRule[] };

type StarRule =
  | { kind: 'FINISH' }
  | { kind: 'TURNS_AT_MOST'; value: number }
  | { kind: 'RUN_COINS_AT_LEAST'; value: number };     // mở rộng sau MVP: NO_TRAP, USE_SKILL…

type RewardBundle = { gold: number; xp: number; cosmeticId?: string };

type UnlockRule =
  | { kind: 'STAGE_WON'; stageId: string }
  | { kind: 'TOTAL_STARS_AT_LEAST'; value: number }
  | { kind: 'ACCOUNT_LEVEL_AT_LEAST'; value: number };

interface StageDefinition {
  id: string;                    // ổn định, vd. 'green-3'
  worldId: string;
  sortOrder: number;
  contentVersion: number;        // tăng khi đổi luật/thưởng/board
  enabled: boolean;
  title: string; description: string;
  theme: VisualTheme;
  difficulty: Difficulty;
  layout: StageLayout;
  maxTurns: number;
  tileConfig: BoardTileConfig;
  dice: { double: number; shield: number };     // theo D03/D11
  stars: [StarRule, StarRule, StarRule];        // 1★, 2★, 3★ (tích lũy)
  rewards: { firstWin: RewardBundle; repeatWin: RewardBundle };
  unlock: UnlockRule[];                         // rỗng = mở sẵn
  energyCost?: number;                          // CHỈ khi Q15 duyệt đổi D08; nếu không, server luôn trừ 1 (D08, spendEnergy)
}

interface WorldDefinition {
  id: string; title: string; description: string; sortOrder: number;
  theme: VisualTheme; unlock: UnlockRule[]; stages: StageDefinition[];
}

type AchievementMetric =
  | 'ADVENTURE_DISTINCT_STAGES_WON' | 'ADVENTURE_TOTAL_BEST_STARS' | 'ADVENTURE_ANY_STAGE_3_STARS'
  | { kind: 'WORLD_COMPLETED'; worldId: string }           // thay "world đầu tiên theo sortOrder"
  | 'JOURNEY_COMPLETED' | 'MANUAL_ROLLS' | 'SKILL_DICE_USED'
  | 'MULTIPLAYER_WINS' | 'PRIVATE_ROOM_MATCHES_WITH_FRIEND' | 'COSMETICS_OWNED';

interface AchievementDefinition {
  id: string; version: number; enabled: boolean;
  category: 'EXPLORER' | 'LUCKY' | 'COLLECTOR' | 'COMPETITOR' | 'STRATEGIST' | 'SOCIAL';
  groupId?: string; tier?: 'BRONZE' | 'SILVER' | 'GOLD' | 'DIAMOND';
  name: string; description: string; hidden: boolean; sortOrder: number;
  metric: AchievementMetric; target: number;
  reward: { gold?: number; gem?: number; cosmeticId?: string; frameId?: string; titleId?: string };
}
```

Kiểm tra bắt buộc (ADV-LB-01/02, ACH-09): ID duy nhất; `validateBoard` cho board đã soạn; `stageId` trong `unlock` phải tồn tại và không tạo vòng; ngưỡng sao đơn điệu; `energyCost ≥ 1` nếu trường này được duyệt; reward không âm và không thuộc loại tăng sức mạnh; `cosmeticId` có trong catalog.

### 5.2 Prisma đề xuất

Nguyên tắc:

- **Một nguồn sự thật cho luật stage.** Runtime (start, tính sao, thưởng, mở khóa, `GET worlds/stages`) chỉ đọc `AdventureStage.definition` (bản `StageDefinition` đã validate). Các cột cũ `board`, `mapVersion`, `maxTurns`, `twoStarTurnLimit`, `threeStarMinRunCoins`, `firstWinGold`, `firstWinXp`, `repeatWinGold`, `repeatWinXp` trở thành bản sao do bước sync ghi từ cùng định nghĩa. Không code nào được đọc chúng. Một migration sau sẽ bỏ các cột này. Trận đang chạy tiếp tục đọc snapshot `stage` trong `AdventureMatch.game` (`adventure.service.ts:153`), không đọc lại bảng stage.
- **Migration cộng thêm, chạy được trên DB đã có dữ liệu.** Mọi cột mới trên bảng đã có dòng đều nullable hoặc có default. Ràng buộc NOT NULL chỉ thêm ở migration sau, khi backfill đã xong.

```prisma
model AdventureWorld {            // thêm
  theme          String?                  // bước 1 nullable; backfill green→forest, ice→frost; bước 3 NOT NULL
  contentVersion Int     @default(1)
  unlock         Json    @default("[]")
}

model AdventureStage {            // thêm
  definition     Json?                    // NGUỒN DUY NHẤT runtime đọc; bước 1 nullable, bước 2 backfill, bước 3 NOT NULL
  contentVersion Int     @default(1)
  enabled        Boolean @default(true)   // retire thay cho xóa
  // difficulty, energyCost, theme, unlock nằm trong definition; không thêm cột riêng để tránh nguồn thứ hai
}

model AdventureMatch {            // thêm; luôn nullable vì trận cũ không có dữ liệu này
  stageVersion   Int?
  mapVersion     Int?
  mapSeed        BigInt?
}

model AdventureStageUnlock {      // chỉ cần nếu Q5 chọn lưu quyền mở (giữ quyền cũ; đổi D07)
  playerId   String
  stageId    String
  unlockedAt DateTime
  @@id([playerId, stageId])
  @@map("adventure_stage_unlocks")
}

model PlayerStat {                // MÔ HÌNH BỘ ĐẾM DUY NHẤT (GDD §11 player_statistics); mỗi metric một dòng, dùng chung cho mọi tier
  playerId  String
  metric    String
  value     Int      @default(0)
  updatedAt DateTime @updatedAt
  @@id([playerId, metric])
  @@map("player_statistics")
}

model PlayerStatEvent {           // chống đếm trùng (ACH-05, ACH-16), theo mẫu QuestEvent
  playerId String
  metric   String
  eventKey String                 // vd. matchId, `${matchId}:${version}`
  @@id([playerId, metric, eventKey])
  @@map("player_stat_events")
}

model PlayerAchievement {         // sửa; khóa vẫn là (playerId, achievementId), mỗi tier một achievementId riêng
  definitionVersion Int       @default(1)
  unlockedAt        DateTime
  rewardedAt        DateTime?          // giữ luôn có giá trị theo D16; chỉ để null nếu Q7 đổi sang bấm nhận
  claimRequestId    String?   @db.Uuid // chỉ dùng khi Q7 đổi sang bấm nhận
  reward            Json?              // biên nhận thưởng đã cấp
}

model PlayerFrame {               // chỉ cần nếu thưởng avatar frame (Q10, đổi D16)
  playerId String
  frameId  String
  @@id([playerId, frameId])
  @@map("player_frames")
}
```

Thành tựu dẫn xuất từ tiến trình Adventure (`first-finish`, `three-star`, `three-stages`, `first-world`, `ten-stages`, `twelve-stars`) tiếp tục tính từ `AdventureProgress` như hiện nay. `PlayerStat` chỉ dùng cho metric đếm sự kiện (multiplayer, Skill Dice, roll, Journey). Không thêm cột `PlayerAchievement.progress` và không thêm bảng `AchievementEvent`, để chỉ có một mô hình bộ đếm.

**Định danh tier và ledger.** Mỗi tier là một định nghĩa có `id` riêng (vd. `competitor-wins-bronze`, `competitor-wins-silver`) cùng `groupId`. Ledger giữ định dạng hiện tại: `reason = 'ACHIEVEMENT'`, `referenceId = <achievementId>` (`progression.service.ts:77`). Không dùng chuỗi `achievementId:tier`. Muốn đổi mức thưởng của một id đã cấp thì tạo id mới; nếu ghi lại cùng `referenceId` với số tiền khác, `changeGold` báo xung đột tham chiếu.

**Thứ tự migration.**

1. Thêm các cột nullable hoặc có default (không fail trên DB đã có dữ liệu).
2. Backfill: sync ghi `definition` và `theme` từ `adventureWorlds` hiện tại. Không backfill `AdventureMatch.stageVersion/mapVersion/mapSeed` cho trận cũ; các trận này vẫn đọc từ JSON `game`.
3. Migration sau, khi đã kiểm tra không còn dòng null: đặt NOT NULL cho `AdventureStage.definition` và `AdventureWorld.theme`, rồi bỏ các cột bản sao cũ.

Định nghĩa thành tựu: khuyến nghị giữ trong code ở `packages/game-config` (Q11). Chỉ tạo bảng `achievement_definitions` khi chọn PA C.

### 5.3 Đồng bộ nội dung

Thay INSERT viết tay (`migration.sql:239-250`) bằng một bước sync sinh từ config (script riêng hoặc `prisma/seed.ts` như GDD §13.1), chạy sau `db:migrate`. Test `adventure-postgres.test.ts:47-54` tiếp tục bảo đảm DB bằng config.

Một lệnh upsert `INSERT … ON CONFLICT (id) DO UPDATE` đơn thuần **không đủ**. Ba ràng buộc hiện có gây lỗi:

- `AdventureStage @@unique([worldId, sortOrder])` (`schema.prisma:164`): đổi chỗ hai stage hoặc chèn stage vào giữa làm trùng `sortOrder` tạm thời trong lúc cập nhật từng dòng.
- `AdventureWorld.sortOrder @unique` (`schema.prisma:139`): cùng vấn đề khi đổi thứ tự world.
- FK `onDelete: Restrict` từ `AdventureProgress` và `AdventureMatch` (`schema.prisma:172, 186`): không xóa được stage đã có người chơi.

Cách xử lý đề xuất, chạy toàn bộ trong một transaction:

1. Khóa bảng nội dung (`LOCK TABLE adventure_worlds, adventure_stages IN SHARE ROW EXCLUSIVE MODE`) để start trận không đọc trạng thái nửa vời.
2. Dời `sortOrder` của mọi world và stage sắp cập nhật sang dải tạm không trùng (vd. `sortOrder = -sortOrder - 1000000`).
3. Upsert world, rồi stage, với `sortOrder` cuối cùng lấy từ config.
4. Stage hoặc world có trong DB nhưng không còn trong config thì **retire**: `enabled = false` và chuyển `sortOrder` sang dải dành riêng cho bản đã retire (vd. `100000 + n`), để chúng không chiếm chỗ trong thứ tự đang chơi. Không bao giờ xóa.
5. Commit. Chạy lại lần hai không đổi gì (ADV-LB-07).

Phương án khác là khai báo ràng buộc unique dạng `DEFERRABLE INITIALLY DEFERRED` bằng SQL thô trong migration. Prisma không mô tả được ràng buộc deferrable trong schema, nên dễ sinh drift khi chạy `prisma migrate`. Vì vậy khuyến nghị cách dời `sortOrder` tạm.

---

## 6. API đề xuất (base `/api/v1`, mọi endpoint yêu cầu Bearer qua `auth.requirePlayer`)

| Method | Endpoint | Trạng thái | Payload / phản hồi | Quyền và idempotency |
| --- | --- | --- | --- | --- |
| GET | `/adventure/worlds` | Mở rộng | Thêm `theme`, `difficulty`, `stars[]` (mô tả), `rewards`, `unlock` (trạng thái + lý do khóa), `totalStars` của world; `energyCost` chỉ thêm nếu Q15 duyệt đổi D08. Tất cả lấy từ `definition` | Đọc; `no-store` |
| GET | `/adventure/stages/:id` | Mở rộng | Như trên; 404 nếu không có hoặc đang tắt | Đọc |
| POST | `/adventure/stages/:id/start` | Giữ | `{ requestId: uuid }`; bỏ qua mọi trường khác | Khóa `(playerId, startRequestId)` đã có; 403 `STAGE_LOCKED`, 409 `ACTIVE_MATCH`, 409 `INSUFFICIENT_ENERGY` |
| POST | `/adventure/matches/:id/finish` | Mở rộng | Thêm `unlockedAchievements: {id,name,reward}[]`, `unlockedStages: string[]` | Chỉ trả kết quả server đã chốt; gọi lại trả cùng dữ liệu |
| GET | `/achievements` | Mở rộng | `{ achievements: [{ id, category, tier?, groupId?, name, description, hidden, progress, target, reward, status: 'LOCKED'\|'UNLOCKED'\|'CLAIMABLE'\|'CLAIMED', unlockedAt, rewardedAt }], summary: { unlocked, total } }` | Đọc, không side effect |
| POST | `/achievements/:id/claim` | Mới, chỉ khi Q7 chọn bấm nhận | `{ requestId: uuid }` → `{ achievementId, reward, claimedAt }` | Khóa `(playerId, achievementId)` + `claimRequestId`; ledger `reason='ACHIEVEMENT'`, `referenceId=<achievementId>` đã unique; 404/409 như ACH-08 |
| — | Dev-only (PA B) | Mới, tùy chọn | Không cần API: tool web đọc config và chạy `game-rules` cục bộ để mô phỏng, rồi xuất JSON | Không có trong production (ADV-LB-16) |
| — | Admin (PA C) | Sau MVP | `POST /admin/content/stages`, `POST /admin/content/publish` | Cần vai trò admin và audit; ngoài MVP |

Mọi cấp thưởng (stage, thành tựu) chạy trong cùng transaction với việc ghi trạng thái, dưới `withPlayerLock`, với reference key duy nhất (GDD §11.2, §14).

---

## 7. Rủi ro và mâu thuẫn

### 7.1 Mâu thuẫn GDD và mã (hoặc mã và tài liệu đã duyệt)

| # | GDD / tài liệu | Mã hiện tại | Ảnh hưởng |
| --- | --- | --- | --- |
| M1 | §3.3 Fixed Layout + Procedural Variation; stage tham chiếu board map (§11.1); D07 "người thiết kế stage xác nhận số coin mục tiêu đạt được trên map" | Runtime thay board đã soạn bằng board procedural theo world (`adventure.service.ts:141-146`) | Board đã soạn và test 3 sao không phản ánh màn thật; ngưỡng sao có thể không đạt được trên board thật (test procedural chỉ bảo đảm ít nhất 2 coin, `procedural-race.test.ts:51-53`) |
| M2 | §3.3 server lưu `mapVersion` đúng của trận | `stageDto` trả `mapVersion` của board đã soạn (1 hoặc 2), không phải `proceduralRaceVersion = 2` | Telemetry và tra cứu version sai |
| M3 | §1.3, §16.2 nội dung và reward qua config | Nội dung vào DB bằng migration SQL viết tay; thành tựu cứng trong `policy.ts` | Mỗi màn mới cần sửa ba nơi (TS, SQL, test) |
| M4 | §6.2 tier Bronze→Diamond; thưởng title/frame/cosmetic | 6 thành tựu, 50 Gold cố định, không có tier | Cần mở rộng mô hình (Q9, Q10) |
| M5 | §6.2 nhóm Competitor/Social/Strategist/Lucky/Collector | Chỉ có nguồn từ Adventure stage; multiplayer và Journey không cập nhật thành tựu | Không làm được các nhóm này nếu chưa thêm bộ đếm |
| M6 | §16.1 `ACHIEVEMENT_UNLOCKED` | Chưa phát (`telemetry.ts:7-15`) | Thiếu dữ liệu KPI |
| M7 | §5.1, §8 Adventure Map là luồng chính | Luồng từ sảnh là Journey (2 vùng ghép cứng `green-1` và `ice-1`); danh sách stage nằm ở `/adventure` và được gọi là `legacyMap` (`AdventureHub.tsx:59`); Journey không ghi `AdventureProgress` và thành tựu (`journey-postgres.test.ts:130-131`) | Người chơi chỉ đi luồng sảnh sẽ không bao giờ mở được thành tựu Adventure (Q3) |
| M8 | D16: Weekly Quest thuộc sau MVP | `policy.ts:8-10` đã có `weekly-roll-60` | Ngoài phạm vi task, ghi để ORCHESTRATOR biết |
| M9 | §2.3 Adventure có thể chơi cùng bot | Adventure chỉ có một pawn (`adventure.service.ts:147-148`); D07 chốt solo cho MVP | Khớp D07; bot trong Adventure để sau MVP (Q6) |
| M10 | §6.1 Achievement "trạng thái nhận thưởng" | D16 tự cấp, không có claim | Khớp D16; chỉ cần xác nhận lại nếu đổi sang bấm nhận (Q7) |
| M11 | **D07 đã duyệt**: lần đầu thắng một stage mở stage tiếp theo trong thứ tự nội dung | Mã đúng D07 (`adventure-domain.ts:34-37`) | Tài liệu này **đề xuất đổi D07** sang điều kiện `unlock` tường minh và giữ quyền đã mở (ADV-LB-10, ADV-LB-17, Q5). Chưa được duyệt thì giữ D07; ADV-LB-09 vẫn áp dụng với điều kiện "thắng stage liền trước" |
| M12 | **D08 đã duyệt**: mỗi lần bắt đầu stage mất 1 Energy | `spendEnergy` trừ cố định 1, lỗi 409 `INSUFFICIENT_ENERGY` (`wallet.service.ts:77-86`) | `energyCost` theo từng stage là **đề xuất đổi D08** (Q15). Mặc định không làm |
| M13 | **D16 đã duyệt**: 6 thành tựu, đo từ trận Adventure đã hoàn tất, tự cấp 50 Gold mỗi thành tựu, không có nút claim | Mã đúng D16 (`policy.ts:24-33`, `progression.service.ts:67-79`) | Các đề xuất 8–10 thành tựu, Competitor/Collector/Strategist, avatar frame, tier và nút claim đều là **đổi D16** (Q7, Q8, Q9, Q10). Chưa duyệt thì MVP giữ nguyên D16; chỉ làm các phần không đổi hành vi (config hóa, hồi tố, telemetry, toast) |

### 7.2 Rủi ro

- **R1 Lệch board soạn và board chơi** (M1): cân bằng sao sai và người chơi không đạt được 3 sao. Giảm thiểu: một nguồn `layout` duy nhất, mô phỏng trên board runtime (ADV-LB-03/04/05).
- **R2 Thoái lui quyền mở khóa** khi chèn hoặc xếp lại stage, do mở khóa tính theo vị trí (`adventure-domain.ts:34-37`). Giảm thiểu: điều kiện `unlock` tường minh và giữ quyền cũ (ADV-LB-10, Q5).
- **R3 Thay đổi nghĩa thành tựu**: `first-world` phụ thuộc world có `sortOrder` nhỏ nhất. Thêm world đứng trước sẽ đổi điều kiện. Giảm thiểu: metric tham chiếu `worldId` cụ thể.
- **R4 Đổi luật giữa trận**: `AdventureMatch.game` đã lưu snapshot `stage` (`adventure.service.ts:153`), nên kết quả hiện dùng ngưỡng từ snapshot. Cần giữ bất biến này khi chuyển sang `definition` mới (ADV-LB-08).
- **R5 Lạm phát kinh tế** khi thêm nhiều thành tựu hoặc màn thưởng Gold (§17.1). Giảm thiểu: bảng nguồn/tiêu Gold trong tài liệu nội dung và telemetry.
- **R6 Cấp hồi tố hàng loạt** khi deploy thành tựu mới: nhiều giao dịch cùng lúc. Giảm thiểu: chạy backfill theo lô, idempotent (ACH-07).
- **R7 Hiệu năng**: `readAchievementProgress` đọc toàn bộ tiến trình mỗi lần thắng. Với vài chục stage thì chấp nhận được; nếu thêm bộ đếm thì đọc theo `PlayerStat`.
- **R8 Tool dev lọt vào production** (PA B): cần gate theo build và có test bundle (ADV-LB-16).
- **R9 Phạm vi Journey**: mỗi người chơi chỉ có một Journey (`playerId @unique`), nên thành tựu "hoàn thành Journey" chỉ đạt một lần và không lặp lại.

---

## 8. Câu hỏi cần người dùng quyết định

> **Đã chốt (2026-12-10):** người dùng duyệt toàn bộ khuyến nghị Q1–Q15. Các lựa chọn được ghi thành [D17](dice-rush-design-decisions.md#d17--nội-dung-adventure-và-thành-tựu-v2), sửa D07 (Q5) và D16 (Q8, Q10), giữ D08 (Q15). Q14: giữ Weekly Quest. Từ nay các tiêu chí gắn nhãn "chờ Q…" áp dụng theo D17.

1. **Q1 Cách soạn màn.** (A) Data file + CLI; (B) A + tool xem/soạn dev-only xuất JSON; (C) Admin CMS; (D) Editor cho người chơi. **Khuyến nghị: A cho MVP, B ngay sau; không làm D.**
2. **Q2 Loại board của chiến dịch.** (a) Board soạn tay + biến thể seed theo GDD §3.3; (b) công thức procedural theo stage như hiện tại; (c) hỗ trợ cả hai qua `layout.kind`. **Khuyến nghị: (c). Chiến dịch MVP giữ procedural nhưng tham số hóa theo stage (theme, độ dài, độ khó); dùng board soạn tay cho màn đặc biệt hoặc boss.** Cần chốt để xử lý M1.
3. **Q3 Journey và tiến trình.** (a) Hoàn thành mỗi vùng Journey tính là thắng `green-1`/`ice-1`; (b) Journey có metric thành tựu riêng (`JOURNEY_COMPLETED`); (c) giữ tách biệt. **Khuyến nghị: (b) cho MVP**, sau đó hợp nhất Journey vào mô hình stage.
4. **Q4 Số world và theme.** MVP giữ 2 world và 10–12 stage (§15.1) hay mở thêm theo 8 theme đã có hình ảnh? **Khuyến nghị: 2 world (thêm tối đa 2 stage) cho MVP; theme khai báo trong data để mở world mới không phải sửa code.**
5. **Q5 Luật mở khóa (đổi D07, M11).** (a) Giữ D07: tuyến tính theo vị trí như hiện tại; (b) điều kiện `unlock` tường minh (mặc định "thắng stage trước"), có thể thêm cổng sao cho world, và giữ quyền cũ. **Khuyến nghị: (b).**
6. **Q6 Độ khó.** Chỉ là nhãn, hay quyết định tham số (maxTurns, mật độ Trap, ngưỡng sao, dải tỷ lệ thắng mô phỏng)? Có thêm bot vào Adventure không? **Khuyến nghị: nhãn 1–5 gắn dải tỷ lệ thắng mô phỏng dùng làm cổng CI; bot trong Adventure để sau MVP.**
7. **Q7 Nhận thưởng thành tựu (chọn (b) là đổi D16, M13).** (a) Tự cấp như D16 hiện hành; (b) người chơi bấm nhận. **Khuyến nghị: (a) cho MVP**, thêm toast trên màn kết quả. Chuyển sang (b) chỉ khi cần tạo nhịp quay lại, và lúc đó làm theo ACH-08.
8. **Q8 Danh mục thành tựu MVP (mở rộng là đổi D16, M13).** Giữ 6 thành tựu Adventure theo D16, hay mở rộng lên 8–10 với Collector (sở hữu N cosmetic), Competitor (thắng N trận multiplayer), Strategist (dùng N Skill Dice)? **Khuyến nghị: mở rộng lên 9–10, thêm 3 nhóm trên; Lucky và Social để sau MVP.**
9. **Q9 Tier và thành tựu ẩn (đổi D16, M13).** **Khuyến nghị: mô hình dữ liệu hỗ trợ `groupId`/`tier`/`hidden` ngay, nhưng nội dung tier và thành tựu ẩn làm sau MVP.**
10. **Q10 Loại phần thưởng (ngoài Gold là đổi D16, M13).** Chỉ Gold; Gold + avatar frame (cần thêm sở hữu frame); hay thêm cosmetic? Gem đang hoãn (D14). **Khuyến nghị: Gold + avatar frame cho 1–2 thành tựu mốc lớn; nếu đã sở hữu thì quy đổi Gold.**
11. **Q11 Nơi lưu định nghĩa thành tựu.** (a) Code trong `game-config`, có version; (b) bảng DB. **Khuyến nghị: (a).**
12. **Q12 Cấp hồi tố.** (a) Chạy backfill khi deploy; (b) reconcile ở sự kiện progression kế tiếp; (c) cả hai. **Khuyến nghị: (c). Không ghi dữ liệu trong `GET /achievements`.**
13. **Q13 Gate cho tool dev (nếu chọn B).** Chỉ có trong `vite dev`, hay thêm feature flag cho staging? **Khuyến nghị: chỉ dev build, cộng flag staging cho nhóm thiết kế màn.**
14. **Q14 (ngoài phạm vi) Weekly Quest** đã có trong code dù D16 xếp sau MVP. Giữ hay ẩn? Cần ORCHESTRATOR xác nhận.
15. **Q15 Chi phí Energy theo stage (đổi D08, M12).** (a) Giữ D08: mọi stage trừ 1 Energy; (b) mỗi stage khai báo `energyCost`. **Khuyến nghị: (a) cho MVP**, vì Phụ lục B vẫn còn câu hỏi playtest về Energy; xem lại sau khi có số liệu.

**Phần có thể bắt đầu ngay, không chờ quyết định**: tách `StageDefinition` có kiểu cùng CLI validate (ADV-LB-01/02); sửa M2 (`mapVersion` thật); thêm telemetry `ACHIEVEMENT_UNLOCKED` (M6); bước sync nội dung theo §5.3 thay SQL viết tay (ADV-LB-07), retire stage (ADV-LB-18); trả `unlockedAchievements` trong kết quả `finish` (ACH-12).
**Phần chờ quyết định**: ADV-LB-03 phần dải độ khó (Q6), ADV-LB-04/05 (Q2), ADV-LB-10/17 (Q5, đổi D07), ca `energyCost` của ADV-LB-12 (Q15, đổi D08), ADV-LB-16 (Q1), ACH-08 (Q7), ACH-10 (Q10), ACH-11/15 (Q9), ACH-13/16/17 (Q8), ACH-14 (Q3). ADV-LB-18 làm được ngay vì retire không đổi quyết định nào.

### Phụ thuộc

- `packages/shared-types` (type `Board`, `RaceTheme`) → `game-config` (định nghĩa và validate) → `game-rules` (mô phỏng) → `apps/server` (dựng board, mở khóa, thưởng) → `apps/web` (map và màn thành tựu).
- Migration Prisma phải đi trước thay đổi service. Script đồng bộ nội dung phải chạy trong `db:migrate` hoặc bước deploy.
- Thành tựu Competitor/Collector/Strategist cần hook trong `apps/server/src/multiplayer/match/multiplayer-match.service.ts` (quanh `awardGold`, `:343-370`), shop/inventory (sở hữu cosmetic) và `game-rules` (sự kiện dùng Skill Dice).

---

## 9. Đánh giá khả thi kỹ thuật (DEV/REVIEWER)

Nguồn: DEV đánh giá chỉ đọc. DEV đã chạy `npx vitest run packages/game-rules/test/adventure-content.test.ts packages/game-config/src`: 3 file, 17 test pass. Chưa chạy test Postgres vì cần DB.

### 9.1 Ước lượng phương án soạn màn

| Phương án | Cỡ | Ghi chú |
| --- | --- | --- |
| PA A: dữ liệu có kiểu trong `game-config`, kèm validator, test và bước sync vào DB | S–M | **Khuyến nghị.** Đổi tuple thành `StageDefinition` (theme, difficulty, objectives, rewards, unlock, layout procedural/authored, contentVersion). Mở rộng `validateBoard` và mẫu `canEarnThreeStars`. Thay các INSERT viết tay trong migration bằng bước sync theo §5.3 (dời `sortOrder` tạm, retire bằng `enabled = false`). Runtime chỉ đọc `AdventureStage.definition` (§5.2). |
| PA B: tool xem/soạn chỉ cho dev, xuất JSON về PA A, không ghi DB | Chưa ước lượng | DEV chưa đánh giá riêng. Không cần role admin hay API mới vì tool chạy `game-rules` cục bộ. |
| PA C: lưu DB, editor dev/admin sửa trực tiếp | M–L | Cần thêm role admin (auth hiện chưa có), CRUD API, preview board 3D, quy trình publish và versioning. |
| PA D: editor cho người chơi | L+ | Cần kiểm duyệt và chống board farm Gold. Trái nguyên tắc server tạo map (§3.3). |

Các file sẽ chạm theo (a): `packages/game-config/src/adventure.ts`, `packages/shared-types`, `apps/server/src/adventure/adventure.service.ts:141`, `adventure-domain.ts`, `journey.service.ts:49`, `progression/policy.ts`, migration mới, `adventure-content.test.ts`, `adventure-postgres.test.ts`.

### 9.2 Rủi ro kỹ thuật của trình soạn màn

- FK `onDelete: Restrict` từ `AdventureProgress` và `AdventureMatch` tới stage (`schema.prisma:172,186`). Hệ quả: không xóa hay đổi id stage được. Muốn ngừng dùng một stage thì retire (`enabled = false`, chuyển `sortOrder` sang dải dành riêng), không xóa. Ràng buộc unique trên `sortOrder` (`schema.prisma:139, 164`) buộc sync dời thứ tự tạm trong cùng transaction (§5.3, ADV-LB-07).
- Mở khóa tuyến tính theo vị trí là quyết định đã duyệt D07. Rủi ro chỉ xuất hiện khi chèn hoặc đổi thứ tự stage: có thể khóa nhầm hoặc cho người chơi nhảy cóc. Chuyển sang `unlock` theo id là đổi D07 và cần duyệt (M11, Q5).
- Đổi `maxTurns` hoặc ngưỡng sao không tính lại `bestStars` đã lưu.
- Trận ACTIVE vẫn an toàn vì lưu snapshot stage và board (`adventure.service.ts:153`).
- Determinism: board authored phải lưu kèm trận. Board procedural phải ghim phiên bản generator (seed + generatorVersion).

### 9.3 Thành tựu

- **Hook đã có:** thắng Adventure (`adventure.service.ts:324`) và roll (`:214`, `journey.service.ts:124`).
- **Hook cần thêm:**
  - Thắng Journey (`journey.service.ts:160`, hiện chỉ tính quest).
  - Kết thúc trận multiplayer (`apps/server/src/multiplayer/match/multiplayer-match.service.ts:343-370`). Chỉ ghi khi chuyển `ACTIVE → FINISHED` (ACH-16).
  - Mua shop (`shop.controller.ts:61`, `shop-hub.ts:83`).
  - Trang bị đồ (`InventoryService.equip`).

  Các hook trên đều chạy trong transaction có sẵn, chỉ cần truyền `tx`.

  **Lên level không có điểm hook.** Level không được lưu mà suy ra từ XP (`apps/server/src/account/auth.service.ts:29`), và XP được cộng trực tiếp ở nhiều nơi (`adventure.service.ts:315`, `journey.service.ts:159`). Muốn có thành tựu theo level thì phải gom việc cộng XP vào một hàm dùng chung (vd. `grantXp(tx, playerId, amount, reason, referenceId)`) rồi so sánh level trước và sau trong hàm đó. Đây là việc phải làm thêm, không phải hook sẵn có.
- **Dữ liệu:**
  - Giữ định nghĩa thành tựu trong `game-config`.
  - Một mô hình bộ đếm duy nhất theo §5.2: `PlayerStat(playerId, metric, value)` và bảng dedup `PlayerStatEvent(playerId, metric, eventKey)` theo mẫu `QuestEvent`. Không thêm `PlayerAchievement.progress` hay `AchievementEvent`. Thành tựu dẫn xuất từ `AdventureProgress` vẫn tính như hiện nay.
  - Cho `rewardedAt` nullable chỉ khi chọn nhận thưởng thủ công (đổi D16, Q7).
- **Idempotency:** `changeGold` đã khóa theo `(playerId, currency, reason, referenceId)` (`wallet.service.ts:89-104`).
  - Giữ định dạng ledger hiện tại: `reason = 'ACHIEVEMENT'`, `referenceId = <achievementId>` (`progression.service.ts:77`). Mỗi tier là một `achievementId` riêng (vd. `competitor-wins-silver`), nên không cần ghép `:tier`.
  - Đổi mức thưởng của một id đã cấp sẽ gây `LEDGER_REFERENCE_CONFLICT`. Khi cần đổi thưởng, tạo id hoặc tier mới.
- **Cấp hồi tố:**
  - Thành tựu dẫn xuất từ progress tính lại được: dùng reconcile khi đọc hoặc job backfill.
  - Thành tựu đếm sự kiện không có lịch sử. Phải dựng lại từ ledger hoặc telemetry, hoặc đếm từ 0.
- **Multiplayer:**
  - Cấp thưởng khi trận chuyển FINISHED, trong cùng tx, cho từng `member.playerId` (bỏ qua bot).
  - Khóa người chơi theo thứ tự ổn định để tránh deadlock: room trước (`FOR UPDATE`), rồi người chơi theo `playerId` như `awardGold` (`:362-363`) (ACH-17).
  - Toast mở khóa gửi bằng event riêng, không đưa vào `GameState`.
- **Lệch nghĩa:** `first-world` dựa vào world có `sortOrder` nhỏ nhất (`progression.service.ts:92`). Thêm world đứng trước sẽ đổi nghĩa thành tựu này. Nên gắn `worldId` cố định.

### 9.4 Thứ tự PR gợi ý

1. Định nghĩa stage có kiểu, validator và CLI kiểm tra; sync nội dung thay cho SQL viết tay; sửa `mapVersion`.
2. Quyết định board authored hay procedural (câu hỏi 2), rồi nối `stage.board`/layout vào `adventure.service`.
3. Luồng retire stage (ADV-LB-18). Luật mở khóa theo id chỉ làm nếu Q5 duyệt đổi D07.
4. Thành tựu v2 trong phạm vi D16: định nghĩa trong config, hồi tố, telemetry `ACHIEVEMENT_UNLOCKED`, `unlockedAchievements` trong kết quả finish. Nếu Q8 duyệt đổi D16: thêm `PlayerStat`/`PlayerStatEvent` và hook Journey/multiplayer/shop.
5. Tier, phần thưởng cosmetic và cấp hồi tố (tùy câu hỏi 9, 10, 12).
6. Sau MVP: tool soạn màn chỉ cho dev, xuất JSON.
