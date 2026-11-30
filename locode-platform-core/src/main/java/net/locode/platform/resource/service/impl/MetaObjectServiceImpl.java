package net.locode.platform.resource.service.impl;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.*;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.compiler.ObjectTranslate;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.database.jsonmaptable.GeneralJsonObjectDao;
import com.centit.support.database.jsonmaptable.JsonObjectDao;
import com.centit.support.database.metadata.TableField;
import com.centit.support.database.orm.OrmUtils;
import com.centit.support.database.utils.*;
import com.centit.support.security.Md5Encoder;
import net.locode.platform.dde.utils.MetaRelationPathUtil;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.dictionary.CodeRepositoryCache;
import net.locode.platform.framework.dictionary.CodeRepositoryUtil;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import net.locode.platform.framework.dictionary.DictionaryMapColumn;
import net.locode.platform.resource.dao.DataCheckRuleDao;
import net.locode.platform.resource.po.*;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.service.MetaObjectService;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.utils.DataCheckResult;
import net.locode.platform.resource.utils.SqlDictionaryMapSupplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.Strings;
import org.apache.commons.lang3.tuple.Pair;
import org.apache.commons.lang3.tuple.Triple;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;


/**
 * 动态数据源（非平台自有库）元数据 CRUD 服务。
 *
 * <p><b>事务/连接契约</b>：本类中所有访问动态数据源的方法通过
 * {@link net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder#fetchConnect}
 * 取得的是<b>当前 DDE 事务 scope 复用的连接</b>，必须在以下入口建立的 scope 内调用：
 * <ul>
 *   <li>DDE 流程：{@code BizOptFlowImpl.run()} 的 {@code beginScope/commit/rollback/close}；</li>
 *   <li>REST 入口：{@code @MetadataJdbcTransaction} AOP 建立 scope。</li>
 * </ul>
 * 连接的提交、回滚和释放由<b>外层 scope 统一负责</b>；本类方法只负责关闭自身创建的
 * Statement/ResultSet，<b>不得关闭</b> {@code fetchConnect} 返回的共享 Connection，否则会破坏
 * 同一 scope 内后续节点的连接复用。{@code fetchConnect} 在无活动 scope 时会直接抛
 * {@link IllegalStateException}，故该契约为强制前置条件而非可选约束。
 *
 * <p>类级 {@code @Transactional} 管理的是<b>平台自有数据源</b>（Spring 默认事务管理器），
 * 与上述动态数据源的 scope 管理相互独立。
 */
@Service
@Transactional
public class MetaObjectServiceImpl implements MetaObjectService {
    private static final Logger logger = LoggerFactory.getLogger(MetaObjectServiceImpl.class);

    @FunctionalInterface
    private interface JdbcCall<T> {
        T run() throws Exception;
    }

    private <T> T withNetworkTimeout(DataService sourceInfo, long timeoutMillis,
                                     JdbcCall<T> call) throws Exception {
        if (timeoutMillis < 0) {
            return call.run();
        }
        Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
        int previous;
        try {
            previous = conn.getNetworkTimeout();
        } catch (SQLException unsupported) {
            previous = 0;
        }
        int effective = (int) Math.min(Integer.MAX_VALUE, Math.max(1L, timeoutMillis));
        try {
            try {
                conn.setNetworkTimeout(Runnable::run, effective);
            } catch (SQLException unsupported) {
                logger.debug("JDBC driver does not support network timeout: {}", unsupported.getMessage());
            }
            return call.run();
        } finally {
            try {
                conn.setNetworkTimeout(Runnable::run, previous);
            } catch (SQLException restoreFailure) {
                // 恢复失败通常意味着连接已失效：标记为不可复用，避免后续节点复用状态异常的连接
                // （与 RDB-06 淘汰策略一致）。不抛出以免覆盖原始业务异常；markInDoubt 会使本 scope
                // 后续 fetchConnect 抛 SQLException 并置 rollbackOnly。
                logger.warn("恢复数据库连接 networkTimeout 失败，连接标记为不可复用: {}",
                    restoreFailure.getMessage());
                AbstractSourceConnectThreadHolder.markInDoubt(sourceInfo, restoreFailure);
            }
        }
    }

    @Autowired
    private MetaDataCache metaDataCache;

    @Autowired
    private DataCheckRuleDao dataCheckRuleDao;

    private static void prepareObjectForSave(Map<String, Object> object, MetaTable metaTable) {
        for (MetaColumn col : metaTable.getColumns()) {
            String fieldName = col.getPropertyName();
            Object fieldValue = object.get(fieldName);

            if(fieldValue==null){
                fieldName = col.getColumnName();
                fieldValue = object.get(fieldName);
            }

            if (fieldValue != null) {
                switch (col.getFieldType()) {
                    case FieldType.DATE, FieldType.DATETIME, FieldType.TIMESTAMP ->
                        object.put(fieldName, DatetimeOpt.castObjectToSqlTimestamp(fieldValue));
                    case FieldType.INTEGER, FieldType.LONG ->
                        object.put(fieldName, NumberBaseOpt.castObjectToLong(fieldValue));
                    case FieldType.MONEY ->
                        object.put(fieldName, NumberBaseOpt.castObjectToBigDecimal(fieldValue));
                    case FieldType.FLOAT, FieldType.DOUBLE ->
                        object.put(fieldName, NumberBaseOpt.castObjectToDouble(fieldValue));
                    case FieldType.STRING, FieldType.TEXT ->
                        object.put(fieldName, StringBaseOpt.castObjectToString(fieldValue));
                    case FieldType.BOOLEAN ->
                        object.put(fieldName,
                            BooleanBaseOpt.castObjectToBoolean(fieldValue, false) ?
                                BooleanBaseOpt.ONE_CHAR_TRUE : BooleanBaseOpt.ONE_CHAR_FALSE);
                    default -> { }

                }
            }
        }
    }

    private static void makeObjectValueByGenerator(Map<String, Object> object, Map<String, Object> extParams,
                                                   MetaTable metaTable, JsonObjectDao sqlDialect,
                                                   long pkOrder, boolean isGetObject,
                                                   boolean createNew)
        throws SQLException, IOException {

        for (MetaColumn field : metaTable.getColumns()) {
            if (Strings.CS.equalsAny(field.getAutoCreateRule(), "C", "U", "S", "W", "F", "O")
               && ( "A".equals(field.getAutoCreateCondition()) ||
                    (createNew && object.get(field.getPropertyName()) == null))){
                switch (field.getAutoCreateRule()) {
                    case "U": // uuid
                        object.put(field.getPropertyName(), UuidOpt.getUuidAsString32());
                        break;
                    case "S": // sequence
                        //GeneratorTime.READ 读取数据时不能用 SEQUENCE 生成值
                        if (sqlDialect != null) {
                            object.put(field.getPropertyName(),
                                sqlDialect.getSequenceNextValue(field.getAutoCreateParam()));
                        }
                        break;
                    case "C": // const
                        object.put(field.getPropertyName(), field.getAutoCreateParam());
                        break;
                    case "W": // Snowflake
                        object.put(field.getPropertyName(), OrmUtils.getDefaultSnowFlakeInstance().nextId());
                        break;
                    case "F": // formula
                        VariableFormula formula = new VariableFormula();
                        formula.addExtendFunc("getSequence", (trans, a) -> {
                            try {
                                return sqlDialect.getSequenceNextValue((String) a[0]);
                            } catch (SQLException | IOException e) {
                                logger.error(e.getMessage(), e);
                            }
                            return null;
                        });
                        formula.setFormula(field.getAutoCreateParam());
                        if (extParams != null) {
                            Map<String, Object> objectMap = new HashMap<>(extParams.size() + object.size() + 2);
                            objectMap.putAll(extParams);
                            objectMap.putAll(object);
                            formula.setTrans(new ObjectTranslate(objectMap));
                            object.put(field.getPropertyName(),
                                formula.calcFormula());
                        } else {
                            formula.setTrans(new ObjectTranslate(object));
                            object.put(field.getPropertyName(),
                                formula.calcFormula());
                        }
                        break;
                    case "O": // order
                        if (isGetObject) {
                            break;
                        }
                        int pkCount = metaTable.countPkColumn();
                        if (pkCount < 2 || !field.isPrimaryKey()) {
                            throw new ObjectException(ObjectException.ORM_METADATA_EXCEPTION,
                                I18nSupport.getMessage("error.613.sub_order_pk_invalid"));
                        }
                        StringBuilder sqlBuilder = new StringBuilder("select max(");
                        sqlBuilder.append(field.getColumnName())
                            .append(" ) as maxOrder from ")
                            .append(metaTable.getTableName())
                            .append(" where ");
                        int pki = 0;
                        Object[] pkValues = new Object[pkCount - 1];
                        for (MetaColumn col : metaTable.getColumns()) {
                            if (col.isPrimaryKey() &&
                                !Strings.CS.equals(col.getPropertyName(), field.getPropertyName())) {
                                if (pki > 0) {
                                    sqlBuilder.append(" and ");
                                }
                                sqlBuilder.append(col.getColumnName()).append(" = ?");
                                pkValues[pki] = object.get(col.getPropertyName());
                                pki++;
                            }
                        }
                        Long pkSubOrder = NumberBaseOpt.castObjectToLong(
                            DatabaseAccess.fetchScalarObject(
                                sqlDialect.findObjectsBySql(sqlBuilder.toString(), pkValues)));
                        object.put(field.getPropertyName(), pkSubOrder == null ? pkOrder : pkSubOrder + pkOrder);
                        break;
                    default:
                        break;
                }
            }
        }
    }

    /** Returns false only for the existing workflow lookup; errors contain metadata names, never input. */
    private static boolean validatePrimaryKeyValues(MetaTable tableInfo, Map<String, Object> values,
                                                     int errorCode, boolean allowWorkflowLookup) {
        List<? extends TableField> primaryKeys = tableInfo.getColumns() == null
            ? Collections.emptyList() : tableInfo.getPkFields();
        if (primaryKeys.isEmpty()) {
            throw new ObjectException(errorCode,
                I18nSupport.getMessage("error.613.pk_not_configured", tableInfo.getTableName()));
        }
        List<String> missing = new ArrayList<>();
        for (TableField field : primaryKeys) {
            if (values == null || (values.get(field.getPropertyName()) == null
                && values.get(field.getColumnName()) == null)) {
                missing.add(field.getPropertyName());
            }
        }
        if (missing.isEmpty()) {
            return true;
        }
        // Preserve the existing workflow-instance lookup rather than requiring its business PK.
        Object workflowId = values == null ? null : values.get(ConstValueRepo.WORKFLOW_INST_ID_PROP);
        if (allowWorkflowLookup && workflowId instanceof String instanceId && StringUtils.isNotBlank(instanceId)
            && tableInfo.findFieldByName(ConstValueRepo.WORKFLOW_INST_ID_PROP) != null) {
            return false;
        }
        throw new ObjectException(errorCode,
            I18nSupport.getMessage("error.613.pk_not_provided", tableInfo.getTableName(),
                String.join(", ", missing)));
    }

    private Map<String, Object> innerGetObjectById(final Connection conn, final MetaTable tableInfo, final Map<String, Object> pk)
        throws IOException, SQLException {
        boolean primaryKeyLookup = validatePrimaryKeyValues(tableInfo, pk,
            ObjectException.ORM_METADATA_EXCEPTION, true);
        GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
        Map<String, Object> dbObject;
        if (primaryKeyLookup) {
            dbObject = dao.getObjectById(pk);
        } else {
            dbObject = dao.getObjectByProperties(pk);
        }
        //添加数据字典转换
        return dbObject;//DictionaryMapUtils.mapJsonObject( dbObject, this.fetchDictionaryMapColumns(tableInfo));
    }

    private Map<String, Object> innerGetObjectPartFieldsById(final Connection conn, final MetaTable tableInfo,
                                                             final Map<String, Object> pk, String[] fields)
        throws IOException, SQLException {

        boolean primaryKeyLookup = validatePrimaryKeyValues(tableInfo, pk,
            ObjectException.ORM_METADATA_EXCEPTION, true);
        HashSet<String> fieldSet = collectPartFields(tableInfo, fields);
        Pair<String, TableField[]> q = GeneralJsonObjectDao.buildPartFieldSqlWithFields(tableInfo, fieldSet, null, false);
        String filter;
        if (primaryKeyLookup) {
            filter = GeneralJsonObjectDao.buildFilterSqlByPk(tableInfo, null);
        } else {
            filter = GeneralJsonObjectDao.buildFilterSql(tableInfo, null,
                CollectionsOpt.createHashMap(ConstValueRepo.WORKFLOW_INST_ID_PROP,
                    pk.get(ConstValueRepo.WORKFLOW_INST_ID_PROP),
                        ConstValueRepo.WORKFLOW_NODE_INST_ID_PROP,
                    pk.get(ConstValueRepo.WORKFLOW_NODE_INST_ID_PROP)));
        }

        String querySql = "select " + q.getLeft() +
            " from " + tableInfo.getTableName() +
            " where " + filter;
        JSONArray objs = GeneralJsonObjectDao.findObjectsByNamedSql(conn,
            querySql, pk, q.getRight());
        if (objs != null && objs.size() == 1) {
            return (JSONObject) objs.get(0);
        }
        return null;
    }

    @Override
    public Map<String, Object> getObjectById(String tableId, Map<String, Object> pk) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            return innerGetObjectById(conn, tableInfo, pk);
        } catch (SQLException | IOException e) {
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    private void fetchObjectParent(Connection conn, Map<String, Object> mainObj,
                                   MetaRelation md) throws SQLException, IOException {
        MetaTable parentTableInfo = metaDataCache.getTableInfo(md.getParentTableId());
        Map<String, Object> ref = md.fetchParentPk(mainObj);
        // 检查是否是和父表的主键关联
        if (ref != null && GeneralJsonObjectDao.checkHasAllPkColumns(parentTableInfo, ref)) {
            JSONObject ja = GeneralJsonObjectDao.createJsonObjectDao(conn, parentTableInfo)
                .getObjectById(ref);
            mainObj.put(md.getRelationName(), ja);
               // DictionaryMapUtils.mapJsonObject(ja,
                   // this.fetchDictionaryMapColumns(parentTableInfo)));
        }
    }

    private void fetchObjectParents(Connection conn, Map<String, Object> mainObj,
                                    MetaTable tableInfo) throws SQLException, IOException {
        List<MetaRelation> mds = tableInfo.getParents();
        if (mds != null) {
            for (MetaRelation md : mds) {
                if (md.getRelationDetail() != null) {
                    fetchObjectParent(conn, mainObj, md);
                }
            }
        }
    }

    private void fetchObjectReference(Connection conn, Map<String, Object> mainObj,
                                     MetaRelation md) throws SQLException, IOException {
        MetaTable subTableInfo = metaDataCache.getTableInfoWithRelations(md.getChildTableId());
        Map<String, Object> ref = md.fetchChildFk(mainObj);
        if (ref != null) {
            JSONArray ja = // DictionaryMapUtils.mapJsonArray(
                GeneralJsonObjectDao.createJsonObjectDao(conn, subTableInfo).listObjectsByProperties(ref)
                    ;//, this.fetchDictionaryMapColumns(subTableInfo));
            mainObj.put(md.getRelationName(), ja);
        }
    }

    private void fetchObjectReferences(Connection conn, Map<String, Object> mainObj,
                                      MetaTable tableInfo, int withChildrenDeep) throws SQLException, IOException {
        List<MetaRelation> mds = tableInfo.getRelations();
        if (mds != null) {
            for (MetaRelation md : mds) {
                MetaTable subTableInfo = metaDataCache.getTableInfoWithRelations(md.getChildTableId());
                Map<String, Object> ref = md.fetchChildFk(mainObj);
                if (ref != null) {
                    JSONArray ja = GeneralJsonObjectDao.createJsonObjectDao(conn, subTableInfo)
                        .listObjectsByProperties(ref);
                    //ja = DictionaryMapUtils.mapJsonArray(ja, fetchDictionaryMapColumns(subTableInfo));
                    if (withChildrenDeep > 1 && ja != null) {
                        for (Object subObject : ja) {
                            if (subObject instanceof Map<?, ?> subMap) {
                                //noinspection unchecked
                                fetchObjectReferences(conn, (Map<String, Object>) subMap,
                                    subTableInfo, withChildrenDeep - 1);
                            }
                        }
                    }
                    mainObj.put(md.getRelationName(), ja);
                }
            }
        }
    }

    @Override
    public Map<String, Object> getObjectWithChildren(String tableId, Map<String, Object> pk, String[] fields,
                                                     String[] parents, String[] children) {
        MetaTable tableInfo = metaDataCache.getTableInfoAll(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Map<String, Object> mainObj;
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            mainObj = (fields != null && fields.length > 0) ?
                innerGetObjectPartFieldsById(conn, tableInfo, pk, fields)
                : innerGetObjectById(conn, tableInfo, pk);
            //mainObj = DictionaryMapUtils.mapJsonObject(mainObj, this.fetchDictionaryMapColumns(tableInfo));
            return fetchObjectParentAndChildren(tableInfo, mainObj, parents, children);
        } catch (SQLException | IOException e) {
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public Map<String, Object> fetchObjectParentAndChildren(MetaTable tableInfo, Map<String, Object> mainObj,
                                                            String[] parents, String[] children) {
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            if (parents != null && parents.length > 0) {
                List<MetaRelation> mds = tableInfo.getParents();
                if (mds != null) {
                    for (MetaRelation md : mds) {
                        if (Strings.CS.equalsAny(md.getReferenceName(), parents) && md.getRelationDetail() != null) {
                            fetchObjectParent(conn, mainObj, md);
                        }
                    }
                }
            }
            List<MetaRelation> mds = tableInfo.getRelations();
            if (mds != null) {
                for (MetaRelation md : mds) {
                    if (Strings.CS.equalsAny(md.getReferenceName(), children) && md.getRelationDetail() != null) {
                        fetchObjectReference(conn, mainObj, md);
                    }
                }
            }
            return mainObj;
        } catch (SQLException | IOException e) {
            throw new ObjectException(mainObj, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public Map<String, Object> getObjectWithChildren(String tableId, Map<String, Object> pk, int withChildrenDeep) {
        MetaTable tableInfo = metaDataCache.getTableInfoAll(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Map<String, Object> mainObj;
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            mainObj = innerGetObjectById(conn, tableInfo, pk);
            //mainObj = DictionaryMapUtils.mapJsonObject(mainObj, this.fetchDictionaryMapColumns(tableInfo));
            if (withChildrenDeep > 0 && mainObj != null) {
                fetchObjectReferences(conn, mainObj, tableInfo, withChildrenDeep);
            }
            if(mainObj != null) {
                fetchObjectParents(conn, mainObj, tableInfo);
            }
            return mainObj;
        } catch (SQLException | IOException e) {
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public Map<String, Object> getObjectWithChildren(String tableId, Map<String, Object> pk,
                                                     int withChildrenDeep, long timeoutMillis) {
        MetaTable tableInfo = metaDataCache.getTableInfoAll(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            return withNetworkTimeout(sourceInfo, timeoutMillis,
                () -> getObjectWithChildren(tableId, pk, withChildrenDeep));
        } catch (Exception e) {
            if (e instanceof RuntimeException runtimeException) {
                throw runtimeException;
            }
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    @SuppressWarnings("unchecked")
    public Map<String, Object> getObjectWithRelations(String tableId, Map<String, Object> pk,
                                                      Collection<String> relationPaths) {
        MetaTable tableInfo = metaDataCache.getTableInfoAll(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            Map<String, Object> mainObj = innerGetObjectById(conn, tableInfo, pk);
            if (mainObj != null) {
                // Keep the legacy parent enrichment; relations is an explicit child selection.
                fetchObjectParents(conn, mainObj, tableInfo);
                fetchObjectRelations(conn, mainObj, tableInfo, relationPaths);
            }
            return mainObj;
        } catch (SQLException | IOException e) {
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public Map<String, Object> getObjectWithRelations(String tableId, Map<String, Object> pk,
                                                      Collection<String> relationPaths, long timeoutMillis) {
        MetaTable tableInfo = metaDataCache.getTableInfoAll(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            return withNetworkTimeout(sourceInfo, timeoutMillis,
                () -> getObjectWithRelations(tableId, pk, relationPaths));
        } catch (Exception e) {
            if (e instanceof RuntimeException runtimeException) {
                throw runtimeException;
            }
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @SuppressWarnings("unchecked")
    private void fetchObjectRelations(Connection conn, Map<String, Object> mainObj,
                                      MetaTable tableInfo, Collection<String> relationPaths)
        throws SQLException, IOException {
        if (mainObj == null || relationPaths == null || relationPaths.isEmpty()
            || tableInfo == null || tableInfo.getRelations() == null) {
            return;
        }
        for (MetaRelation relation : tableInfo.getRelations()) {
            String relationName = relation.getRelationName();
            List<String> childPaths = MetaRelationPathUtil.childPaths(relationPaths, relationName);
            if (childPaths.isEmpty()) {
                continue;
            }
            MetaTable childTable = metaDataCache.getTableInfoWithRelations(relation.getChildTableId());
            Map<String, Object> ref = relation.fetchChildFk(mainObj);
            if (childTable == null || ref == null) {
                continue;
            }
            JSONArray children = GeneralJsonObjectDao.createJsonObjectDao(conn, childTable)
                .listObjectsByProperties(ref);
            if (children == null) {
                children = new JSONArray();
            }
            boolean recurse = childPaths.stream().anyMatch(path -> path != null && !path.isEmpty());
            if (recurse) {
                List<String> nestedPaths = childPaths.stream()
                    .filter(path -> path != null && !path.isEmpty())
                    .toList();
                for (Object child : children) {
                    if (child instanceof Map<?, ?> childMap) {
                        fetchObjectRelations(conn, (Map<String, Object>) childMap, childTable, nestedPaths);
                    }
                }
            }
            mainObj.put(relationName, children);
        }
    }

    @Override
    public Map<String, Object> makeNewObject(String tableId, Map<String, Object> extParams) {
        MetaTable tableInfo = metaDataCache.getTableInfoWithParents(tableId);
        JSONObject objectMap = new JSONObject();
        if (extParams != null && !extParams.isEmpty()) {
            for (MetaColumn col : tableInfo.getColumns()) {
                Object colValue = extParams.get(col.getPropertyName());
                if (colValue != null) {
                    objectMap.put(col.getPropertyName(), colValue);
                }
            }
        }
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
            makeObjectValueByGenerator(objectMap, extParams, tableInfo, dao, 1L, true, true);

            fetchObjectParents(conn, objectMap, tableInfo);
            return objectMap;
        } catch (SQLException | IOException e) {
            throw new ObjectException(objectMap, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public Map<String, Object> makeNewObject(String tableId) {
        return makeNewObject(tableId, null);
    }

    //校验字段是否符合规则约束

    /** checkParam
     * {"param1":{"name":"开始时间","type":"date","value":"field1"},"param2":{"name":"结束时间","type":"date","value":"field2"}}
     * @param tableInfo 表元数据信息
     * @param object 待校验对象
     */
    private void checkFieldRule(MetaTable tableInfo, Map<String, Object> object) {
        LeftRightPair<Set<String>, JSONArray> checkRules = DataCheckResult.makeTableCheckRules(tableInfo);
        if(checkRules.getLeft().isEmpty()) return;
        List<DataCheckRule> dataCheckRuleList = dataCheckRuleDao
                .listObjectsByProperties(Map.of("ruleId_in", checkRules.getLeft()));
        Map<String, DataCheckRule> dataCheckRuleMap = new HashMap<>();
        for (DataCheckRule dataCheckRule : dataCheckRuleList) {
            dataCheckRuleMap.put(dataCheckRule.getRuleId(),dataCheckRule);
        }
        DataCheckResult result = DataCheckResult.create();
        for(Object param : checkRules.getRight()){
            if(param instanceof JSONObject ruleInfo){
                JSONObject paramMap = ruleInfo.getJSONObject("params");
                if(paramMap==null){
                    paramMap = new JSONObject();
                }
                String ruleId = ruleInfo.getString("ruleId");
                DataCheckRule dataCheckRule = dataCheckRuleMap.get(ruleId);
                String checkField = ruleInfo.getString("fieldName");
                paramMap.put(DataCheckRule.CHECK_VALUE_TAG, checkField);
                result.checkData(object, dataCheckRule, paramMap, true, true);
            }
        }
        if (!result.getResult()) {
            throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                    result.getErrorMessage());
        }
    }

    @Override
    public int updateObject(String tableId, Map<String, Object> object) {
        return innerSaveObject(tableId, object, null, true, 0);
    }


    @Override
    public int updateObjectFields(String tableId, final Collection<String> fields, final Map<String, Object> object) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        checkFieldRule(tableInfo, object);
        prepareObjectForSave(object, tableInfo);
        validatePrimaryKeyValues(tableInfo, object, ObjectException.DATABASE_OPERATE_EXCEPTION, false);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            GeneralJsonObjectDao dao;
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
            return dao.updateObjectsByProperties(fields, object, dao.makePkFieldMap(object));
        } catch (SQLException e) {
            throw new ObjectException(object, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public int deleteObjectsByProperties(String tableId,
                                         final Map<String, Object> filterProperties) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            return GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo)
                .deleteObjectsByProperties(filterProperties);
        } catch (SQLException e) {
            throw new ObjectException(filterProperties, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public int updateObjectsByProperties(String tableId, final Collection<String> fields,
                                         final Map<String, Object> fieldValues, final Map<String, Object> filterProperties) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        checkFieldRule(tableInfo, fieldValues);
        prepareObjectForSave(fieldValues, tableInfo);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            return GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo)
                .updateObjectsByProperties(fields, fieldValues, filterProperties);
        } catch (SQLException e) {
            throw new ObjectException(fieldValues, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public int updateObjectsByProperties(String tableId,
                                         final Map<String, Object> fieldValues,
                                         final Map<String, Object> filterProperties) {
        return updateObjectsByProperties(tableId, fieldValues.keySet(),
            fieldValues, filterProperties);
    }


    @Override
    public void deleteObject(String tableId, Map<String, Object> pk) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        validatePrimaryKeyValues(tableInfo, pk, ObjectException.DATABASE_OPERATE_EXCEPTION, false);
        //prepareObjectForSave(pk, tableInfo);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo).deleteObjectById(pk);
        } catch (SQLException e) {
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public int saveObject(String tableId, Map<String, Object> object) {
        return innerSaveObject(tableId, object, null, false, 0);
    }

    @Override
    public int saveObject(String tableId, Map<String, Object> object, Map<String, Object> extParams) {
        return innerSaveObject(tableId, object, extParams, false, 0);
    }

    @SuppressWarnings("unchecked")
    public int replaceObjectsAsTabulation(GeneralJsonObjectDao dao, MetaTable relTableInfo,
                                           final List<Map<String, Object>> newObjects, Map<String, Object> extParams,
                                           final Map<String, Object> properties, int withChildrenDeep)
        throws SQLException, IOException {
        List<Map<String, Object>> dbObjects =  (List)dao.listObjectsByProperties(properties);
        Triple<List<Map<String, Object>>, List<Pair<Map<String, Object>, Map<String, Object>>>, List<Map<String, Object>>>
            comRes =
            CollectionsOpt.compareTwoList(dbObjects, newObjects, new GeneralJsonObjectDao.JSONObjectComparator(relTableInfo));

        int resN = 0;
        if (comRes.getLeft() != null) {
            for (Map<String, Object> obj : comRes.getLeft()) {
                resN += innerSaveObject(relTableInfo.getTableId(), obj, extParams, false, withChildrenDeep);
            }
        }
        if (comRes.getRight() != null) {
            for (Map<String, Object> obj : comRes.getRight()) {
                resN ++;
                deleteObjectWithChildren(relTableInfo.getTableId(), obj, withChildrenDeep);
            }
        }
        if (comRes.getMiddle() != null) {
            for (Pair<Map<String, Object>, Map<String, Object>> pobj : comRes.getMiddle()) {
                //对比减少不必要的更新
                if(withChildrenDeep>0 || GeneralJsonObjectDao.checkNeedUpdate(pobj.getLeft(), pobj.getRight())) {
                    resN += innerSaveObject(relTableInfo.getTableId(), pobj.getRight(), extParams, true, withChildrenDeep);
                }
            }
        }
        return resN;
    }

    @SuppressWarnings("unchecked")
    private int innerSaveObject(String tableId, Map<String, Object> mainObj, Map<String, Object> extParams, boolean isUpdate, int withChildrenDeep) {
        return innerSaveObject(tableId, mainObj, extParams, isUpdate, withChildrenDeep, null);
    }

    @SuppressWarnings("unchecked")
    private int innerSaveObject(String tableId, Map<String, Object> mainObj, Map<String, Object> extParams,
                                boolean isUpdate, int withChildrenDeep,
                                Map<String, Object> expectedVersionValues) {
        MetaTable tableInfo = metaDataCache.getTableInfoWithRelations(tableId);
        // 添加规则判段
        checkFieldRule(tableInfo, mainObj);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            if (isUpdate) {
                GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
                makeObjectValueByGenerator(mainObj, extParams, tableInfo, dao, 1L, false, false);
                prepareObjectForSave(mainObj, tableInfo);
                validatePrimaryKeyValues(tableInfo, mainObj, ObjectException.DATABASE_OPERATE_EXCEPTION, false);
                if (expectedVersionValues == null || expectedVersionValues.isEmpty()) {
                    dao.updateObject(mainObj);
                } else {
                    Map<String, Object> filter = dao.makePkFieldMap(mainObj);
                    Map<String, Object> expected = new HashMap<>(expectedVersionValues);
                    prepareObjectForSave(expected, tableInfo);
                    filter.putAll(expected);
                    List<String> updateFields = new ArrayList<>();
                    for (MetaColumn column : tableInfo.getColumns()) {
                        if (mainObj.containsKey(column.getPropertyName())) {
                            updateFields.add(column.getPropertyName());
                        }
                    }
                    int affected = dao.updateObjectsByProperties(updateFields, mainObj, filter);
                    if (affected == 0) {
                        throw new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                            I18nSupport.getMessage("error.611.version_check_failed", tableId));
                    }
                }
            } else {
                GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
                makeObjectValueByGenerator(mainObj, extParams, tableInfo, dao, 1L, false, true);
                prepareObjectForSave(mainObj, tableInfo);
                if(tableInfo.hasGeneratedKeys()){
                    Map<String, Object> ids = dao.saveNewObjectAndFetchGeneratedKeys(mainObj);
                    //写回主键值 20221214
                    if(ids !=null && !ids.isEmpty()) {
                        MetaColumn column = tableInfo.fetchGeneratedKey();
                        if (column != null){
                            mainObj.put(column.getPropertyName(), ids.values().iterator().next());
                        }
                    }
                } else {
                    dao.saveNewObject(mainObj);
                }
            }

            if(withChildrenDeep<1){
                return 1;
            }
            int resN = 1;
            List<MetaRelation> mds = tableInfo.getRelations();
            if (mds != null) {
                for (MetaRelation md : mds) {
                    Object subObjects = mainObj.get(md.getRelationName());
                    if(subObjects!=null) { // 必须不为 null， 如果需要删除 请赋值为[]
                        MetaTable relTableInfo = metaDataCache.getTableInfo(md.getChildTableId());
                        if ("T".equals(relTableInfo.getTableType())) {
                            List<Map<String, Object>> subTable = null;
                            Map<String, Object> ref = md.fetchChildFk(mainObj);

                            if (subObjects instanceof List<?> subObjectsList) {
                                subTable = (List<Map<String, Object>>) subObjectsList;
                                for (Map<String, Object> subObj : subTable) {
                                    subObj.putAll(ref);
                                }
                            } else if (subObjects instanceof Map<?, ?> subObjectsMap) {
                                subTable = new ArrayList<>(2);
                                Map<String, Object> subObjectMap = (Map<String, Object>) subObjectsMap;
                                subObjectMap.putAll(ref);
                                subTable.add(subObjectMap);
                            }

                            //List<MetaRelation> mdchilds = relTableInfo.getRelations();
                            GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, relTableInfo);
                            resN += this.replaceObjectsAsTabulation(dao, relTableInfo, subTable, extParams,
                                ref, withChildrenDeep - 1);
                        }
                    }
                }
            }
            return resN;
        } catch (SQLException |IOException e) {
            throw new ObjectException(mainObj, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public int saveObjectWithChildren(String tableId, Map<String, Object> object, Map<String, Object> extParams, int withChildrenDeep) {
        return innerSaveObject(tableId, object, extParams, false, withChildrenDeep);
    }

    @Override
    public int saveObjectWithChildren(String tableId, Map<String, Object> object, int withChildrenDeep) {
        return innerSaveObject(tableId, object, null, false, withChildrenDeep);
    }

    @Override
    public int updateObjectWithChildren(String tableId, Map<String, Object> object, Map<String, Object> extParams, int withChildrenDeep) {
        return innerSaveObject(tableId, object, extParams, true, withChildrenDeep);
    }

    /**
     * 更新数据，包括数据的子表信息，更新前检查版本信息是否一致，不一致抛出异常
     * @param tableId 表ID
     * @param object 数据记录
     * @param withChildrenDeep 子表层次
     * @return 大于0成功
     */
    @Override
    public int updateObjectWithChildrenCheckVersion(String tableId, Map<String, Object> object, Map<String, Object> extParams, int withChildrenDeep){
        MetaTable tableInfo = metaDataCache.getTableInfoWithRelations(tableId);
        Map<String, Object> expectedVersionValues = buildExpectedVersionValues(tableInfo, object);
        return innerSaveObject(tableId, object, extParams, true, withChildrenDeep, expectedVersionValues);
    }

    /**
     * 解析乐观锁版本字段的期望值（读取时的旧值）。
     * checkVersionField 中的字段名兼容属性名与列名（忽略大小写）两种写法，与 deleteTagField 行为一致，
     * 统一规范化为属性名后从数据对象取值；字段不存在或数据未携带旧值时直接报错，
     * 避免空条件被底层过滤逻辑静默丢弃导致乐观锁失效。
     * @param tableInfo 表元数据，须已加载 columns
     * @param object 本次提交的数据对象，须携带版本字段读取时的旧值
     * @return 属性名 -&gt; 期望旧值
     */
    static Map<String, Object> buildExpectedVersionValues(MetaTable tableInfo, Map<String, Object> object) {
        List<String> fields = tableInfo.extraVersionFields();
        if(fields == null || fields.isEmpty()){
            throw new ObjectException(object, ObjectException.SYSTEM_CONFIG_ERROR,
                I18nSupport.getMessage("error.613.version_field_missing", tableInfo.getTableId()));
        }
        Map<String, Object> expectedVersionValues = new HashMap<>(fields.size());
        for (String field : fields) {
            MetaColumn col = tableInfo.findFieldByName(field);
            if (col == null) {
                throw new ObjectException(object, ObjectException.SYSTEM_CONFIG_ERROR,
                    I18nSupport.getMessage("error.613.version_field_not_exist", field, tableInfo.getTableId()));
            }
            String propertyName = col.getPropertyName();
            Object expectedValue = object.get(propertyName);
            if (expectedValue == null) {
                throw new ObjectException(object, ObjectException.DATA_VALIDATE_ERROR,
                    I18nSupport.getMessage("error.611.version_value_missing", field, tableInfo.getTableId()));
            }
            expectedVersionValues.put(propertyName, expectedValue);
        }
        return expectedVersionValues;
    }

    @Override
    @SuppressWarnings("unchecked")
    public void deleteObjectWithChildren(String tableId, Map<String, Object> pk, int withChildrenDeep) {
        MetaTable tableInfo = metaDataCache.getTableInfoWithRelations(tableId);
        validatePrimaryKeyValues(tableInfo, pk, ObjectException.DATABASE_OPERATE_EXCEPTION, false);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
            Map<String, Object> mainObj = dao.getObjectById(pk);
            if (null == mainObj || mainObj.isEmpty()) {
                return;
            }
            if(withChildrenDeep > 0) {
                List<MetaRelation> mds = tableInfo.getRelations();
                if (mds != null) {
                    for (MetaRelation md : mds) {
                        MetaTable relTableInfo = metaDataCache.getTableInfo(md.getChildTableId());
                        if ("T".equals(relTableInfo.getTableType())) {
                            List<MetaRelation> mdChilds = relTableInfo.getRelations();
                            if (mdChilds != null && withChildrenDeep > 1) {
                                JSONArray children = GeneralJsonObjectDao.createJsonObjectDao(conn, relTableInfo)
                                    .listObjectsByProperties(md.fetchChildFk(mainObj));
                                if (children != null && !children.isEmpty()) {
                                    for (Object obj : children) {
                                        deleteObjectWithChildren(relTableInfo.getTableId(),
                                            (Map<String, Object>) obj, withChildrenDeep - 1);
                                    }
                                }
                            } else {
                                GeneralJsonObjectDao.createJsonObjectDao(conn, relTableInfo)
                                    .deleteObjectsByProperties(md.fetchChildFk(mainObj));
                            }
                        }
                    }
                }
            }
            dao.deleteObjectById(pk);
        } catch (SQLException | IOException e) {
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    @SuppressWarnings("unchecked")
    public void deleteObjectWithRelations(String tableId, Map<String, Object> pk,
                                           Collection<String> relationPaths) {
        MetaTable tableInfo = metaDataCache.getTableInfoWithRelations(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            deleteObjectWithRelations(conn, tableInfo, pk, relationPaths);
        } catch (SQLException | IOException e) {
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @SuppressWarnings("unchecked")
    private void deleteObjectWithRelations(Connection conn, MetaTable tableInfo,
                                           Map<String, Object> pk,
                                           Collection<String> relationPaths)
        throws SQLException, IOException {
        validatePrimaryKeyValues(tableInfo, pk, ObjectException.DATABASE_OPERATE_EXCEPTION, false);
        GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
        Map<String, Object> mainObj = dao.getObjectById(pk);
        if (mainObj == null || mainObj.isEmpty() || relationPaths == null || relationPaths.isEmpty()) {
            if (mainObj != null && !mainObj.isEmpty()) {
                dao.deleteObjectById(pk);
            }
            return;
        }
        if (tableInfo.getRelations() != null) {
            for (MetaRelation relation : tableInfo.getRelations()) {
                List<String> childPaths = MetaRelationPathUtil.childPaths(relationPaths,
                    relation.getRelationName());
                if (childPaths.isEmpty()) continue;
                MetaTable childTable = metaDataCache.getTableInfoWithRelations(relation.getChildTableId());
                Map<String, Object> ref = relation.fetchChildFk(mainObj);
                if (childTable == null || ref == null || !"T".equals(childTable.getTableType())) continue;
                JSONArray children = GeneralJsonObjectDao.createJsonObjectDao(conn, childTable)
                    .listObjectsByProperties(ref);
                for (Object child : children) {
                    if (!(child instanceof Map<?, ?> childMap)) continue;
                    List<String> nested = childPaths.stream()
                        .filter(path -> path != null && !path.isEmpty()).toList();
                    if (nested.isEmpty()) {
                        GeneralJsonObjectDao.createJsonObjectDao(conn, childTable)
                            .deleteObjectById((Map<String, Object>) childMap);
                    } else {
                        deleteObjectWithRelations(conn, childTable,
                            (Map<String, Object>) childMap, nested);
                    }
                }
            }
        }
        dao.deleteObjectById(pk);
    }

    @SuppressWarnings("unchecked")
    private void innerSoftDeleteObject(Connection conn, MetaTable tableInfo, Map<String, Object> pk, int withChildrenDeep)
        throws SQLException, IOException {
        validatePrimaryKeyValues(tableInfo, pk, ObjectException.DATABASE_OPERATE_EXCEPTION, false);
        GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
        Map<String, Object> mainObj = dao.getObjectById(pk);
        if(StringUtils.isNotBlank(tableInfo.getDeleteTagField())){
            Map<String, Object> deleteTag = tableInfo.extraDeleteTag();
            mainObj.putAll(deleteTag);
            dao.updateObject(deleteTag.keySet(), mainObj);
        }
        if(withChildrenDeep > 0) {
            List<MetaRelation> mds = tableInfo.getRelations();
            if (mds != null) {
                for (MetaRelation md : mds) {
                    MetaTable relTableInfo = metaDataCache.getTableInfo(md.getChildTableId());
                    if ("T".equals(relTableInfo.getTableType())) {
                        List<MetaRelation> mdChilds = relTableInfo.getRelations();
                        if (mdChilds != null && withChildrenDeep > 1) {
                            JSONArray children = GeneralJsonObjectDao.createJsonObjectDao(conn, relTableInfo)
                                .listObjectsByProperties(md.fetchChildFk(mainObj));
                            if (children != null && !children.isEmpty()) {
                                for (Object obj : children) {
                                    innerSoftDeleteObject(conn, relTableInfo,
                                        (Map<String, Object>) obj, withChildrenDeep - 1);
                                }
                            }
                        } else {
                            if(StringUtils.isNotBlank(relTableInfo.getDeleteTagField())) {
                                Map<String, Object> deleteTag = relTableInfo.extraDeleteTag();
                                GeneralJsonObjectDao subTableDao = GeneralJsonObjectDao.createJsonObjectDao(conn, relTableInfo);
                                subTableDao.updateObjectsByProperties(deleteTag.keySet(), deleteTag, md.fetchChildFk(mainObj));
                            }
                        }
                    }
                }
            }
        }
    }

    /**
     * 逻辑删除数据，包括数据的子表信息， 前提是元数据中保存了逻辑删除信息，如果没有将会抛出异常
     * @param tableId 表ID
     * @param pk 主键数据
     * @param withChildrenDeep 子表层次
     */
    @Override
    public void softDeleteObjectWithChildren(String tableId, Map<String, Object> pk, int withChildrenDeep){
        MetaTable tableInfo = metaDataCache.getTableInfoWithRelations(tableId);
        if(StringUtils.isBlank(tableInfo.getDeleteTagField())){
            throw new ObjectException(pk, ObjectException.SYSTEM_CONFIG_ERROR,
                I18nSupport.getMessage("error.613.delete_tag_field_missing", tableId));
        }
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            innerSoftDeleteObject(conn, tableInfo, pk, withChildrenDeep);
        } catch (SQLException | IOException e) {
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    @SuppressWarnings("unchecked")
    public void softDeleteObjectWithRelations(String tableId, Map<String, Object> pk,
                                               Collection<String> relationPaths) {
        MetaTable tableInfo = metaDataCache.getTableInfoWithRelations(tableId);
        if (StringUtils.isBlank(tableInfo.getDeleteTagField())) {
            throw new ObjectException(pk, ObjectException.SYSTEM_CONFIG_ERROR,
                I18nSupport.getMessage("error.613.delete_tag_field_missing", tableId));
        }
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            softDeleteObjectWithRelations(conn, tableInfo, pk, relationPaths);
        } catch (SQLException | IOException e) {
            throw new ObjectException(pk, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @SuppressWarnings("unchecked")
    private void softDeleteObjectWithRelations(Connection conn, MetaTable tableInfo,
                                               Map<String, Object> pk,
                                               Collection<String> relationPaths)
        throws SQLException, IOException {
        validatePrimaryKeyValues(tableInfo, pk, ObjectException.DATABASE_OPERATE_EXCEPTION, false);
        GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
        Map<String, Object> mainObj = dao.getObjectById(pk);
        if (mainObj == null || mainObj.isEmpty()) return;
        Map<String, Object> deleteTag = tableInfo.extraDeleteTag();
        mainObj.putAll(deleteTag);
        dao.updateObject(deleteTag.keySet(), mainObj);
        if (relationPaths == null || relationPaths.isEmpty() || tableInfo.getRelations() == null) return;
        for (MetaRelation relation : tableInfo.getRelations()) {
            List<String> childPaths = MetaRelationPathUtil.childPaths(relationPaths,
                relation.getRelationName());
            if (childPaths.isEmpty()) continue;
            MetaTable childTable = metaDataCache.getTableInfoWithRelations(relation.getChildTableId());
            Map<String, Object> ref = relation.fetchChildFk(mainObj);
            if (childTable == null || ref == null || !"T".equals(childTable.getTableType())) continue;
            JSONArray children = GeneralJsonObjectDao.createJsonObjectDao(conn, childTable)
                .listObjectsByProperties(ref);
            List<String> nested = childPaths.stream()
                .filter(path -> path != null && !path.isEmpty()).toList();
            for (Object child : children) {
                if (!(child instanceof Map<?, ?> childMap)) continue;
                if (nested.isEmpty()) {
                    if (StringUtils.isNotBlank(childTable.getDeleteTagField())) {
                        Map<String, Object> childDeleteTag = childTable.extraDeleteTag();
                        GeneralJsonObjectDao.createJsonObjectDao(conn, childTable)
                            .updateObjectsByProperties(childDeleteTag.keySet(), childDeleteTag,
                                childTable.fetchObjectPk((Map<String, Object>) childMap));
                    }
                } else {
                    softDeleteObjectWithRelations(conn, childTable,
                        (Map<String, Object>) childMap, nested);
                }
            }
        }
    }

    @Override
    public int mergeObjectWithChildren(String tableId, Map<String, Object> object, Map<String, Object> extParams, int withChildrenDeep) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        Map<String, Object> dbObjectPk = tableInfo.fetchObjectPk(object);
        Map<String, Object> dbObject = dbObjectPk == null ? null :
            getObjectById(tableId, dbObjectPk);
        if (dbObject == null) {
            return saveObjectWithChildren(tableId, object, extParams, withChildrenDeep);
        }
        return updateObjectWithChildren(tableId, object, extParams, withChildrenDeep);
    }

    @Override
    public JSONArray listObjectsByProperties(String tableId, Map<String, Object> filter) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            JSONArray ja;
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            ja = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo).listObjectsByProperties(filter);
            return ja; //DictionaryMapUtils.mapJsonArray(ja, this.fetchDictionaryMapColumns(tableInfo));
        } catch (SQLException | IOException e) {
            throw new ObjectException(filter, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    private HashSet<String> collectPartFields(MetaTable tableInfo, String[] fields) {
        HashSet<String> fieldSet = new HashSet<>((fields.length + 5) * 3 / 2);
        for (TableField pkField : tableInfo.getPkFields()) {
            fieldSet.add(pkField.getPropertyName());
        }
        /* 去掉绑定工作流这个特性
        if (!"0".equals(tableInfo.getWorkFlowOptType())) {
            fieldSet.add(ConstValueRepo.WORKFLOW_INST_ID_PROP);
            fieldSet.add(ConstValueRepo.WORKFLOW_NODE_INST_ID_PROP);
        }*/

        Collections.addAll(fieldSet, fields);
        return fieldSet;
    }

    @Override
    public JSONArray pageQueryObjects(String tableId, String extFilter,
                                      Map<String, Object> params, String[] fields,
                                      PageDesc pageDesc) {
        return pageQueryObjects(tableId, extFilter, params, fields, pageDesc, true);
    }

    @Override
    public JSONArray pageQueryObjects(String tableId, String extFilter,
                                      Map<String, Object> params, String[] fields,
                                      PageDesc pageDesc, boolean returnPageInfo) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        if (tableInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.meta_table_not_found", tableId));
        }
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            JSONArray objs;
            Object obj;
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            HashSet<String> fieldSet = null;
            if (fields != null && fields.length > 0) {
                fieldSet = collectPartFields(tableInfo, fields);
            }
            Pair<String, TableField[]> q = (fieldSet == null) ?
                GeneralJsonObjectDao.buildFieldSqlWithFields(tableInfo, null, true)
                : GeneralJsonObjectDao.buildPartFieldSqlWithFields(tableInfo, fieldSet, null, false);

            String filter = GeneralJsonObjectDao.buildFilterSql(tableInfo, null, params);
            if (StringUtils.isNotBlank(extFilter)) {
                if (StringUtils.isNotBlank(filter)) {
                    filter = extFilter + " and " + filter;
                } else {
                    filter = extFilter;
                }
            }
            String sql = "select " + q.getLeft() + " from " + tableInfo.getTableName();
            if (StringUtils.isNotBlank(filter)) {
                sql = sql + " where " + filter;
            }
            String orderBy = GeneralJsonObjectDao.fetchSelfOrderSql(sql, params);
            if (StringUtils.isNotBlank(orderBy)) {
                sql = sql + " order by "
                    + QueryUtils.cleanSqlStatement(orderBy);
            }
            //小于0时查询不分页
            String querySql = pageDesc.getPageSize() < 0 ? sql : QueryUtils.buildLimitQuerySQL(sql,
                pageDesc.getRowStart(), pageDesc.getPageSize(), false,
                sourceInfo.getDBType());
            objs = GeneralJsonObjectDao.findObjectsByNamedSql(conn,
                querySql, params, q.getRight());
            if (returnPageInfo) {
                String sGetCountSql = "select count(1) as totalRows from " + tableInfo.getTableName();
                if (StringUtils.isNotBlank(filter)) {
                    sGetCountSql = sGetCountSql + " where " + filter;
                }
                obj = DatabaseAccess.getScalarObjectQuery(conn,
                    sGetCountSql, params);
                pageDesc.setTotalRows(NumberBaseOpt.castObjectToInteger(obj));
            }
            return objs;// DictionaryMapUtils.mapJsonArray(objs, this.fetchDictionaryMapColumns(tableInfo));
        } catch (SQLException | IOException e) {
            throw new ObjectException(params, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public JSONArray pageQueryObjects(String tableId, String extFilter, Map<String, Object> params,
                                      String[] fields, PageDesc pageDesc, long timeoutMillis) {
        return pageQueryObjects(tableId, extFilter, params, fields, pageDesc, timeoutMillis, true);
    }

    @Override
    public JSONArray pageQueryObjects(String tableId, String extFilter, Map<String, Object> params,
                                      String[] fields, PageDesc pageDesc, long timeoutMillis,
                                      boolean returnPageInfo) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        if (tableInfo == null) {
            throw new ObjectException(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                I18nSupport.getMessage("error.604.meta_table_not_found", tableId));
        }
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        try {
            return withNetworkTimeout(sourceInfo, timeoutMillis,
                () -> pageQueryObjects(tableId, extFilter, params, fields, pageDesc, returnPageInfo));
        } catch (Exception e) {
            if (e instanceof RuntimeException runtimeException) {
                throw runtimeException;
            }
            throw new ObjectException(params, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public JSONArray pageQueryObjects(String tableId, Map<String, Object> params, String[] fields, PageDesc pageDesc) {
        return pageQueryObjects(tableId, null, params, fields, pageDesc);
    }

    @Override
    public JSONArray pageQueryObjects(String tableId, Map<String, Object> params, PageDesc pageDesc) {
        return pageQueryObjects(tableId, null, params, null, pageDesc);
    }

    @Override
    public JSONArray pageQueryObjects(String tableId, String namedSql, Map<String, Object> params, PageDesc pageDesc) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        DataService sourceInfo = metaDataCache.getDataService(tableInfo.getServiceId());
        String orderBy = GeneralJsonObjectDao.fetchSelfOrderSql(namedSql, params);
        final String querySql = StringUtils.isBlank(orderBy) ? namedSql
            : SqlStatementAnalyzer.removeOrderBy(namedSql) + " order by "
            + QueryUtils.cleanSqlStatement(orderBy);
        try {
            JSONArray objs;
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            GeneralJsonObjectDao dao = GeneralJsonObjectDao.createJsonObjectDao(conn, tableInfo);
            objs = dao.findObjectsByNamedSqlAsJSON(
                querySql, params, null, pageDesc.getPageNo(), pageDesc.getPageSize());
            pageDesc.setTotalRows(
                NumberBaseOpt.castObjectToInteger(DatabaseAccess.queryTotalRows(conn, querySql, params)));
            return objs;//DictionaryMapUtils.mapJsonArray(objs, this.fetchDictionaryMapColumns(tableInfo));
        } catch (SQLException | IOException e) {
            throw new ObjectException(params, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    @Override
    public JSONArray paramDriverPageQueryObjects(String tableId, String paramDriverSql, Map<String, Object> params, PageDesc pageDesc) {
        QueryAndNamedParams qap = ParamsDrivenSQL.translateQuery(paramDriverSql, params);
        return pageQueryObjects(tableId, qap.getQuery(), qap.getParams(), pageDesc);
    }

    private List<DictionaryMapColumn> fetchDictionaryMapColumns(MetaTable tableInfo) {
        if (tableInfo.getColumns() == null || tableInfo.getColumns().isEmpty()) {
            return List.of();
        }
        List<DictionaryMapColumn> dictionaryMapColumns = new ArrayList<>(4);
        for (MetaColumn mc : tableInfo.getColumns()) {
            //dictionary; 解析 mc.getReferenceData() json
            //引用类型 0：没有：1： 数据字典 2：JSON表达式 3：sql语句  4：复合数据字典
            if(StringUtils.isBlank(mc.getReferenceData())) {
                continue;
            }
            if ("1".equals(mc.getReferenceType())) {
                setDictionaryColumns(dictionaryMapColumns, mc, false);
            } else if ("2".equals(mc.getReferenceType())) {
                String jsonStr = mc.getReferenceData().trim();
                String catalogCode = Md5Encoder.encodeBase64(jsonStr, true);
                boolean hasDictoinary = CodeRepositoryUtil.hasExtendedDictionary(catalogCode);
                if (!hasDictoinary) {
                    Object jsonObject = JSON.parse(jsonStr);
                    if (jsonObject instanceof Map<?,?> mo) {
                        CodeRepositoryUtil.registerExtendedCodeRepo(catalogCode,
                            CollectionsOpt.objectMapToStringMap(mo));
                        hasDictoinary = true;
                    }
                }
                if (hasDictoinary) {
                    dictionaryMapColumns.add(new DictionaryMapColumn(
                        mc.getPropertyName(),
                        mc.getPropertyName() + "Desc",
                        catalogCode));
                }
            } else if ("3".equals(mc.getReferenceType())) {
                String sqlStr = mc.getReferenceData().trim();
                // catalogCode 不能仅仅以sql语句为标准，还需要添加上对应的数据库
                String catalogCode = Md5Encoder.encodeBase64(tableInfo.getServiceId() + sqlStr, true);
                if (!CodeRepositoryUtil.hasExtendedDictionary(catalogCode)) {
                    CodeRepositoryUtil.registerExtendedCodeRepo(catalogCode,
                        new SqlDictionaryMapSupplier(
                            metaDataCache.getDataService(tableInfo.getServiceId()),
                            sqlStr),
                            CodeRepositoryCache.DEFAULT_FRESH_PERIOD * 3);  // 180s TTL，SQL 字典定期刷新
                }
                DictionaryMapColumn dictionaryMapColumn = new DictionaryMapColumn(
                    mc.getPropertyName(),
                    mc.getPropertyName() + "Desc",
                    catalogCode);
                dictionaryMapColumn.setExpression(true);
                dictionaryMapColumns.add(dictionaryMapColumn);
            } else if ("4".equals(mc.getReferenceType())) {
                setDictionaryColumns(dictionaryMapColumns, mc, true);
            }
        }
        return dictionaryMapColumns;
    }

    @Override
    public List<DictionaryMapColumn> fetchDictionaryMapColumns(String tableId) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        return fetchDictionaryMapColumns(tableInfo);
    }
    @Override
    public Map<String, String> fetchColumnRefData(String tableId, String columnCode, String topUnit, String lang) {
        MetaTable tableInfo = metaDataCache.getTableInfo(tableId);
        MetaColumn mc = tableInfo.findFieldByColumn(columnCode);
        //引用类型 0：没有：1： 数据字典 2：JSON表达式 3：sql语句  4：复合数据字典
        if ("1".equals(mc.getReferenceType())) {
            return CodeRepositoryUtil.getLabelValueMap(topUnit, mc.getReferenceData(), lang, true);
        } else if ("2".equals(mc.getReferenceType())) {
            String jsonStr = mc.getReferenceData().trim();
            Object jsonObject = JSON.parse(jsonStr);
            if(jsonObject instanceof JSONObject jo) {
                return CollectionsOpt.objectMapToStringMap(jo);
            }
            return null;
        } else if ("3".equals(mc.getReferenceType())) {
            String sqlStr = mc.getReferenceData().trim();
            SqlDictionaryMapSupplier mapSupplier= new SqlDictionaryMapSupplier(
                metaDataCache.getDataService(tableInfo.getServiceId()),
                sqlStr);
            return mapSupplier.get();
        } else if ("4".equals(mc.getReferenceType())) {
            Object jsonObject = JSON.parse(mc.getReferenceData());
            Map<String, String> datamap = new HashMap<>(100);
            if (jsonObject instanceof JSONObject jo) {
                for (Map.Entry<String, Object> ent : jo.entrySet()) {
                    Map<String, String> dictMap = CodeRepositoryUtil.getLabelValueMap(topUnit,
                            StringBaseOpt.castObjectToString(ent.getValue()), lang, true);

                    if(dictMap!=null)
                        datamap.putAll(dictMap);
                }
            }
            return datamap;
        }
        return null;
    }

    private static void setDictionaryColumns(List<DictionaryMapColumn> dictionaryMapColumns, MetaColumn mc, boolean isExpression) {
        if (mc.getReferenceData().startsWith("{")) {
            Object jsonObject = JSON.parse(mc.getReferenceData());
            if (jsonObject instanceof JSONObject json) {
                for (Map.Entry<String, Object> ent : json.entrySet()) {
                    DictionaryMapColumn dictionaryMapColumn = new DictionaryMapColumn(
                        mc.getPropertyName(),
                        ent.getKey(),
                        StringBaseOpt.castObjectToString(ent.getValue())
                    );
                    dictionaryMapColumn.setExpression(isExpression);
                    dictionaryMapColumns.add(dictionaryMapColumn);
                }
            }
        } else {
            DictionaryMapColumn dictionaryMapColumn = new DictionaryMapColumn(
                mc.getPropertyName(),
                mc.getPropertyName() + "Desc",
                mc.getReferenceData()
            );
            dictionaryMapColumn.setExpression(isExpression);
            dictionaryMapColumns.add(dictionaryMapColumn);
        }
    }

    /**
     * 根据sql查询条件语句返回查询结果
     * @param resourceId 数据库代码
     * @param namedSql 条件语句，仅仅是条件部分
     * @param params 过滤条件
     * @return 查询结果
     */
    @Override
    public JSONArray queryDatas(String resourceId, String namedSql, Map<String, Object> params){
        DataService sourceInfo = metaDataCache.getDataService(resourceId);
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            return DatabaseAccess.findObjectsByNamedSqlAsJSON(conn, namedSql, params);
        } catch (SQLException | IOException e) {
            throw new ObjectException(params, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }

    /**
     * 根据sql查询条件语句返回查询结果
     * @param resourceId 数据库代码
     * @param namedSql 条件语句，仅仅是条件部分
     * @param params 过滤条件
     * @param pageDesc 分页信息
     * @return 查询结果
     */
    @Override
    public JSONArray pageQueryDatas(String resourceId, String namedSql, Map<String, Object> params, PageDesc pageDesc){
        DataService sourceInfo = metaDataCache.getDataService(resourceId);
        try {
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            String sGetCountSql =  SqlStatementAnalyzer.buildGetCountSQL(namedSql);
            Object obj = DatabaseAccess.getScalarObjectQuery(conn,
                sGetCountSql, params);
            pageDesc.setTotalRows(NumberBaseOpt.castObjectToInteger(obj));

            return DatabaseAccess.findObjectsByNamedSqlAsJSON(conn, namedSql, params, null,
                pageDesc.getPageNo(), pageDesc.getPageSize());
        } catch (SQLException | IOException e) {
            throw new ObjectException(params, ObjectException.DATABASE_OPERATE_EXCEPTION, e);
        }
    }
}
