package net.locode.platform.template.service;

import net.locode.platform.application.dto.ProjectArchivePackage;
import net.locode.platform.application.po.ApplicationInfo;
import net.locode.platform.application.po.ApplicationVersion;
import net.locode.platform.template.po.ApplicationTemplate;

import java.util.Date;
import java.util.function.Consumer;

public interface TemplateSnapshotManager {
    record Snapshot(String applicationVersionId, String releaseCommitId, String infoCommitId, String contentDigest,
                    Date synchronizedAt) { }

    record SnapshotSummary(String applicationVersionId, String versionLabel, String tagName, Date synchronizedAt) { }

    String eligibleRepository(ApplicationInfo source);

    /** The callback commits the template row in its own short transaction after the complete snapshot is ready. */
    Snapshot synchronize(ApplicationTemplate template, Consumer<Snapshot> onPublished);

    default SnapshotSummary readSummaryIfPresent(String templateId) {
        return null;
    }

    default ApplicationVersion latestRelease(ApplicationInfo source) {
        return null;
    }

    default String versionLabel(String applicationVersionId) {
        return null;
    }

    /** Returns null when no snapshot has been published. Invalid snapshots fail validation. */
    ProjectArchivePackage readArchiveIfPresent(String templateId);

    ProjectArchivePackage readArchive(String templateId);

    byte[] readInfo(String templateId, String relativePath);

    void remove(String templateId);
}
