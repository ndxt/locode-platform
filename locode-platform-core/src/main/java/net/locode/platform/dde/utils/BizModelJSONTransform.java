package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONPath;
import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.compiler.Pretreatment;
import com.centit.support.compiler.VariableFormula;
import com.centit.support.json.JSONTransformDataSupport;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.framework.dictionary.ConstValueRepo;
import org.apache.commons.lang3.StringUtils;

import javax.naming.Name;
import java.util.ArrayList;
import java.util.List;

/**
 * @author codefan@sina.com
 */
public class BizModelJSONTransform implements JSONTransformDataSupport {

    static class StackData{
        Object data;
        int  index;
        int  count;
        public StackData(Object data, int index, int count) {
            this.data = data;
            this.index = index;
            this.count = count;
        }
    }

    private final BizModel bizModel;
    private int stackLength;
    private final List<StackData> stack;

    public BizModelJSONTransform(BizModel obj) {
        this.bizModel = obj;
        this.stackLength = 0;
        this.stack = new ArrayList<>(10);
    }

    public BizModelJSONTransform(BizModel obj, Object stackValue) {
        this(obj);
        if(stackValue!=null) {
            pushStackValue(stackValue,0,1);
        }
    }

    @Override
    public Object attainExpressionValue(String expression) {
        if (expression == null) {
            return null;
        }
        VariableFormula variableFormula = new VariableFormula();
        variableFormula.setExtendFuncMap(DataSetOptUtil.extendFuncs);
        variableFormula.setTrans(this);
        variableFormula.setFormula(expression);
        return variableFormula.calcFormula();
    }

    private Object getTopStackData() {
        if(stackLength<=0){
            return bizModel.getBizData();
        }
        return stack.get(stackLength-1).data;
    }

    //默认从当前栈顶的数据（JSON）中获取数据，如果从业务对象向获取数据必须指定一个数据集名称
    //这个需要将对象转换为字符串，效率比较低
    @Override
    public Object extractJSONPathValue(String jsonPath) {
        if(jsonPath.startsWith("$.")){
            return JSONPath.extract(JSON.toJSONString(getTopStackData()), jsonPath);
        }
        int dotPos = jsonPath.indexOf('.');
        if(dotPos<=0) return null;
        String dataSetName = jsonPath.substring(0, dotPos);
        Object currentDateSet = this.bizModel.getDataSet(dataSetName);
        if(currentDateSet == null) return null;
        return JSONPath.extract(JSON.toJSONString(currentDateSet),
                "$"+jsonPath.substring(dotPos));
    }

    @Override
    public String mapTemplateString(String templateString) {
        return Pretreatment.mapTemplateStringAsFormula(templateString, this, "", true);
    }

    /**
     * 清理栈中的值
     */
    public void clearStackValue() {
        this.stackLength = 0;
    }

    @Override
    public void pushStackValue(Object value, int index, int count) {
        if (stack.size() > stackLength) {
            stack.set(stackLength, new StackData(value, index, count));
        } else {
            stack.add(new StackData(value, index, count));
        }
        stackLength++;
    }

    @Override
    public Object popStackValue() {
        Object obj = stackLength > 0 ? stack.get(stackLength - 1).data : null;
        if (stackLength > 0) {
            stackLength--;
        }
        return obj;
    }

    @Override
    public Object getVarValue(String labelName) {
        if(labelName.startsWith(ConstantValue.DOUBLE_UNDERLINE)) {
            if ("__topUnit".equals(labelName)) {
                return this.bizModel.fetchTopUnit();
            }
            //"__local_lang"
            if (ConstValueRepo.REQUEST_LOCAL_LANG.equals(labelName)) {
                return this.bizModel.fetchLocalLang();
            }
            if (labelName.startsWith(ConstantValue.ROOT_NODE_TAG)) {
                return fetchRootData(labelName.substring(3));
            }
        }
        if (labelName.startsWith(ConstantValue.DOUBLE_SPOT)) {
            if (stackLength > 1) {
                if ("..__row_index".equals(labelName)) {
                    return stack.get(stackLength - 2).index;
                }
                if ("..__row_count".equals(labelName)) {
                    return stack.get(stackLength - 2).count;
                }
                return ReflectionOpt.attainExpressionValue(
                    stack.get(stackLength - 2).data,
                    labelName.substring(2));
            }
            return null;
        }
        if (labelName.startsWith(ConstantValue.SPOT)) {
            labelName = labelName.substring(1);
        }
        if (stackLength > 0) { // 优先从栈中获取变量
            if ("__row_index".equals(labelName)) {
                return stack.get(stackLength - 1).index;
            }
            if ("__row_count".equals(labelName)) {
                return stack.get(stackLength - 1).count;
            }
            Object obj = ReflectionOpt.attainExpressionValue(
                stack.get(stackLength - 1).data,
                labelName);
            if(obj!=null){
                return obj;
            }
        }
        return fetchRootData(labelName);
    }

    protected Object fetchRootData(String labelName) {
        if (StringUtils.isBlank(labelName) || ".".equals(labelName)) {
            // "__.".substring(3) 刚好是空
            return this.bizModel.getBizData();// root 表示返回当前bizModel对象
        }
        String dataSetName, valuePath;
        int pointIndex = labelName.indexOf('.');
        int pointIndex2 = labelName.indexOf('[');
        if (pointIndex2 > 0 && (pointIndex<0 || pointIndex2 < pointIndex)) { // [
            dataSetName = labelName.substring(0, pointIndex2);
            valuePath = labelName.substring(pointIndex2);
        } else if (pointIndex > 0) { // .
            dataSetName = labelName.substring(0, pointIndex);
            valuePath = labelName.substring(pointIndex + 1);
        } else {
            dataSetName = labelName;
            valuePath = null;
        }

        Object currentDateSet = this.bizModel.getDataSet(dataSetName);
        if (currentDateSet != null) {
            if (StringUtils.isBlank(valuePath)) {
                return currentDateSet;
            }
            if (ConstantValue.DATASET_SIZE.equals(valuePath)) {
                return DataSetOptUtil.fetchDataSize(currentDateSet);
            }
            return ReflectionOpt.attainExpressionValue(
                currentDateSet,
                valuePath);
        }

        return null;
    }

}
