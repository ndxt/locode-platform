package net.locode.platform.application.service;

import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.dto.ProjectSnapshotRequest;
import net.locode.platform.system.po.UserInfo;

public interface ProjectSnapshotManager {
    ProjectArchivePackage capture(String applicationId, ProjectSnapshotRequest request, UserInfo user);
}
