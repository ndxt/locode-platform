package net.locode.platform.framework.common;

import com.centit.support.common.ObjectException;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

class ArtifactIdentityTest {
    @Test
    void trimsWithoutImposingFormatOrNonemptyRules() {
        Assertions.assertNull(ArtifactIdentity.normalize(null));
        Assertions.assertEquals("", ArtifactIdentity.normalize(""));
        Assertions.assertEquals("", ArtifactIdentity.normalize(" \t\n "));
        for (String id : new String[]{"short", "x".repeat(22), "Z".repeat(32), "name/with 内部空白"}) {
            Assertions.assertEquals(id, ArtifactIdentity.normalize("  " + id + "  "));
        }
    }

    @Test
    void checksOnlyTheTrimmedCapacityWithoutTruncating() {
        Assertions.assertEquals("z".repeat(32), ArtifactIdentity.normalize("  " + "z".repeat(32) + "  "));
        ObjectException error = Assertions.assertThrows(ObjectException.class,
                () -> ArtifactIdentity.normalize("  " + "z".repeat(33) + "  "));
        Assertions.assertEquals(ObjectException.DATA_VALIDATE_ERROR, error.getExceptionCode());
    }
}
