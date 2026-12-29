package io.github.codejinxz.yilian.modules.upload.api;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.ApiResponse;
import io.github.codejinxz.yilian.modules.upload.exception.ImportFileTooLargeException;
import io.github.codejinxz.yilian.modules.upload.support.ImportFilePolicy;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

/** 导入请求异常出口：文件超限统一映射 41300 + HTTP 413，文案只暴露上限。 */
class ImportExceptionHandlerTest {

    private final ImportExceptionHandler handler = new ImportExceptionHandler();

    /** 容器层拒绝超大文件：413 与 41300 信封，文案给出 5MB 上限。 */
    @Test
    void containerUploadLimitMapsTo41300() {
        ResponseEntity<ApiResponse<Void>> response =
                handler.handleMaxUploadSize(
                        new MaxUploadSizeExceededException(
                                ImportFilePolicy.MAX_FILE_SIZE_BYTES + 1));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getCode()).isEqualTo(ApiCode.FILE_TOO_LARGE.code());
        assertThat(response.getBody().getMessage()).contains("5MB");
    }

    /** 服务层二次校验超限：同样映射 41300 + HTTP 413。 */
    @Test
    void serviceUploadLimitMapsTo41300() {
        ResponseEntity<ApiResponse<Void>> response =
                handler.handleTooLarge(
                        new ImportFileTooLargeException(
                                ImportFilePolicy.MAX_FILE_SIZE_BYTES + 1,
                                ImportFilePolicy.MAX_FILE_SIZE_BYTES));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getCode()).isEqualTo(ApiCode.FILE_TOO_LARGE.code());
        assertThat(response.getBody().getMessage()).contains("5MB");
    }
}
