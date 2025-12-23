package net.locode.platform.resource.controller;

import com.centit.support.common.LeftRightPair;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import net.locode.platform.framework.controller.BaseController;
import net.locode.platform.framework.controller.WrapUpResponseBody;
import net.locode.platform.resource.service.TranslateColumn;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "表结构设计接口", description = "数据库表结构设计接口")
@Controller
@RequestMapping("/res/table")
public class TableDesignController extends BaseController {

    @Autowired
    private TranslateColumn translateColumn;

    @Operation(summary = "根据中文名称翻译表名或者字段名", description = "查询所有字典目录列表。")
    @RequestMapping(value = "/translate", method = RequestMethod.GET)
    @WrapUpResponseBody
    public LeftRightPair<String, String> mapLabelToColumn(@RequestParam("labelName") String labelName) {
        return translateColumn.translateLabel(labelName);
    }

}
