package net.locode.platform.template.service.impl;

import com.centit.support.common.ObjectException;
import net.locode.platform.application.utils.GitConfigCrypto;
import org.apache.commons.lang3.StringUtils;
import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.api.errors.GitAPIException;
import org.eclipse.jgit.lib.Constants;
import org.eclipse.jgit.lib.FileMode;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.ObjectLoader;
import org.eclipse.jgit.lib.Ref;
import org.eclipse.jgit.lib.Repository;
import org.eclipse.jgit.revwalk.RevCommit;
import org.eclipse.jgit.revwalk.RevTag;
import org.eclipse.jgit.revwalk.RevWalk;
import org.eclipse.jgit.transport.CredentialsProvider;
import org.eclipse.jgit.transport.RefSpec;
import org.eclipse.jgit.transport.TagOpt;
import org.eclipse.jgit.transport.UsernamePasswordCredentialsProvider;
import org.eclipse.jgit.treewalk.TreeWalk;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** Read-only Git transport. The bare Git directory is temporary and is never published as part of a template. */
@Component
class TemplateGitReader {
    private static final int TIMEOUT_SECONDS = 15;
    @Autowired private GitConfigCrypto crypto;

    Map<String, Ref> remoteRefs(String url, String encryptedToken) {
        CredentialsProvider credential = credentials(encryptedToken);
        try {
            // An unfiltered advertisement includes HEAD as well as the explicit release and info refs.
            return Git.lsRemoteRepository().setRemote(url)
                    .setTransportConfigCallback(transport -> transport.setCredentialsProvider(credential))
                    .setTimeout(TIMEOUT_SECONDS).callAsMap();
        } catch (GitAPIException failure) {
            throw TemplateSnapshotFiles.error("git_read");
        }
    }

    void materialize(String url, String encryptedToken, Map<String, String> expectedRefs, String releaseRef,
                     String infoRef, String tagRef, Path gitDirectory, Path source, Path info) throws IOException {
        CredentialsProvider credential = credentials(encryptedToken);
        try (Git git = Git.init().setBare(true).setDirectory(gitDirectory.toFile()).call()) {
            var fetched = git.fetch().setRemote(url)
                    .setTransportConfigCallback(transport -> transport.setCredentialsProvider(credential))
                    .setRefSpecs(expectedRefs.keySet().stream().map(RefSpec::new).toList()).setTagOpt(TagOpt.NO_TAGS)
                    .setDepth(1).setTimeout(TIMEOUT_SECONDS).call();
            for (Map.Entry<String, String> ref : expectedRefs.entrySet()) {
                if (!ref.getValue().equals(objectId(fetched.getAdvertisedRef(ref.getKey()))))
                    throw TemplateSnapshotFiles.error("git_changed");
            }
            Repository repo = git.getRepository();
            try (RevWalk walk = new RevWalk(repo)) {
                RevCommit release = walk.parseCommit(ObjectId.fromString(expectedRefs.get(releaseRef)));
                RevCommit documentation = walk.parseCommit(ObjectId.fromString(expectedRefs.get(infoRef)));
                RevTag tag = walk.parseTag(ObjectId.fromString(expectedRefs.get(tagRef)));
                if (!release.getId().equals(tag.getObject().getId())) throw TemplateSnapshotFiles.error("release");
                writeTree(repo, release, source);
                writeTree(repo, documentation, info);
            }
        } catch (ObjectException known) {
            throw known;
        } catch (GitAPIException failure) {
            throw TemplateSnapshotFiles.error("git_read");
        }
    }

    private CredentialsProvider credentials(String encryptedToken) {
        if (StringUtils.isBlank(encryptedToken)) return null;
        return new UsernamePasswordCredentialsProvider("oauth2", crypto.decrypt(encryptedToken));
    }

    static String objectId(Ref ref) {
        return ref == null || ref.getObjectId() == null ? null : ref.getObjectId().name();
    }

    private static void writeTree(Repository repo, RevCommit commit, Path destination) throws IOException {
        Files.createDirectory(destination);
        Map<String, String> spellings = new HashMap<>();
        long total = 0;
        try (TreeWalk tree = new TreeWalk(repo)) {
            tree.addTree(commit.getTree());
            tree.setRecursive(true);
            while (tree.next()) {
                FileMode mode = tree.getFileMode(0);
                if (!FileMode.REGULAR_FILE.equals(mode) && !FileMode.EXECUTABLE_FILE.equals(mode))
                    throw TemplateSnapshotFiles.error("path");
                String name = tree.getPathString();
                Path file = TemplateSnapshotFiles.resolve(destination, name);
                for (Path path = file; !destination.equals(path); path = path.getParent()) {
                    String logical = destination.relativize(path).toString();
                    String previous = spellings.putIfAbsent(logical.toLowerCase(Locale.ROOT), logical);
                    if (previous != null && !previous.equals(logical)) throw TemplateSnapshotFiles.error("path");
                }
                ObjectLoader loader = repo.open(tree.getObjectId(0), Constants.OBJ_BLOB);
                long length = loader.getSize();
                if (spellings.size() > TemplateSnapshotFiles.LIMITS.maxEntries()
                        || length > TemplateSnapshotFiles.LIMITS.maxFileBytes()
                        || (total += length) > TemplateSnapshotFiles.LIMITS.maxTotalBytes())
                    throw TemplateSnapshotFiles.error("limits");
                Files.createDirectories(file.getParent());
                try (OutputStream output = Files.newOutputStream(file, StandardOpenOption.CREATE_NEW)) {
                    loader.copyTo(output);
                }
            }
        }
    }
}
