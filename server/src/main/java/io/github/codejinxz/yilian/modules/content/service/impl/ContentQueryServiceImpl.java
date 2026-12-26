package io.github.codejinxz.yilian.modules.content.service.impl;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.BusinessException;
import io.github.codejinxz.yilian.common.api.PageResponse;
import io.github.codejinxz.yilian.common.config.CacheConfig;
import io.github.codejinxz.yilian.common.util.StringUtils;
import io.github.codejinxz.yilian.modules.content.dao.BankDao;
import io.github.codejinxz.yilian.modules.content.dao.PickerSentenceQueryDao;
import io.github.codejinxz.yilian.modules.content.dao.PickerSentenceRow;
import io.github.codejinxz.yilian.modules.content.dao.PracticeCandidateQueryDao;
import io.github.codejinxz.yilian.modules.content.dao.PracticeCandidateRow;
import io.github.codejinxz.yilian.modules.content.dao.SentenceDao;
import io.github.codejinxz.yilian.modules.content.entity.BankVisibility;
import io.github.codejinxz.yilian.modules.content.entity.ContentStatus;
import io.github.codejinxz.yilian.modules.content.entity.Sentence;
import io.github.codejinxz.yilian.modules.content.entity.SentenceBank;
import io.github.codejinxz.yilian.modules.content.entity.SentenceVersion;
import io.github.codejinxz.yilian.modules.content.service.ContentQueryService;
import io.github.codejinxz.yilian.modules.content.service.vo.BankView;
import io.github.codejinxz.yilian.modules.content.service.vo.PickerSentenceView;
import io.github.codejinxz.yilian.modules.content.service.vo.SentenceChunk;
import io.github.codejinxz.yilian.modules.content.service.vo.SentenceDetail;
import io.github.codejinxz.yilian.modules.content.service.vo.SentencePage;

import org.springframework.cache.annotation.Cacheable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * 内容只读查询实现：题库列表、详情、按银行级版本增量拉题。
 *
 * <p>可见性规则（对应 API §5.1–§5.3）：题库可读集合恒为「已发布且未软删」，匿名只看 PUBLIC， 登录用户额外可读自己的私有题库；私有题库对匿名统一按不可见处理，
 * 登录后非所有者才回 40300， 增量拉取对匿名回 40100 以提示「登录后可能可见」。未发布（DRAFT）题目对非管理端完全跳过， 停用/回收/归档题目按 tombstone
 * 返回，客户端据此清理本地缓存。
 */
@Service
public class ContentQueryServiceImpl implements ContentQueryService {

    /** 单页题库/题目条数上限；与管理端分页口径一致，防止一次拉取拖垮内存。 */
    private static final int MAX_PAGE_SIZE = 100;

    /** 页码上限；与内容管理端口径一致（MAX_PAGE=10_000），防止深页码 offset 溢出。 */
    private static final int MAX_PAGE = 10_000;

    /** 增量拉取单页条数上限，对应 API §1.6 的 limit 1–200。 */
    private static final int MAX_LIMIT = 200;

    private final BankDao bankDao;

    private final SentenceDao sentenceDao;

    private final PracticeCandidateQueryDao practiceCandidateQueryDao;

    private final PickerSentenceQueryDao pickerSentenceQueryDao;

    private final BankMetadataCache bankMetadataCache;

    private final ObjectMapper objectMapper;

    /**
     * 注入题库与题目 Dao、练习候选/选题句列表查询 Dao、题库元数据缓存装配，以及解析快照 JSON 列的映射器。
     *
     * @param bankDao 题库 Dao
     * @param sentenceDao 题目与快照 Dao
     * @param practiceCandidateQueryDao 练习候选 JOIN 查询 Dao（MyBatis 实现）
     * @param pickerSentenceQueryDao 选题句列表 JOIN 查询 Dao（MyBatis 实现）
     * @param bankMetadataCache 题库元数据缓存（匿名公开读）
     * @param objectMapper Spring Boot 提供的 Jackson 3 映射器
     */
    public ContentQueryServiceImpl(
            BankDao bankDao,
            SentenceDao sentenceDao,
            PracticeCandidateQueryDao practiceCandidateQueryDao,
            PickerSentenceQueryDao pickerSentenceQueryDao,
            BankMetadataCache bankMetadataCache,
            ObjectMapper objectMapper) {
        this.bankDao = bankDao;
        this.sentenceDao = sentenceDao;
        this.practiceCandidateQueryDao = practiceCandidateQueryDao;
        this.pickerSentenceQueryDao = pickerSentenceQueryDao;
        this.bankMetadataCache = bankMetadataCache;
        this.objectMapper = objectMapper;
    }

    /**
     * 题库列表：匿名只返回公开题库，登录后附加自己的私有题库。
     *
     * <p>可见集合由 Dao 固定为已发布且未软删；题数逐题统计，页容量有上限（≤100），代价可控。 请求其他状态时直接返回空页：可见集合里不可能有它们，静默空页比报错更贴近筛选语义。
     *
     * <p>匿名请求走 L1 缓存：键为筛选参数指纹（见 {@link BankMetadataCache#listCacheKey}）， {@code sync = true}
     * 防同键并发重建；登录请求结果含私有题库、键需带用户上下文， 不缓存。失效由写路径经 {@code BankMetadataCache#evictWrittenBanks}
     * 在事务提交后执行。
     *
     * @param userId 当前用户 id，可为 null
     * @param keyword 关键字
     * @param visibility 可见性过滤
     * @param status 状态过滤，仅 PUBLISHED 有效；null 视为 PUBLISHED
     * @param page 页码
     * @param size 每页大小
     * @return 分页视图
     */
    @Override
    @Transactional(readOnly = true)
    @Cacheable(
            cacheNames = CacheConfig.CACHE_BANK_LIST,
            key =
                    "T(io.github.codejinxz.yilian.modules.content.service.impl.BankMetadataCache)"
                            + ".listCacheKey(#keyword, #visibility, #status, #page, #size)",
            condition = "#userId == null",
            sync = true)
    public PageResponse<BankView> listBanks(
            Long userId,
            String keyword,
            BankVisibility visibility,
            ContentStatus status,
            int page,
            int size) {
        requireValidPage(page, size);
        if (status != null && status != ContentStatus.PUBLISHED) {
            return PageResponse.of(List.of(), page, size, 0);
        }
        // keyword 走 LIKE 转义（StringUtils.escapeLike）：用户输入的 %/_ 是字面量，
        // 检索语义=纯 contains。
        String normalizedKeyword = StringUtils.escapeLike(keyword);
        Page<SentenceBank> result =
                bankDao.searchVisible(
                        userId,
                        normalizedKeyword,
                        visibility,
                        PageRequest.of(page - 1, size, Sort.by(Sort.Direction.ASC, "id")));
        List<BankView> items = result.getContent().stream().map(this::toBankView).toList();
        return PageResponse.of(items, page, size, result.getTotalElements());
    }

    /**
     * 题库详情。
     *
     * <p>私有题库对匿名按「不存在」返回（40401），避免向未登录探测者泄露题库存在性； 登录后非所有者回 40300，与 API §5.2 的错误码约定一致。
     *
     * <p>匿名请求走 L1 缓存：正缓存返回视图，负缓存（不存在/不可见）转 40401， 语义与直查库完全一致；登录/管理端维持直查库，理由见 {@link
     * BankMetadataCache} 类注释。
     *
     * @param bankId 题库 id
     * @param userId 当前用户 id，可为 null
     * @param admin 是否管理端
     * @return 题库视图
     */
    @Override
    @Transactional(readOnly = true)
    public BankView getBank(long bankId, Long userId, boolean admin) {
        if (userId == null && !admin) {
            return unwrapPublic(bankMetadataCache.loadPublicBankView(bankId));
        }
        SentenceBank bank = requireVisibleBank(bankId, userId, admin, false);
        return toBankView(bank);
    }

    /**
     * 解包匿名公开题库缓存条目：负缓存条目按「不存在」转 40401，与直查库的错误语义一致。
     *
     * @param entry 缓存条目
     * @return 题库视图
     */
    private static BankView unwrapPublic(BankMetadataCache.Entry entry) {
        if (entry instanceof BankMetadataCache.Absent) {
            throw new BusinessException(ApiCode.BANK_NOT_FOUND);
        }
        return ((BankMetadataCache.Present) entry).view();
    }

    /**
     * 按 sinceVersion 增量拉取题目。
     *
     * <p>不可练状态（DRAFT/DISABLED/RECYCLED/ARCHIVED）对练习端一律返回 tombstone——增量流不变式： 任何不可练状态都给
     * tombstone，客户端据此清理本地缓存；从未发布过的 DRAFT 行多给一条 tombstone 对客户端无害（未知 id 直接忽略）。
     *
     * <p>游标语义遵循 API §1.6：{@code version > sinceVersion}，升序返回； {@code nextSinceVersion} 取本页最大
     * version，无数据时等于 {@code sinceVersion}； {@code hasMore} 以「取满 limit」近似，客户端拉到空页自然终止。
     *
     * @param bankId 题库 id
     * @param sinceVersion 起始版本
     * @param limit 每页条数
     * @param userId 当前用户 id，可为 null
     * @param admin 是否管理端
     * @return 增量响应
     */
    @Override
    @Transactional(readOnly = true)
    public SentencePage listSentences(
            long bankId, long sinceVersion, int limit, Long userId, boolean admin) {
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new BusinessException(ApiCode.INVALID_PAGINATION);
        }
        if (sinceVersion < 0) {
            throw new BusinessException(ApiCode.INVALID_SINCE_VERSION);
        }
        SentenceBank bank = requireVisibleBank(bankId, userId, admin, true);
        if (sinceVersion > bank.getVersion()) {
            throw new BusinessException(ApiCode.INVALID_SINCE_VERSION);
        }
        List<Sentence> rows = sentenceDao.findChangedSince(bankId, sinceVersion, limit);
        List<SentenceDetail> items = new ArrayList<>(rows.size());
        for (Sentence row : rows) {
            if (!admin && !isPublishedActive(row)) {
                items.add(
                        SentenceDetail.tombstone(
                                row.getId(), bankId, row.getVersion(), row.getStatus().name()));
                continue;
            }
            items.add(toSentenceDetail(row));
        }
        long nextSinceVersion = rows.isEmpty() ? sinceVersion : rows.getLast().getVersion();
        boolean hasMore = rows.size() == limit;
        return new SentencePage(bank.getVersion(), items, nextSinceVersion, hasMore);
    }

    /**
     * 按 id 取题目详情（可能为 tombstone）。
     *
     * <p>本方法不带用户上下文，可见性由调用方（practice 模块）负责校验；题目已删时返回 tombstone， 快照缺失视为数据损坏，直接抛错进入 error_log
     * 而不是静默降级。
     *
     * @param sentenceId 题目 id
     * @return 题目视图；题目不存在时为空
     */
    @Override
    @Transactional(readOnly = true)
    public Optional<SentenceDetail> findSentence(String sentenceId) {
        return sentenceDao.findById(sentenceId).map(this::requireDetail);
    }

    /**
     * 练习选题句列表（API §5.3.1）。
     *
     * <p>可见性复用 {@link #requireVisibleBank(long, Long, boolean, boolean)}（匿名私有回 40100、 非所有者回
     * 40300、不存在/未发布/已软删回 40401）；练过态在 SQL 内 LEFT JOIN 当前用户复习卡取得， 匿名与未练过行两列为
     * null（前端展示「未学」）。结果带逐行用户态与筛选指纹，组合爆炸，不做缓存—— 单页 ≤100 行、只读查询，直查库代价可控（可见性布尔判定同样直查库）。
     *
     * @param bankId 题库 id
     * @param userId 当前用户 id，可为 null
     * @param keyword 关键字
     * @param level 难度精确过滤
     * @param status 状态精确过滤，null 缺省隐藏回收站
     * @param page 页码
     * @param size 每页大小
     * @return 分页选题句
     */
    @Override
    @Transactional(readOnly = true)
    public PageResponse<PickerSentenceView> listPickerSentences(
            long bankId,
            Long userId,
            String keyword,
            String level,
            ContentStatus status,
            int page,
            int size) {
        requireValidPage(page, size);
        requireVisibleBank(bankId, userId, false, true);
        // keyword 走 LIKE 转义（StringUtils.escapeLike）：用户输入的 %/_ 是字面量，
        // 检索语义=纯 contains（与管理端列表同口径）。
        String normalizedKeyword = StringUtils.escapeLike(keyword);
        String normalizedLevel = level == null || level.isBlank() ? null : level.trim();
        // 缺省隐藏回收站（与管理端跨题库列表同契约）；显式传 status（含 RECYCLED）时按精确状态过滤。
        boolean hideRecycled = status == null;
        String statusRaw = status == null ? null : status.name();
        List<PickerSentenceRow> rows =
                pickerSentenceQueryDao.search(
                        bankId,
                        userId,
                        normalizedKeyword,
                        normalizedLevel,
                        statusRaw,
                        hideRecycled,
                        (page - 1) * size,
                        size);
        long total =
                pickerSentenceQueryDao.count(
                        bankId,
                        userId,
                        normalizedKeyword,
                        normalizedLevel,
                        statusRaw,
                        hideRecycled);
        List<PickerSentenceView> items =
                rows.stream()
                        .map(
                                row ->
                                        new PickerSentenceView(
                                                row.sentenceId(),
                                                row.zh(),
                                                row.level(),
                                                row.status(),
                                                row.reviewState(),
                                                row.reviewDueAt()))
                        .toList();
        return PageResponse.of(items, page, size, total);
    }

    /**
     * 按 id 批量取题目详情。
     *
     * <p>保持入参顺序；不存在的 id 直接跳过。题目量与答题记录同量级，逐条查询即可， 暂不为一次性读取引入批量 Dao。
     *
     * @param sentenceIds 题目 id 集合
     * @return 题目视图列表
     */
    @Override
    @Transactional(readOnly = true)
    public List<SentenceDetail> findSentences(Collection<String> sentenceIds) {
        if (sentenceIds == null || sentenceIds.isEmpty()) {
            return List.of();
        }
        List<SentenceDetail> items = new ArrayList<>(sentenceIds.size());
        for (String sentenceId : sentenceIds) {
            sentenceDao.findById(sentenceId).map(this::requireDetail).ifPresent(items::add);
        }
        return List.copyOf(items);
    }

    /**
     * 练习候选：只返回当前用户可见题库中已发布、未入队（无非 NEW 复习卡）的题目。
     *
     * <p>单条 MyBatis JOIN 直出（复杂查询归 MyBatis）；可见性与「未入队」都在 SQL 过滤（数据层为准）， 快照缺失的候选在 JOIN
     * 中天然丢弃：练习不能用残缺数据，宁可少一题也不能崩一次拉题。
     *
     * @param userId 当前用户 id，可为 null（匿名）
     * @param bankId 题库 id，可为 null
     * @param excludeIds 排除题目集合，可空
     * @param tag 考点筛选（sentence_versions.tags JSON 精确成员匹配），可为 null
     * @param limit 最多条数
     * @return 候选题目
     */
    @Override
    @Transactional(readOnly = true)
    public List<SentenceDetail> findPracticeCandidates(
            Long userId, Long bankId, Collection<String> excludeIds, String tag, int limit) {
        List<PracticeCandidateRow> rows =
                practiceCandidateQueryDao.findCandidates(userId, bankId, excludeIds, tag, limit);
        return rows.stream().map(this::toDetail).toList();
    }

    /**
     * 校验题库对当前用户可见（practice.next 显式 bankId 过滤的前置校验，API §6.1 错误表 40401）。
     *
     * <p>登录用户直查库（不走匿名缓存）：练习端恒带登录态，缓存条目不覆盖「他人私有库」等分支； 校验失败抛出的错误码与 {@link #getBank(long, Long,
     * boolean)} 完全一致。
     *
     * @param bankId 题库 id
     * @param userId 当前用户 id，可为 null
     */
    @Override
    @Transactional(readOnly = true)
    public void requireVisibleBank(long bankId, Long userId) {
        requireVisibleBank(bankId, userId, false, false);
    }

    /**
     * 判断题库对当前用户可见（练习端口径，与 {@link #requireVisibleBank(long, Long, boolean, boolean)} 同规则的布尔版）。
     *
     * @param bankId 题库 id
     * @param userId 当前用户 id，可为 null
     * @return 可见返回 true；题库不存在时为 false
     */
    @Override
    @Transactional(readOnly = true)
    public boolean isBankVisibleToUser(long bankId, Long userId) {
        return bankDao.findById(bankId).map(bank -> isVisibleBank(bank, userId)).orElse(false);
    }

    /**
     * 校验分页参数，越界统一抛 40004。
     *
     * <p>页码带上限（与内容管理端口径一致 MAX_PAGE=10_000）：深页码的 {@code (page-1)*size} 会把 客户端输入错误放大成 500，负数页码本就被
     * {@code page < 1} 拒绝。
     *
     * @param page 页码，从 1 开始，≤10_000
     * @param size 每页大小，1–100
     */
    private static void requireValidPage(int page, int size) {
        if (page < 1 || page > MAX_PAGE || size < 1 || size > MAX_PAGE_SIZE) {
            throw new BusinessException(ApiCode.INVALID_PAGINATION);
        }
    }

    /**
     * 判断题目是否处于「已发布且未软删」。
     *
     * @param sentence 题目
     * @return 可对练习端返回完整内容时为 true
     */
    private static boolean isPublishedActive(Sentence sentence) {
        return sentence.getDeletedAt() == null && sentence.getStatus() == ContentStatus.PUBLISHED;
    }

    /**
     * 练习端题库可见性判定（与 {@link #requireVisibleBank(long, Long, boolean, boolean)} 同口径的布尔版）：
     * 已发布、未软删，且为公开库或登录用户本人的私有库。
     *
     * @param bank 题库实体
     * @param userId 当前用户 id，可为 null（匿名只看公开库）
     * @return 可见返回 true
     */
    private static boolean isVisibleBank(SentenceBank bank, Long userId) {
        return bank.getStatus() == ContentStatus.PUBLISHED
                && bank.getDeletedAt() == null
                && (bank.getVisibility() == BankVisibility.PUBLIC
                        || (userId != null && userId.equals(bank.getOwnerId())));
    }

    /**
     * 取可见题库：不存在回 40401；私有题库匿名回 {@code authRequiredForPrivate} 决定的错误码， 登录后非所有者回 40300；未发布或已软删对非管理端一律
     * 40401。
     *
     * @param bankId 题库 id
     * @param userId 当前用户 id，可为 null
     * @param admin 是否管理端
     * @param authRequiredForPrivate 匿名访问私有题库时是否回 40100（增量拉取场景）
     * @return 可见题库
     */
    private SentenceBank requireVisibleBank(
            long bankId, Long userId, boolean admin, boolean authRequiredForPrivate) {
        SentenceBank bank =
                bankDao.findById(bankId)
                        .orElseThrow(() -> new BusinessException(ApiCode.BANK_NOT_FOUND));
        if (admin) {
            return bank;
        }
        if (bank.getVisibility() == BankVisibility.PRIVATE) {
            if (userId == null) {
                throw new BusinessException(
                        authRequiredForPrivate ? ApiCode.AUTH_REQUIRED : ApiCode.BANK_NOT_FOUND);
            }
            if (!userId.equals(bank.getOwnerId())) {
                throw new BusinessException(ApiCode.ACCESS_DENIED);
            }
        }
        if (bank.getStatus() != ContentStatus.PUBLISHED || bank.getDeletedAt() != null) {
            // 未发布/已软删题库对练习端等同不存在，不泄露其状态与存在性。
            throw new BusinessException(ApiCode.BANK_NOT_FOUND);
        }
        return bank;
    }

    /**
     * 构造题库视图，题数按「已发布且未删」统计。
     *
     * @param bank 题库实体
     * @return 视图
     */
    private BankView toBankView(SentenceBank bank) {
        long sentenceCount = bankDao.countPublishedSentences(bank.getId());
        return BankView.of(
                bank.getId(),
                bank.getOwnerId(),
                bank.getName(),
                bank.getDescription(),
                bank.getVisibility().name(),
                bank.getStatus().name(),
                bank.getVersion(),
                sentenceCount);
    }

    /**
     * 构造题目详情：已删回 tombstone，其余必须能取到当前快照。
     *
     * @param sentence 题目实体
     * @return 题目视图
     */
    private SentenceDetail requireDetail(Sentence sentence) {
        if (sentence.getDeletedAt() != null) {
            return SentenceDetail.tombstone(
                    sentence.getId(),
                    sentence.getBankId(),
                    sentence.getVersion(),
                    sentence.getStatus().name());
        }
        return toSentenceDetail(sentence);
    }

    /**
     * 按当前快照构造完整题目详情。
     *
     * @param sentence 题目实体
     * @return 题目视图
     */
    private SentenceDetail toSentenceDetail(Sentence sentence) {
        Long currentVersionId = sentence.getCurrentVersionId();
        if (currentVersionId == null) {
            throw new IllegalStateException("题目缺少内容快照: " + sentence.getId());
        }
        SentenceVersion snapshot =
                sentenceDao.findVersionsByIds(List.of(currentVersionId)).stream()
                        .findFirst()
                        .orElseThrow(
                                () -> new IllegalStateException("题目快照缺失: " + sentence.getId()));
        return toDetail(sentence, snapshot);
    }

    /**
     * 由题目身份与内容快照组装视图。
     *
     * @param sentence 题目实体
     * @param snapshot 当前内容快照
     * @return 题目视图
     */
    private SentenceDetail toDetail(Sentence sentence, SentenceVersion snapshot) {
        return new SentenceDetail(
                sentence.getId(),
                Long.toString(sentence.getBankId()),
                sentence.getVersion(),
                snapshot.getId() == null ? null : Long.toString(snapshot.getId()),
                snapshot.getVersionNo(),
                sentence.getStatus().name(),
                false,
                snapshot.getZh(),
                snapshot.getRef(),
                snapshot.getNote(),
                parseArray(snapshot.getChunks(), SentenceChunk[].class),
                parseArray(snapshot.getBlank(), Integer[].class),
                parseArray(snapshot.getTags(), String[].class),
                snapshot.getLevel());
    }

    /**
     * 由练习候选 JOIN 行组装视图。
     *
     * @param row 候选查询行
     * @return 题目视图
     */
    private SentenceDetail toDetail(PracticeCandidateRow row) {
        return new SentenceDetail(
                row.sentenceId(),
                Long.toString(row.bankId()),
                row.version(),
                row.versionId() == null ? null : Long.toString(row.versionId()),
                row.versionNo(),
                row.status(),
                false,
                row.zh(),
                row.ref(),
                row.note(),
                parseArray(row.chunks(), SentenceChunk[].class),
                parseArray(row.blank(), Integer[].class),
                parseArray(row.tags(), String[].class),
                row.level());
    }

    /**
     * 解析快照中的 JSON 数组列为不可变列表。
     *
     * <p>快照列由导入校验保证非空且结构合法；解析失败按未知异常上抛，由全局出口转 500 并落 error_log。
     *
     * @param json JSON 数组文本，可为 null
     * @param elementType 数组元素类型
     * @param <T> 元素类型
     * @return 不可变列表；入参为 null 时返回 null
     */
    private <T> List<T> parseArray(String json, Class<T[]> elementType) {
        if (json == null) {
            return null;
        }
        return List.of(objectMapper.readValue(json, elementType));
    }
}
