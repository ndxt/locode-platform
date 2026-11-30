package net.locode.platform.config;

import net.locode.platform.specialty.store.SpecialtyCatalogGit;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.lib.Constants;
import org.eclipse.jgit.lib.Ref;
import org.eclipse.jgit.lib.Repository;
import org.eclipse.jgit.storage.file.FileRepositoryBuilder;
import org.eclipse.jgit.transport.CredentialsProvider;
import org.eclipse.jgit.transport.FetchResult;
import org.eclipse.jgit.transport.RefSpec;
import org.eclipse.jgit.transport.TagOpt;
import org.eclipse.jgit.util.FileUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.nio.file.DirectoryNotEmptyException;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;

final class SpecialtyCatalogStartup {
    private static final Logger logger = LoggerFactory.getLogger(SpecialtyCatalogStartup.class);
    private static final int TIMEOUT_SECONDS = 30;

    static void prepare(Path directory, String remote, String branch, CredentialsProvider credentials) throws Exception {
        SpecialtyCatalogGit.validateRemote(remote);
        logger.info("Preparing specialty catalog at {} (branch {})", directory, branch);
        try {
            synchronize(directory, remote, branch, credentials);
        } catch (Exception ex) {
            throw new IOException("Failed to prepare specialty catalog at " + directory + " (branch " + branch + ")", ex);
        }
    }

    static void synchronize(Path target, String remote, String branch, CredentialsProvider credentials) throws Exception {
        String head = Constants.R_HEADS + branch;
        if (!Repository.isValidRefName(head)) throw new IOException("Invalid specialty catalog branch: " + branch);
        target = target.toAbsolutePath().normalize();
        if (Files.notExists(target, LinkOption.NOFOLLOW_LINKS) || isEmptyDirectory(target)) {
            Path staging = Files.createTempDirectory(Files.createDirectories(target.getParent()), ".specialty-clone-");
            try {
                try (Git clone = Git.cloneRepository().setURI(remote).setBare(true).setBranch(head)
                        .setDirectory(staging.toFile()).setBranchesToClone(List.of(head)).setNoTags()
                        .setTimeout(TIMEOUT_SECONDS).setCredentialsProvider(credentials).call()) {
                    if (clone.getRepository().resolve(head + "^{commit}") == null)
                        throw new IOException("Missing specialty catalog branch: " + head);
                }
                try {
                    if (isEmptyDirectory(target)) {
                        Files.move(staging, target, StandardCopyOption.REPLACE_EXISTING);
                    } else {
                        Files.move(staging, target);
                    }
                    logger.info("Cloned specialty catalog to {} (branch {})", target, branch);
                    return;
                } catch (FileAlreadyExistsException | DirectoryNotEmptyException concurrentStartup) {
                    // Another API instance installed the repository first. Synchronize that copy below.
                }
            } finally {
                FileUtils.delete(staging.toFile(), FileUtils.RECURSIVE | FileUtils.RETRY | FileUtils.SKIP_MISSING);
            }
        }
        try (Repository repo = new FileRepositoryBuilder().setGitDir(target.toFile()).setMustExist(true).build()) {
            if (!repo.isBare()) throw new IOException("Expected a bare specialty catalog at " + target);
            String origin = repo.getConfig().getString("remote", "origin", "url");
            if (origin != null && !origin.equals(remote)) SpecialtyCatalogGit.validateRemote(origin);
            if (!repo.getObjectDatabase().getShallowCommits().isEmpty())
                throw new IOException("Expected a complete specialty catalog history at " + target);
            FetchResult fetch = Git.wrap(repo).fetch().setRemote(remote).setRefSpecs(new RefSpec(head + ":" + head))
                    .setTagOpt(TagOpt.NO_TAGS).setRemoveDeletedRefs(false)
                    .setTimeout(TIMEOUT_SECONDS).setCredentialsProvider(credentials).call();
            Ref remoteHead = fetch.getAdvertisedRef(head);
            if (remoteHead == null) throw new IOException("Missing remote specialty catalog branch: " + head);
            if (!remoteHead.getObjectId().equals(repo.resolve(head + "^{commit}")))
                throw new IOException("Could not fast-forward specialty catalog branch " + head + " at " + target);
            logger.info("Synchronized specialty catalog at {} ({} = {})", target, branch, remoteHead.getObjectId().name());
        }
    }

    private static boolean isEmptyDirectory(Path directory) throws IOException {
        if (!Files.isDirectory(directory, LinkOption.NOFOLLOW_LINKS)) return false;
        try (var entries = Files.newDirectoryStream(directory)) {
            return !entries.iterator().hasNext();
        }
    }
}
