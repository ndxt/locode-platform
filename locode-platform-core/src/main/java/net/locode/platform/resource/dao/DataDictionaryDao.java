package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.resource.po.DataDictionary;
import org.apache.commons.lang3.tuple.Pair;
import org.apache.commons.lang3.tuple.Triple;
import org.springframework.stereotype.Repository;

import java.util.Comparator;
import java.util.List;

@Repository("dataDictionaryDao")
public class DataDictionaryDao extends BaseDaoImpl<DataDictionary, JSONObject> {

    public DataDictionary getDataDictionary(String catalogCode, String dataCode) {
        return this.getObjectById(CollectionsOpt.createHashMap(
                "catalogCode", catalogCode, "dataCode", dataCode));
    }

    public DataDictionary getDataDictionaryForUpdate(String catalogCode, String dataCode) {
        List<DataDictionary> rows = listObjectsBySql(
            "select * from F_DATA_DICTIONARY where CATALOG_CODE = ? and DATA_CODE = ? for update",
            new Object[]{catalogCode, dataCode});
        return rows.isEmpty() ? null : rows.get(0);
    }

    public List<DataDictionary> listDataDictionaryForUpdate(String catalogCode) {
        return listObjectsBySql("select * from F_DATA_DICTIONARY where CATALOG_CODE = ? order by DATA_CODE for update",
            new Object[]{catalogCode});
    }
    public void updateDictionary(DataDictionary dataDictionary) {
        this.updateObject(dataDictionary);
    }

    public List<DataDictionary> listDataDictionary(String catalogCode) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("catalogCode", catalogCode));
    }

    public void mergeDictionaries(String catalogCode, List<DataDictionary> newDictionaries) {
        List<DataDictionary> oldData = this.listDataDictionary(catalogCode);
        Triple<List<DataDictionary>, List<Pair<DataDictionary, DataDictionary>>, List<DataDictionary>>
                dbOptList = CollectionsOpt.compareTwoList(oldData, newDictionaries,
                Comparator.comparing(DataDictionary::getDataCode));

        if (dbOptList.getRight() != null) {
            for (DataDictionary dp : dbOptList.getRight()) {
                this.deleteObject(dp);
            }
        }
        if (dbOptList.getLeft() != null) {
            for (DataDictionary dp : dbOptList.getLeft()) {
                //if ((isAdmin || !"F".equals(dp.getDataStyle()))) {
                this.saveNewObject(dp);
                //}
            }
        }

        if (null != dbOptList.getMiddle()) {
            for (Pair<DataDictionary, DataDictionary> updateDp : dbOptList.getMiddle()) {
                DataDictionary newD = updateDp.getRight();
                this.updateDictionary(newD);
            }
        }
    }
}
