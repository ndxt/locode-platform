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
import com.centit.support.database.utils.FieldType;
import com.centit.support.database.utils.ParamsDrivenSQL;
import com.centit.support.database.utils.QueryAndNamedParams;
import com.centit.support.database.utils.QueryUtils;
import com.centit.support.database.utils.StrictSqlAccess;
import com.centit.support.database.utils.StrictSqlFilter;
import com.centit.support.database.utils.StrictSqlFilterDiagnostic;
import com.centit.support.database.utils.StrictSqlReasonCode;
import com.centit.support.database.utils.StrictSqlResult;
import com.centit.support.network.HtmlFormUtils;
import lombok.Getter;
import lombok.Setter;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.userunitengine.SysUnitFilterEngine;
import net.locode.platform.framework.userunitengine.SysUserFilterEngine;
import net.locode.platform.framework.userunitengine.UserUnitVariableTranslate;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.ImmutableTriple;

import java.util.*;
import java.util.function.Supplier;

public class DataPowerFilter implements UserUnitVariableTranslate {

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

    public void addSourceData(Object data) {
        if(data==null)
            return;
        if(sourceData == null)
            sourceData = new HashMap<>();
        if(data instanceof Map){
            @SuppressWarnings("unchecked")
            Map<String, Object> objMap = (Map<String, Object>) data;
            sourceData.putAll(objMap);
        } else {
            sourceData.put(data.getClass().getSimpleName(), data);
        }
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
            if (tableAlias.containsKey(poClassName)) {
                String alias = tableAlias.get(poClassName);
                return StringUtils.isBlank(alias) ? columnName : alias + '.' + columnName;
            }
            /* 这个地方无法获取 表相关的元数据信息，如果可以校验一下字段中是否有对应的字段 就完美了；、
             所以目前只能用于仅有一个表的过滤中 */
            else if ("*".equals(poClassName) && tableAlias.size() == 1) {
                String alias = tableAlias.values().iterator().next();
                return StringUtils.isBlank(alias) ? columnName : alias + '.' + columnName;
            }
            return null;
        }

        /**
         * 变量转换器
         * @param paramName 变量表达式，可以式一个简单的变量，也可以式一个机构表达式，或者人员表达式
         * @return 返回对应的值
         */
        public Object mapParamFormula(String paramName){
            if(StringUtils.isBlank(paramName))
                return null;
            // 判断是否为机构表达式， 如果 首字母为 * 则为用户表达式
            if(paramName.contains("(")){
                String formula = HtmlFormUtils.htmlString(paramName).trim();// StringEscapeUtils.unescapeHtml4(paramName).trim();
                if(formula.startsWith("*")){
                    return SysUserFilterEngine.calcSystemOperators(
                        formula.substring(1), dataPowerFilter.topUnit,null,
                            null, null, dataPowerFilter);
                }else {
                    return SysUnitFilterEngine.calcSystemUnitsByExp(
                        formula, dataPowerFilter.topUnit, null, dataPowerFilter);
                }
            } else {
                return dataPowerFilter.getVarValue(paramName);
            }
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
        if (!result.isReady()) {
            throw new ObjectException(ResponseData.ERROR_PRECONDITION_FAILED,
                "数据范围过滤条件无法编译注入：" + result.reasonCode()
                    + describeFailedFilters(strictFilters, result.filters()));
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

    private static boolean matchTableAndObjectName(String tableName, String objectName){
        return tableName.equalsIgnoreCase(objectName) ||
            objectName.equalsIgnoreCase(FieldType.mapClassName(tableName)) ||
            tableName.equalsIgnoreCase(FieldType.mapClassName(objectName));
    }

    /**
     * 符合条件 返回 1 否则 返回 -1， 返回 0 表示不适用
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

        Lexer varMorp = new Lexer();
        varMorp.setFormula(filter);
        StringBuilder checkStatement= new StringBuilder();
        String sWord = varMorp.getAWord();
        int prePos = 0;
        boolean hasFetchField = false;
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
                checkStatement.append(QueryUtils.buildObjectStringForQuery(fieldValue));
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
