package net.locode.platform.dde.utils;

import net.locode.platform.resource.po.MetaRelation;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataCache;
import org.apache.commons.lang3.StringUtils;

import java.lang.reflect.Array;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * Validation and small shape helpers for the optional query/update relation-path mode.
 *
 * <p>The legacy {@code withChildrenDeep} mode intentionally remains in the service layer.
 * This helper only deals with the explicit, bounded path contract and never serializes a
 * business object in an error message.</p>
 */
public final class MetaRelationPathUtil {
    private static final int MAX_PATHS = 64;
    private static final int MAX_SEGMENTS = 16;
    private static final int MAX_PATH_LENGTH = 512;

    private MetaRelationPathUtil() {
        throw new IllegalAccessError("Utility class");
    }

    public static List<String> normalize(Object value) {
        if (value == null) {
            return null;
        }
        List<String> paths = new ArrayList<>();
        if (value instanceof Collection<?> collection) {
            for (Object item : collection) {
                addPath(paths, item);
            }
        } else if (value.getClass().isArray()) {
            for (int i = 0; i < Array.getLength(value); i++) {
                addPath(paths, Array.get(value, i));
            }
        } else {
            addPath(paths, value);
        }
        List<String> normalized = new ArrayList<>(new LinkedHashSet<>(paths));
        if (normalized.size() > MAX_PATHS) {
            throw relationError("relations 路径数量超过限制");
        }
        return normalized;
    }

    private static void addPath(List<String> paths, Object value) {
        if (value == null) {
            return;
        }
        String text = String.valueOf(value).trim();
        if (text.isEmpty()) {
            return;
        }
        // A comma separated constant is convenient in old node editors; array input remains
        // the canonical shape and is preferred by the Gateway contract.
        for (String part : text.split(",")) {
            String normalized = part.trim();
            if (!normalized.isEmpty()) {
                paths.add(normalized);
            }
        }
    }

    public static void validate(MetaDataCache cache, String rootTableId, Collection<String> paths) {
        validate(cache, rootTableId, paths, false);
    }

    public static void validate(MetaDataCache cache, String rootTableId,
                                Collection<String> paths, boolean write) {
        if (paths == null) {
            return;
        }
        MetaTable root = cache.getTableInfoWithRelations(rootTableId);
        if (root == null) {
            throw relationError("元数据表不存在");
        }
        for (String path : paths) {
            if (StringUtils.isBlank(path)) {
                throw relationError("relations 包含空路径");
            }
            if (path.length() > MAX_PATH_LENGTH) {
                throw relationError("relations 路径长度超过限制");
            }
            MetaTable current = root;
            Set<String> visitedTables = new LinkedHashSet<>();
            visitedTables.add(current.getTableId());
            String[] segments = path.split("\\.");
            if (segments.length > MAX_SEGMENTS) {
                throw relationError("relations 路径深度超过限制");
            }
            for (String segment : segments) {
                if (StringUtils.isBlank(segment)) {
                    throw relationError("relations 路径格式错误");
                }
                MetaRelation relation = findRelation(current, segment);
                if (relation == null || StringUtils.isBlank(relation.getChildTableId())
                    || relation.getRelationDetail() == null || relation.getRelationDetail().isEmpty()) {
                    throw relationError("relations 路径不存在");
                }
                MetaTable child = cache.getTableInfoWithRelations(relation.getChildTableId());
                if (child == null) {
                    throw relationError("relations 目标表不存在");
                }
                if (write && ("R".equalsIgnoreCase(child.getAccessType())
                    || "S".equalsIgnoreCase(child.getAccessType()))) {
                    throw relationError("relations 目标表没有更新权限");
                }
                if (!visitedTables.add(child.getTableId())) {
                    throw relationError("relations 路径包含循环");
                }
                current = child;
            }
        }
    }

    public static MetaRelation findRelation(MetaTable table, String name) {
        if (table == null || table.getRelations() == null) {
            return null;
        }
        for (MetaRelation relation : table.getRelations()) {
            if (name.equals(relation.getRelationName()) || name.equals(relation.getReferenceName())) {
                return relation;
            }
        }
        return null;
    }

    public static int maxDepth(Collection<String> paths) {
        int depth = 0;
        if (paths != null) {
            for (String path : paths) {
                if (StringUtils.isNotBlank(path)) {
                    depth = Math.max(depth, path.split("\\.").length);
                }
            }
        }
        return depth;
    }

    /** Returns paths beginning at the given relation segment, with that segment removed. */
    public static List<String> childPaths(Collection<String> paths, String relationName) {
        if (paths == null || paths.isEmpty()) {
            return Collections.emptyList();
        }
        List<String> childPaths = new ArrayList<>();
        for (String path : paths) {
            if (relationName.equals(path)) {
                childPaths.add("");
            } else if (path.startsWith(relationName + ".")) {
                childPaths.add(path.substring(relationName.length() + 1));
            }
        }
        return childPaths;
    }

    /**
     * Copy an update object while retaining only relations selected by the explicit paths.
     * Scalar fields are copied as-is; nested maps/lists are copied so the legacy service can
     * safely write generated keys back without mutating an unselected branch.
     */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> copyForUpdate(MetaDataCache cache, MetaTable table,
                                                    Map<String, Object> source,
                                                    Collection<String> paths) {
        Map<String, Object> copy = new LinkedHashMap<>();
        if (source == null) {
            return copy;
        }
        Set<String> relationNames = new LinkedHashSet<>();
        if (table != null && table.getRelations() != null) {
            for (MetaRelation relation : table.getRelations()) {
                relationNames.add(relation.getRelationName());
            }
        }
        for (Map.Entry<String, Object> entry : source.entrySet()) {
            String key = entry.getKey();
            if (!relationNames.contains(key)) {
                copy.put(key, entry.getValue());
                continue;
            }
            MetaRelation relation = findRelation(table, key);
            List<String> child = childPaths(paths, key);
            if (relation == null || child.isEmpty()) {
                continue;
            }
            MetaTable childTable = cache == null || relation.getChildTableId() == null
                ? null : cache.getTableInfoWithRelations(relation.getChildTableId());
            copy.put(key, copyRelationValue(cache, entry.getValue(), child, childTable));
        }
        return copy;
    }

    @SuppressWarnings("unchecked")
    private static Object copyRelationValue(MetaDataCache cache, Object value,
                                            Collection<String> childPaths, MetaTable childTable) {
        if (value instanceof Map<?, ?> map) {
            return copyForUpdate(cache, childTable, (Map<String, Object>) map,
                childPaths.stream().filter(path -> path != null && !path.isEmpty()).toList());
        }
        if (value instanceof Collection<?> collection) {
            List<Object> result = new ArrayList<>(collection.size());
            for (Object item : collection) {
                if (item instanceof Map<?, ?> map) {
                    result.add(copyForUpdate(cache, childTable, (Map<String, Object>) map,
                        childPaths.stream().filter(path -> path != null && !path.isEmpty()).toList()));
                } else {
                    result.add(item);
                }
            }
            return result;
        }
        return value;
    }

    /** Merge generated primary keys and normalized values from a working copy back to input. */
    @SuppressWarnings("unchecked")
    public static void mergeGeneratedValues(Map<String, Object> target, Map<String, Object> source) {
        if (target == null || source == null) {
            return;
        }
        for (Map.Entry<String, Object> entry : source.entrySet()) {
            Object sourceValue = entry.getValue();
            Object targetValue = target.get(entry.getKey());
            if (sourceValue instanceof Map<?, ?> sourceMap && targetValue instanceof Map<?, ?> targetMap) {
                mergeGeneratedValues((Map<String, Object>) targetMap, (Map<String, Object>) sourceMap);
            } else if (sourceValue instanceof List<?> sourceList && targetValue instanceof List<?> targetList) {
                int size = Math.min(sourceList.size(), targetList.size());
                for (int i = 0; i < size; i++) {
                    Object s = sourceList.get(i);
                    Object t = targetList.get(i);
                    if (s instanceof Map<?, ?> sm && t instanceof Map<?, ?> tm) {
                        mergeGeneratedValues((Map<String, Object>) tm, (Map<String, Object>) sm);
                    }
                }
            } else if (!target.containsKey(entry.getKey()) || sourceValue != null) {
                target.put(entry.getKey(), sourceValue);
            }
        }
    }

    private static IllegalArgumentException relationError(String message) {
        return new IllegalArgumentException(message);
    }
}
