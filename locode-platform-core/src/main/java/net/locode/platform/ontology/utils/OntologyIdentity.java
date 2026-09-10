package net.locode.platform.ontology.utils;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/** Storage identity; the JSON ontologyId remains a scope-local semantic slug. */
public final class OntologyIdentity {
    private OntologyIdentity() { }

    public static String storageId(String topUnit, String applicationId, String moduleId, String slug) {
        try {
            String input = String.join("\u001f", topUnit, applicationId, moduleId, slug);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
