package net.locode.platform.dde.utils;

import com.centit.support.algorithm.StringBaseOpt;
import org.apache.commons.lang3.StringUtils;

/**
 * 记录匹配用的字段相似度算法（纯计算）。
 * <p>
 * 提供 exact / normalized / levenshtein / jaroWinkler / contains 五种算法，
 * 返回 [0,1] 的相似度分值。任一值为 null/空时返回 0（缺字段不计分）。
 * <p>
 * 供 DDE 的 recordMatch 算子使用，也可独立复用。不涉及敏感值日志输出。
 *
 * @author codefan@hotmail.com
 */
public final class RecordSimilarity {

    public static final String ALG_EXACT = "exact";
    public static final String ALG_NORMALIZED = "normalized";
    public static final String ALG_LEVENSHTEIN = "levenshtein";
    public static final String ALG_JARO_WINKLER = "jarowinkler";
    public static final String ALG_CONTAINS = "contains";

    /** 相似度算法版本，供上层（如 recordMatch 摘要）追溯算法行为。 */
    public static final String ALGORITHM_VERSION = "record-similarity-v1";

    private RecordSimilarity() {
        throw new IllegalAccessError("Utility class");
    }

    /**
     * 计算两个字段值的相似度。
     *
     * @param algorithm 算法名（不区分大小写）；未知算法按 exact 处理
     * @param a         左字段值
     * @param b         右字段值
     * @return [0,1] 相似度；任一为 null/空返回 0
     */
    public static double score(String algorithm, Object a, Object b) {
        if (a == null || b == null) {
            return 0;
        }
        String sa = StringBaseOpt.objectToString(a);
        String sb = StringBaseOpt.objectToString(b);
        if (StringUtils.isBlank(sa) || StringUtils.isBlank(sb)) {
            return 0;
        }
        String alg = algorithm == null ? ALG_EXACT : algorithm.toLowerCase();
        return switch (alg) {
            // case ALG_EXACT -> sa.equals(sb) ? 1.0 : 0.0;
            case ALG_NORMALIZED -> normalize(sa).equals(normalize(sb)) ? 1.0 : 0.0;
            case ALG_LEVENSHTEIN -> levenshteinScore(sa, sb);
            case ALG_JARO_WINKLER, "jaro_winkler", "jaro" -> jaroWinkler(sa, sb);
            case ALG_CONTAINS -> (sa.contains(sb) || sb.contains(sa)) ? 1.0 : 0.0;
            default -> sa.equals(sb) ? 1.0 : 0.0;
        };
    }

    /** 归一化：转小写并去除所有空白字符，用于 normalized 比较 */
    static String normalize(String s) {
        return s.toLowerCase().replaceAll("\\s+", "");
    }

    static double levenshteinScore(String a, String b) {
        int maxLen = Math.max(a.length(), b.length());
        if (maxLen == 0) {
            return 1.0;
        }
        return 1.0 - (double) levenshtein(a, b) / maxLen;
    }

    /** Levenshtein 编辑距离（DP） */
    static int levenshtein(String a, String b) {
        int[] prev = new int[b.length() + 1];
        int[] curr = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= a.length(); i++) {
            curr[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                curr[j] = Math.min(Math.min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[b.length()];
    }

    /** Jaro-Winkler 相似度（前缀加权，[0,1]） */
    static double jaroWinkler(String a, String b) {
        double j = jaro(a, b);
        int max = Math.min(Math.min(a.length(), b.length()), 4);
        int prefix = 0;
        for (int i = 0; i < max && a.charAt(i) == b.charAt(i); i++) {
            prefix++;
        }
        return j + prefix * 0.1 * (1.0 - j);
    }

    static double jaro(String s1, String s2) {
        if (s1.equals(s2)) {
            return 1.0;
        }
        int len1 = s1.length(), len2 = s2.length();
        if (len1 == 0 || len2 == 0) {
            return 0.0;
        }
        int matchDistance = Math.max(len1, len2) / 2 - 1;
        if (matchDistance < 0) {
            matchDistance = 0;
        }
        boolean[] m1 = new boolean[len1];
        boolean[] m2 = new boolean[len2];
        int matches = 0;
        for (int i = 0; i < len1; i++) {
            int start = Math.max(0, i - matchDistance);
            int end = Math.min(i + matchDistance + 1, len2);
            for (int j = start; j < end; j++) {
                if (m2[j] || s1.charAt(i) != s2.charAt(j)) {
                    continue;
                }
                m1[i] = true;
                m2[j] = true;
                matches++;
                break;
            }
        }
        if (matches == 0) {
            return 0.0;
        }
        double t = 0;
        int k = 0;
        for (int i = 0; i < len1; i++) {
            if (!m1[i]) {
                continue;
            }
            while (!m2[k]) {
                k++;
            }
            if (s1.charAt(i) != s2.charAt(k)) {
                t++;
            }
            k++;
        }
        t = t / 2.0;
        return (matches / (double) len1 + matches / (double) len2 + (matches - t) / matches) / 3.0;
    }
}
