package net.locode.platform.application.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.io.Serializable;
import java.util.Date;

@Data
@Schema(title = "Git只读连接诊断")
public class GitConnectionTestResult implements Serializable {
    private static final long serialVersionUID = 1L;
    private String configRevision;
    private String repositoryUrl;
    private String readStatus;
    private String writeStatus = "NOT_VERIFIED";
    private int branchCount;
    private boolean developmentBranchExists;
    private boolean releaseBranchExists;
    private boolean emptyRepository;
    private String diagnosticCode;
    private String diagnosticMessage;
    private Date checkedAt;
}
