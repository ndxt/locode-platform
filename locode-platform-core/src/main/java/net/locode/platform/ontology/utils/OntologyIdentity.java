package net.locode.platform.ontology.utils;

import com.centit.support.algorithm.UuidOpt;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Stable UUID22 storage identity; the JSON ontologyId remains a scope-local semantic slug. */
public final class OntologyIdentity {
    private OntologyIdentity() { }

    public static String storageId(String topUnit, String applicationId, String moduleId, String slug) {
        String input = String.join("\u001f", topUnit, applicationId, moduleId, slug);
        return UuidOpt.uuidToBase64String(UUID.nameUUIDFromBytes(input.getBytes(StandardCharsets.UTF_8)));
    }
}
