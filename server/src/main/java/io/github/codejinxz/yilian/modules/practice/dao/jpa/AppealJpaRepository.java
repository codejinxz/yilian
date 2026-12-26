package io.github.codejinxz.yilian.modules.practice.dao.jpa;

import io.github.codejinxz.yilian.modules.practice.entity.Appeal;
import io.github.codejinxz.yilian.modules.practice.entity.Appeal.AppealKind;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** 申诉/不认同 Spring Data 仓库，只允许同包 JpaAppealDao 使用。 */
public interface AppealJpaRepository extends JpaRepository<Appeal, Long> {

    /**
     * 按提交与批注取记录。
     *
     * @param attemptId 提交 id
     * @param annotationKey 批注 key
     * @param kind 类型
     * @return 记录
     */
    Optional<Appeal> findByAttemptIdAndAnnotationKeyAndKind(
            String attemptId, String annotationKey, AppealKind kind);

    /**
     * 用户在题目集合上的指定类型记录。
     *
     * @param userId 用户 id
     * @param kind 类型
     * @param status 状态
     * @param sentenceIds 题目集合
     * @return 记录列表
     */
    List<Appeal> findByUserIdAndKindAndStatusAndSentenceIdIn(
            Long userId, AppealKind kind, String status, Collection<String> sentenceIds);

    /**
     * 某题目上指定类型与状态的记录（判分 overlay 数据源）。
     *
     * @param sentenceId 题目 ULID
     * @param kind 类型
     * @param status 状态
     * @return 记录列表
     */
    List<Appeal> findBySentenceIdAndKindAndStatus(
            String sentenceId, AppealKind kind, String status);

    /**
     * 用户全部指定类型记录。
     *
     * @param userId 用户 id
     * @param kind 类型
     * @param status 状态
     * @return 记录列表
     */
    List<Appeal> findByUserIdAndKindAndStatus(Long userId, AppealKind kind, String status);

    /**
     * 用户全部申诉/不认同记录（服务端账号导出用，append-only 全量读取）。
     *
     * @param userId 用户 id
     * @return 记录列表，created_at 升序
     */
    List<Appeal> findByUserIdOrderByCreatedAtAsc(Long userId);

    /**
     * 定向 UPDATE 落 LLM 初裁结果：只碰裁决六列，不触碰 status 与提交数据（append-only 纪律—— 判分/提交数据一经落库不改写，裁决列是 appeals
     * 作为「可变投影」的受控 UPDATE 面）。
     *
     * <p>WHERE 携带 status='PENDING' 条件（初裁侧原子门，与终审 {@link #updateFinalDecision} 同款条件 UPDATE）：
     * 申诉落库后初裁外呼期间（同步 LLM 最长 ~31.5s）该行 PENDING 可见于管理端，管理员可在此窗口合法终审； 无守卫时后到的初裁 UPDATE 会覆盖终审理由与
     * decided_by 且不可自愈。 行数=0 表示记录不存在或已被并发终审——调用方不得落初裁列，回执按存储真相（终审）投影。
     *
     * @param id 记录 id
     * @param decision 初裁原文 JSON 或占位
     * @param decisionReason 可展示理由
     * @param decidedBy 裁决者（LLM 或 null）
     * @param decidedAt 裁决时间
     * @param modelSnapshot 模型快照
     * @param promptVersionId prompt 注册表版本 id
     * @return 受影响行数（0=记录不存在或已被并发终审）
     */
    @Modifying
    @Query(
            "UPDATE Appeal a"
                    + " SET a.decision = :decision, a.decisionReason = :decisionReason,"
                    + " a.decidedBy = :decidedBy, a.decidedAt = :decidedAt,"
                    + " a.modelSnapshot = :modelSnapshot, a.promptVersionId = :promptVersionId"
                    + " WHERE a.id = :id AND a.status = 'PENDING'")
    int updateAdjudication(
            @Param("id") long id,
            @Param("decision") String decision,
            @Param("decisionReason") String decisionReason,
            @Param("decidedBy") String decidedBy,
            @Param("decidedAt") Instant decidedAt,
            @Param("modelSnapshot") String modelSnapshot,
            @Param("promptVersionId") Long promptVersionId);

    /**
     * 定向 UPDATE 落人工终审结果：只碰 status/decision_reason/decided_by/decided_at， decision JSON 保留初裁「AI
     * 意见」不覆盖。
     *
     * <p>WHERE 携带 status='PENDING' 条件（并发原子门）：终审是 PENDING 的唯一出口，应用层预检与 UPDATE 之间存在并发窗口，
     * 两位管理员同时裁决时后到者的 UPDATE 必须失配（受影响行数=0）而不是覆盖先到者的终审理由与时间—— 状态迁移的最后防线放在数据库层 （AGENTS
     * §3「幂等以数据库唯一约束为准」同款纪律）， 与复核的 uk_grading_attempt_sequence、申诉提交的 uk_appeal_annotation 兜底同构。
     *
     * @param id 记录 id
     * @param status 终审状态（ACCEPTED / REJECTED）
     * @param decisionReason 终审理由（必填）
     * @param decidedBy 裁决者（恒 ADMIN）
     * @param decidedAt 终审时间
     * @return 受影响行数；0 = 记录不存在或已被并发终审（调用方按 40900 冲突处理）
     */
    @Modifying
    @Query(
            "UPDATE Appeal a"
                    + " SET a.status = :status, a.decisionReason = :decisionReason,"
                    + " a.decidedBy = :decidedBy, a.decidedAt = :decidedAt"
                    + " WHERE a.id = :id AND a.status = 'PENDING'")
    int updateFinalDecision(
            @Param("id") long id,
            @Param("status") String status,
            @Param("decisionReason") String decisionReason,
            @Param("decidedBy") String decidedBy,
            @Param("decidedAt") Instant decidedAt);
}
