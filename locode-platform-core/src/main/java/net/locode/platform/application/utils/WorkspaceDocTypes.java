package net.locode.platform.application.utils;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;

import java.util.Map;
import java.util.Set;

/** A workspace resource has one semantic type; format and storage follow from it. */
public final class WorkspaceDocTypes {
    private record Definition(String format, String extension, String family) { }

    private static final Map<String, Definition> TYPES = Map.ofEntries(
        Map.entry("page", new Definition("json", ".page.json", "page")),
        Map.entry("mobile", new Definition("json", ".mobile.json", "page")),
        Map.entry("api", new Definition("json", ".api.json", "api")),
        Map.entry("flow", new Definition("json", ".flow.json", "flow")),
        Map.entry("tableDesign", new Definition("json", ".db.json", "document")),
        Map.entry("ontology", new Definition("json", ".ontology.json", "document")),
        Map.entry("ontoCandidate", new Definition("json", ".onto-candidate.json", "document")),
        Map.entry("requirement", new Definition("markdown", ".md", "document")),
        Map.entry("plan", new Definition("markdown", ".md", "document")),
        Map.entry("react-page", new Definition("tsx", ".page.tsx", "page")),
        Map.entry("react-page-module", new Definition("tsx", ".tsx", "module")),
        Map.entry("dict", new Definition("json", ".dict.json", "dict")),
        Map.entry("menu", new Definition("json", ".menu.json", "menu")));

    private WorkspaceDocTypes() { }

    public static boolean isKnown(String docType) {
        return docType != null && TYPES.containsKey(docType);
    }

    public static boolean isDocument(String docType) {
        return docType != null && Set.of("requirement", "plan", "tableDesign", "ontology", "ontoCandidate").contains(docType);
    }

    public static String require(String docType) {
        if (!isKnown(docType)) throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("error.workspace.doc_type_unknown", docType == null ? "" : docType));
        return docType;
    }

    public static String format(String docType) { return TYPES.get(require(docType)).format(); }
    public static String extension(String docType) { return TYPES.get(require(docType)).extension(); }
    public static String family(String docType) { return TYPES.get(require(docType)).family(); }
}
