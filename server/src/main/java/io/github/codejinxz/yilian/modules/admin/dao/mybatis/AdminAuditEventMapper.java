package io.github.codejinxz.yilian.modules.admin.dao.mybatis;

import org.apache.ibatis.annotations.Mapper;

/** 审计事件写入 Mapper：SQL 在 {@code mapper/AdminAuditEventMapper.xml}，回读自增主键。 */
@Mapper
public interface AdminAuditEventMapper {

    /**
     * 追加一条审计事件行。
     *
     * @param insert 插入参数，插入后回填 id
     * @return 影响行数
     */
    int insert(AdminAuditEventInsert insert);
}
