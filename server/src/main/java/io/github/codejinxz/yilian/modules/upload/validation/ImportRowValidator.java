package io.github.codejinxz.yilian.modules.upload.validation;

/**
 * 导入行校验扩展点。
 *
 * <p>{@link DefaultImportRowValidator} 实现通用结构校验（空行、超长、JSON 行语法）； 字段级业务校验由 {@link
 * ImportBusinessValidator} 承担。实现必须线程安全，便于不同批次并发调用。
 */
public interface ImportRowValidator {

    /**
     * 校验一行数据。
     *
     * @param row 行号、格式与原始行文本
     * @return 通过或带中文原因的失败结果；不得返回 null
     */
    ImportValidationResult validate(ImportRow row);
}
