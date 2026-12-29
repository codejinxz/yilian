package io.github.codejinxz.yilian.modules.admin.dao.mybatis;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** 分区表 Mapper XML 的契约断言：所有查询必须带 created_at 范围条件，导入列表上界使用半开区间。 */
class PartitionQueryMapperXmlTest {

    /** 概览最近活动查询必须带 created_at 下界，避免无界扫描全分区历史。 */
    @Test
    @DisplayName("[AC-3] 概览最近活动查询带 created_at 下界")
    void findRecentHasCreatedAtLowerBound() throws IOException {
        String xml = resource("/mapper/AdminAuditLogQueryMapper.xml");
        String findRecent = xml.substring(xml.indexOf("<select id=\"findRecent\""));
        findRecent =
                findRecent.substring(0, findRecent.indexOf("</select>") + "</select>".length());
        assertThat(findRecent)
                .contains("WHERE created_at &gt;= #{from}")
                .contains("ORDER BY created_at DESC, id DESC")
                .contains("LIMIT #{limit}");
    }

    /** 异常详情查询仍按 id 定位，但必须带 created_at 下界以触发分区裁剪。 */
    @Test
    @DisplayName("[AC-3] 异常详情查询带 created_at 下界")
    void errorDetailHasCreatedAtLowerBound() throws IOException {
        String xml = resource("/mapper/AdminErrorLogQueryMapper.xml");
        String findById = xml.substring(xml.indexOf("<select id=\"findById\""));
        findById = findById.substring(0, findById.indexOf("</select>") + "</select>".length());
        assertThat(findById).contains("WHERE id = #{id}").contains("AND created_at &gt;= #{from}");
    }

    /** 导入批次列表与计数都使用 [from, to) 半开上界。 */
    @Test
    @DisplayName("[AC-3] 导入批次查询使用半开上界")
    void importBatchQueriesUseHalfOpenUpperBound() throws IOException {
        String xml = resource("/mapper/ImportBatchQueryMapper.xml");
        assertThat(xml)
                .contains("AND created_at &gt;= #{from}")
                .contains("AND created_at &lt; #{to}")
                .doesNotContain("created_at &lt;= #{to}");
    }

    /**
     * 读取 classpath 下的 Mapper XML。
     *
     * @param path 资源路径
     * @return XML 文本
     */
    private static String resource(String path) throws IOException {
        try (InputStream input = PartitionQueryMapperXmlTest.class.getResourceAsStream(path)) {
            assertThat(input).as("资源 %s 应存在", path).isNotNull();
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
