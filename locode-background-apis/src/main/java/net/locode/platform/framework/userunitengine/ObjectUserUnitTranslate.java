package net.locode.platform.framework.userunitengine;


import com.centit.support.algorithm.ReflectionOpt;
import com.centit.support.network.HtmlFormUtils;

import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Set;

public class ObjectUserUnitTranslate implements UserUnitVariableTranslate {

    private final Object varMap;
    //public
    public ObjectUserUnitTranslate(){
        varMap = null;
    }

    public ObjectUserUnitTranslate(Object varMap) {
        this.varMap = varMap;
    }

    /**
     * 返回权限表达式中的自定义变量对应的用户组
     *
     * @param varName 自定义变量
     * @return 权限表达式中的自定义变量对应的用户组
     */
    public Set<String> getUsersVariable(String varName){
        if(varMap==null)
            return null;
        Object res = ReflectionOpt.attainExpressionValue(varMap, varName);
        String [] us = HtmlFormUtils.getParameterStringArray(res);
        if(us==null)
            return null;
        Set<String> uSet = new LinkedHashSet<>(us.length+1);
        Collections.addAll(uSet, us);
        return uSet;
    }

    /**
     * 返回机构表达式中的自定义变量对应的机构组
     *
     * @param varName 自定义变量
     * @return 机构表达式中的自定义变量对应的机构组
     */
    public Set<String> getUnitsVariable(String varName){
        return getUsersVariable(varName);
    }

    /**
     * 变量名--变量值的转变
     * 变量 是用 ${变量名}
     * 如果这个变量不存在，返回空字符串 "''"
     *
     * @param varName varName
     * @return  变量值的转变
     */
    @Override
    public Object getVarValue(String varName) {
        if(varMap==null)
            return null;
        return ReflectionOpt.attainExpressionValue(varMap, varName);
        //return StringBaseOpt.objectToString(res);
    }

}
