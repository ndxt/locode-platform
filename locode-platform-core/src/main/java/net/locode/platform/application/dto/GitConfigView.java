package net.locode.platform.application.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;
import java.io.Serializable;

@Data
@Schema(title = "不含凭据的Git配置")
public class GitConfigView implements Serializable {
    private static final long serialVersionUID = 1L;
    private int configVersion;
    private String configRevision;
    private String projectIdentity;
    private boolean enabled;
    private String repositoryUrl;
    private String authType;
    private String developmentBranch;
    private String releaseBranch;
    private String tagPrefix;
    private String authorName;
    private String authorEmail;
    private boolean hasCredential;
}
