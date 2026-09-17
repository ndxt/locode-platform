package net.locode.platform.page.dto;

import java.util.Date;

/** 发布状态只包含元数据，不将页面正文传回文件树。 */
public record PagePublicationStatus(
        String pageId, String pageName, String fileType, String status,
        boolean hasPublishedVersion, String draftDigest, String publishedDigest,
        Date publishTime, String contentRevision, String message) {
}
