package net.locode.platform.workflow.service.utils;

import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.algorithm.StringRegularOpt;
import com.centit.support.compiler.VariableTranslate;
import lombok.Getter;
import lombok.Setter;
import net.locode.platform.framework.userunitengine.UserUnitVariableTranslate;
import net.locode.platform.workflow.po.FlowInstance;
import net.locode.platform.workflow.po.FlowVariable;
import net.locode.platform.workflow.po.FlowWorkTeam;
import net.locode.platform.workflow.po.NodeInstance;
import org.apache.commons.lang3.Strings;

import java.util.*;

public class FlowVariableTranslate implements UserUnitVariableTranslate {

    private final Map<String/*varName*/, Map<String/*token*/, Object>> innerVariable;

    @Setter @Getter
    private VariableTranslate flowVarTrans;
    @Setter
    private List<FlowVariable> flowVariables;
    @Setter
    private Map<String,List<String>> flowOrganizes;
    @Setter
    private List<FlowWorkTeam> flowWorkTeam;
    private Map<String,Set<String>> nodeUnits;
    private Map<String,Set<String>> nodeUsers;
    //可能为 Null
    @Setter
    private NodeInstance nodeInst;
    @Setter
    private FlowInstance flowInst;

    public List<FlowWorkTeam> listTeamUserByRole(String roleCode){
        List<FlowWorkTeam> users = new ArrayList<>();
        if(flowWorkTeam!=null && !flowWorkTeam.isEmpty()){
            for(FlowWorkTeam u : flowWorkTeam){
                if(Strings.CS.equals(roleCode ,u.getRoleCode())){
                    users.add(u);
                }
            }
        }
        return users;
    }

    public void collectNodeUnitsAndUsers(FlowInstance flowInst) {
        nodeUnits = new HashMap<>();
        nodeUsers = new HashMap<>();

        String token = nodeInst == null? NodeInstance.RUN_TOKEN_GLOBAL : nodeInst.getRunToken();
        if (null != flowInst.getFlowNodeInstances()) {
            for (NodeInstance ni : flowInst.getFlowNodeInstances()) {
                String nc = " ";//ni.getNodeCode();
                if (nc != null && (token.equals(ni.getRunToken()) || token.startsWith(ni.getRunToken() + "."))) {
                    Set<String> nUnits = nodeUnits.get(nc);
                    if (nUnits == null)
                        nUnits = new HashSet<>();
                    nUnits.add(ni.getUnitCode());
                    nodeUnits.put(nc, nUnits);

                    Set<String> nUsers = nodeUsers.get(nc);
                    if (nUsers == null)
                        nUsers = new HashSet<>();
                    nUsers.add(ni.getUserCode());
                    nodeUsers.put(nc, nUsers);
                }
            }
        }
    }

    public FlowVariableTranslate(NodeInstance nodeInstance, FlowInstance flowInstance){
        //可能为 Null
        this.innerVariable = new HashMap<>();
        this.nodeInst = nodeInstance;
        this.flowInst = flowInstance;
        this.flowVarTrans = null;
        collectNodeUnitsAndUsers(this.flowInst);
    }

    /** 保存延迟执行所需的令牌、cursor 与变量视图，后续路由展开不改写此上下文。 */
    public FlowVariableTranslate snapshot() {
        FlowVariableTranslate snapshot = new FlowVariableTranslate(nodeInst, flowInst);
        for (Map.Entry<String, Map<String, Object>> entry : innerVariable.entrySet()) {
            snapshot.innerVariable.put(entry.getKey(), new HashMap<>(entry.getValue()));
        }
        snapshot.flowVarTrans = flowVarTrans;
        snapshot.flowVariables = flowVariables == null ? null : new ArrayList<>(flowVariables);
        snapshot.flowOrganizes = flowOrganizes == null ? null : new HashMap<>(flowOrganizes);
        snapshot.flowWorkTeam = flowWorkTeam == null ? null : new ArrayList<>(flowWorkTeam);
        return snapshot;
    }

    public void setInnerVariable(String name, String token, Object value) {
        Map<String/*token*/, Object> varMap = this.innerVariable.get(name);
        if(varMap == null){
            varMap = new HashMap<>(4);
        }
        varMap.put(token, value);
        this.innerVariable.put(name, varMap);
    }

    public Object removeInnerVariable(String name, String token) {
        Map<String/*token*/, Object> varMap = this.innerVariable.get(name);
        if(varMap == null){
            return null;
        }
        if(varMap.containsKey(token)){
            return varMap.remove(token);
        }
        return null;
    }
    public FlowVariable removeFLowVariable(String varName) {
        if(flowVariables==null || flowVariables.size()==0)
            return null;
        String thisToken = nodeInst ==null? null : nodeInst.getRunToken();
        FlowVariable sValue = null;
        int nTL=0;
        for(FlowVariable variable : flowVariables){
            String currToken = variable.getRunToken();
            int cTL = currToken.length();
            if( varName.equals(variable.getVarName()) && ( thisToken==null
                || currToken.equals(thisToken) || thisToken.startsWith(currToken+'.' )) &&  nTL< cTL){
                nTL = cTL;
                sValue = variable;
            }
        }
        if(sValue != null) {
            flowVariables.remove(sValue);
        }
        return sValue;
    }


    private FlowVariable findFlowVariable(String varName){
        if(flowVariables==null || flowVariables.isEmpty())
            return null;
        String thisToken = nodeInst ==null? null : nodeInst.getRunToken();
        FlowVariable sValue = null;
        int nTL=0;
        for(FlowVariable variable : flowVariables){
          String currToken = variable.getRunToken();
          int cTL = currToken.length();
          if( varName.equals(variable.getVarName()) && ( thisToken==null
                  || currToken.equals(thisToken) || thisToken.startsWith(currToken+'.' )) &&  nTL< cTL){
              nTL = cTL;
              sValue = variable;
          }
        }
        return sValue;
    }

    public Object findInnerVariable(String varName) {
        Map<String/*token*/, Object> varMap = this.innerVariable.get(varName);
        if(varMap==null || varMap.size()==0)
            return null;
        String thisToken = nodeInst ==null? null : nodeInst.getRunToken();
        Object sValue = null;
        int nTL=0;
        for(Map.Entry<String, Object> ent : varMap.entrySet()){
            String currToken = ent.getKey();
            int cTL = currToken.length();
            if( (NodeInstance.RUN_TOKEN_GLOBAL.equals(thisToken) || thisToken==null
                || currToken.equals(thisToken) || thisToken.startsWith(currToken+'.' )) &&  nTL< cTL){
                nTL = cTL;
                sValue = ent.getValue();
            }
        }
        return sValue;
    }

    public List<String> findFlowTeam(String varName) {
        if(flowWorkTeam==null || flowWorkTeam.isEmpty())
            return null;
        String thisToken = nodeInst ==null? null : nodeInst.getRunToken();
        String currentToken = thisToken;
        int nTL=0;

        // 找到最匹配的token
        for(FlowWorkTeam team : flowWorkTeam){
            if(Strings.CS.equals(varName, team.getRoleCode())){
                String currToken = team.getRunToken();
                int cTL = currToken.length();
                if( (NodeInstance.RUN_TOKEN_GLOBAL.equals(thisToken) || thisToken==null
                    || currToken.equals(thisToken) || thisToken.startsWith(currToken+'.' )) &&  nTL< cTL) {
                    nTL = cTL;
                    currentToken = currToken;
                }
            }
        }

        //找到所有的对应额的用户
        List<String> sValue = new ArrayList<>();
        for(FlowWorkTeam team : flowWorkTeam){
            if(Strings.CS.equals(varName, team.getRoleCode())
                    && Strings.CS.equals(currentToken, team.getRunToken())){
                sValue.add(team.getUserCode());
            }
        }
        return sValue;
    }

    @Override
    public Object getVarValue(String varName) {
        // A2-4 审批聚合变量的属性访问（_approvals.agreeCount / _approvals.list）：
        // Lexer 将点号并入标识符（varName 为整体路径），这里按路径展开 Map
        if (varName != null && varName.startsWith("_approvals.")) {
            Object approvals = getVarValue("_approvals");
            if (approvals instanceof Map<?, ?> map) {
                return map.get(varName.substring("_approvals.".length()));
            }
            return null;
        }
        // 内部变量最高优先级
        Object objV = findInnerVariable(varName);
        if(objV != null ){
            return objV;
        }

        if(flowVarTrans !=null){
            Object obj =  flowVarTrans.getVarValue(varName);
            if(obj!=null) {
                return obj;
            }
        }
        /**
         * 程序设置的流程变量
         */
        FlowVariable v = findFlowVariable(varName);
        if(v != null) {
            String varStr = v.getVarValue();
            if(FlowVariable.FLOW_VARIABLE_TYPE_SINGLE.equals(v.getVarType())) {
                if (StringRegularOpt.isNumber(varStr)) {
                    return NumberBaseOpt.castObjectToNumber(varStr);
                }
                return varStr;
            } else {
                List<String> strings = StringBaseOpt.objectToStringList(varStr);
                if(strings.size() == 1){
                    return strings.get(0);
                }
                return strings;
            }
        }

        if(flowWorkTeam !=null ) {
            List<String> users = findFlowTeam(varName);
            if (users != null && !users.isEmpty())
                return users;
        }

        if(flowOrganizes !=null ) {
            List<String> units = flowOrganizes.get(varName);
            if (units != null)
                return units;
        }

        Set<String> userset = nodeUsers.get(varName);
        if(userset != null)
            return userset;

        Set<String> unitset = nodeUnits.get(varName);
        if(unitset != null)
            return unitset;
        /**
         * 系统内置变量
         * flowUnit 流程机构
         * flowUser 流程创建用户
         * nodeUnit 节点机构
         * nodeUser 节点(操作）用户
         * _approvals 审批组实时结果集（A2-4，§4.3a；审批节点上下文按组令牌过滤聚合）
         * */
        if("flowUser".equalsIgnoreCase(varName))
            return flowInst.getUserCode();
        else if("flowUnit".equalsIgnoreCase(varName))
            return flowInst.getUnitCode();
        else if(nodeInst != null && "nodeUnit".equalsIgnoreCase(varName))
            return nodeInst.getUnitCode();
        else if(nodeInst != null && "nodeUser".equalsIgnoreCase(varName))
            return nodeInst.getUserCode();
        else if(nodeInst != null && "_approvals".equalsIgnoreCase(varName)) {
            List<NodeInstance> group = ApproveSupport.collectGroup(flowInst, nodeInst);
            Map<String, Object> approvals = new HashMap<>(8);
            approvals.put("list", ApproveSupport.collectDetails(group));
            approvals.putAll(ApproveSupport.summarize(group));
            return approvals;
        }
        return null;
    }

    private Set<String> castObjectToSet(Object obj){
        if(obj == null)
            return null;
        if(obj instanceof Collection<?>  objects) {
            Set<String> strings = new HashSet<>();
            for(Object o : objects){
                strings.add(StringBaseOpt.objectToString(o));
            }
            return strings;
        }
        String str = StringBaseOpt.objectToString(obj);
        return CollectionsOpt.createHashSet(str);
    }

    public Set<String> getUsersVariable(String varName){
        // 内部变量最高优先级
        Set<String> sUsers = StringBaseOpt.objectToStringSet(findInnerVariable(varName));
        if(sUsers!=null && !sUsers.isEmpty()) {
            return sUsers;
        }

        if(flowVarTrans !=null){
            sUsers =  castObjectToSet(flowVarTrans.getVarValue(varName));
            if(sUsers!=null && !sUsers.isEmpty() ) {
                return sUsers;
            }
        }

        FlowVariable v = findFlowVariable(varName);
        if(v !=null)
            return CollectionsOpt.cloneSet(v.getVarList());
        if(flowWorkTeam !=null ){
            List<String> users = findFlowTeam(varName);
            if (users != null && !users.isEmpty())
                return new HashSet<>(users);
        }

        if("flowUser".equalsIgnoreCase(varName))
            return CollectionsOpt.createHashSet(flowInst.getUserCode());
        else  if(nodeInst != null && "nodeUser".equalsIgnoreCase(varName))
            return CollectionsOpt.createHashSet(nodeInst.getUserCode());

        return nodeUsers.get(varName);
    }

    /**
     * 返回机构表达式中的自定义变量对应的用户组
     * @param varName 自定义变量
     * @return
     */
    public Set<String> getUnitsVariable(String varName) {
        Set<String> sUnits = StringBaseOpt.objectToStringSet(findInnerVariable(varName));
        if(sUnits!=null && !sUnits.isEmpty()) {
            return sUnits;
        }
        if(flowVarTrans !=null){
            sUnits =  castObjectToSet(flowVarTrans.getVarValue(varName));
            if(sUnits!=null && !sUnits.isEmpty())
                return sUnits;
        }

        FlowVariable v = findFlowVariable(varName);

        if(v !=null) {
            return CollectionsOpt.cloneSet(v.getVarList());
        }

        if(flowOrganizes !=null){
            List<String> listUnits = flowOrganizes.get(varName);
            if(listUnits != null && !listUnits.isEmpty() )
                return new HashSet<>(listUnits);
        }

        if("flowUnit".equalsIgnoreCase(varName))
            return CollectionsOpt.createHashSet(flowInst.getUnitCode());
        else if(nodeInst != null && "nodeUnit".equalsIgnoreCase(varName))
            return CollectionsOpt.createHashSet(nodeInst.getUnitCode());

        return nodeUnits.get(varName);
    }

}
