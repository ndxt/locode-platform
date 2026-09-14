package net.locode.platform.ontology.utils;

import com.centit.support.security.Md5Encoder;
import org.apache.commons.lang3.StringUtils;

import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 需求章节定位与归一化 hash（单点实现，m1/requirement-traceability.md §2/§3 口径）。
 * 章节身份：锚点注释 <!-- @req:secId --> 优先，标题文本兜底；
 * hash 只算章节正文（不含标题、不级联子章节），归一化后取 MD5。
 * 全部为提示级用途（ADR-9：语义增强非强制约束）。
 */
public abstract class RequirementSectionHash {

    private static final Pattern ANCHOR_PATTERN = Pattern.compile("<!--\\s*@req:([A-Za-z0-9._-]+)\\s*-->");
    private static final Pattern HEADING_PATTERN = Pattern.compile("(?m)^(#{1,6})\\s+(.+?)\\s*$");

    private RequirementSectionHash() {
        throw new IllegalAccessError("Utility class");
    }

    /**
     * 提取章节正文：sectionId 先按锚点匹配（锚点所在标题起），再按标题文本兜底匹配；
     * 正文范围为该标题之下到下一个同级或更高级标题之前（不含子章节标题行本身之外的子章节内容不含——
     * 简化口径：到下一个任意级别标题之前的正文）。
     *
     * @return 章节正文（未归一化），找不到返回 null
     */
    public static String extractSectionBody(String markdown, String sectionId) {
        if (StringUtils.isBlank(markdown) || StringUtils.isBlank(sectionId)) {
            return null;
        }
        // 锚点优先：<!-- @req:secId --> 所在的标题行
        Matcher anchor = ANCHOR_PATTERN.matcher(markdown);
        while (anchor.find()) {
            if (sectionId.equals(anchor.group(1))) {
                return bodyAfterHeading(markdown, anchor.start());
            }
        }
        // 标题文本兜底
        Matcher heading = HEADING_PATTERN.matcher(markdown);
        while (heading.find()) {
            String title = stripAnchor(heading.group(2));
            if (title.equals(sectionId) || title.endsWith(sectionId) || title.contains(sectionId)) {
                return bodyAfterHeading(markdown, heading.end());
            }
        }
        return null;
    }

    /**
     * 章节正文归一化 hash：去锚点注释 → 压缩空白 → trim → NFC → MD5
     */
    public static String hashSectionBody(String body) {
        if (body == null) {
            return null;
        }
        String normalized = ANCHOR_PATTERN.matcher(body).replaceAll(" ");
        normalized = Normalizer.normalize(normalized, Normalizer.Form.NFC)
                .replaceAll("\\s+", " ")
                .trim();
        return Md5Encoder.encode(normalized.getBytes(StandardCharsets.UTF_8));
    }

    /**
     * 一步到位：定位章节并返回归一化 hash；找不到章节返回 null
     */
    public static String hashSection(String markdown, String sectionId) {
        return hashSectionBody(extractSectionBody(markdown, sectionId));
    }

    /** 从 heading.end 之后取到下一个标题之前的正文 */
    private static String bodyAfterHeading(String markdown, int fromIndex) {
        Matcher next = HEADING_PATTERN.matcher(markdown);
        int end = markdown.length();
        while (next.find()) {
            if (next.start() >= fromIndex) {
                end = next.start();
                break;
            }
        }
        return markdown.substring(fromIndex, end);
    }

    private static String stripAnchor(String headingText) {
        return ANCHOR_PATTERN.matcher(headingText).replaceAll("").trim();
    }
}
