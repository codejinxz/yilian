package io.github.codejinxz.yilian.modules.practice.dao.jpa;

import io.github.codejinxz.yilian.modules.practice.dao.AppealDao;
import io.github.codejinxz.yilian.modules.practice.entity.Appeal;
import io.github.codejinxz.yilian.modules.practice.entity.Appeal.AppealKind;

import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * 申诉/不认同 Dao 的 JPA 实现。
 *
 * <p>读取方法依赖 Spring Data 仓库自身事务；两个定向 UPDATE 不带事务标注，由调用方 Service （终审服务或申诉提交链路的单条更新事务模板）提供写事务边界。
 */
@Repository
public class JpaAppealDao implements AppealDao {

    private final AppealJpaRepository appeals;

    /**
     * @param appeals 申诉 Spring Data 仓库
     */
    public JpaAppealDao(AppealJpaRepository appeals) {
        this.appeals = appeals;
    }

    @Override
    public Appeal save(Appeal appeal) {
        return appeals.save(appeal);
    }

    @Override
    public Optional<Appeal> findByAttemptAndKey(
            String attemptId, String annotationKey, AppealKind kind) {
        return appeals.findByAttemptIdAndAnnotationKeyAndKind(attemptId, annotationKey, kind);
    }

    @Override
    public List<Appeal> findDisputed(Long userId, Collection<String> sentenceIds) {
        return appeals.findByUserIdAndKindAndStatusAndSentenceIdIn(
                userId, AppealKind.DISPUTE, "ACCEPTED", sentenceIds);
    }

    @Override
    public List<Appeal> findAcceptedAppeals(String sentenceId) {
        return appeals.findBySentenceIdAndKindAndStatus(sentenceId, AppealKind.APPEAL, "ACCEPTED");
    }

    @Override
    public Optional<Appeal> findById(Long id) {
        return appeals.findById(id);
    }

    @Override
    public List<Appeal> findAllByUser(Long userId) {
        return appeals.findByUserIdOrderByCreatedAtAsc(userId);
    }

    @Override
    public int updateAdjudication(
            long id,
            String decision,
            String decisionReason,
            String decidedBy,
            Instant decidedAt,
            String modelSnapshot,
            Long promptVersionId) {
        return appeals.updateAdjudication(
                id, decision, decisionReason, decidedBy, decidedAt, modelSnapshot, promptVersionId);
    }

    @Override
    public int updateFinalDecision(
            long id, String status, String decisionReason, Instant decidedAt) {
        return appeals.updateFinalDecision(id, status, decisionReason, "ADMIN", decidedAt);
    }
}
