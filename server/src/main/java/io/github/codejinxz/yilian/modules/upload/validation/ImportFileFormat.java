package io.github.codejinxz.yilian.modules.upload.validation;

import java.util.Locale;
import java.util.Optional;

/**
 * 导入文件格式，由扩展名决定，MIME 只作为白名单校验，不参与格式判断。
 *
 * <p>{@code .json} 由 {@link ImportRowParser} 按顶层数组或 {@code {items: []}} 解析，不是 JSON Lines。
 */
public enum ImportFileFormat {
    /** 逗号分隔文本，首行表头 + RFC4180 子集解析。 */
    CSV(".csv"),
    /** JSON 文件；解析器按顶层数组或 {@code {items: []}} 处理。 */
    JSON_LINES(".json");

    private final String extension;

    ImportFileFormat(String extension) {
        this.extension = extension;
    }

    /**
     * 文件扩展名，含前导点。
     *
     * @return {@code .csv} 或 {@code .json}
     */
    public String extension() {
        return extension;
    }

    /**
     * 按文件名后缀识别格式，大小写不敏感。
     *
     * @param filename 文件名，允许为 null
     * @return 识别出的格式，后缀不受支持时为空
     */
    public static Optional<ImportFileFormat> fromFilename(String filename) {
        if (filename == null) {
            return Optional.empty();
        }
        String lower = filename.toLowerCase(Locale.ROOT);
        for (ImportFileFormat format : values()) {
            if (lower.endsWith(format.extension)) {
                return Optional.of(format);
            }
        }
        return Optional.empty();
    }
}
