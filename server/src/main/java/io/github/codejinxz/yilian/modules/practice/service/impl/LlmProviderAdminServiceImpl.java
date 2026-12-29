package io.github.codejinxz.yilian.modules.practice.service.impl;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.BusinessException;
import io.github.codejinxz.yilian.modules.practice.llm.LlmProtocol;
import io.github.codejinxz.yilian.modules.practice.llm.LlmProviderCatalog;
import io.github.codejinxz.yilian.modules.practice.llm.LlmProviderDescriptor;
import io.github.codejinxz.yilian.modules.practice.llm.LlmProviderKeys;
import io.github.codejinxz.yilian.modules.practice.service.LlmProviderAdminService;
import io.github.codejinxz.yilian.modules.practice.service.dto.LlmProviderCreateRequest;
import io.github.codejinxz.yilian.modules.practice.service.dto.LlmProviderUpdateRequest;
import io.github.codejinxz.yilian.modules.practice.service.vo.LlmProviderView;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * {@link LlmProviderAdminService} 实现：目录读写经 {@link LlmProviderCatalog}（app_settings 单键，末写胜出）， 密钥状态经
 * {@link LlmProviderKeys} 解析链（DB 密文 &gt; env）。并发写目录是低频管理操作，读-改-写
 * 不加速锁（冲突窗口极小且最坏只是丢一次元数据修改，无数据完整性风险）；激活切换 / 删除保护等服务端规则 全部在本层强制（前端隐藏不算权限）。
 *
 * <p>事务口径：目录（app_settings）与密钥行（llm_provider_keys）是零物理外键的两张表， 「目录删除 + 密钥行删除」「条目写入 +
 * 密钥录入」必须同事务——密钥加密失败时元数据变更一并回滚， 不留「目录有密钥无」的中间态；一致性由应用层保证（审计留痕经 {@code @OperationLog} 切面）。
 */
@Service
public class LlmProviderAdminServiceImpl implements LlmProviderAdminService {

    private final LlmProviderCatalog catalog;

    private final LlmProviderKeys providerKeys;

    /**
     * @param catalog provider 目录存取
     * @param providerKeys 条目密钥解析链与入库存取
     */
    public LlmProviderAdminServiceImpl(LlmProviderCatalog catalog, LlmProviderKeys providerKeys) {
        this.catalog = catalog;
        this.providerKeys = providerKeys;
    }

    @Override
    public List<LlmProviderView> list() {
        LlmProviderCatalog.Catalog snapshot = catalog.read();
        return snapshot.providers().stream()
                .map(descriptor -> toView(descriptor, snapshot.activeId()))
                .toList();
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public LlmProviderView create(LlmProviderCreateRequest request, Long operatorId) {
        LlmProtocol protocol = requireProtocol(request.protocol());
        LlmProviderDescriptor descriptor =
                new LlmProviderDescriptor(
                        request.id(), request.name(), protocol, request.baseUrl(), request.model());
        // Bean Validation 已约束 id 形态，这里兜底校验（服务端唯一防线，防未来调用方绕过注解）。
        if (!descriptor.hasValidId()) {
            throw new BusinessException(ApiCode.VALIDATION_FAILED, "id 只允许小写字母、数字与连字符，且最长 64 字符");
        }
        LlmProviderCatalog.Catalog snapshot = catalog.read();
        if (snapshot.providers().stream()
                .anyMatch(existing -> existing.id().equals(descriptor.id()))) {
            throw new BusinessException(
                    ApiCode.VALIDATION_FAILED, "provider id 已存在：" + descriptor.id());
        }
        List<LlmProviderDescriptor> next = new ArrayList<>(snapshot.providers());
        next.add(descriptor);
        catalog.saveProviders(next, operatorId);
        // 写-only 密钥：非空白才录入；加密失败上抛让整个事务回滚，不留中间态。
        if (request.hasApiKey()) {
            providerKeys.upsert(descriptor.id(), request.apiKey().trim());
        }
        return toView(descriptor, snapshot.activeId());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public LlmProviderView update(String id, LlmProviderUpdateRequest request, Long operatorId) {
        LlmProtocol protocol = requireProtocol(request.protocol());
        LlmProviderDescriptor updated =
                new LlmProviderDescriptor(
                        id, request.name(), protocol, request.baseUrl(), request.model());
        LlmProviderCatalog.Catalog snapshot = catalog.read();
        List<LlmProviderDescriptor> next = new ArrayList<>();
        boolean found = false;
        for (LlmProviderDescriptor existing : snapshot.providers()) {
            if (existing.id().equals(updated.id())) {
                next.add(updated);
                found = true;
            } else {
                next.add(existing);
            }
        }
        if (!found) {
            throw new BusinessException(ApiCode.NOT_FOUND, "provider 不存在：" + updated.id());
        }
        catalog.saveProviders(next, operatorId);
        // 写-only 密钥：空/缺省=不变更（保留已入库密钥与 env 态）；非空白=加密覆盖。
        if (request.hasApiKey()) {
            providerKeys.upsert(id, request.apiKey().trim());
        }
        return toView(updated, snapshot.activeId());
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void delete(String id, Long operatorId) {
        LlmProviderCatalog.Catalog snapshot = catalog.read();
        List<LlmProviderDescriptor> next =
                snapshot.providers().stream()
                        .filter(existing -> !existing.id().equals(id))
                        .toList();
        if (next.size() == snapshot.providers().size()) {
            throw new BusinessException(ApiCode.NOT_FOUND, "provider 不存在：" + id);
        }
        if (id.equals(snapshot.activeId())) {
            // 激活中的条目是答疑等 AI 功能的当前数据源：拒绝直接删除，须先激活其他 provider
            // （三态降级兜底之外，管理端操作应显式无歧义）。
            throw new BusinessException(
                    ApiCode.VALIDATION_FAILED, "激活中的 provider 不能删除，请先激活其他 provider");
        }
        catalog.saveProviders(next, operatorId);
        // 密钥行与目录同事务删除（密钥投影表允许受控 DELETE，审计留痕走切面）；
        // 环境变量密钥不在库中，无从删也不改动。
        providerKeys.delete(id);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public LlmProviderView activate(String id, Long operatorId) {
        LlmProviderCatalog.Catalog snapshot = catalog.read();
        LlmProviderDescriptor target =
                snapshot.providers().stream()
                        .filter(existing -> existing.id().equals(id))
                        .findFirst()
                        .orElseThrow(
                                () ->
                                        new BusinessException(
                                                ApiCode.NOT_FOUND, "provider 不存在：" + id));
        if (!id.equals(snapshot.activeId())) {
            catalog.saveActive(id, operatorId);
        }
        return toView(target, id);
    }

    /**
     * 解析协议 wire 值；未知值 40000（不静默映射，fail-closed 与目录读取侧同口径）。
     *
     * @param raw wire 值
     * @return 协议枚举
     */
    private static LlmProtocol requireProtocol(String raw) {
        return LlmProtocol.fromWire(raw)
                .orElseThrow(
                        () ->
                                new BusinessException(
                                        ApiCode.VALIDATION_FAILED,
                                        "protocol 只允许 anthropic-messages / openai-chat / openai-responses"));
    }

    /**
     * 目录条目 → 管理端视图：hasKey 走解析链（入库可解密或 env 任一），keyLast4 只在有入库密钥行时给值（env 态不显示 last4）；明文密钥任何路径不进本视图。
     *
     * @param descriptor 目录条目
     * @param activeId 当前激活 id
     * @return 管理端 provider 视图（含 hasKey 与 keyLast4 投影）
     */
    private LlmProviderView toView(LlmProviderDescriptor descriptor, String activeId) {
        return new LlmProviderView(
                descriptor.id(),
                descriptor.name(),
                Objects.requireNonNull(descriptor.protocol()).wire(),
                descriptor.baseUrl(),
                descriptor.model(),
                providerKeys.hasKey(descriptor.id()),
                providerKeys.storedLast4(descriptor.id()).orElse(null),
                descriptor.id().equals(activeId));
    }
}
