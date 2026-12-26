package io.github.codejinxz.yilian.modules.admin.service.vo;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * 手动吊销会话回执（API §8.22）。
 *
 * @param revoked 恒为 true（false 的情形以 40400 失败表达，不落「半吊销」状态）
 */
@Schema(description = "手动吊销会话回执")
public record SessionRevokeView(@Schema(description = "是否已吊销") boolean revoked) {}
