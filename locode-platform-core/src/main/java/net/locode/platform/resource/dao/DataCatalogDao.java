package net.locode.platform.resource.dao;

import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.framework.jdbc.dao.DatabaseOptUtils;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.StringBaseOpt;
import net.locode.platform.resource.po.DataCatalog;
import org.apache.commons.lang3.StringUtils;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository("dataCatalogDao")
public class DataCatalogDao extends BaseDaoImpl<DataCatalog, String>{

    @Override
    public Map<String, String> getFilterField() {
        Map<String, String> filterField = new HashMap<>();
        filterField.put("applicationId",
            "CATALOG_CODE in (select resource_id from f_application_resources " +
                    " where APPLICATION_ID = :applicationId and resource_type = '2')");
        return filterField;
    }

    public DataCatalog getCatalog(String catalogCode) {
        return super.getObjectById(catalogCode);
    }

    /** Lock the fixed tenant catalog before comparing and upserting individual entries. */
    public DataCatalog lockCatalog(String catalogCode) {
        List<DataCatalog> rows = listObjectsBySql(
            "select * from F_DATA_CATALOG where CATALOG_CODE = ? for update", new Object[]{catalogCode});
        return rows.isEmpty() ? null : rows.get(0);
    }

    public List<DataCatalog> lockCatalogs(List<String> catalogCodes) {
        if (catalogCodes.isEmpty()) return List.of();
        return listObjectsBySql("select * from F_DATA_CATALOG where CATALOG_CODE in ("
                + String.join(",", java.util.Collections.nCopies(catalogCodes.size(), "?")) + ") order by CATALOG_CODE for update", catalogCodes.toArray());
    }

    public void deleteCatalog(String catalogCode) {
        super.deleteObjectById(catalogCode);
    }

    public void updateCatalog(DataCatalog dataCatalog){
        super.updateObject(dataCatalog);
    }

    public List<DataCatalog> listCatalogByTenant(String topUnit){
        return super.listObjectsByProperties(CollectionsOpt.createHashMap("topUnit", topUnit));
    }

    public List<DataCatalog> listCatalogByApp(String applicationId){
        return super.listObjectsByProperties(CollectionsOpt.createHashMap("applicationId", applicationId));
    }

    /** 初始化已锁定的导出字典来源ID，保留已有来源。 */
    public void initializeSourceId(String catalogCode){
        DatabaseOptUtils.doExecuteSql(this,
                "update F_DATA_CATALOG set SOURCE_ID = CATALOG_CODE where CATALOG_CODE = ? and SOURCE_ID is null",
                new Object[]{catalogCode});
    }

    public String findSimilarCatalog(String topUnit, String sourceId, String catalogName){
        String catalogCode = StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select CATALOG_CODE from F_DATA_CATALOG where TOP_UNIT = ? and SOURCE_ID = ?",
                new Object[]{topUnit, sourceId}));
        if(StringUtils.isNotBlank(catalogCode)){
            return catalogCode;
        }
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select CATALOG_CODE from F_DATA_CATALOG where TOP_UNIT = ? and SOURCE_ID is null and CATALOG_NAME = ?",
                new Object[]{topUnit, catalogName}));
    }

    public String findTopUnit(String catalogCode){
        return StringBaseOpt.castObjectToString(DatabaseOptUtils.getScalarObjectQuery(this,
                "select TOP_UNIT from F_DATA_CATALOG where CATALOG_CODE = ?",
                new Object[]{catalogCode}));
    }
}
