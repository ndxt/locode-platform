package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import com.centit.support.algorithm.CollectionsOpt;
import net.locode.platform.resource.po.DataDictionary;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository("dataDictionaryDao")
public class DataDictionaryDao extends BaseDaoImpl<DataDictionary, JSONObject> {

    public DataDictionary getDataDictionary(String catalogCode, String dataCode) {
        return this.getObjectById(CollectionsOpt.createHashMap(
                "catalogCode", catalogCode, "dataCode", dataCode));
    }
    public void updateDictionary(DataDictionary dataDictionary) {
        this.updateObject(dataDictionary);
    }

    public List<DataDictionary> listDataDictionary(String catalogCode) {
        return this.listObjectsByProperties(CollectionsOpt.createHashMap("catalogCode", catalogCode));
    }
}
