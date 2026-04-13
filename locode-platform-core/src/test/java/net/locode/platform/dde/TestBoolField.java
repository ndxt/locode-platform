package net.locode.platform.dde;

import com.centit.support.common.JavaBeanMetaData;
import com.centit.support.database.orm.JpaMetadata;
import com.centit.support.database.orm.TableMapInfo;
import net.locode.platform.dde.po.OptApiDraft;

public class TestBoolField {
    public static void main(String[] args) {
        JavaBeanMetaData metaData = JavaBeanMetaData.createBeanMetaDataFromType(OptApiDraft.class);
        System.out.println(metaData.getFiled("deleted").getGetFieldValueFunc().getName());

        TableMapInfo tableMapInfo = JpaMetadata.obtainMapInfoFromClass(OptApiDraft.class);
        System.out.println(tableMapInfo.findFieldByColumn("deleted").getBeanField().getGetFieldValueFunc().getName());
    }
}
