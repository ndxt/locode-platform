const EXPRESSION_WRAPPER_RE = /^\s*\{\{([\s\S]*)\}\}\s*$/;
const EXPRESSION_PATH_DEP_RE = /\b(state|params|computed|ds|refs|utils|event|watch)(?:(?:\.|\?\.)[A-Za-z_$][\w$]*)+/g;
export function isExpressionString(value) {
    return typeof value === 'string' && EXPRESSION_WRAPPER_RE.test(value);
}
export function getExpressionSource(raw) {
    const match = raw.match(EXPRESSION_WRAPPER_RE);
    if (match) {
        return match[1]?.trim() ?? '';
    }
    return raw.trim();
}
function normalizeExpressionPath(path) {
    return path.replace(/\?\./g, '.');
}
function trimCalledSegment(path, source, sourceIndex) {
    let output = path;
    while (output.includes('.')) {
        const nextChar = source[sourceIndex + output.length];
        if (nextChar !== '(') {
            break;
        }
        const lastDotIndex = output.lastIndexOf('.');
        if (lastDotIndex <= 0) {
            break;
        }
        output = output.slice(0, lastDotIndex);
    }
    return output;
}
export function extractExpressionDependencies(rawExpr) {
    const expr = getExpressionSource(rawExpr);
    if (!expr) {
        return [];
    }
    const output = new Set();
    const matches = expr.matchAll(EXPRESSION_PATH_DEP_RE);
    for (const match of matches) {
        const fullPath = match[0];
        const index = match.index;
        if (!fullPath || index == null) {
            continue;
        }
        const normalized = normalizeExpressionPath(fullPath);
        const trimmed = trimCalledSegment(normalized, expr, index);
        if (trimmed.includes('.')) {
            output.add(trimmed);
        }
    }
    return [...output];
}
