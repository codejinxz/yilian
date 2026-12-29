# 备份与恢复（Backup & Restore）

> 适用形态：单机 MySQL 8（dev / prod 同构）。脚本在 `scripts/`，快照落 `server/data/snapshots/`（已被 `.gitignore` 忽略——快照含真实用户数据，不入库）。
> 目标：RPO ≤ 15min / RTO ≤ 4h / 每季度一次恢复演练；当前差距见 §6。

## 1. 备份策略

| 项 | 当前实现 | 说明 |
|---|---|---|
| 全量 | `scripts/snapshot.ps1`（mysqldump `--single-transaction`） | 迁移前必跑（§4 SOP）；日常全量按日执行，定时调度尚未接入（§6） |
| 位点 | `--source-data=2` | 快照头部注释记录 binlog 位点，是 PITR 的重放起点（§3） |
| 增量 | binlog（目标实例需开启 `ROW` + `binlog_row_image=FULL`） | 本机示例保留 30 天（`binlog_expire_logs_seconds=2592000`）；实际值以目标实例 `SHOW VARIABLES` 为准 |
| 保留 | 快照目录默认保留最近 14 份（`-Keep`，适合两周日备） | 只清理目录名形如 `yyyyMMdd-HHmmss` 的目录 |
| 存储 | `server/data/snapshots/<时间戳>/<库名>-full.sql.gz`（gzip） | 本机单副本；异地副本未建，公网部署前需补齐 |
| 内容 | 全表 + 存储过程 + 触发器 + 事件 | `--routines --triggers --events`；含 `flyway_schema_history`，还原后启动只校验不重放迁移 |

### 1.1 snapshot.ps1 用法

```powershell
# 工作目录 = 仓库根
powershell -File scripts/snapshot.ps1 -Passwd '***'
```

| 参数 | 缺省 | 说明 |
|---|---|---|
| `-D` | `yilian` | 要备份的库名 |
| `-U` / `-P` / `-DbHost` | `root` / `3306` / `localhost` | 连接目标 |
| `-OutputDir` | `server/data/snapshots` | 输出根目录 |
| `-Keep` | `14` | 保留份数 |
| `-Passwd` | 无缺省 | 密码；缺省回落 `YILIAN_DB_PASSWORD` > `MYSQL_PWD` 环境变量，全缺时以 2 退出 |

**凭据纪律**：脚本不内置任何默认密码；密码经 `MYSQL_PWD` 环境变量传给客户端，不进命令行、不进日志。

退出码：`0` 成功；`2` 用法/参数错误；`3` mysqldump 失败；`4` dump footer 校验失败（末行缺 `-- Dump completed on`，视为截断）；`5` 压缩失败。失败写 stderr。正常运行应得到退出码 0、非零大小、头部含 binlog 位点行的 `.sql.gz`。

## 2. 恢复路径 A：全量恢复（restore.ps1）

```powershell
# 默认还原到隔离演练库 yilian_drill（工作目录 = 仓库根）
powershell -File scripts/restore.ps1 -Snapshot server/data/snapshots/<ts>/yilian-full.sql.gz -Passwd '***'
```

行为：按源库字符集/排序规则 drop+create 目标库 → mysql 导入（`.gz` 自动解压临时文件，导入完即删）→ 核心表行数对账（`users` / `sentences` / `sentence_versions` / `attempts` / `attempt_gradings` / `sentence_banks` / `prompt_versions` / `appeals` / `reviews`）。对账把「快照后源库又有写入」的合法漂移与「还原不完整」都显性化：不一致时退出码 5，需人工核对。

**防误操作护栏**：

- 目标库为 `yilian` 主库：拒绝，退出码 2；只有显式 `-Force` 才放行（高危：drop 现网数据后整库重导）。
- 系统库（`information_schema` / `mysql` / `performance_schema` / `sys`）：一律拒绝。
- 目标库与对账源库同名：拒绝（防止对账语义失效的同库自还原）。
- 快照路径含空白字符：拒绝（mysql `source` 传参限制）。
- 对账源库不存在：拒绝（退出码 2），不产生任何建库副作用。
- 凭据纪律与 `snapshot.ps1` 相同：密码按 `-Passwd` > `YILIAN_DB_PASSWORD` > `MYSQL_PWD` 取用，不内置默认密码。

退出码：`0` 成功且对账一致；`2` 用法/护栏拒绝；`3` 快照缺失/格式不支持/解压失败；`4` 建库或导入失败；`5` 对账不一致或对账执行失败。

**演练/验证场景**：还原到 `yilian_drill` 后，在 8081 起独立实例跑登录 + 判分（§7 演练制度）；确认无误后如需覆盖主库，才使用 `-TargetDB yilian -Force`。

## 3. 恢复路径 B：PITR（binlog 重放，人工 runbook）

> 当前 PITR 为人工步骤，尚未纳入自动化演练；生产启用前需在隔离演练环境按以下步骤验证。位点来源为快照头部注释：`-- CHANGE MASTER TO MASTER_LOG_FILE='...', MASTER_LOG_POS=...`。

前提：

- 目标实例 binlog 已开启，格式与行镜像满足重放要求：`log_bin=ON`、`binlog_format=ROW`、`binlog_row_image=FULL`；保留窗口需覆盖从快照位点到恢复时点的连续 binlog 链（如 `binlog_expire_logs_seconds=2592000` 对应 30 天）。
- 用 `SHOW VARIABLES LIKE 'log_bin'` / `SHOW VARIABLES LIKE 'binlog_format'` / `SHOW VARIABLES LIKE 'binlog_row_image'` / `SHOW VARIABLES LIKE 'binlog_expire_logs_seconds'` 与 `SHOW BINARY LOGS` 在目标实例上确认实际值。
- `mysqlbinlog` 可用（与 MySQL 版本匹配）。

步骤：

1. 先按路径 A 还原最近全量快照到目标库。
2. 从快照头部读取位点（文件名 + position）。
3. 按序重放该位点之后的 binlog 变更（多个文件按 `SHOW BINARY LOGS` 顺序连续重放）：

```bash
mysqlbinlog --start-position=<快照位点> --stop-position=<目标位点或省略> \
  <binlog 文件...> | mysql -u<用户> -p <目标库>
```

4. `--stop-position` 用于丢弃误操作时点之后的事务；跨文件重放时应按正确顺序处理 `--start-position` 仅作用于第一个文件。
5. 重放后按 `restore.ps1` 的对账口径人工核数，并在隔离实例验证登录与判分。

## 4. prod 迁移前快照 SOP（迁移前必跑）

任何对 prod 库的 Flyway 迁移（以及 dev 的正式迁移），执行前必须完成：

1. **快照**：`powershell -File scripts/snapshot.ps1 -Passwd '***'`（prod 用 `-D <prod库名>` 与真实凭据，凭据走环境变量，不进命令行）。
2. **核回执**：退出码 0、回执含 binlog 位点行、大小非零。产物自动归档进 `server/data/snapshots/<时间戳>/` 并按 `-Keep` 清理。
3. 才允许执行迁移（`mvnw spring-boot:run` / 部署触发 Flyway）。
4. 迁移失败回滚 = §2 路径 A 全量恢复（必要时叠加 §3 PITR 追平）。

迁移前快照统一使用 `scripts/snapshot.ps1`，不要手写临时 `mysqldump` 文件到仓库；快照文件不进 git。

## 5. 已应用迁移的注释编辑后：checksum 对齐（flyway repair）

**场景**：编辑了已应用迁移的注释 → 已有库下次启动 Flyway validate 因 checksum 不一致失败；新库不受影响。

**SOP**（在 `server/` 目录执行；`locations` 路径替换为本机仓库实际路径）：

```powershell
cd server
./mvnw.cmd -q org.flywaydb:flyway-maven-plugin:repair "-Dflyway.url=jdbc:mysql://localhost:3306/yilian" "-Dflyway.user=root" "-Dflyway.password=123456" "-Dflyway.locations=filesystem:E:/code/yilian/server/src/main/resources/db/migration"
```

说明：`-Dflyway.password` 按环境代入（上例为文档化本机 dev 默认值，仅限本机）；repair 只重写 `flyway_schema_history` 的 checksum，不动业务数据；执行后启动应用确认 validate 通过。`prod` 用真实凭据走环境变量执行，先完成 §4 快照。已应用迁移原则上不改写，注释修改也应尽量避免。

## 6. 恢复目标与当前差距

| 指标 | 目标 | 当前状态 | 说明 |
|---|---|---|---|
| RTO | ≤ 4h | 全量恢复 + 独立实例启动路径已脚本化，实际耗时以每次演练记录为准 | 主导项是实例启动与数据导入 |
| RPO | ≤ 15min | 近似每日全量 + 同机 binlog；整盘故障时退回最近全量（约 24h） | binlog 只在本机，未做异地副本 |
| 演练 | 每季度 | 制度见 §7 | 演练结果登记在演练记录 / 运维摘要中，不在本文件维护日期回执 |

当前差距（公网部署前升级项）：

1. 每日全量的定时调度未接入（当前依赖迁移前必跑 SOP 与手动执行）。
2. 快照与 binlog 的异地副本未建（真 15 分钟 RPO 需要 binlog 实时/定时异地备份）。
3. PITR 步骤为人工 runbook，尚未自动化和纳入常规演练验证。

## 7. 季度恢复演练制度

每季度执行一次并留档：

1. `scripts/snapshot.ps1` 产出新快照。
2. `scripts/restore.ps1` 还原到 `yilian_drill`（隔离库，主库零风险）。
3. 在 8081 起独立实例（不动 8080 主实例）：`local` profile + 命令行覆盖端口与 datasource（用 `server/config/application-local.yml` 的连接参数并指向 `yilian_drill`）。

```powershell
cd server
.\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=local" `
  "-Dspring-boot.run.arguments=--spring.config.additional-location=optional:file:./config/ --server.port=8081 --spring.datasource.url=jdbc:mysql://localhost:3306/yilian_drill?useUnicode=true&characterEncoding=utf8&connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true&allowPublicKeyRetrieval=true&useSSL=false"
```

4. 验证码登录（如启用图形验证码则读图；本机演练也可临时关闭验证码）+ 提交一次答题（本地判分），记录分步耗时与总 RTO。
5. `scripts/drill-cleanup.ps1` 清理（停实例 + 删演练库；护栏：拒绝 8080、拒绝系统库与主库、仅结束 java 进程）：

```powershell
powershell -File scripts/drill-cleanup.ps1 -Port 8081 -DrillDb yilian_drill -Passwd '***'
```

6. 在演练记录或运维摘要中登记结果（成功/失败、RTO 分步耗时、发现的问题）。
