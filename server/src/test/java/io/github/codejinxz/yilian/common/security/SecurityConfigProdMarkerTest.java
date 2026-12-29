package io.github.codejinxz.yilian.common.security;

import static org.hamcrest.Matchers.equalTo;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.PageResponse;
import io.github.codejinxz.yilian.common.logging.ErrorLogRecorder;
import io.github.codejinxz.yilian.modules.content.controller.BankController;
import io.github.codejinxz.yilian.modules.content.service.ContentQueryService;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

/** 激活 local 但设置 YILIAN_PROD_MARKER=true 时安全加固按 prod 从严。 */
@WebMvcTest(controllers = BankController.class)
@ActiveProfiles("local")
@TestPropertySource(properties = "YILIAN_PROD_MARKER=true")
@Import({
    SecurityConfig.class,
    RestAuthenticationEntryPoint.class,
    RestAccessDeniedHandler.class,
    PasswordChangeRequiredInterceptor.class
})
class SecurityConfigProdMarkerTest {

    @Autowired private MockMvc mockMvc;

    @MockitoBean private ContentQueryService contentQueryService;

    @MockitoBean private JwtDecoder jwtDecoder;

    @MockitoBean private ErrorLogRecorder errorLogRecorder;

    /** prod 标记开启：即使 active profile 含 local 也不放宽 CSP 与接口文档。 */
    @Test
    void prodMarkerForcesProdCspAndHidesApiDocs() throws Exception {
        when(contentQueryService.listBanks(
                        isNull(), isNull(), isNull(), isNull(), anyInt(), anyInt()))
                .thenReturn(PageResponse.of(List.of(), 1, 20, 0));

        mockMvc.perform(get("/api/banks"))
                .andExpect(status().isOk())
                .andExpect(
                        header().string(
                                        "Content-Security-Policy",
                                        equalTo(SecurityConfig.CSP_PROD)));

        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value(ApiCode.AUTH_REQUIRED.code()));
    }
}
