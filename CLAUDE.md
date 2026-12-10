@AGENTS.md

## Claude Code

- Agent vai trò: `.claude/agents/{ba,dev,tester,reviewer}.md` — gọi qua tool `Agent` với `subagent_type` tương ứng.
- Skill: `.claude/skills/dice-rush-{orchestrator,ba,dev,tester,reviewer}/SKILL.md` — gọi qua tool `Skill` (vd. `dice-rush-orchestrator`). Các tham chiếu `$dice-rush-*` và `.codex/agents/`, `.agents/skills/` trong AGENTS.md là bản Codex tương đương.
- Skill `dice-rush-map-detail`: chuẩn dựng chi tiết map 3D (cây, cỏ, đá, núi, nước, mốc lớn), lấy map Tây Du Ký làm mẫu.
- Phiên chính là ORCHESTRATOR: với việc liên vai trò, nạp skill `dice-rush-orchestrator` trước.
