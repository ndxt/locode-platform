package net.locode.platform.config;

import org.eclipse.jgit.api.Git;
import org.eclipse.jgit.api.ResetCommand;
import org.eclipse.jgit.lib.Constants;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.revwalk.RevCommit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

class SpecialtyCatalogStartupTest {
    private static final String BRANCH = "catalog";
    private static final String HEAD = Constants.R_HEADS + BRANCH;

    @TempDir
    Path root;
    private Path target;
    private Git source;

    @BeforeEach
    void setUp() throws Exception {
        target = root.resolve("company/specialty/catalog/content.git");
        source = Git.init().setDirectory(root.resolve("source").toFile()).setInitialBranch(BRANCH).call();
    }

    @AfterEach
    void closeSource() {
        source.close();
    }

    private RevCommit publish(String content) throws Exception {
        Files.writeString(source.getRepository().getWorkTree().toPath().resolve("entry.md"), content);
        source.add().addFilepattern("entry.md").call();
        return source.commit().setMessage(content)
                .setAuthor("Fixture", "fixture@example.test").setCommitter("Fixture", "fixture@example.test").call();
    }

    private void synchronize() throws Exception {
        SpecialtyCatalogStartup.synchronize(target, source.getRepository().getDirectory().toPath().toUri().toString(),
                BRANCH, null);
    }

    private ObjectId localRef(String ref) throws Exception {
        try (Git git = Git.open(target.toFile())) {
            return git.getRepository().resolve(ref);
        }
    }

    @Test
    void clonesBareHistoryThenFastForwardsIdempotently() throws Exception {
        RevCommit first = publish("first");
        RevCommit second = publish("second");
        synchronize();

        try (Git local = Git.open(target.toFile())) {
            Assertions.assertTrue(local.getRepository().isBare());
            Assertions.assertEquals(second, local.getRepository().resolve(HEAD));
            Assertions.assertEquals(first, local.getRepository().resolve(HEAD + "^"));
        }

        RevCommit third = publish("third");
        synchronize();
        Assertions.assertEquals(third, localRef(HEAD));
        synchronize();
        Assertions.assertEquals(third, localRef(HEAD));
    }

    @Test
    void preservesLocalBranchWhenRemoteHistoryDiverges() throws Exception {
        RevCommit base = publish("base");
        RevCommit previous = publish("original history");
        synchronize();
        source.reset().setMode(ResetCommand.ResetType.HARD).setRef(base.name()).call();
        publish("divergent history");

        Assertions.assertThrows(Exception.class, this::synchronize);
        Assertions.assertEquals(previous, localRef(HEAD));
    }

    @Test
    void fastForwardsBranchWithoutFollowingAnUnrelatedTagRewrite() throws Exception {
        String tag = "releases/unrelated";
        RevCommit first = publish("first release");
        synchronize();
        try (Git local = Git.open(target.toFile())) {
            local.tag().setName(tag).setObjectId(first).setAnnotated(false).call();
        }
        source.tag().setName(tag).setAnnotated(false).call();
        RevCommit later = publish("later release");
        source.tag().setName(tag).setAnnotated(false).setForceUpdate(true).call();

        synchronize();

        Assertions.assertEquals(later, localRef(HEAD));
        Assertions.assertEquals(first, localRef(Constants.R_TAGS + tag));
    }

    @Test
    void leavesAnExistingWorkingTreeIntact() throws Exception {
        publish("remote release");
        try (Git existing = Git.init().setDirectory(target.toFile()).setInitialBranch(BRANCH).call()) {
            Files.writeString(target.resolve("notes.txt"), "local work");
            Assertions.assertThrows(Exception.class, this::synchronize);
            Assertions.assertFalse(existing.getRepository().isBare());
            Assertions.assertNull(existing.getRepository().resolve(HEAD));
            Assertions.assertEquals("local work", Files.readString(target.resolve("notes.txt")));
        }
    }

    @Test
    void clonesIntoAnExistingEmptyDirectory() throws Exception {
        Files.createDirectories(target);
        RevCommit first = publish("first release");

        synchronize();

        try (Git local = Git.open(target.toFile())) {
            Assertions.assertTrue(local.getRepository().isBare());
            Assertions.assertEquals(first, local.getRepository().resolve(HEAD));
        }
    }

    @Test
    void preservesFilesInAnExistingNonRepositoryDirectory() throws Exception {
        Files.createDirectories(target);
        Path notes = Files.writeString(target.resolve("notes.txt"), "local notes");
        publish("first release");

        Assertions.assertThrows(Exception.class, this::synchronize);

        Assertions.assertEquals("local notes", Files.readString(notes));
        try (var entries = Files.list(target)) {
            Assertions.assertEquals(1L, entries.count());
        }
    }

    @Test
    void failedInitialCloneCanBeRetried() throws Exception {
        String missing = root.resolve("missing.git").toUri().toString();
        Assertions.assertThrows(Exception.class,
                () -> SpecialtyCatalogStartup.synchronize(target, missing, BRANCH, null));
        Assertions.assertFalse(Files.exists(target));

        RevCommit first = publish("first release");
        synchronize();
        Assertions.assertEquals(first, localRef(HEAD));
    }
}
