package net.locode.installation;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.AclEntry;
import java.nio.file.attribute.AclEntryPermission;
import java.nio.file.attribute.AclEntryType;
import java.nio.file.attribute.AclFileAttributeView;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.EnumSet;
import java.util.List;
import java.util.UUID;

/** Passwords exist only in memory and the owner-only credential file, never arguments or logs. */
final class InstallationCredentials {
    private static final SecureRandom RANDOM = new SecureRandom();
    final JSONObject content;

    private InstallationCredentials(JSONObject content) { this.content = content; }

    static InstallationCredentials loadOrCreate(Path path, String baseline, OfflineInstallationProperties properties) throws IOException {
        if (!path.isAbsolute()) throw new IllegalArgumentException("Credential path must be absolute");
        Path parent = path.getParent();
        Files.createDirectories(parent);
        if (Files.isSymbolicLink(path) || Files.isSymbolicLink(parent)) throw new IllegalStateException("Credential paths must not be symbolic links");
        if (Files.exists(path, LinkOption.NOFOLLOW_LINKS)) {
            requirePrivate(path);
            JSONObject data = JSON.parseObject(Files.readString(path));
            InstallationCredentials credentials = new InstallationCredentials(data);
            credentials.validate(baseline, properties);
            return credentials;
        }
        JSONObject data = new JSONObject();
        data.put("formatVersion", 1);
        data.put("installationId", UUID.randomUUID().toString());
        data.put("baselineId", baseline);
        data.put("tenantCode", properties.getTenantCode());
        data.put("platformLogin", properties.getPlatformLogin());
        data.put("platformUserCode", "U0000000");
        data.put("platformPassword", password());
        data.put("tenantLogin", properties.getTenantLogin());
        data.put("tenantUserCode", "U" + UUID.randomUUID().toString().replace("-", "").substring(0, 21));
        data.put("tenantPassword", password());
        data.put("changePasswordsAfterFirstLogin", true);
        data.put("note", "One-time generated installation credentials. This file does not reset changed passwords. Keep private.");
        byte[] bytes = JSON.toJSONBytes(data, JSONWriter.Feature.PrettyFormat);
        // CREATE_NEW prevents overwriting a credential file from this or another installation.
        if (Files.getFileStore(parent).supportsFileAttributeView("posix")) {
            Files.createFile(path, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
        } else {
            Files.createFile(path);
            AclFileAttributeView acl = Files.getFileAttributeView(path, AclFileAttributeView.class);
            if (acl == null) {
                Files.delete(path);
                throw new IllegalStateException("Credential filesystem does not support private access controls");
            }
            acl.setAcl(List.of(AclEntry.newBuilder().setType(AclEntryType.ALLOW).setPrincipal(acl.getOwner())
                    .setPermissions(EnumSet.allOf(AclEntryPermission.class)).build()));
        }
        try (FileChannel channel = FileChannel.open(path, StandardOpenOption.WRITE)) {
            ByteBuffer buffer = ByteBuffer.wrap(bytes);
            while (buffer.hasRemaining()) channel.write(buffer);
            channel.force(true);
        }
        requirePrivate(path);
        return new InstallationCredentials(data);
    }

    static void requirePrivate(Path path) throws IOException {
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) throw new IllegalStateException("Credentials must be a regular file");
        if (Files.getFileStore(path).supportsFileAttributeView("posix")) {
            if (!Files.getPosixFilePermissions(path).equals(PosixFilePermissions.fromString("rw-------"))) {
                throw new IllegalStateException("Credential file must have mode 0600");
            }
        } else {
            AclFileAttributeView acl = Files.getFileAttributeView(path, AclFileAttributeView.class);
            if (acl == null || acl.getAcl().stream().anyMatch(entry -> entry.type() == AclEntryType.ALLOW
                    && !entry.principal().equals(getOwner(acl)))) {
                throw new IllegalStateException("Credential file must only be accessible by its owner");
            }
        }
    }

    private static java.nio.file.attribute.UserPrincipal getOwner(AclFileAttributeView acl) {
        try { return acl.getOwner(); } catch (IOException e) { throw new IllegalStateException("Cannot inspect credential owner", e); }
    }

    private void validate(String baseline, OfflineInstallationProperties properties) {
        if (content == null || content.getIntValue("formatVersion") != 1
                || !baseline.equals(content.getString("baselineId"))
                || !properties.getTenantCode().equals(content.getString("tenantCode"))
                || !properties.getPlatformLogin().equals(content.getString("platformLogin"))
                || !properties.getTenantLogin().equals(content.getString("tenantLogin"))
                || !"U0000000".equals(content.getString("platformUserCode"))
                || content.getString("installationId") == null
                || !content.getString("installationId").matches("[a-f0-9-]{36}")
                || content.getString("tenantUserCode") == null
                || !content.getString("tenantUserCode").matches("U[a-f0-9]{21}")
                || !validPassword(content.getString("platformPassword"))
                || !validPassword(content.getString("tenantPassword"))) {
            throw new IllegalStateException("Credential file does not match this installation; existing accounts will not be overwritten");
        }
    }

    private static String password() {
        byte[] random = new byte[24];
        RANDOM.nextBytes(random);
        return "Lc9!" + Base64.getUrlEncoder().withoutPadding().encodeToString(random);
    }

    private static boolean validPassword(String value) { return value != null && value.matches("Lc9![A-Za-z0-9_-]{32}"); }
    String get(String name) { return content.getString(name); }
    @Override public String toString() { return "InstallationCredentials[REDACTED]"; }
}
