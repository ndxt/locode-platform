package net.locode.platform.application.utils;

import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class WorkspaceDocTypesTest {
    @Test
    void semanticTypesDetermineFormatAndUnknownTypesNeverBecomeMarkdown() {
        Assertions.assertEquals("json", WorkspaceDocTypes.format("tableDesign"));
        Assertions.assertEquals("json", WorkspaceDocTypes.format("ontology"));
        Assertions.assertEquals("json", WorkspaceDocTypes.format("ontoCandidate"));
        Assertions.assertEquals("markdown", WorkspaceDocTypes.format("plan"));
        Assertions.assertEquals("markdown", WorkspaceDocTypes.format("requirement"));
        Assertions.assertEquals("tsx", WorkspaceDocTypes.format("react-page"));
        Assertions.assertEquals(".db.json", WorkspaceFilePaths.extension("tableDesign"));
        Assertions.assertEquals(".onto-candidate.json", WorkspaceFilePaths.extension("ontoCandidate"));
        Assertions.assertEquals(".md", WorkspaceFilePaths.extension("plan"));
        Assertions.assertThrows(RuntimeException.class, () -> WorkspaceDocTypes.format("document"));
        Assertions.assertThrows(RuntimeException.class, () -> WorkspaceDocTypes.format("workspace"));
        Assertions.assertThrows(RuntimeException.class, () -> WorkspaceDocTypes.format(null));
    }
}
