package io.github.codejinxz.yilian.modules.practice.dao.jpa;

import io.github.codejinxz.yilian.modules.practice.dao.LlmProviderKeyDao;
import io.github.codejinxz.yilian.modules.practice.entity.LlmProviderKey;

import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

/** provider 入库密钥 Dao 的 JPA 实现：主键即目录条目 id，upsert 走「先查后写」。 */
@Repository
public class JpaLlmProviderKeyDao implements LlmProviderKeyDao {

    private final LlmProviderKeyJpaRepository providerKeys;

    /**
     * @param providerKeys 密钥行 Spring Data 仓库
     */
    public JpaLlmProviderKeyDao(LlmProviderKeyJpaRepository providerKeys) {
        this.providerKeys = providerKeys;
    }

    @Override
    public Optional<LlmProviderKey> findByProviderId(String providerId) {
        return providerKeys.findById(providerId);
    }

    @Override
    public List<LlmProviderKey> findAllKeys() {
        return providerKeys.findAll();
    }

    /**
     * upsert（见 Dao 接口）：先查既有行，覆盖字段后显式 save 落库。
     *
     * <p>不再依赖方法级事务里的实体脏检查：{@code save} 由 Spring Data 仓库自带的写事务提交，
     * 外层调用方（管理端写服务）有事务时自然加入同一事务，保证目录与密钥行原子。
     */
    @Override
    public LlmProviderKey upsert(LlmProviderKey key) {
        LlmProviderKey existing = providerKeys.findById(key.getProviderId()).orElse(null);
        if (existing == null) {
            return providerKeys.save(key);
        }
        existing.applyUpdate(key.getSecretCipher(), key.getKeyLast4(), key.getUpdatedAt());
        return providerKeys.save(existing);
    }

    /** 删除密钥行；exists + delete 的原子性依赖调用方 Service 的写事务（避免两调用之间并发插入造成误判）。 */
    @Override
    public boolean deleteByProviderId(String providerId) {
        if (!providerKeys.existsById(providerId)) {
            return false;
        }
        providerKeys.deleteById(providerId);
        return true;
    }
}
