package io.github.codejinxz.yilian.common.config;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.context.annotation.Configuration;

/**
 * MyBatis 接线（双持久层分工）：JPA 负责实体写操作与单表 CRUD，MyBatis 负责复杂查询/统计/报表以及无业务实体的技术 SQL（日志/审计写入、幂等占位、Spring
 * Session 托管表、分区维护）。业务写路径与两套映射共用同一 DataSource 与事务管理器。
 *
 * <p>Mapper 接口统一放在各模块 {@code dao.mybatis} 包（公共技术 SQL 放 {@code common.dao.mybatis}），由本扫描注册；业务代码只依赖模块
 * {@code dao} 包下的 {@code *Dao} 契约接口，不直接注入 Mapper。SQL 统一写在 resources 的 mapper 目录 XML 中（位置见
 * application.yml 的 mapper-locations），动态筛选与 JOIN 不散落在注解里。
 */
@Configuration(proxyBeanMethods = false)
@MapperScan("io.github.codejinxz.yilian.**.dao.mybatis")
public class MyBatisConfig {
    // 扫描约定即全部配置；无额外 Bean，保持 mybatis-spring-boot 自动装配主导。
}
