package net.locode.platform.resource.dao;

import com.alibaba.fastjson2.JSONObject;
import com.centit.framework.jdbc.dao.BaseDaoImpl;
import net.locode.platform.resource.po.DataDictionary;
import org.springframework.stereotype.Repository;

@Repository("dataDictionaryDao")
public class DataDictionaryDao extends BaseDaoImpl<DataDictionary, JSONObject> {

}
