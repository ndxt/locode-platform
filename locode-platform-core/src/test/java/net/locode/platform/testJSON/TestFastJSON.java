package net.locode.platform.testJSON;

import com.centit.support.database.utils.PageDesc;
import net.locode.platform.framework.common.PageQueryResult;
import net.locode.platform.resource.po.MetaColumn;

import java.util.List;

public class TestFastJSON {

    public static void main(String[] args) {
        MetaColumn a = new MetaColumn();
        a.setColumnName("Field_NAME");
        PageQueryResult<MetaColumn> b = PageQueryResult.createResult(
                List.of(a), PageDesc.createNotPaging());
        System.out.println(b.toResponseData().toString());
    }
}
