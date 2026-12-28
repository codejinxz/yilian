/**
 * 通用上传/导入框架（preview→commit 契约）。
 *
 * <p>模块流程：管理员上传文件 → 同步逐行校验（行级结果落 {@code import_batch_rows}，行级失败 只标 INVALID、不改批次状态）→ 管理员确认后单事务
 * commit 写题库 → 可按原因 rollback 软删。 上传到提交为同步链路；残留 COMMITTING 批次由定时对账任务收敛，无恢复钩子。
 *
 * <p>扩展点：
 *
 * <ol>
 *   <li>行校验扩展点为 {@link io.github.codejinxz.yilian.modules.upload.validation.ImportRowValidator}
 *       （{@link io.github.codejinxz.yilian.modules.upload.validation.DefaultImportRowValidator}
 *       提供空行/超长/JSON 行语法通用结构校验）； 当前预览流程调用 {@link
 *       io.github.codejinxz.yilian.modules.upload.validation.ImportBusinessValidator} 做字段级业务校验，
 *       指纹去重等跨行规则由服务层叠加；
 *   <li>commit 在单事务内写 {@code sentence_versions} 与 {@code sentences}，失败整批回滚并标 FAILED；
 *   <li>超期未提交批次的定时清扫尚未实现，仅保留 EXPIRED 状态与 {@code markExpired} 迁移。
 * </ol>
 */
package io.github.codejinxz.yilian.modules.upload;
