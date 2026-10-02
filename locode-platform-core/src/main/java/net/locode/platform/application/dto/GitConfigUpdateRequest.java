package net.locode.platform.application.dto;

import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.common.ObjectException;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import lombok.ToString;
import net.locode.platform.framework.common.I18nSupport;

import java.io.Serializable;
import java.util.Set;

@Data
@Schema(title = "Git配置专用写入请求")
public class GitConfigUpdateRequest implements Serializable {
    private static final long serialVersionUID = 1L;
    private static final Set<String> FIELDS = Set.of("expectedConfigRevision", "enabled", "repositoryUrl",
            "developmentBranch", "releaseBranch", "tagPrefix", "authorName", "authorEmail",
            "credentialAction", "token");
    private String expectedConfigRevision;
    private Boolean enabled;
    private String repositoryUrl;
    private String developmentBranch;
    private String releaseBranch;
    private String tagPrefix;
    private String authorName;
    private String authorEmail;
    private String credentialAction;
    @JSONField(serialize = false)
    @ToString.Exclude
    private String token;

    /** 检查JSON原始类型，避免数字修订号静默转换为字符串。 */
    public static GitConfigUpdateRequest fromJson(JSONObject body) {
        if (body == null) throw invalid();
        for (String field : body.keySet()) {
            if (!FIELDS.contains(field)) throw invalid();
            Object value = body.get(field);
            if ("enabled".equals(field)) {
                if (!(value instanceof Boolean)) throw invalid();
            } else if (value != null && !(value instanceof String)) throw invalid();
        }
        if (!body.containsKey("enabled")) throw invalid();
        return body.toJavaObject(GitConfigUpdateRequest.class);
    }

    private static ObjectException invalid() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("error.git_config.invalid_request"));
    }
}
