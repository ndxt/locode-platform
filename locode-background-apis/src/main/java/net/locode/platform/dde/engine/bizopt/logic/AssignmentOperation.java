package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.common.LeftRightPair;
import com.centit.support.common.ObjectException;
import com.centit.support.json.JSONOpt;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;

public class AssignmentOperation implements BizOperation {


    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptJson, DataOptContext dataOptContext) throws Exception {
        //赋值目标
        return null;
    }
}
