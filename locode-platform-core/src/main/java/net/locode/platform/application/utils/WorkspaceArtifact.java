package net.locode.platform.application.utils;

import com.alibaba.fastjson2.JSONObject;

/** A reversible domain conversion result, independent of archive transport/version. */
public record WorkspaceArtifact(String remoteId, String fileType, String name, String docType,
                                JSONObject metadata, String content) { }
