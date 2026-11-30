package net.locode.platform.specialty.store;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import net.locode.platform.framework.common.PublicationDigest;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.util.Arrays;
import java.util.UUID;

/** The SQL catalog selects this private volume by identity. Published files never use this path. */
public class SpecialtyPrivateArchive {
    private final Path root;

    public SpecialtyPrivateArchive(Path root) {
        this.root = root.toAbsolutePath().normalize();
    }

    public void verify(String expected) {
        if (expected == null) throw SpecialtyCatalogGit.error("history");
        JSONObject marker = required(Path.of("catalog-archive.json"));
        if (marker.getIntValue("schemaVersion") != 1 || !expected.equals(marker.getString("archiveId")))
            throw SpecialtyCatalogGit.error("history");
    }

    public JSONObject store(String kind, JSONObject object) {
        byte[] bytes = JSON.toJSONBytes(object, JSONWriter.Feature.SortMapEntriesByKeys, JSONWriter.Feature.WriteMapNullValue);
        String hash = SpecialtyCatalogFiles.hash(bytes);
        Path path = objectPath(hash);
        create(path, bytes);
        return JSONObject.of("kind", kind, "path", portable(path), "sha256", hash);
    }

    public JSONObject load(JSONObject ref, String kind) {
        if (ref == null || !kind.equals(ref.getString("kind"))) throw SpecialtyCatalogGit.error("history");
        Path path = objectPath(ref.getString("sha256"));
        if (!portable(path).equals(ref.getString("path"))) throw SpecialtyCatalogGit.error("history");
        byte[] bytes = read(path, false);
        if (!SpecialtyCatalogFiles.hash(bytes).equals(ref.getString("sha256"))) throw SpecialtyCatalogGit.error("history");
        return JSON.parseObject(bytes);
    }

    public JSONObject evidence(String id) {
        JSONObject item = optional(evidencePath(id));
        if (item != null) verifyEvidence(id, item);
        return item;
    }

    private void verifyEvidence(String id, JSONObject item) {
        JSONObject content = item.clone();
        if (!id.equals(content.remove("sourceId")) || !id.equals("src-" + PublicationDigest.digest(content)))
            throw SpecialtyCatalogGit.error("history");
    }

    public void putEvidence(JSONObject value) {
        String id = value.getString("sourceId");
        verifyEvidence(id, value);
        putJson(evidencePath(id), value);
    }

    private static Path evidencePath(String id) {
        if (!SpecialtyCatalogFiles.validId(id)) throw SpecialtyCatalogGit.error("content");
        return Path.of("evidence", SpecialtyCatalogFiles.bucket(id), id + ".json");
    }

    private static Path objectPath(String hash) {
        if (hash == null || !hash.matches("[0-9a-f]{64}")) throw SpecialtyCatalogGit.error("history");
        return Path.of("objects", hash.substring(0, 2), hash.substring(2, 4), hash + ".json");
    }

    private static String portable(Path path) { return path.toString().replace('\\', '/'); }

    private JSONObject required(Path file) { return JSON.parseObject(read(file, false)); }

    private JSONObject optional(Path file) {
        byte[] bytes = read(file, true);
        return bytes == null ? null : JSON.parseObject(bytes);
    }

    private void putJson(Path path, JSONObject object) {
        JSONObject existing = optional(path);
        if (existing != null) {
            if (!existing.equals(object)) throw SpecialtyCatalogGit.error("history");
            return;
        }
        create(path, JSON.toJSONBytes(object, JSONWriter.Feature.SortMapEntriesByKeys, JSONWriter.Feature.WriteMapNullValue));
    }

    private Path checked(Path path) throws IOException {
        if (!Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS)) throw new IOException();
        Path resolved = root;
        for (Path component : path) {
            resolved = resolved.resolve(component);
            if (Files.isSymbolicLink(resolved)) throw new IOException();
        }
        return resolved;
    }

    private byte[] read(Path relative, boolean optional) {
        try {
            return Files.readAllBytes(checked(relative));
        } catch (NoSuchFileException missing) {
            if (optional) return null;
            throw SpecialtyCatalogGit.error("history");
        } catch (IOException e) { throw SpecialtyCatalogGit.error("volume"); }
    }

    private void create(Path relative, byte[] bytes) {
        try {
            Path target = checked(relative);
            if (Files.isRegularFile(target, LinkOption.NOFOLLOW_LINKS)) {
                if (!Arrays.equals(bytes, Files.readAllBytes(target))) throw SpecialtyCatalogGit.error("history");
                return;
            }
            Path dir = root;
            for (Path component : relative.getParent()) {
                Path child = dir.resolve(component);
                if (!Files.isDirectory(child, LinkOption.NOFOLLOW_LINKS)) {
                    try {
                        Files.createDirectory(child);
                        sync(dir);
                    } catch (FileAlreadyExistsException race) {
                        if (!Files.isDirectory(child, LinkOption.NOFOLLOW_LINKS)) throw race;
                    }
                }
                dir = child;
            }
            Path temporary = dir.resolve(".tmp-" + UUID.randomUUID());
            try {
                try (FileChannel out = FileChannel.open(temporary, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)) {
                    ByteBuffer data = ByteBuffer.wrap(bytes);
                    while (data.hasRemaining()) out.write(data);
                    out.force(true);
                }
                try { Files.createLink(target, temporary); }
                catch (FileAlreadyExistsException race) {
                    if (!Arrays.equals(bytes, Files.readAllBytes(target))) throw SpecialtyCatalogGit.error("history");
                }
                sync(dir);
            } finally { Files.deleteIfExists(temporary); }
        } catch (IOException e) { throw SpecialtyCatalogGit.error("volume"); }
    }

    private static void sync(Path dir) throws IOException {
        if (FileSystems.getDefault().supportedFileAttributeViews().contains("posix")) {
            try (FileChannel out = FileChannel.open(dir, StandardOpenOption.READ)) { out.force(true); }
        }
    }
}
