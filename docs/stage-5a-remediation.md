# Stage 5a Remediation — 开发 Agent 交付记录

状态：**READY FOR INDEPENDENT REVIEW**（开发 Agent 不自行宣布验收通过）
日期：2026-12-15
依据：`Stage 5a Remediation PRD v1.0`
基线：`193fa80 chore: the product is Mirror, everywhere`

---

## A. 修改摘要

| 文件 | 变更 |
|---|---|
| `supabase/migrations/20261202000000_demo_mode.sql` | 原地整改（未新增迁移：Stage 5a 尚未发布、本地以 `db reset` 重建，避免留下“先错后补”的两份种子）：`is_anon()` 收紧为精确 JSON `true`；新增 `can_read_trade(uuid)`、`can_read_thesis_trade(uuid, uuid)`；`trades_demo_read` / `thesis_trades_demo_read` 两条 SELECT-only 策略；`seed_thesis` 增加时间线校验并撤销 service_role；六函数 + 三内部函数的最小权限授权；`demo_theses` / `thesis_with_demo` / `thesis_current` 表级授权收敛；34 条种子改为绝对 UTC 时间与固定 trade 日期 |
| `supabase/tests/database/demo.test.sql` | 断言 4 改为「匿名看到 6 笔 demo 成交」；断言 6 用 `demo_theses` 判断 demo 归属（`demo_user_id()` 已不可由 authenticated 调用）；断言 23 覆盖 PUBLIC/anon/authenticated/service_role |
| `supabase/tests/database/remediation.test.sql` | 新增 86 条断言（ACL、demo 读、注册用户隔离、匿名写拒绝 + 终态、伪造 user_id、跨用户关联、异常 claim、固定时间线、pinned claim→日期表） |
| `scripts/verify-stage5a-remediation.mjs` | 新增：真实 GoTrue 匿名登录 + 注册用户登录 + PostgREST 读/写/拒绝验证（41 条检查） |
| `package.json` | 新增 `verify:demo` 脚本 |
| `src/lib/db/types.ts` | `supabase gen types` 重新生成（+6 行：两个新谓词 RPC 签名） |
| `docs/design-notes.md` | 新增 §5.11（整改记录、权限矩阵、残留 Low）、§5.12（Stage 5b 数据接入要求）；更新 §5.10 测试计数 |

未改：`src/app/**`、`src/lib/**`（除生成的 types）、`20261201000000_core.sql`、`docs/QODER_MASTER_PROMPT.md`、`supabase/config.jsonc`。

## B. 问题修复对照表

| 问题 | 修复方式 | 对应文件 | 测试证据 | 状态 |
|---|---|---|---|---|
| Medium-1 辅助函数权限过宽 | 5 个辅助函数 + 2 个新谓词 `revoke ... from public, anon, authenticated, service_role`，再只 `grant execute ... to authenticated`（4 个谓词 + 2 个新谓词）；`demo_user_id()` 零应用角色授权；新策略通过 SECURITY DEFINER 谓词间接调用它 | migration §7 | remediation A 区：`ACL:` 11 条（含 `pg_proc`/`has_function_privilege`/`aclexplode`）；bare anon 角色 5 条 `42501`；`verify:demo` 中 `rpc/demo_user_id` 对 anon/registered/bare anon 均拒绝 | 已修复 |
| Medium-2 Demo Trades 不可见 | `can_read_trade(uuid)` + `can_read_thesis_trade(uuid,uuid)`；`trades_demo_read`、`thesis_trades_demo_read` 两条 FOR SELECT TO authenticated；原 `trades_own` / `thesis_trades_own` ALL 策略原样保留 | migration §2、§3 | remediation B/C/D/E 区：匿名读到 6 笔 + 4 条；注册用户 0 笔；匿名/注册 UPDATE/DELETE 0 行、INSERT `42501`、终态计数与价格不变；`verify:demo` REST 同向验证 | 已修复 |
| Medium-3 Seed 时间线漂移/与文案冲突 | 34 条改为固定绝对 UTC 时刻：`resolve_at`=文案截止日 23:59 UTC，`submitted_at` 09:00 UTC 早于截止，on-time 结算为次日 06:00 UTC，提前结算早于截止且 note 含「提前」，复盘=结算+2 天；trades 与 `demo_theses.added_at` 同样固定 | migration §9 | remediation G 区 19 条：pinned 34 行 claim→submitted/resolve/resolved 全等、截止日文案一致、早结算=3 且均声明「提前」、review/update 顺序、固定 wall-clock；两次 `db reset` 快照 md5 相同（`7f217f89…`，44 行） | 已修复 |
| Low-1 `seed_thesis` 对 service_role 可执行 | revoke 列表加 `service_role`；仅剩 owner `postgres=X` | migration §6 | remediation ACL：`seed_thesis` 四类主体全无 execute；`demo.test.sql` 断言 23/24 | 已修复 |
| Low-2 新视图/表 anon 默认授权 | `demo_theses`、`thesis_with_demo`、`thesis_current`：`revoke all ... from public, anon, authenticated`，再 `grant select ... to authenticated`；实测 authenticated 对 demo_theses/视图无 insert/update/delete | migration §7、§8 | remediation ACL 3 条；`verify:demo` bare anon 读 registry/view 返回 401/42501 | 已修复 |
| Low-5 Stage 5b 数据视图要求 | 文档化：`design-notes §5.12` 明确必须从 `thesis_current` 切到 `thesis_with_demo`、`is_demo` 携带、demo 不进入个人统计、前端不得把 demo 显示成自己的记录；本轮按 PRD §7 不改 app 代码 | design-notes §5.12 | 文档条目（无代码变更） | 已处理（文档），接入实施在 5b |
| Low-7 Seed 时间约束 | `seed_thesis` 新增守卫：`reviewed_at >= resolved_at`；`reviewed_at` 需有 review；`update_at < resolved_at/cancelled_at`；`submitted_at < resolve_at`、review 需 resolved 既有；测试覆盖 pinned 与全部时间顺序、非空 | migration §6、§9 | remediation G 区 19 条 + `demo.test.sql` 25–30 | 已修复 |
| Low-8 匿名身份识别 | `is_anon()` 改为 `coalesce((auth.jwt() -> 'is_anonymous') = to_jsonb(true), false)`：只认布尔 `true`，缺失/字符串/数字/null 一律按普通会话处理，不报错、不放大权限；真实 GoTrue 匿名登录验证 `is_anonymous:true` | migration §1 | remediation F 区 8 条（string / number / null / missing 各 2 条）；`verify:demo` 真实 JWT 解码 | 已修复 |
| 其他 Low：内部函数默认 PUBLIC 可执行（`thesis_hash` / `thesis_canonical` / `forbid_mutation`） | 一并 revoke 四类主体（仅 owner）；`forbid_mutation` 触发器执行不查 EXECUTE，验证触发器测试全过 | migration §7 | remediation ACL 1 条 | 已修复（附带加固） |

### 权限矩阵（修复后实测）

函数 EXECUTE：

| 函数 | PUBLIC | anon | authenticated | service_role | 说明 |
|---|---|---|---|---|---|
| `is_anon()` | ✗ | ✗ | ✓ | ✗ | RLS / 函数内部需要 |
| `is_demo_thesis(uuid)` | ✗ | ✗ | ✓ | ✗ | 策略需要 |
| `can_read_thesis(uuid)` | ✗ | ✗ | ✓ | ✗ | 策略 / verify / tamper 需要 |
| `owns_thesis(uuid)` | ✗ | ✗ | ✓ | ✗ | 策略需要 |
| `can_read_trade(uuid)` | ✗ | ✗ | ✓ | ✗ | 新 trades 策略需要 |
| `can_read_thesis_trade(uuid,uuid)` | ✗ | ✗ | ✓ | ✗ | 新 thesis_trades 策略需要 |
| `demo_user_id()` | ✗ | ✗ | ✗ | ✗ | 仅 owner；只在 DEFINER 函数/seed 内调用 |
| `seed_thesis(...)` | ✗ | ✗ | ✗ | ✗ | 仅 owner（迁移） |
| `thesis_hash(theses)` / `thesis_canonical(theses)` / `forbid_mutation()` | ✗ | ✗ | ✗ | ✗ | 仅 owner / 触发器 |
| 5 个写函数 / `verify_thesis` / `demo_attempt_tamper` | ✗ | ✗ | ✓ | ✓ | 与 core 一致（service_role 为 Supabase 默认，保留） |

表/视图权限：

| 对象 | anon | authenticated | service_role |
|---|---|---|---|
| `demo_theses` | ✗ | SELECT | ALL（绕过） |
| `thesis_with_demo` | ✗ | SELECT | ALL |
| `thesis_current` | ✗ | SELECT | ALL |
| `theses` / `thesis_events` / `reviews` | ✗ | SELECT | ALL |
| `trades` / `thesis_trades` | ✗ | SELECT/INSERT/UPDATE/DELETE | ALL |

RLS 策略（`pg_policies` 实测 8 条）：`theses_select_own`、`events_select_own`、`reviews_select_own`（`can_read_thesis`），`demo_theses_read`（true, SELECT），`trades_own`（ALL，own 且非匿名），`trades_demo_read`（SELECT，`can_read_trade`），`thesis_trades_own`（ALL，own 且非匿名），`thesis_trades_demo_read`（SELECT，`can_read_thesis_trade`）。

## C. 测试结果

| 套件 | 命令 | 结果 |
|---|---|---|
| pgTAP | `npx supabase test db` | **167 / 167**（demo 38 + remediation 86 + freeze + workflow 43） |
| Unit | `npm run test:unit` | **119 / 119** |
| Integration | `npm run test:int` | **40 / 40**（真实 PostgREST + JWT） |
| E2E | `CI=1 npx playwright test --reporter=list`（production build） | **4 / 4** |
| Typecheck / Lint / Build | `npm run typecheck` / `lint` / `build` | 通过；9 条路由 |
| 真实 GoTrue + REST | `npm run verify:demo` | **41 / 41** |
| 重复 reset 确定性 | 两次 `npx supabase db reset` + 快照 `diff` | 44 行完全一致，md5 `7f217f899def95fb8929930c4921833d` |

失败/跳过：0 / 0（最终一轮）。

## D. 真实环境验证（`npm run verify:demo`，本地栈 127.0.0.1:54321）

- 匿名登录：`POST /auth/v1/signup`（空 body + apikey）→ 200；`user.is_anonymous=true`、`user.role=authenticated`、真实 `sub`（如 `576e102f-…`）；JWT payload：`role:"authenticated", is_anonymous:true, sub=user.id`。
- 注册用户登录：`user.is_anonymous=false`、JWT 无 `is_anonymous:true`、`sub` 与匿名不同。
- 匿名 REST 读取：theses 34、thesis_events 76、reviews 12、trades 6、thesis_trades 4、thesis_with_demo 34 且全部 `is_demo=true`；6 笔记账唯一所有者 `00000000-0000-4000-8000-0000000000d0`（demo user）。
- 匿名拒绝：`rpc/submit_thesis|append_update|resolve_thesis|cancel_thesis|submit_review` → HTTP 500 + SQLSTATE 55000；`POST trades` 伪造 `user_id=demo` → 403 / 42501；`POST thesis_trades` → 403 / 42501；`PATCH/DELETE trades`、`PATCH/DELETE thesis_trades` → 200 空数组（0 行）；`PATCH theses` → 403 / 42501；`rpc/demo_user_id` → 403 / 42501。写入尝试后状态仍 6 / 4 / 34。
- 注册用户 REST：theses/events/reviews/trades/thesis_trades/thesis_with_demo 全部 0；`rpc/verify_thesis(demo)` → 500 / P0002；`rpc/demo_user_id` → 403 / 42501；`PATCH trades` 命中 demo → 200 0 行；`POST thesis_trades` 关联 demo → 403 / 42501。
- 裸 anon 角色（只有 apikey、无用户 JWT）：`GET theses` / `demo_theses` / `thesis_with_demo` → 401 / 42501；`POST rpc/demo_user_id` → 401 / 42501。
- pgTAP 内数据库终态检查（非仅错误码）：匿名写入尝试后 trades=6、thesis_trades=4、theses=34、reviews=12、events=76、checked price 不变；注册用户 UPDATE/DELETE demo trade 0 行且价格不变（owner 复核）；注册用户对自己的 trade 做同型 UPDATE 命中 1 行（正向对照）。

## E. 未解决 / 残留记录

| 项 | 风险 | 处置 | 影响 5b？ |
|---|---|---|---|
| `demo_theses` 对全部 authenticated 可读 34 行（注册表成员关系非秘密） | 低（不泄露 thesis 内容，demo 本就公开） | 沿用设计；文档记录 | 否 |
| 每行 RLS 调用 SECURITY DEFINER 谓词（逐行开销） | 低（性能） | 记入残留；当前数据量下无感 | 否 |
| `app` 仍查询 `thesis_current` | 中（5b 前 demo 若接界面会看不到 `is_demo`） | 本轮按 PRD 不改 app；§5.12 把切换列为 Stage 5b 的硬前提；`thesis_with_demo` 已就绪并授权 | 是（5b 必须做） |
| `service_role` 对 5 个写 RPC 仍可执行 | 低（后端角色，非客户端；绕过 RLS） | 沿用 core；属平台惯例，非 5a 范围 | 否 |
| `auth.anonymous_users` 限流 30/h/IP 与 CAPTCHA 未在生产启用 | 中（上线前事项） | §5.9/§6.2 原有记录；本地配置开启仅测试；生产与 CAPTCHA 同批开启 | 上线前，不影响 5b 本地开发 |
| 认证容器需 `supabase stop/start` 才读取 `enable_anonymous_sign_ins` | 操作风险 | 本次真实匿名登录 200 已验证生效；记入文档 | 否 |

独立审查（PRD Part 3）**尚未执行**——由独立 Security Reviewer 完成后再决定是否可进入 Stage 5b。

## F. 最终结论

**READY FOR INDEPENDENT REVIEW**（等待独立审查与 Product Owner 验收；未自行宣布通过）
