package net.locode.platform.dde.engine;

import org.apache.commons.lang3.tuple.Pair;

import java.util.List;

public interface RouteMetadata {
    void rebuildMetadataTree(String topUnit);

    String getPublishedApiId(String topUnit, String url, String method);

    Pair<String, List<String>> mapUrlToApiId(String url, String method);
}
