package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.annotation.JSONField;
import lombok.Getter;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseSingleData;

/**
 * 文件检查结果，统一封装 fileSize / xmlSchema / imageSize / txtTemplate / readability 各类检查的结构化输出
 */
@Getter
public class FileCheckResult {

    /** 检查是否通过 */
    private final boolean passed;

    /** 检查类型 */
    private final String checkType;

    /** 被检查的文件名 */
    private final String fileName;

    /** 人类可读的结果摘要 */
    private final String message;

    /**
     * 各检查类型的结构化详情：
     * - fileSize:     FileSizeDetail（fileSize, ruleExpr）
     * - xmlSchema:    JSONObject（XMLSchemaValidationUtil 原始结果）
     * - imageSize:    ImageSizeDetail（width, height, dpi, ruleExpr）
     * - txtTemplate:  TxtTemplate.CompareResult（totalLines, diffLines, skippedLines, differences）
     * - readability:  String（文件格式名，如 "PDF"）
     */
    private final Object detail;

    private FileCheckResult(boolean passed, String checkType, String fileName, String message, Object detail) {
        this.passed = passed;
        this.checkType = checkType;
        this.fileName = fileName;
        this.message = message;
        this.detail = detail;
    }

    public static FileCheckResult pass(String checkType, String fileName, String message, Object detail) {
        return new FileCheckResult(true, checkType, fileName, message, detail);
    }

    public static FileCheckResult fail(String checkType, String fileName, String message, Object detail) {
        return new FileCheckResult(false, checkType, fileName, message, detail);
    }

    /**
     * 转换为 ResponseData，供 runOpt() 返回。
     * 成功：code=0，data=this；失败：code=705（后置条件验证失败），data=this。
     */
    @JSONField(serialize = false)
    public ResponseData toResponseData() {
        if (passed) {
            ResponseSingleData resp = new ResponseSingleData(message);
            resp.setData(this);
            return resp;
        } else {
            return ResponseData.makeErrorMessageWithData(
                    this, ResponseData.ERROR_POSTCONDITION_FAILED, message);
        }
    }

    // ---- 内部 detail 类 ----

    @Getter
    public static class FileSizeDetail {
        private final long fileSize;
        private final String ruleExpr;

        public FileSizeDetail(long fileSize, String ruleExpr) {
            this.fileSize = fileSize;
            this.ruleExpr = ruleExpr;
        }
    }

    @Getter
    public static class ImageSizeDetail {
        private final int width;
        private final int height;
        private final int dpi;
        private final String ruleExpr;

        public ImageSizeDetail(int width, int height, int dpi, String ruleExpr) {
            this.width = width;
            this.height = height;
            this.dpi = dpi;
            this.ruleExpr = ruleExpr;
        }
    }
}
