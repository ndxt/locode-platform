package net.locode.platform.dde.model;

import com.centit.support.algorithm.BooleanBaseOpt;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.Lexer;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.database.orm.JpaMetadata;
import com.centit.support.database.orm.TableMapInfo;
import com.centit.support.database.utils.*;
import com.centit.support.network.HtmlFormUtils;
import lombok.Getter;
import lombok.Setter;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.userunitengine.SysUnitFilterEngine;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.UserUnitVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.ImmutableTriple;

import java.util.*;
import java.util.function.Supplier;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class DataPowerFilter implements UserUnitVariableTranslate {

    public static final Set<String> SUBJECT_VARIABLES = Set.of(
        "topUnitCode", "currentUser", "userUnits", "userRanks", "userStations");
    public static final Pattern HIERARCHY_SHORTHAND =
        Pattern.compile("^([A-Za-z_]\\w*)(\\+\\+|--|\\*\\*|[+-]\\d+)$");

    /**
     * 过滤条件中可以应用的数据，至少包括 userinfo 用户信息，unitinfo 用户主机构信息
     */
    @Getter @Setter
    private Map<String, Object> sourceData;
    private final String topUnit;

    public DataPowerFilter(String topUnit){
        this.topUnit = topUnit;
    }

    public void addSourceData(String name, Supplier<?> supplier) {
        if(supplier==null)
            return;
        if(sourceData == null)
            sourceData = new HashMap<>();
        sourceData.put(name, supplier);
    }

    public void addSourceData(String name, Object data) {
        if(data==null)
            return;
        if(sourceData == null)
            sourceData = new HashMap<>();
        sourceData.put(name,data);
    }

    /** 应用设置和算子参数仅提供业务变量；主体变量由服务端按当前身份单独装载。 */
    public void addSourceData(Map<String, ?> data) {
        if(data==null)
            return;
        if(sourceData == null)
            sourceData = new HashMap<>();
        data.forEach((name, value) -> {
            if (name != null && !isSubjectVariable(name)) sourceData.put(name, value);
        });
    }

    private static boolean isSubjectVariable(String name) {
        if (SUBJECT_VARIABLES.contains(name)) return true;
        // Without a trusted userUnits collection, userUnits++ must not resolve as a literal request key.
        Matcher shorthand = HIERARCHY_SHORTHAND.matcher(name);
        return shorthand.matches() && "userUnits".equals(shorthand.group(1));
    }

    @Override
    public Set<String> getUsersVariable(String s) {
        Set<String> retSet = new HashSet<>(20);
        Object obj = getVarValue(s);
        if(obj instanceof Object[] objs) {
            for (Object o : objs) {
                retSet.add(StringBaseOpt.objectToString(o));
            }
        } else if(obj instanceof Collection<?> valueList){
            for(Object ov : valueList){
                retSet.add(StringBaseOpt.objectToString(ov));
            }
        } else {
            retSet.add(StringBaseOpt.objectToString(obj));
        }
        return retSet;
    }

    @Override
    public Set<String> getUnitsVariable(String s) {
        return getUsersVariable(s);
    }

    /**
     * 获取表达式敌营的值；这个地方需要根据业务的类型多样性和具体需求不断的完善
     * @param labelName String
     * @return 表达式对应的值
     */
    @Override
    public Object getVarValue(String labelName) {
        return ReflectionOpt.attainExpressionValue(sourceData, labelName);
    }

    public static class DataPowerFilterTranslate implements ParamsDrivenSQL.IFilterTranslate {
        private Map<String,String> tableAlias;
        private final boolean jointSql;
        private final DataPowerFilter dataPowerFilter;

        public DataPowerFilterTranslate(boolean jointSql, DataPowerFilter dataPowerFilter)
        {
            this.tableAlias = null;
            this.jointSql = jointSql;
            this.dataPowerFilter = dataPowerFilter;
        }

        @Override
        public void setTableAlias(Map<String, String> tableAlias) {
            this.tableAlias = tableAlias;
        }

        @Override
        public String translateColumn(String columnDesc){
            if(tableAlias==null || columnDesc==null || tableAlias.isEmpty())
                return null;
            int n = columnDesc.indexOf('.');
            String poClassName = n < 0? "*" : columnDesc.substring(0, n);
            String columnName = n < 0? columnDesc : columnDesc.substring(n + 1);
            if ("*".equals(poClassName) && tableAlias.size() == 1) {
                /* 这个地方无法获取 表相关的元数据信息，如果可以校验一下字段中是否有对应的字段 就完美了；、
                 所以目前只能用于仅有一个表的过滤中 */
                String alias = tableAlias.values().iterator().next();
                return StringUtils.isBlank(alias) ? columnName : alias + '.' + columnName;
            }
            // 与 ParamsDrivenSQL.SimpleFilterTranslate 一致：忽略大小写 + PO 类名驼峰互转
            String alias = ParamsDrivenSQL.resolveTableAlias(tableAlias, poClassName);
            if (alias != null) {
                return StringUtils.isBlank(alias) ? columnName : alias + '.' + columnName;
            }
            return null;
        }

        /**
         * 变量转换器
         * @param paramName 变量表达式，可以是一个简单的变量，也可以是一个机构表达式，或者人员表达式。
         *                   按权限表达式处理的认定（见 {@link #isPowerFilterFormula}）：
         *                   含 "(" 的函数式表达式（如 {@code D(userUnits++)}），或
         *                   "变量名 + 层级后缀"的友好简写（如 {@code userUnits++}、{@code userUnits+2}，
         *                   且变量前缀能取到集合值，自动补 D() 包装后交引擎）。其余按普通变量名取值。
         *                   注意：引擎要求公式以 {@code D(...)} 开头，因此含括号的写法必须自带 D/S 等
         *                   函数包装且**须带别名**书写（如 {@code {D(userUnits++):x}}）——裸写
         *                   {@code {D(userUnits++)}} 会被 ParamsDrivenSQL.parseParameter 拆解成
         *                   变量名 "D"，无法到达此处。
         * @return 返回对应的值
         */
        public Object mapParamFormula(String paramName){
            if(StringUtils.isBlank(paramName))
                return null;
            // 判断是否为机构表达式， 如果 首字母为 * 则为用户表达式
            if(isPowerFilterFormula(paramName)){
                String formula = HtmlFormUtils.htmlString(paramName).trim();// StringEscapeUtils.unescapeHtml4(paramName).trim();
                if(formula.startsWith("*")){
                    return SysUserFilterEngine.calcSystemOperators(
                        formula.substring(1), dataPowerFilter.topUnit,null,
                            null, null, dataPowerFilter);
                }else {
                    // 友好简写（变量名+层级后缀，如 userUnits++）自动补 D() 包装：
                    // 引擎的公式语法要求机构过滤项以 D(...) 开头
                    if(!formula.contains("(")){
                        formula = "D(" + formula + ")";
                    }
                    return SysUnitFilterEngine.calcSystemUnitsByExp(
                        formula, dataPowerFilter.topUnit, null, dataPowerFilter);
                }
            } else {
                return dataPowerFilter.getVarValue(paramName);
            }
        }

        /**
         * 判定参数表达式是否按权限表达式处理：含 "(" 的函数式表达式（原有语义），
         * 或"变量名 + 层级后缀"（{@code ++} / {@code --} / {@code **} / {@code +N} / {@code -N} 等）
         * 且变量前缀能取到集合值——后缀判断要求前缀是合法标识符且取到集合，
         * 避免误伤业务参数中含 {@code -} 等符号的普通变量名（普通变量取值失败会走原有 fail-close 路径）。
         *
         * @param paramName 待判定的参数表达式
         * @return {@code true} 表示交给机构/用户表达式引擎求值
         */
        private boolean isPowerFilterFormula(String paramName){
            if(paramName.contains("(")){
                return true;
            }
            for(int i = 1; i < paramName.length(); i++){
                char c = paramName.charAt(i);
                if(c == '+' || c == '-' || c == '*'){
                    String varName = paramName.substring(0, i);
                    if(!varName.matches("[A-Za-z_]\\w*")){
                        return false;
                    }
                    Object varValue = dataPowerFilter.getVarValue(varName);
                    return varValue instanceof Collection || varValue instanceof Object[];
                }
            }
            return false;
        }

        @Override
        public LeftRightPair<String,Object> translateParam(String paramName){
            Object obj = mapParamFormula(paramName);
            if(obj==null)
                return null;
            if(obj instanceof String){
                if(StringUtils.isBlank((String) obj))
                    return null;
            }
            if(jointSql){
                return new LeftRightPair<>(
                        QueryUtils.buildObjectStringForQuery(obj), null);
            }else{
                return new LeftRightPair<>(
                        paramName, obj);
            }
        }

        @Override
        public String getVarValue(String varName) {
            Object res = mapParamFormula(varName);
            if(res==null)
                return null;
            return StringBaseOpt.objectToString(res);
        }
    }

    public DataPowerFilterTranslate getPowerFilterTranslater(){
        return new DataPowerFilterTranslate(false,this);
    }

    public DataPowerFilterTranslate getPowerFilterTranslater(boolean jointSql){
        return new DataPowerFilterTranslate(jointSql,this);
    }

    /**
     * 严格翻译：把数据范围过滤条件注入语句的锚点位置（fail-close）。
     * 与旧宽松翻译不同：过滤表达式中的变量取不到值、字段无法解析、参数冲突、
     * 语句缺少必需锚点（{required 表:别名}）时不再静默跳过，而是抛出异常拒绝执行。
     * 表不匹配的过滤条件（表达式中 [表.字段] 的表前缀与锚点表无关）仍然跳过，
     * 以支持"表A全量、表B过滤"的多表语义。
     * @param queryStatement queryStatement
     * @param filters Collection filters
     * toSql 是否为sql语句，否：表示hql ，是：表示 sql
     * @param jointSql 变量内嵌在语句中，不用参数
     * @param isUnion 多个过滤之间是否是并集
     * @return 翻译后的语句与参数
     */
    public QueryAndNamedParams translateQuery(String queryStatement, Collection<String> filters,
                                              boolean jointSql, boolean isUnion){
        List<StrictSqlFilter> strictFilters = new ArrayList<>();
        if (filters != null) {
            int filterIndex = 0;
            for (String filter : filters) {
                if (StringUtils.isNotBlank(filter)) {
                    strictFilters.add(new StrictSqlFilter("f" + filterIndex, filter));
                }
                filterIndex++;
            }
        }
        StrictSqlResult result = ParamsDrivenSQL.translateQueryStrict(queryStatement,
                StrictSqlAccess.FILTERED, strictFilters, isUnion,
                new DataPowerFilterTranslate(jointSql, this));
        return requireReady(result, strictFilters);
    }

    /** 明确的全量授权满足 required 锚点，普通 SQL 参数仍只取自本次调用。 */
    public static QueryAndNamedParams translateUnrestrictedQuery(String sql, Map<String, Object> params) {
        StrictSqlResult result = ParamsDrivenSQL.translateQueryStrict(sql, StrictSqlAccess.FULL,
            List.of(), true, new ParamsDrivenSQL.SimpleFilterTranslate(params));
        return requireReady(result, List.of());
    }

    private static QueryAndNamedParams requireReady(StrictSqlResult result, List<StrictSqlFilter> strictFilters) {
        if (!result.isReady()) {
            throw new ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                I18nSupport.getMessage("dde.703.datascope_filter_compile_inject_failed",
                    result.reasonCode(), describeFailedFilters(strictFilters, result.filters())));
        }
        return result.query();
    }

    /**
     * 权限查询，同一锚点内多个过滤条件取并集（isUnion=true，任一匹配即命中）；
     * 编译失败时抛出异常（fail-close）。
     * @param queryStatement queryStatement
     * @param filters Collection filters
     * @return translateSqlQuery
     */
    public QueryAndNamedParams translateQuery
            (String queryStatement,Collection<String> filters){
        return translateQuery(queryStatement, filters,false, true);
    }

    private static String describeFailedFilters(List<StrictSqlFilter> strictFilters,
                                                List<StrictSqlFilterDiagnostic> diagnostics) {
        if (diagnostics == null) {
            return "";
        }
        StringBuilder desc = new StringBuilder();
        for (StrictSqlFilterDiagnostic diagnostic : diagnostics) {
            if (StrictSqlReasonCode.READY.equals(diagnostic.reasonCode())) {
                continue;
            }
            desc.append(" [").append(diagnostic.filterId()).append(' ')
                .append(diagnostic.reasonCode()).append(']');
        }
        if (desc.isEmpty()) {
            return "";
        }
        desc.append(" 表达式：");
        for (StrictSqlFilterDiagnostic diagnostic : diagnostics) {
            if (!StrictSqlReasonCode.READY.equals(diagnostic.reasonCode())) {
                strictFilters.stream()
                    .filter(f -> f.filterId().equals(diagnostic.filterId()))
                    .findFirst()
                    .ifPresent(f -> desc.append(f.expression()).append("; "));
            }
        }
        return desc.toString();
    }

    /**
     * @param tableMap 管理的表名 和 别名
     * @param filters Collection filters
     * @param jointSql 变量内嵌在语句中，不用参数
     * @param isUnion 多个过滤之间是否是并集
     * @return translateQuery
     */
    public QueryAndNamedParams translateQueryFilter
        (Map<String,String> tableMap,Collection<String> filters,
         boolean jointSql, boolean isUnion){
        DataPowerFilterTranslate translater = new DataPowerFilterTranslate(jointSql,this);
        translater.setTableAlias(tableMap);
        return ParamsDrivenSQL.translateQueryFilter(
            filters, translater, isUnion);
    }

    /**
     * @param tableMap 管理的表名 和 别名
     * @param filters Collection filters
     * @return translateQuery
     */
    public QueryAndNamedParams translateQueryFilter
    (Map<String,String> tableMap,Collection<String> filters){
        return translateQueryFilter(tableMap,
            filters, false, true);
    }

    /**
     * 单表过滤编译（元数据查询 extFilter 模式）：把适用于目标表的过滤表达式逐条编译为
     * where 片段，多条之间取并集（or）。
     * <p>
     * 与 {@link #translateQueryFilter(Map, Collection, boolean, boolean)} 的宽松语义不同：
     * <ul>
     *   <li>先按 {@link #tableReferenceMatchState} 预扫——全部列引用指向其他表的表达式跳过
     *       （"表A全量、表B过滤"），全部不适用时返回 {@code null}（调用方不注入）；</li>
     *   <li>部分指向目标表的跨表引用、适用的表达式编译失败（变量取不到值等）、或注入参数
     *       重名且取值不一致时，抛出 {@link ObjectException} 拒绝执行（fail-close），
     *       不再静默丢弃导致放开。</li>
     * </ul>
     * @param tableName 目标表名（元数据表的物理表名；忽略大小写、兼容 PO 类名写法）
     * @param filters   数据范围过滤表达式
     * @return where 片段（不含 where 关键字）与参数；无适用表达式时返回 {@code null}
     */
    public QueryAndNamedParams translateQueryFilterStrictSingleTable(String tableName,
                                                                     Collection<String> filters) {
        if (filters == null || filters.isEmpty()) {
            return null;
        }
        List<String> applicable = new ArrayList<>();
        for (String filter : filters) {
            if (StringUtils.isBlank(filter)) {
                continue;
            }
            int state = tableReferenceMatchState(filter, tableName);
            if (state == 1) {
                applicable.add(filter);
            } else if (state == -1) {
                throw new ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                    I18nSupport.getMessage("dde.703.datascope_filter_cross_table", filter));
            }
        }
        if (applicable.isEmpty()) {
            return null;
        }
        Map<String, String> tableAlias = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        tableAlias.put(tableName, "");
        DataPowerFilterTranslate translater = getPowerFilterTranslater();
        translater.setTableAlias(tableAlias);
        QueryAndNamedParams result = new QueryAndNamedParams();
        StringBuilder where = new StringBuilder();
        int count = 0;
        for (String filter : applicable) {
            QueryAndNamedParams piece = ParamsDrivenSQL.translateQueryFilter(filter, translater);
            if (piece == null || StringUtils.isBlank(piece.getQuery())) {
                throw new ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                    I18nSupport.getMessage("dde.703.datascope_filter_compile_failed", filter));
            }
            for (Map.Entry<String, Object> param : piece.getParams().entrySet()) {
                Object existing = result.getParam(param.getKey());
                if (existing != null && !existing.equals(param.getValue())) {
                    throw new ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                        I18nSupport.getMessage("dde.703.datascope_filter_param_conflict", param.getKey()));
                }
            }
            if (count > 0) {
                where.append(" or ");
            }
            count++;
            where.append(piece.getQuery());
            result.addAllParams(piece.getParams());
        }
        result.setQuery(count > 1 ? "( " + where + " )" : where.toString());
        return result;
    }

    private static boolean matchTableAndObjectName(String tableName, String objectName){
        return tableName.equalsIgnoreCase(objectName) ||
            objectName.equalsIgnoreCase(FieldType.mapClassName(tableName)) ||
            tableName.equalsIgnoreCase(FieldType.mapClassName(objectName));
    }

    /**
     * 预扫过滤表达式中的列引用 {@code [表名.字段]}，判定与目标表的匹配状态。
     * 判定规则与 {@link #checkObjectFilter} 的运行时匹配一致（忽略大小写 + PO 类名驼峰互转）。
     *
     * @param filter 过滤表达式原文
     * @param tableName 目标表名（SQL 锚点声明的表 / 对象所属的表）
     * @return 1 = 全部列引用都指向目标表（可编译/可求值）；
     *         0 = 没有任何列引用指向目标表（表达式不适用，调用方跳过——"表A全量、表B过滤"）；
     *         -1 = 部分指向目标表（跨表引用：SQL 单表上下文无法编译、单对象无法求值，调用方应拒绝）
     */
    public static int tableReferenceMatchState(String filter, String tableName){
        if (StringUtils.isBlank(filter)) {
            return 0;
        }
        Lexer lexer = new Lexer();
        lexer.setFormula(filter);
        String word = lexer.getAWord();
        boolean sawMatch = false;
        boolean sawMismatch = false;
        while (word != null && !word.isEmpty()) {
            if ("[".equals(word)) {
                int startPos = lexer.getCurrPos();
                if (!lexer.seekTo(']')) {
                    return -1; // 方括号不配平：保存校验已拦截，这里防御性按拒绝处理
                }
                String columnDesc = filter.substring(startPos, lexer.getCurrPos() - 1).trim();
                int dot = columnDesc.indexOf('.');
                if (dot < 1 || dot == columnDesc.length() - 1) {
                    return 0; // 无表名前缀/格式不完整：视为不适用（与原行为一致）
                }
                if (matchTableAndObjectName(columnDesc.substring(0, dot).trim(), tableName)) {
                    sawMatch = true;
                } else {
                    sawMismatch = true;
                }
            }
            word = lexer.getAWord();
        }
        if (sawMatch && sawMismatch) {
            return -1;
        }
        return sawMatch ? 1 : 0;
    }

    /**
     * 把 checkStatement 尾部的 in 关键字与集合值改写为公式引擎可求值的等值或式：
     * {@code 左值 in ('a','b')} → {@code (左值=='a' || 左值=='b')}；空集合改写为 {@code false}
     * （不匹配任何行，与 SQL 端空集合注入 0=1 的语义一致）。
     * 仅支持"[字段] in {集合变量}"简单形式（左值为最后一个拼接的字段值字面量），
     * 复杂左值不支持（配置约束，交给公式引擎编译失败拒绝）。
     *
     * @param checkStatement 已拼接的公式文本（含尾部 " in " 关键字），改写就地发生
     * @param operandStart   最后一个字段值在 checkStatement 中的起始位置
     * @param collectionValue 集合值（Collection 或 Object[]）
     * @return {@code true} 表示已改写；{@code false} 表示尾部不是 in 关键字或左值为空
     *         （调用方按普通单值处理）
     */
    private static boolean appendInCollectionCheck(StringBuilder checkStatement, int operandStart,
                                                   Object collectionValue){
        int inPos = trailingInKeywordPosition(checkStatement, operandStart);
        if(inPos < 0){
            return false;
        }
        String leftValue = checkStatement.substring(operandStart, inPos).trim();
        if(leftValue.isEmpty()){
            return false;
        }
        checkStatement.setLength(operandStart);
        Collection<?> values = collectionValue instanceof Collection<?> coll ? coll
            : Arrays.asList((Object[]) collectionValue);
        if(values.isEmpty()){
            checkStatement.append("false");
            return true;
        }
        checkStatement.append('(');
        boolean first = true;
        for(Object value : values){
            if(!first) {
                checkStatement.append(" || ");
            }
            checkStatement.append(leftValue)
                .append("==")
                .append(QueryUtils.buildObjectStringForQuery(value));
            first = false;
        }
        checkStatement.append(')');
        return true;
    }

    /**
     * 定位 checkStatement 尾部的 in 关键字（忽略大小写，其前必须有空白与左值分隔）。
     * 兼容 "左值 in " 与书写约定 "左值 in ("（左括号在包裹占位符时出现）两种尾部形式。
     *
     * @param stmt 待检查的公式文本
     * @param from 有效起点（最后一个字段值的起始位置）
     * @return in 关键字的起始下标；不在 from 之后或形式不符返回 -1
     */
    private static int trailingInKeywordPosition(StringBuilder stmt, int from){
        int end = stmt.length();
        while(end > from && Character.isWhitespace(stmt.charAt(end - 1))){
            end--;
        }
        if(end > from && stmt.charAt(end - 1) == '('){
            end--;
            while(end > from && Character.isWhitespace(stmt.charAt(end - 1))){
                end--;
            }
        }
        if(end - from < 2){
            return -1;
        }
        if(Character.toLowerCase(stmt.charAt(end - 2)) != 'i'
                || Character.toLowerCase(stmt.charAt(end - 1)) != 'n'){
            return -1;
        }
        int inStart = end - 2;
        if(inStart <= from || !Character.isWhitespace(stmt.charAt(inStart - 1))){
            return -1;
        }
        return inStart;
    }

    /**
     * 符合条件 返回 1 否则 返回 -1， 返回 0 表示不适用
     * <p>
     * 列引用的表匹配状态由 {@link #tableReferenceMatchState} 预扫判定：
     * 全部指向其他表 → 不适用（0，跳过）；部分指向当前对象所属表 → 跨表引用，
     * 单对象上无法求值，返回 -1（拒绝，fail-close）；全部指向当前表 → 逐列代入求值。
     * @param obj 验证对象
     * @param filter 过滤条件爱呢
     * @return  1 、-1 or 0
     */
    public int checkObjectFilter(Object obj, String tableName, String filter){
        DataPowerFilterTranslate translater = getPowerFilterTranslater();
        String poClassName = tableName;
        if(StringUtils.isBlank(tableName)){
            TableMapInfo tif = JpaMetadata.obtainMapInfoFromClass(obj.getClass());
            if(tif!=null){
                poClassName = tif.getTableName();
            } else {
                poClassName = obj.getClass().getSimpleName();
            }
        }

        int matchState = tableReferenceMatchState(filter, poClassName);
        if (matchState != 1) {
            return matchState; // 0 = 不适用跳过；-1 = 跨表引用无法求值，拒绝
        }

        Lexer varMorp = new Lexer();
        varMorp.setFormula(filter);
        StringBuilder checkStatement= new StringBuilder();
        String sWord = varMorp.getAWord();
        int prePos = 0;
        boolean hasFetchField = false;
        // 最后一个字段值在 checkStatement 中的起始位置，供 "in {集合}" 改写等值或式时截取左值
        int lastOperandStart = 0;
        while( sWord!=null && !sWord.isEmpty()){
            if( "[".equals(sWord)){
                int curPos = varMorp.getCurrPos();
                if(curPos-1>prePos) {
                    checkStatement.append(filter, prePos, curPos - 1);
                }
                varMorp.seekTo(']');
                prePos = varMorp.getCurrPos();
                String columnDesc =  filter.substring(curPos,prePos-1).trim();
                int n = columnDesc.indexOf('.');
                if(n<0) return 0;

                String tempClassName = columnDesc.substring(0,n);

                if(!matchTableAndObjectName(poClassName, tempClassName)) return 0;

                String columnName = columnDesc.substring(n+1);
                Object fieldValue = ReflectionOpt.attainExpressionValue(obj,
                    FieldType.mapPropName(columnName));
                if(fieldValue==null){
                    fieldValue = ReflectionOpt.attainExpressionValue(obj,columnName);
                }
                lastOperandStart = checkStatement.length();
                if(fieldValue!=null) {
                    checkStatement.append(QueryUtils.buildObjectStringForQuery(fieldValue));
                    hasFetchField = true;
                }
            }else if( "{".equals(sWord)){
                int curPos = varMorp.getCurrPos();
                if(curPos-1>prePos) {
                    checkStatement.append(filter, prePos, curPos - 1);
                }
                varMorp.seekTo('}');
                prePos = varMorp.getCurrPos();
                String valueDesc =  filter.substring(curPos,prePos-1).trim();
                ImmutableTriple<String, String, String> paramMeta = ParamsDrivenSQL.parseParameter(valueDesc);
                String paramName = StringUtils.isBlank(paramMeta.left) ? paramMeta.middle : paramMeta.left;
                Object fieldValue = translater.mapParamFormula(paramName);
                if ((fieldValue instanceof Collection || fieldValue instanceof Object[])
                        && appendInCollectionCheck(checkStatement, lastOperandStart, fieldValue)) {
                    // "[字段] in ({集合变量})" 已改写为等值或式；
                    // 吸收书写约定中包裹占位符的右括号（左括号在 in 检测时已剥除），避免公式括号失衡
                    int braceEnd = prePos;
                    while (braceEnd < filter.length() && Character.isWhitespace(filter.charAt(braceEnd))) {
                        braceEnd++;
                    }
                    if (braceEnd < filter.length() && filter.charAt(braceEnd) == ')') {
                        prePos = braceEnd + 1;
                    }
                    hasFetchField = true;
                } else {
                    checkStatement.append(QueryUtils.buildObjectStringForQuery(fieldValue));
                }
            }
            sWord = varMorp.getAWord();
        }
        checkStatement.append(filter.substring(prePos));
        String formula = checkStatement.toString();
        if(StringUtils.isBlank(formula)){
            return 0;
        }
        Boolean checkRet = BooleanBaseOpt.castObjectToBoolean(VariableFormula.calculate(checkStatement.toString()));
        if(checkRet == null){
            return hasFetchField ? -1 : 0;
        }
        return checkRet ?  1 : -1;
    }

    public int checkObjectFilter(Object obj, String filter){
        return checkObjectFilter(obj, null, filter);
    }

    public boolean checkObject(Object obj, String tableName, Collection<String> filters){
        if(filters==null) return true;
        int nFalse=0;
        for(String filter : filters){
            int nRes =  checkObjectFilter(obj, tableName, filter);
            if(nRes==1) // 只要符合一个条件就可以
                return true;
            else if(nRes==-1) // 不符合条件 判断下一个
                nFalse++;
        }
        return nFalse == 0; // 如果 过滤条件为 空 也算合法
    }

    public boolean checkObject(Object obj, Collection<String> filters){
        return checkObject(obj,null, filters);
    }

}
