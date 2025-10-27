package net.locode.platform.resource.utils;

import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.database.utils.DatabaseAccess;
import net.locode.platform.resource.po.ResourceInfo;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

public class SqlDictionaryMapSupplier implements Supplier<Map<String, String>> {

    private static final Logger logger = LoggerFactory.getLogger(SqlDictionaryMapSupplier.class);

    private ResourceInfo sourceInfo;
    private String sqlSen;

    public SqlDictionaryMapSupplier(ResourceInfo sourceInfo, String sqlSen) {
        this.sourceInfo = sourceInfo;
        this.sqlSen = sqlSen;
    }

    @Override
    public Map<String, String> get() {
        try {
            List<Object[]> datas;
            Connection conn = AbstractSourceConnectThreadHolder.fetchConnect(sourceInfo);
            datas = DatabaseAccess.findObjectsBySql(conn, sqlSen);
            if (datas != null) {
                Map<String, String> dictionary = new HashMap<>(datas.size() * 5 / 4 + 1);
                for (Object[] objs : datas) {
                    if (objs != null && objs.length > 1) {
                        dictionary.put(StringBaseOpt.castObjectToString(objs[0]),
                            StringBaseOpt.castObjectToString(objs[1]));
                    }
                }
                return dictionary;
            }
        } catch (SQLException | IOException e) {
            logger.error(e.getMessage(), e);
        }
        return null;
    }
}
