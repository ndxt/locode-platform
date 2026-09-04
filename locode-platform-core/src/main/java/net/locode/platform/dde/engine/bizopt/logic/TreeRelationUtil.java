package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.common.ObjectException;
import net.locode.platform.framework.common.I18nSupport;

import java.util.*;
import java.util.function.BiPredicate;

/** Bounded forest construction shared by toTree and sortAsTree. */
final class TreeRelationUtil {

    private TreeRelationUtil() {
    }

    static TreeResult build(List<Map<String, Object>> rows,
                            BiPredicate<Map<String, Object>, Map<String, Object>> relation,
                            String childrenField, int maxDepth, int maxNodes) {
        if (rows == null || rows.isEmpty()) {
            return new TreeResult(Collections.emptyList(), Collections.emptyList());
        }
        if (maxNodes >= 0 && rows.size() > maxNodes) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("dde.611.tree_nodes_exceed_limit"));
        }
        List<List<Integer>> children = new ArrayList<>(rows.size());
        for (int i = 0; i < rows.size(); i++) children.add(new ArrayList<>());
        boolean[] hasParent = new boolean[rows.size()];
        for (int child = 0; child < rows.size(); child++) {
            for (int parent = 0; parent < rows.size(); parent++) {
                if (relation.test(rows.get(parent), rows.get(child))) {
                    children.get(parent).add(child);
                    hasParent[child] = true;
                    break;
                }
            }
        }
        List<Map<String, Object>> roots = new ArrayList<>();
        List<Map<String, Object>> flat = new ArrayList<>(rows.size());
        boolean[] visited = new boolean[rows.size()];
        Set<Integer> stack = new HashSet<>();
        for (int i = 0; i < rows.size(); i++) {
            if (!hasParent[i]) {
                roots.add(rows.get(i));
                visit(i, 0, rows, children, visited, stack, flat, childrenField, maxDepth);
            }
        }
        // A forest can contain a cycle without a root. Visit remaining nodes to report it
        // deterministically rather than silently dropping records.
        for (int i = 0; i < rows.size(); i++) {
            if (!visited[i]) {
                roots.add(rows.get(i));
                visit(i, 0, rows, children, visited, stack, flat, childrenField, maxDepth);
            }
        }
        return new TreeResult(roots, flat);
    }

    private static void visit(int index, int depth, List<Map<String, Object>> rows,
                              List<List<Integer>> children, boolean[] visited, Set<Integer> stack,
                              List<Map<String, Object>> flat, String childrenField, int maxDepth) {
        if (!stack.add(index)) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("dde.611.tree_relation_cycle"));
        }
        if (visited[index]) {
            stack.remove(index);
            return;
        }
        if (maxDepth >= 0 && depth > maxDepth) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("dde.611.tree_depth_exceed_limit"));
        }
        visited[index] = true;
        Map<String, Object> row = rows.get(index);
        flat.add(row);
        List<Integer> childIndexes = children.get(index);
        if (!childIndexes.isEmpty()) {
            List<Map<String, Object>> childRows = new ArrayList<>(childIndexes.size());
            for (Integer childIndex : childIndexes) {
                childRows.add(rows.get(childIndex));
            }
            if (childrenField != null) {
                row.put(childrenField, childRows);
            }
            for (Integer childIndex : childIndexes) {
                visit(childIndex, depth + 1, rows, children, visited, stack, flat,
                    childrenField, maxDepth);
            }
        }
        stack.remove(index);
    }

    record TreeResult(List<Map<String, Object>> roots, List<Map<String, Object>> flat) {
    }
}
