package io.github.codejinxz.yilian.modules.admin.service.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/**
 * 手动吊销会话请求体（API §8.22）：原因可空，前端原因弹窗收集后随审计落库。
 *
 * @param reason 吊销原因，可空
 */
@Schema(description = "手动吊销会话请求")
public record OpsRevokeSessionRequest(@Schema(description = "吊销原因，可空") String reason) {}
