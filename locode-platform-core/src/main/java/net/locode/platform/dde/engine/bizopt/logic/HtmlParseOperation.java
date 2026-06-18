package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.engine.BizOperation;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.FileDataSet;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.utils.BizModelJSONTransform;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.OptNodeParamUtil;
import net.locode.platform.file.service.FileManager;
import net.locode.platform.framework.common.ResponseData;
import org.apache.commons.lang3.StringUtils;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.select.Elements;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.stereotype.Service;
import us.codecraft.xsoup.Xsoup;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * type: htmlParse —— html文件解析
 * 按 CSS 或 XPath 选择器，从 HTML 文本/文件中抽取结构化数据列表。借鉴 spider-flow 的 ExtractUtils。
 * htmlType      : "string | file, HTML来源类型, 默认string",
 * htmlString    : { "__type__": "variable", "value": "数据集名" }, htmlType=string 时的HTML文本(通常是 http 节点 respondType=string 的输出),
 * htmlFile      : "htmlType=file 时的HTML文件",
 * itemSelector  : "列表项选择器, 匹配多个 item 每个抽一条记录; 留空则整篇文档抽一条",
 * extractType   : "css | xpath, 选择器语法, 默认css",
 * fields        : { "__type__": "list-as-map", "value": [
 *      { "key": "输出字段名", "selector": "CSS或XPath选择器", "type": "text|html|outerHtml|attr", "attr": "type=attr 时属性名, 如 href" }
 * ] },
 * nextPageSelector : "可选, 下一页元素选择器, 配合 cycle 实现翻页; 提取到的下一页URL存入数据集 {nodeId}__nextPage",
 * nextPageAttr     : "可选, 下一页链接属性名, 默认 href"
 * @author codefan
 */
@Service("htmlParseOperation")
public class HtmlParseOperation implements BizOperation {

    @Autowired
    private FileManager fileManager;

    @Autowired
    private MessageSource messageSource;

    @Override
    public ResponseData runOpt(BizModel bizModel, OptNode bizOptNode, DataOptContext dataOptContext) throws Exception {
        BizModelJSONTransform varTrans = new BizModelJSONTransform(bizModel);

        // 1. 取 HTML 文本
        String htmlType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "htmlType", "string");
        String html;
        if ("file".equals(htmlType)) {
            FileDataSet fileDataSet = OptNodeParamUtil.getFileParam(bizOptNode, varTrans, fileManager,
                dataOptContext.getOptApiInfo().getApplicationId(), "htmlFile");
            if (fileDataSet == null || fileDataSet.getFileInputStream() == null) {
                return BizOptUtil.createResponseData(0, 1, ObjectException.DATA_NOT_FOUND_EXCEPTION,
                    messageSource.getMessage("dde.604.data_source_not_found", null, "HTML文件不存在", dataOptContext.getLocale()));
            }
            try (InputStream is = fileDataSet.getFileInputStream()) {
                html = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            }
        } else {
            html = StringBaseOpt.castObjectToString(OptNodeParamUtil.getParam(bizOptNode, varTrans, "htmlString"));
        }
        if (StringUtils.isBlank(html)) {
            return BizOptUtil.createResponseData(0, 1, ObjectException.DATA_NOT_FOUND_EXCEPTION,
                messageSource.getMessage("dde.604.no_data", null, "HTML内容为空", dataOptContext.getLocale()));
        }

        // 2. jsoup 解析
        Document doc = Jsoup.parse(html);
        String extractType = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "extractType", "css");

        // 3. 定位列表项；无 itemSelector 则整篇文档作为单个上下文
        String itemSelector = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "itemSelector", "");
        List<Element> items = new ArrayList<>();
        if (StringUtils.isNotBlank(itemSelector)) {
            if ("xpath".equals(extractType)) {
                items = Xsoup.compile(itemSelector).evaluate(doc).getElements();
            } else {
                Elements elements = doc.select(itemSelector);
                items.addAll(elements);
            }
        } else {
            items.add(doc);
        }

        // 4. 字段抽取规则；无规则时直接返回原文
        JSONArray fieldRules = OptNodeParamUtil.getArrayParam(bizOptNode, varTrans, "fields");
        if (fieldRules == null || fieldRules.isEmpty()) {
            bizModel.putDataSet(bizOptNode.getId(), html);
            return BizOptUtil.createResponseSuccessData(1);
        }

        // 5. 逐项抽取
        List<Map<String, Object>> result = new ArrayList<>();
        for (Element item : items) {
            Map<String, Object> row = new HashMap<>();
            for (Object rule : fieldRules) {
                if (rule instanceof JSONObject field) {
                    String key = field.getString("key");
                    if (StringUtils.isNotBlank(key)) {
                        row.put(key, extractField(item, field, extractType));
                    }
                }
            }
            result.add(row);
        }

        // 6. 下一页 URL（可选），存入约定 key 供后续 cycle 节点判断翻页
        String nextPageSelector = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "nextPageSelector", "");
        if (StringUtils.isNotBlank(nextPageSelector)) {
            Element nextEl = doc.selectFirst(nextPageSelector);
            if (nextEl != null) {
                String nextPageAttr = OptNodeParamUtil.getStringParam(bizOptNode, varTrans, "nextPageAttr", "href");
                String nextUrl = nextEl.absUrl(nextPageAttr);
                if (StringUtils.isBlank(nextUrl)) {
                    nextUrl = nextEl.attr(nextPageAttr);
                }
                if (StringUtils.isNotBlank(nextUrl)) {
                    bizModel.putDataSet(bizOptNode.getId() + "__nextPage", nextUrl);
                }
            }
        }

        // 7. 输出
        bizModel.putDataSet(bizOptNode.getId(), result);
        return BizOptUtil.createResponseSuccessData(result.size());
    }

    /**
     * 单字段抽取。
     * css 模式：type 决定取值(text/html/outerHtml/attr)；
     * xpath 模式：由 xpath 表达式决定取值(type 忽略)。
     */
    private String extractField(Element ctx, JSONObject field, String extractType) {
        String selector = field.getString("selector");
        if (StringUtils.isBlank(selector)) {
            return "";
        }
        if ("xpath".equals(extractType)) {
            String val = Xsoup.select(ctx, selector).get();
            return val == null ? "" : val;
        }
        Element el = ctx.selectFirst(selector);
        if (el == null) {
            return "";
        }
        String type = field.getString("type");
        if (type == null) {
            type = "text";
        }
        switch (type) {
            case "html":
                return el.html();
            case "outerHtml":
                return el.outerHtml();
            case "attr":
                return el.attr(field.getString("attr"));
            case "text":
            default:
                return el.text();
        }
    }
}
