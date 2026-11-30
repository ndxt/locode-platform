package net.locode.platform.specialty.store;

import org.eclipse.jgit.lib.Constants;
import org.eclipse.jgit.lib.FileMode;
import org.eclipse.jgit.lib.ObjectId;
import org.eclipse.jgit.lib.ObjectInserter;
import org.eclipse.jgit.lib.ObjectReader;
import org.eclipse.jgit.lib.Repository;
import org.eclipse.jgit.lib.TreeFormatter;
import org.eclipse.jgit.treewalk.CanonicalTreeParser;
import org.eclipse.jgit.treewalk.TreeWalk;
import org.eclipse.jgit.util.Paths;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Copy-on-write tree. Only directories on changed paths are opened; unrelated subtrees retain their OIDs. */
final class SpecialtyGitTree implements AutoCloseable {
    private static final class Patch {
        private final Map<String, Patch> children = new HashMap<>();
        private byte[] value;
        private boolean removed;
    }
    private record Child(byte[] name, FileMode mode, ObjectId oid) {}

    private final ObjectReader reader;
    private final ObjectInserter inserter;
    private final ObjectId base;
    private final Patch root = new Patch();

    SpecialtyGitTree(Repository repo, ObjectId tree) {
        reader = repo.newObjectReader();
        inserter = repo.newObjectInserter();
        base = tree;
    }

    byte[] get(String path) throws IOException {
        Patch node = root;
        for (String part : path.split("/")) {
            node = node.children.get(part);
            if (node == null) break;
        }
        if (node != null && node.removed) return null;
        return node != null && node.value != null ? node.value : blob(reader, base, path);
    }

    static byte[] blob(ObjectReader reader, ObjectId tree, String path) throws IOException {
        if (tree == null) return null;
        try (TreeWalk file = TreeWalk.forPath(reader, path, tree)) {
            if (file == null) return null;
            if (!FileMode.REGULAR_FILE.equals(file.getFileMode(0))) throw SpecialtyCatalogGit.error("history");
            return reader.open(file.getObjectId(0), Constants.OBJ_BLOB).getBytes();
        }
    }

    private Patch patch(String path) {
        Patch node = root;
        for (String part : path.split("/")) node = node.children.computeIfAbsent(part, ignored -> new Patch());
        return node;
    }

    void put(String path, byte[] value) {
        Patch patch = patch(path);
        patch.value = value;
        patch.removed = false;
    }

    void remove(String path) {
        Patch patch = patch(path);
        patch.value = null;
        patch.removed = true;
    }

    ObjectId finish() throws IOException {
        ObjectId tree = write(base, root, true);
        inserter.flush();
        return tree;
    }

    private ObjectId write(ObjectId prior, Patch patch, boolean rootTree) throws IOException {
        List<Child> result = new ArrayList<>();
        Map<String, Patch> added = new HashMap<>(patch.children);
        if (prior != null) {
            CanonicalTreeParser parser = new CanonicalTreeParser();
            parser.reset(reader, prior);
            while (!parser.eof()) {
                byte[] name = Arrays.copyOf(parser.getEntryPathBuffer(), parser.getEntryPathLength());
                String key = new String(name, StandardCharsets.UTF_8);
                Patch edit = Arrays.equals(name, key.getBytes(StandardCharsets.UTF_8)) ? added.remove(key) : null;
                FileMode mode = parser.getEntryFileMode();
                ObjectId oid = parser.getEntryObjectId();
                Child changed = edit == null ? new Child(name, mode, oid) : child(name, mode, oid, edit);
                if (changed != null) result.add(changed);
                parser.next(1);
            }
        }
        for (var item : added.entrySet()) {
            Child changed = child(item.getKey().getBytes(StandardCharsets.UTF_8), null, null, item.getValue());
            if (changed != null) result.add(changed);
        }
        if (result.isEmpty() && !rootTree) return null;
        result.sort((a, b) -> Paths.compare(a.name, 0, a.name.length, a.mode.getBits(),
                b.name, 0, b.name.length, b.mode.getBits()));
        TreeFormatter tree = new TreeFormatter();
        result.forEach(item -> tree.append(item.name, item.mode, item.oid));
        return inserter.insert(tree);
    }

    private Child child(byte[] name, FileMode mode, ObjectId oid, Patch edit) throws IOException {
        if (edit.removed) return null;
        if (edit.value != null) {
            if (!edit.children.isEmpty() || (mode != null && !FileMode.REGULAR_FILE.equals(mode))) throw SpecialtyCatalogGit.error("history");
            return new Child(name, FileMode.REGULAR_FILE, inserter.insert(Constants.OBJ_BLOB, edit.value));
        }
        if (mode != null && !FileMode.TREE.equals(mode)) throw SpecialtyCatalogGit.error("history");
        ObjectId updated = write(oid, edit, false);
        return updated == null ? null : new Child(name, FileMode.TREE, updated);
    }

    @Override public void close() {
        reader.close();
        inserter.close();
    }
}
