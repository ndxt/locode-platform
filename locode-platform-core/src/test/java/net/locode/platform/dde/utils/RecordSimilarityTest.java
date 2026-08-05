package net.locode.platform.dde.utils;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * RecordSimilarity 字段相似度算法的单元测试（纯计算，无 Spring 依赖）。
 */
class RecordSimilarityTest {

    @Test
    void exactAlgorithm() {
        assertEquals(1.0, RecordSimilarity.score("exact", "abc", "abc"), 1e-9);
        assertEquals(0.0, RecordSimilarity.score("exact", "abc", "abd"), 1e-9);
        assertEquals(0.0, RecordSimilarity.score("EXACT", "abc", "ABC"), 1e-9); // exact 区分大小写
    }

    @Test
    void normalizedAlgorithm() {
        assertEquals(1.0, RecordSimilarity.score("normalized", "A B C", "abc"), 1e-9);
        assertEquals(1.0, RecordSimilarity.score("normalized", "AbC", "a b c"), 1e-9);
        assertEquals(0.0, RecordSimilarity.score("normalized", "abc", "xyz"), 1e-9);
    }

    @Test
    void levenshteinAlgorithm() {
        // kitten -> sitting 编辑距离 3，maxLen 7，分值 1 - 3/7 ≈ 0.571
        assertEquals(0.571, RecordSimilarity.score("levenshtein", "kitten", "sitting"), 0.01);
        assertEquals(1.0, RecordSimilarity.score("levenshtein", "abc", "abc"), 1e-9);
        assertTrue(RecordSimilarity.score("levenshtein", "abc", "abd") > 0.6);
    }

    @Test
    void jaroWinklerAlgorithm() {
        assertEquals(1.0, RecordSimilarity.score("jaroWinkler", "abc", "abc"), 1e-9);
        // martha / marhta 的 Jaro-Winkler 约 0.961
        assertTrue(RecordSimilarity.score("jaroWinkler", "martha", "marhta") > 0.9);
        assertTrue(RecordSimilarity.score("jaroWinkler", "企业名称A", "企业名称A") == 1.0);
    }

    @Test
    void containsAlgorithm() {
        assertEquals(1.0, RecordSimilarity.score("contains", "abcdef", "abc"), 1e-9);
        assertEquals(1.0, RecordSimilarity.score("contains", "abc", "abcdef"), 1e-9);
        assertEquals(0.0, RecordSimilarity.score("contains", "abc", "xyz"), 1e-9);
    }

    @Test
    void nullAndBlankValues() {
        assertEquals(0.0, RecordSimilarity.score("exact", null, "abc"), 1e-9);
        assertEquals(0.0, RecordSimilarity.score("exact", "abc", null), 1e-9);
        assertEquals(0.0, RecordSimilarity.score("exact", "", "abc"), 1e-9);
        assertEquals(0.0, RecordSimilarity.score("exact", "  ", "abc"), 1e-9);
    }

    @Test
    void unknownAlgorithmFallsBackToExact() {
        assertEquals(1.0, RecordSimilarity.score("totallyUnknown", "x", "x"), 1e-9);
        assertEquals(0.0, RecordSimilarity.score("totallyUnknown", "x", "y"), 1e-9);
    }
}
