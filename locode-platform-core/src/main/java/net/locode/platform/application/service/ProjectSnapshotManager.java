package net.locode.platform.application.service;

import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.system.po.UserInfo;

public interface ProjectSnapshotManager {
    ProjectArchivePackage capture(String applicationId, ProjectSnapshotRequest request, UserInfo user);

    /** 单文档提交读取当前正文，沿用之前提交中已有的静态文件。 */
    ProjectArchivePackage captureForObjectCommit(String applicationId, UserInfo user);

    /** 在已有 VERSION 写事务内采集确切恢复结果；只允许 FULL DRAFT，不开启另一读事务。 */
    ProjectArchivePackage captureInVersionTransaction(String applicationId, UserInfo user);

    /** 只裁剪已冻结原生包；不查询来源数据库或改变其捕获时间/正式定义。来源及目标授权由外部操作负责。 */
    ProjectArchivePackage selectArchive(ProjectArchivePackage source, ProjectSnapshotRequest selection, String userCode);
}
