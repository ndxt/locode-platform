package net.locode.platform.workflow.service.impl;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.workflow.dao.FlowInfoDao;
import net.locode.platform.workflow.dto.FlowCopyCommand;
import net.locode.platform.workflow.po.FlowInfo;
import net.locode.platform.workflow.po.NodeInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.when;

/**
 * 针对 {@link FlowDefineImpl} 的 {@link FlowDefineImpl#publishFlowDef(String)}
 * 与 {@link FlowDefineImpl#copyWorkFlow(FlowCopyCommand)} 两个方法的 Mockito 单元测试。
 *
 * <p>设计要点：
 * <ul>
 *   <li>不变式 6：publishFlowDef 必须将草稿(版本 0)的业务字段完整复制到新版本，而不是自赋值。</li>
 *   <li>copyWorkFlow 必须将 sourceId 指向源流程的原始 flowCode，而不是新生成的 UUID。</li>
 * </ul>
 */
@ExtendWith(MockitoExtension.class)
class FlowDefineImplTest {

    @Mock
    private FlowInfoDao flowInfoDao;

    @Mock
    private TransactionTemplate transactionTemplate;

    private FlowDefineImpl flowDefine;

    @BeforeEach
    void setUp() {
        flowDefine = new FlowDefineImpl();
        ReflectionTestUtils.setField(flowDefine, "flowInfoDao", flowInfoDao);
        ReflectionTestUtils.setField(flowDefine, "transactionTemplate", transactionTemplate);
        // publishFlowDef 通过 transactionTemplate.execute 调用核心逻辑；单测让 execute 直接运行回调
        lenient().when(transactionTemplate.execute(any())).thenAnswer(invocation -> {
            TransactionCallback<?> callback = invocation.getArgument(0);
            return callback.doInTransaction(null);
        });
    }

    // -------------------- publishFlowDef --------------------

    /**
     * 不变式 6：发布时草稿中所有应被复制的业务字段必须原样落到新版本对象上。
     *
     * <p>这里把草稿填满字段（含 expireCallApi / warningParam / flowName / flowDesc 等），
     * 通过 ArgumentCaptor 捕获 {@code saveNewObject} 的实参，断言这些字段都等于草稿的值，
     * 证明代码是 {@code newFlowDef.setXxx(flowDef.getXxx())}（从草稿复制）而非自赋值。
     * 同时验证：版本号 +1、状态为 NORMAL、发布时间非空、草稿被更新为 PUBLISHED。
     */
    @Test
    void publishFlowDefCopiesAllDraftFieldsToNewVersionAndMarksDraftPublished() {
        FlowInfo draft = fullDraft("flow1", "请假流程", "员工请假审批",
            FlowInfo.FLOW_CLASS_APPROVE);

        when(flowInfoDao.getFlowDefineWithReferencesById("flow1", 0)).thenReturn(draft);
        when(flowInfoDao.getLastVersion("flow1")).thenReturn(3);

        int newVersion = flowDefine.publishFlowDef("flow1");

        assertEquals(4, newVersion);

        ArgumentCaptor<FlowInfo> savedCaptor = ArgumentCaptor.forClass(FlowInfo.class);
        verify(flowInfoDao).saveNewObject(savedCaptor.capture());
        FlowInfo saved = savedCaptor.getValue();

        // 不变式6：所有字段都从草稿复制过来（值与草稿一致，证明非自赋值）
        assertEquals("请假流程", saved.getFlowName());
        assertEquals("员工请假审批", saved.getFlowDesc());
        assertEquals(FlowInfo.FLOW_CLASS_APPROVE, saved.getFlowClass());
        assertEquals("mod-leave", saved.getModuleId());
        assertEquals("P3D", saved.getTimeLimit());
        assertEquals("N", saved.getExpireOpt());
        assertEquals("http://api.example.com/expire", saved.getExpireCallApi());
        assertEquals("warning-cfg", saved.getWarningParam());
        assertEquals("tenant-a", saved.getTopUnit());
        assertEquals("app-leave", saved.getApplicationId());

        // 版本号递增、状态、发布时间、flowCode 不变
        assertEquals(4, saved.getFlowVersion());
        assertEquals(FlowInfo.FLOW_STATE_NORMAL, saved.getFlowState());
        assertNotNull(saved.getFlowPublishTime());
        assertEquals("flow1", saved.getFlowCode());

        // 同时保存引用（节点 / 流转）
        verify(flowInfoDao).saveObjectReferences(saved);

        // 草稿更新为已发布
        assertEquals(FlowInfo.FLOW_STATE_PUBLISHED, draft.getFlowState());
        verify(flowInfoDao).updateObject(draft);
    }

    /**
     * 当存在历史正式版本（nCurVersion > 0）时，发布新版本后老版本必须被标记为已过期(INVALID)。
     */
    @Test
    void publishFlowDefMarksPreviousVersionInvalidWhenPublishingNewerVersion() {
        FlowInfo draft = fullDraft("flow2", "报销流程", "员工报销审批",
            FlowInfo.FLOW_CLASS_REGULAR);

        FlowInfo previous = new FlowInfo();
        previous.setFlowCode("flow2");
        previous.setFlowVersion(2);
        previous.setFlowState(FlowInfo.FLOW_STATE_NORMAL);

        when(flowInfoDao.getFlowDefineWithReferencesById("flow2", 0)).thenReturn(draft);
        when(flowInfoDao.getLastVersion("flow2")).thenReturn(2);
        when(flowInfoDao.getFlowDefineById("flow2", 2)).thenReturn(previous);

        int newVersion = flowDefine.publishFlowDef("flow2");

        assertEquals(3, newVersion);
        assertEquals(FlowInfo.FLOW_STATE_INVALID, previous.getFlowState());
        // draft 被更新为已发布，previous 被更新为已过期
        verify(flowInfoDao).updateObject(draft);
        verify(flowInfoDao).updateObject(previous);
    }

    /**
     * 首次发布（nCurVersion == 0）时不应查询老版本，也不应有多余的 updateObject 老版本调用。
     */
    @Test
    void publishFlowDefSkipsOldVersionInvalidationOnFirstPublish() {
        FlowInfo draft = fullDraft("flow-first", "首次发布", "首次发布描述",
            FlowInfo.FLOW_CLASS_REGULAR);

        when(flowInfoDao.getFlowDefineWithReferencesById("flow-first", 0)).thenReturn(draft);
        when(flowInfoDao.getLastVersion("flow-first")).thenReturn(0);

        int newVersion = flowDefine.publishFlowDef("flow-first");

        assertEquals(1, newVersion);
        // 没有老版本，不应调用 getFlowDefineById(flowCode, 0) 去找老版本
        verify(flowInfoDao, never()).getFlowDefineById(anyString(), anyInt());
        // 只更新了草稿自身，没有老版本更新
        verify(flowInfoDao).updateObject(draft);
    }

    /**
     * 草稿不存在时返回 0，且不应有任何写操作。
     */
    @Test
    void publishFlowDefReturnsZeroWhenDraftNotFound() {
        when(flowInfoDao.getFlowDefineWithReferencesById("missing", 0)).thenReturn(null);

        int result = flowDefine.publishFlowDef("missing");

        assertEquals(0, result);
        verify(flowInfoDao, never()).saveNewObject(any());
        verify(flowInfoDao, never()).updateObject(any());
    }

    /**
     * 草稿 flowJsonDesc 为空时必须显式抛出 ObjectException，禁止空流程被发布。
     */
    @Test
    void publishFlowDefThrowsWhenJsonDescMissing() {
        FlowInfo draft = new FlowInfo();
        draft.setFlowCode("flow-empty");
        draft.setFlowVersion(0);
        draft.setFlowJsonDesc(null);
        when(flowInfoDao.getFlowDefineWithReferencesById("flow-empty", 0)).thenReturn(draft);

        assertThrows(ObjectException.class, () -> flowDefine.publishFlowDef("flow-empty"));
        verify(flowInfoDao, never()).saveNewObject(any());
    }

    // -------------------- copyWorkFlow --------------------

    /**
     * 关键不变式：复制流程时 sourceId 必须等于源流程的原始 flowCode，
     * 新流程的 flowCode 必须是新生成的 UUID（不等于源 flowCode），版本重置为 0。
     *
     * <p>实现是直接在源对象上覆盖 flowCode，所以 captor 抓到的就是被修改后的源对象；
     * 这里用 captor 校验保存时的最终字段值。
     */
    @Test
    void copyWorkFlowSetsSourceIdToOriginalCodeAndGeneratesNewCode() {
        FlowCopyCommand cmd = new FlowCopyCommand();
        cmd.setFlowCode("source-flow-code");
        cmd.setVersion(2);
        cmd.setFlowName("复制后的流程名");

        FlowInfo source = new FlowInfo();
        source.setFlowCode("source-flow-code");
        source.setFlowVersion(2);
        source.setFlowName("原始流程名");
        source.setApplicationId("app-a");
        source.setTopUnit("tenant-a");

        when(flowInfoDao.getFlowDefineById("source-flow-code", 2)).thenReturn(source);

        String newFlowCode = flowDefine.copyWorkFlow(cmd);

        // 返回值与保存对象的 flowCode 一致，且都是新生成的
        assertNotNull(newFlowCode);
        assertNotEquals("source-flow-code", newFlowCode);

        ArgumentCaptor<FlowInfo> savedCaptor = ArgumentCaptor.forClass(FlowInfo.class);
        verify(flowInfoDao).saveNewObject(savedCaptor.capture());
        FlowInfo saved = savedCaptor.getValue();

        // sourceId 必须是源流程的原始 code（不是新生成的 UUID，也不是 null）
        assertEquals("source-flow-code", saved.getSourceId());
        // 新 flowCode 是新生成的，且与返回值一致
        assertEquals(newFlowCode, saved.getFlowCode());
        assertNotEquals("source-flow-code", saved.getFlowCode());
        // 版本重置为 0
        assertEquals(0, saved.getFlowVersion());
        // 名称采用命令中的新名称
        assertEquals("复制后的流程名", saved.getFlowName());
    }

    /**
     * 命令中 version 为 null 时必须按 0 处理（即复制草稿）。
     */
    @Test
    void copyWorkFlowDefaultsVersionToZeroWhenNull() {
        FlowCopyCommand cmd = new FlowCopyCommand();
        cmd.setFlowCode("source-flow-code");
        cmd.setVersion(null);
        cmd.setFlowName("新流程");

        FlowInfo source = new FlowInfo();
        source.setFlowCode("source-flow-code");
        source.setFlowVersion(0);

        when(flowInfoDao.getFlowDefineById("source-flow-code", 0)).thenReturn(source);

        String newFlowCode = flowDefine.copyWorkFlow(cmd);

        assertNotNull(newFlowCode);
        assertEquals("source-flow-code", source.getSourceId());
        assertEquals(0, source.getFlowVersion());
        verify(flowInfoDao).getFlowDefineById("source-flow-code", 0);
    }

    /**
     * 源流程不存在时返回 null，且不应执行任何保存。
     */
    @Test
    void copyWorkFlowReturnsNullWhenSourceNotFound() {
        FlowCopyCommand cmd = new FlowCopyCommand();
        cmd.setFlowCode("no-such-flow");
        cmd.setVersion(1);
        cmd.setFlowName("whatever");

        when(flowInfoDao.getFlowDefineById("no-such-flow", 1)).thenReturn(null);

        String result = flowDefine.copyWorkFlow(cmd);

        assertNull(result);
        verify(flowInfoDao, never()).saveNewObject(any());
    }

    // -------------------- helpers --------------------

    /** 构造一个字段填满的草稿（版本 0），携带一份可过 checkFlowDef 的最简流程 JSON。 */
    private static FlowInfo fullDraft(String flowCode, String flowName, String flowDesc,
                                       String flowClass) {
        FlowInfo draft = new FlowInfo();
        draft.setFlowCode(flowCode);
        draft.setFlowVersion(0);
        draft.setFlowName(flowName);
        draft.setFlowDesc(flowDesc);
        draft.setFlowClass(flowClass);
        draft.setModuleId("mod-leave");
        draft.setTimeLimit("P3D");
        draft.setExpireOpt("N");
        draft.setExpireCallApi("http://api.example.com/expire");
        draft.setWarningParam("warning-cfg");
        draft.setTopUnit("tenant-a");
        draft.setApplicationId("app-leave");
        draft.setFlowState(FlowInfo.FLOW_STATE_DRAFT);
        draft.setFlowJsonDesc(buildValidFlowJson());
        return draft;
    }

    /**
     * 构造一个可以通过 {@code checkFlowDef} 校验的最简流程 JSON：
     * 开始节点(A) → 业务节点(C) → 结束节点(F)，两条流转。
     *
     * <p>业务节点 optCode / roleType / roleCode 都非空，满足 checkFlowDef 的强制校验。
     * 每个节点的 nodeName 都非空，避免 createFlowDefByJSON 触发 i18n 默认值分支。
     */
    private static JSONObject buildValidFlowJson() {
        JSONObject startNode = new JSONObject();
        startNode.put("nodeId", "n-start");
        startNode.put("nodeType", NodeInfo.NODE_TYPE_START);
        startNode.put("nodeName", "开始");

        JSONObject optNode = new JSONObject();
        optNode.put("nodeId", "n-opt");
        optNode.put("nodeType", NodeInfo.NODE_TYPE_OPT);
        optNode.put("nodeName", "审批");
        optNode.put("optCode", "opt-approve");
        optNode.put("roleType", "gw");
        optNode.put("roleCode", "role-manager");

        JSONObject endNode = new JSONObject();
        endNode.put("nodeId", "n-end");
        endNode.put("nodeType", NodeInfo.NODE_TYPE_END);
        endNode.put("nodeName", "结束");

        JSONArray nodeList = new JSONArray();
        nodeList.add(startNode);
        nodeList.add(optNode);
        nodeList.add(endNode);

        JSONObject t1 = new JSONObject();
        t1.put("transId", "t-1");
        t1.put("startNodeId", "n-start");
        t1.put("endNodeId", "n-opt");

        JSONObject t2 = new JSONObject();
        t2.put("transId", "t-2");
        t2.put("startNodeId", "n-opt");
        t2.put("endNodeId", "n-end");

        JSONArray transList = new JSONArray();
        transList.add(t1);
        transList.add(t2);

        JSONObject json = new JSONObject();
        json.put("nodeList", nodeList);
        json.put("transList", transList);
        return json;
    }
}
