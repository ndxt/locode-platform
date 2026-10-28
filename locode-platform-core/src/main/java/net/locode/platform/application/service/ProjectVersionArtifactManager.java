package net.locode.platform.application.service;

import net.locode.platform.application.dto.ProjectArchivePackage;

import java.io.IOException;

/** Server-owned durable frozen packages. Keys are never accepted as public download paths. */
public interface ProjectVersionArtifactManager {
    String write(String operationId, String kind, ProjectArchivePackage archive) throws IOException;
    ProjectArchivePackage read(String relativeKey, String expectedDigest) throws IOException;
    void restoreSameArchive(String relativeKey, String expectedDigest, ProjectArchivePackage archive) throws IOException;
}
