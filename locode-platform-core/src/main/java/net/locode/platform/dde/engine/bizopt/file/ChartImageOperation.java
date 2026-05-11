package net.locode.platform.dde.engine.bizopt.file;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import com.centit.support.image.ImageOpt;
import com.centit.support.report.ChartImageUtils;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.engine.utils.OptNodeParamUtil;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.framework.common.ResponseData;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Map;

@Service("chartImageOperation")
public class ChartImageOperation implements BizOperation {

    private static final Logger logger = LoggerFactory.getLogger(ChartImageOperation.class);

    @Autowired
    private MessageSource messageSource;

    /**
     * type: chartImage
     * 生成统计图图片文件
     * data:{
     *    "__type__": "variable",
     *    "value": "变量， 数据集就用这个",
     *}，
     * title : "图表标题 String",
     * chartType : "图表类型：柱状图 bar, 饼状图 pie, 折线图 line",
     * width : "图片宽度 int 默认400",
     * height : "图片高度 int 默认300",
     * style : {//"图表样式 JSONObject" , 这部分比较复杂，
     * }
     * @param bizModel 业务模型数据
     * @param bizOptNode 操作节点配置信息
     * @param dataOptContext 数据操作上下文
     * @return 运行结果 图表图片文件
     * @throws Exception 这个方法没有异常
     */
    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        String title = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "title", "chart");
        String chartType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "chartType", "bar");
        int imageWidth = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "width", 400);
        int imageHeight = OptNodeParamUtil.getIntParam(bizOptNode, varTrans, "height", 300);
        JSONObject chartData = OptNodeParamUtil.getJsonObjectParam(bizOptNode, varTrans, "data");
        if (chartData == null)
            return ResponseData.makeErrorMessage(ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found2", new String[]{"data"}, dataOptContext.getLocale()));

        Map<String, Object> chartStyle = OptNodeParamUtil.getMapParam(bizOptNode, varTrans, "style");
        try {
            BufferedImage image = ChartImageUtils.createChartImage(chartType, title, imageWidth, imageHeight, chartData, chartStyle);
            ByteArrayInputStream imageIS = ImageOpt.imageToInputStream(image);
            String fileName = title + ".jpg";
            FileDataSet fileDataSet = new FileDataSet(fileName, imageIS.available(), imageIS);
            bizModel.putDataSet(bizOptNode.getId(), fileDataSet.getData());
            return BizOptUtil.createResponseSuccessData(1);
        } catch (IOException e) {
            logger.error(e.getMessage(), e);
            return BizOptUtil.createResponseData(0, 1,
                    ResponseData.ERROR_PROCESS_FAILED, e.getMessage());
        }
    }
}
