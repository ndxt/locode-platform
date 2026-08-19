package net.locode.platform.dde.service.impl;

import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Lexer;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.database.utils.StrictSqlAccess;
import com.centit.support.database.utils.StrictSqlFilter;
import com.centit.support.database.utils.StrictSqlResult;
import com.centit.support.network.HtmlFormUtils;
import net.locode.platform.dde.po.OptDataScope;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.userunitengine.SysUnitFilterEngine;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.resource.po.MetaTable;
import net.locode.platform.resource.service.MetaDataManager;
import net.locode.platform.system.po.UserInfo;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.ImmutableTriple;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;

import java.beans.PropertyDescriptor;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 数据范围过滤表达式（F_OPT_DATA_SCOPE.FILTER_CONDITION）保存时校验器。
 * 四层规则：
 * <ol>
 *   <li>基础：非空、长度 ≤1024、括号配平（忽略单引号字符串内容）；</li>
 *   <li>列引用：[表名.字段] 格式合法（标识符 + 点号）；表在元数据中搜到时字段必须存在
 *       （findFieldByName，属性名/列名忽略大小写均可），搜不到的同名表视为元数据外物理表放行；</li>
 *   <li>变量与占位符：内置变量清单硬校验（拼写错误即拒），currentUser 校验属性路径，
 *       未知变量放行（F_USER_APP_SET_UP 动态键）；层级后缀简写（++、--、**、+N、-N）只支持
 *       userUnits；含括号的函数式表达式必须带 :别名（裸写会被参数解析器拆碎），
 *       机构/人员表达式分别交 SysUnitFilterEngine.validateUnitsExp /
 *       SysUserFilterEngine.validateRolesExp 做语法校验；</li>
 *   <li>dry-run：用宽松占位值（任何变量返回 "V"，集合返回单元素集合）走真实的
 *       ParamsDrivenSQL.translateQueryStrict 编译，抓整体层面的问题。</li>
 * </ol>
 * 保存时校验只覆盖"保存时可判定"的部分：变量名已知 + 语法合法 + 列存在性；
 * 变量取值依赖运行时主体，不承诺"运行必过"。
 * 引擎校验上下文是内置 system 租户（validateUnitsExp/validateRolesExp 的实现约定），
 * 其中 DW("字面量")/UW("字面量") 类词引用无法核验、会报"找不到对应的机构/人员"，
 * 这类数据性错误放行（不是语法错误）。
 */
@Service
public class DataScopeExpressionValidator {

    /** FILTER_CONDITION 列宽（varchar(1024)） */
    private static final int MAX_CONDITION_LENGTH = 1024;

    /**
     * 内置上下文变量（与 DataScopePowerManagerImpl.createUserDataPowerFilter 的装载一致）。
     * F_USER_APP_SET_UP 中的自定义键不在清单内，保存时按未知变量放行。
     */
    private static final Set<String> BUILTIN_VARS = Set.of(
        "topUnitCode", "currentUser", "userUnits", "userRanks", "userStations");

    /** 集合值内置变量：不允许属性路径（{userUnits.unitCode} 是错误写法） */
    private static final Set<String> BUILTIN_COLLECTION_VARS = Set.of(
        "userUnits", "userRanks", "userStations");

    /** 层级后缀简写：变量名 + ++ / -- / ** / +N / -N */
    private static final Pattern SHORTHAND_PATTERN =
        Pattern.compile("^([A-Za-z_]\\w*)(\\+\\+|--|\\*\\*|[+-]\\d+)$");

    /** 表名/字段名：标识符（物理表名与 PO 类名风格均合法） */
    private static final Pattern IDENTIFIER_PATTERN =
        Pattern.compile("^[A-Za-z_][A-Za-z0-9_$]*$");

    /** 引擎校验放行的数据性错误前缀：校验上下文为 system 租户，业务字面量无法核验 */
    private static final String[] PASS_THROUGH_ERROR_PREFIXES = {
        "找不到对应的机构：", "找不到对应的人员："};

    private final MetaDataManager metaDataManager;

    public DataScopeExpressionValidator(MetaDataManager metaDataManager) {
        this.metaDataManager = metaDataManager;
    }

    /**
     * 校验数据范围过滤表达式，不通过时抛出
     * {@link ObjectException}（DATA_VALIDATE_ERROR，错误消息已国际化，key 见 i18n/dde*.properties）。
     * @param optDataScope 待保存的数据范围定义
     */
    public void validateFilterCondition(OptDataScope optDataScope) {
        if (optDataScope == null) {
            return;
        }
        String condition = optDataScope.getFilterCondition();
        if (StringUtils.isBlank(condition)) {
            throw error(I18nSupport.getMessage("dde.611.datascope_condition_blank"));
        }
        if (condition.length() > MAX_CONDITION_LENGTH) {
            throw error(I18nSupport.getMessage("dde.611.datascope_condition_too_long",
                MAX_CONDITION_LENGTH));
        }
        checkBracketBalance(condition);

        // 一次词法扫描收集列引用（表名）与占位符（原文），再逐类校验
        Set<String> referencedTables = new LinkedHashSet<>();
        List<String> placeholders = new ArrayList<>();
        Lexer lexer = new Lexer();
        lexer.setFormula(condition);
        String word = lexer.getAWord();
        while (word != null && !word.isEmpty()) {
            if ("[".equals(word)) {
                int start = lexer.getCurrPos();
                if (!lexer.seekTo(']')) {
                    throw error(I18nSupport.getMessage(
                        "dde.611.datascope_column_right_bracket_missing", start));
                }
                checkColumnReference(condition.substring(start, lexer.getCurrPos() - 1).trim(),
                    referencedTables);
            } else if ("{".equals(word)) {
                int start = lexer.getCurrPos();
                if (!lexer.seekTo('}')) {
                    throw error(I18nSupport.getMessage(
                        "dde.611.datascope_placeholder_right_brace_missing", start));
                }
                placeholders.add(condition.substring(start, lexer.getCurrPos() - 1).trim());
            }
            word = lexer.getAWord();
        }
        for (String valueDesc : placeholders) {
            checkPlaceholder(valueDesc);
        }
        dryRunCompile(condition, referencedTables);
    }

    /** 基础检查：圆/方/花括号配平，单引号字符串闭合；字符串内的括号不参与配平（'' 为转义引号） */
    private void checkBracketBalance(String condition) {
        Deque<Character> stack = new ArrayDeque<>();
        boolean inQuote = false;
        for (int i = 0; i < condition.length(); i++) {
            char c = condition.charAt(i);
            if (inQuote) {
                if (c == '\'') {
                    inQuote = false;
                }
            } else if (c == '\'') {
                inQuote = true;
            } else if (c == '(' || c == '[' || c == '{') {
                stack.push(c);
            } else if (c == ')' || c == ']' || c == '}') {
                if (stack.isEmpty() || stack.pop() != matchingOpen(c)) {
                    throw error(I18nSupport.getMessage(
                        "dde.611.datascope_bracket_close_unmatched", i + 1, c));
                }
            }
        }
        if (inQuote) {
            throw error(I18nSupport.getMessage("dde.611.datascope_quote_unclosed"));
        }
        if (!stack.isEmpty()) {
            throw error(I18nSupport.getMessage(
                "dde.611.datascope_bracket_open_unclosed", stack.pop()));
        }
    }

    private static char matchingOpen(char close) {
        return switch (close) {
            case ')' -> '(';
            case ']' -> '[';
            default -> '{';
        };
    }

    /**
     * 列引用校验：[表名.字段] 格式 + 元数据存在性。表在 f_meta_table 搜到时字段必须
     * 存在（同名表在多个数据库重复定义时任一命中即可）；搜不到视为元数据外物理表放行。
     * @param columnDesc 方括号内的原文（表名.字段）
     * @param referencedTables 收集扫描到的表名（dry-run 的 FROM 子句数据源）
     */
    private void checkColumnReference(String columnDesc, Set<String> referencedTables) {
        int dot = columnDesc.indexOf('.');
        if (dot < 1 || dot == columnDesc.length() - 1) {
            throw error(I18nSupport.getMessage(
                "dde.611.datascope_column_format", columnDesc));
        }
        String tableName = columnDesc.substring(0, dot).trim();
        String fieldName = columnDesc.substring(dot + 1).trim();
        if (!IDENTIFIER_PATTERN.matcher(tableName).matches()) {
            throw error(I18nSupport.getMessage(
                "dde.611.datascope_column_invalid_table", columnDesc, tableName));
        }
        if (!IDENTIFIER_PATTERN.matcher(fieldName).matches()) {
            throw error(I18nSupport.getMessage(
                "dde.611.datascope_column_invalid_field", columnDesc, fieldName));
        }
        referencedTables.add(tableName);

        List<MetaTable> metaTables = metaDataManager.listMetaTableByNameWithColumns(tableName);
        if (metaTables == null || metaTables.isEmpty()) {
            return; // 元数据外的物理表（SQL 直写场景），放行
        }
        for (MetaTable metaTable : metaTables) {
            if (metaTable.findFieldByName(fieldName) != null) {
                return;
            }
        }
        throw error(I18nSupport.getMessage(
            "dde.611.datascope_column_field_not_found", columnDesc, tableName));
    }

    /**
     * 占位符校验：纯变量 / 层级后缀简写 / 函数式表达式三分派。
     * @param valueDesc 花括号内的原文
     */
    private void checkPlaceholder(String valueDesc) {
        if (StringUtils.isBlank(valueDesc)) {
            throw error(I18nSupport.getMessage("dde.611.datascope_placeholder_blank"));
        }
        ImmutableTriple<String, String, String> paramMeta = ParamsDrivenSQL.parseParameter(valueDesc);
        String paramName = StringUtils.isBlank(paramMeta.getLeft()) ? paramMeta.getMiddle() : paramMeta.getLeft();
        if (StringUtils.isBlank(paramName)) {
            throw error(I18nSupport.getMessage(
                "dde.611.datascope_placeholder_no_variable", valueDesc));
        }
        if (valueDesc.contains("(") && !paramName.contains("(")) {
            // 裸 {D(x)} 被 parseParameter 按老式预处理语法拆解成 left="D"
            throw error(I18nSupport.getMessage(
                "dde.611.datascope_placeholder_alias_required", valueDesc));
        }
        if (paramName.contains("(")) {
            checkExpressionPlaceholder(paramName);
            return;
        }
        Matcher shorthand = SHORTHAND_PATTERN.matcher(paramName);
        if (shorthand.matches()) {
            if (!"userUnits".equals(shorthand.group(1))) {
                throw error(I18nSupport.getMessage(
                    "dde.611.datascope_placeholder_shorthand_not_units", valueDesc,
                    shorthand.group(1)));
            }
            checkEngineResult(SysUnitFilterEngine.validateUnitsExp("D(" + paramName + ")"), valueDesc);
            return;
        }
        if (isMalformedShorthand(paramName)) {
            throw error(I18nSupport.getMessage(
                "dde.611.datascope_placeholder_shorthand_invalid_suffix", valueDesc));
        }
        checkPlainVariable(paramName, valueDesc);
    }

    /** 形似简写但后缀不合法（如 userUnits+abc）：前缀是内置集合变量且紧跟 + - * 之一 */
    private boolean isMalformedShorthand(String paramName) {
        for (String var : BUILTIN_COLLECTION_VARS) {
            if (paramName.startsWith(var) && paramName.length() > var.length()
                && isTierOperator(paramName.charAt(var.length()))) {
                return true;
            }
        }
        return false;
    }

    private static boolean isTierOperator(char c) {
        return c == '+' || c == '-' || c == '*';
    }

    /**
     * 纯变量校验：根段在内置清单中时做严格检查（currentUser 校验首段属性存在性），
     * 否则放行（F_USER_APP_SET_UP 动态键、业务参数）。
     */
    private void checkPlainVariable(String paramName, String valueDesc) {
        int dot = paramName.indexOf('.');
        String root = dot < 0 ? paramName : paramName.substring(0, dot);
        if (!BUILTIN_VARS.contains(root)) {
            return;
        }
        if ("currentUser".equals(root)) {
            if (dot < 0) {
                throw error(I18nSupport.getMessage(
                    "dde.611.datascope_placeholder_currentuser_is_object", valueDesc));
            }
            String property = paramName.substring(dot + 1);
            int nextDot = property.indexOf('.');
            String firstSegment = nextDot < 0 ? property : property.substring(0, nextDot);
            if (!hasReadableProperty(UserInfo.class, firstSegment)) {
                throw error(I18nSupport.getMessage(
                    "dde.611.datascope_placeholder_property_not_found", valueDesc, firstSegment));
            }
            return; // 更深的属性路径依赖运行时数据，保存时不校验
        }
        if (dot >= 0) {
            throw error(I18nSupport.getMessage(
                "dde.611.datascope_placeholder_no_property_path", valueDesc, root, root));
        }
    }

    /** 函数式表达式：* 前缀走用户侧引擎，其余走机构侧引擎（与运行时 mapParamFormula 的分派一致） */
    private void checkExpressionPlaceholder(String paramName) {
        String formula = HtmlFormUtils.htmlString(paramName).trim();
        if (formula.startsWith("*")) {
            checkEngineResult(SysUserFilterEngine.validateRolesExp(formula.substring(1)), paramName);
        } else {
            checkEngineResult(SysUnitFilterEngine.validateUnitsExp(formula), paramName);
        }
    }

    /** bean 是否存在指定名称的可读属性（getter） */
    private static boolean hasReadableProperty(Class<?> beanClass, String propertyName) {
        for (PropertyDescriptor descriptor : BeanUtils.getPropertyDescriptors(beanClass)) {
            if (descriptor.getName().equals(propertyName) && descriptor.getReadMethod() != null) {
                return true;
            }
        }
        return false;
    }

    /**
     * 引擎校验结果三分："T" 通过；以"找不到对应的机构/人员"开头的数据性错误放行
     * （校验上下文为 system 租户，业务字面量无法核验）；其余为语法错误，拒绝。
     */
    private void checkEngineResult(String engineResult, String expression) {
        if ("T".equals(engineResult)) {
            return;
        }
        if (engineResult != null) {
            for (String prefix : PASS_THROUGH_ERROR_PREFIXES) {
                if (engineResult.startsWith(prefix)) {
                    return;
                }
            }
        }
        throw error(I18nSupport.getMessage(
            "dde.611.datascope_expression_compile_failed", expression, engineResult));
    }

    /**
     * dry-run：以 FROM = 表达式引用的全部表、宽松占位值构造语句，走真实的
     * translateQueryStrict 编译；编译不过说明表达式在注入管线中无法工作。
     * 引用的全部表写进**一个合并锚点**（{required t1:a0, t2:a1}），与运行时
     * "多表表达式必须配多表锚点"的用法一一对应，因此跨表表达式也能通过保存校验；
     * 单表表达式退化为单表锚点，行为不变。
     */
    private void dryRunCompile(String condition, Set<String> referencedTables) {
        Map<String, String> tableAlias = new LinkedHashMap<>();
        StringBuilder sql = new StringBuilder("select 1 from ");
        int index = 0;
        for (String table : referencedTables) {
            String alias = "t" + index;
            if (index > 0) {
                sql.append(", ");
            }
            sql.append(table).append(' ').append(alias);
            tableAlias.put(table, alias);
            index++;
        }
        // 无列引用的表达式用占位表，保证仍走一遍完整注入编译
        if (tableAlias.isEmpty()) {
            sql.append("dual t0");
            tableAlias.put("dual", "t0");
        }
        sql.append(" where 1=1 {required ");
        boolean first = true;
        for (Map.Entry<String, String> entry : tableAlias.entrySet()) {
            if (!first) {
                sql.append(", ");
            }
            sql.append(entry.getKey()).append(':').append(entry.getValue());
            first = false;
        }
        sql.append('}');

        StrictSqlResult result = ParamsDrivenSQL.translateQueryStrict(sql.toString(),
            StrictSqlAccess.FILTERED, List.of(new StrictSqlFilter("f0", condition)), true,
            new StubFilterTranslate());
        if (!result.isReady()) {
            throw error(I18nSupport.getMessage(
                "dde.611.datascope_dryrun_compile_failed", result.reasonCode()));
        }
    }

    /**
     * dry-run 用的宽松翻译器：任何变量都返回占位值（未知变量不按 fail-close 处理），
     * 集合语义的占位符返回单元素集合（in 展开、空集 0=1 等路径都能走到）。
     */
    private static class StubFilterTranslate implements ParamsDrivenSQL.IFilterTranslate {
        private Map<String, String> tableAlias;

        @Override
        public void setTableAlias(Map<String, String> tableAlias) {
            this.tableAlias = tableAlias;
        }

        @Override
        public String translateColumn(String columnDesc) {
            // 与 DataPowerFilter.DataPowerFilterTranslate 一致的别名解析；
            // dry-run 的 FROM 子句由表达式引用的表构成，正常都能解析
            if (tableAlias == null || columnDesc == null || tableAlias.isEmpty()) {
                return null;
            }
            int n = columnDesc.indexOf('.');
            String tableName = n < 0 ? "*" : columnDesc.substring(0, n);
            String columnName = n < 0 ? columnDesc : columnDesc.substring(n + 1);
            if (tableAlias.containsKey(tableName)) {
                String alias = tableAlias.get(tableName);
                return StringUtils.isBlank(alias) ? columnName : alias + '.' + columnName;
            }
            if ("*".equals(tableName) && tableAlias.size() == 1) {
                String alias = tableAlias.values().iterator().next();
                return StringUtils.isBlank(alias) ? columnName : alias + '.' + columnName;
            }
            return null;
        }

        @Override
        public LeftRightPair<String, Object> translateParam(String paramName) {
            if (paramName != null && (paramName.contains("(") || SHORTHAND_PATTERN.matcher(paramName).matches())) {
                return new LeftRightPair<>(paramName, Set.of("V"));
            }
            return new LeftRightPair<>(paramName, "V");
        }

        @Override
        public String getVarValue(String varName) {
            return "V";
        }
    }

    /**
     * 组装校验失败异常：消息前缀与具体原因均来自国际化资源（dde.611.datascope_validate_failed 前缀）。
     */
    private static ObjectException error(String message) {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
            I18nSupport.getMessage("dde.611.datascope_validate_failed") + message);
    }
}
