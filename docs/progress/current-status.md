# AI Trader — Current Status & Context Retrieval

- **Project Purpose:** Automated Indian options trading platform (NIFTY/BANKNIFTY) with Paper-first execution (`apps/engine`), Elysia API (`apps/api`), React frontend (`apps/web`), and shared strategy/domain packages (`packages/shared`, `packages/strategy-core`).
- **Repository `main`:** `a37eab7a731b9f634a6f7061b5f052f955312756` (`CI` `52342276201` green).
- **Qualified Application Release:** `80d6f8ac8fd8059389c60048e7ff82a1b6689933` (`CI` `52335684762` + `Publish Engine Image` `52335684764` green):
  - **Engine (`linux/amd64`):** Registry index `sha256:7e4254469de38ba57e3592d20c5f257d64f77e1637f108a9154f6ddd8dd5dc34` · Platform manifest `sha256:ffdc2429ac89938efe25f0b846465382b74b8bc4f99471369f35f6bb03176001` · Pulled on VPS (`Arch=amd64`).
  - **API (`linux/amd64`):** Registry index `sha256:1283706e334a84740971f673e1ae7fa47d95a5cc8b4335364dd75118c660636a` · Platform manifest `sha256:c1544f895504a9c3e82d8d3d27f79597a5a51cba83bbc1e8b8db91c89c2cf2b6` · Pulled on VPS (`Arch=amd64`).
- **VPS Post-Pull State (`ai-trader`):** Disk `45G` (`9.5G` used / `22%`, `35G` free); running primary rollback target `1d8d547` (`sha256:52fec4c5...`); secondary recovery `b57de0e4`; `952 MiB` RAM (`~291.9 MiB` / `30.7%` estimated headroom).
- **Active Sprint:** Sprint 29 (Milestone #2, Issues [#44](https://github.com/CVSCharan/ai-trading-monolith/issues/44) & [#45](https://github.com/CVSCharan/ai-trading-monolith/issues/45)).
- **ECC Reference:** `88e768f5966094ce7ee163d205ce61c0a566ae31` (`SECRET_SCAN_CLEAN`, `ENABLE_LIVE_TRADING=false`, `USE_DURABLE_ORDER_INTENTS=false`).
- **Open Blockers / Active Gates:** Release C (Neon `aws-ap-southeast-1` Singapore `aged-lab-59772570`) and Release B (PR #50 `1324462` / `sha256:999b93824...`) deployed to production; Ohio (`square-term-39311899`) retained untouched as cold recovery source; Render remains suspended (`503`). Post-Release-B 24h soak & 5 live exchange paper-trading sessions (`0/5`) active; Issue #51 remains open for dev/engine dependency assessment.
