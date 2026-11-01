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

import java.util.Date;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * 针对 {@link FlowDefineImpl} 的 {@link FlowDefineImpl#publishFlowDef(String, String)}
 * 与 {@link FlowDefineImpl#prepareFlowCopy(FlowCopyCommand)} 两个方法的 Mockito 单元测试。
 *
 * <p>设计要点：
 * <ul>
 *   <li>不变式 6：publishFlowDef 必须将草稿(版本 0)的业务字段完整复制到新版本，而不是自赋值。</li>
 *   <li>publishFlowDef 必须先通过 lockFlowDraft 锁定草稿行（DB 行锁串行化并发发布），
 *       再读取草稿与版本号，保证"读最新版本号→插入新版本"的原子性。</li>
 *   <li>copyWorkFlow 必须将 sourceId 指向源流程的原始 flowCode，而不是新生成的 UUID。</li>
 * </ul>
 */
@ExtendWith(MockitoExtension.class)
class FlowDefineImplTest {

    @Mock
    private FlowInfoDao flowInfoDao;

    private FlowDefineImpl flowDefine;

    @BeforeEach
    void setUp() {
        flowDefine = new FlowDefineImpl();
        ReflectionTestUtils.setField(flowDefine, "flowInfoDao", flowInfoDao);
    }

    // -------------------- publishFlowDef --------------------

    @Test
    void rejectsChangedReviewedDraftAfterLockWithoutPublishing() {
        FlowInfo draft = fullDraft("reviewed", "审批", "初稿", FlowInfo.FLOW_CLASS_REGULAR);
        String digest = net.locode.platform.workflow.service.FlowPublicationDigest.digest(draft);
        draft.getFlowJsonDesc().getJSONArray("nodeList").getJSONObject(1).put("roleCode", "changed-role");
        when(flowInfoDao.getFlowDefineWithReferencesById("reviewed", 0)).thenReturn(draft);
        ObjectException failure = assertThrows(ObjectException.class,
                () -> flowDefine.publishFlowDef("reviewed", digest));
        assertEquals(409, failure.getExceptionCode());
        org.mockito.InOrder order = inOrder(flowInfoDao);
        order.verify(flowInfoDao).lockFlowDraft("reviewed");
        order.verify(flowInfoDao).getFlowDefineWithReferencesById("reviewed", 0);
        verifyNoMoreInteractions(flowInfoDao);
    }

    @Test
    void configurationDiagnosticsDoNotPreventPublication() {
        FlowInfo draft = fullDraft("incomplete", "草稿", "", FlowInfo.FLOW_CLASS_REGULAR);
        JSONObject node = draft.getFlowJsonDesc().getJSONArray("nodeList").getJSONObject(1);
        node.remove("optCode");
        node.remove("roleType");
        node.remove("roleCode");
        when(flowInfoDao.getFlowDefineWithReferencesById("incomplete", 0)).thenReturn(draft);
        when(flowInfoDao.getLastVersion("incomplete")).thenReturn(0);

        assertEquals(1, flowDefine.publishFlowDef("incomplete", null));
        ArgumentCaptor<FlowInfo> saved = ArgumentCaptor.forClass(FlowInfo.class);
        verify(flowInfoDao).saveNewObject(saved.capture());
        assertEquals(3, saved.getValue().getNodeList().size());
        verify(flowInfoDao).saveObjectReferences(saved.getValue());
    }

    @Test
    void anEmptyDefinitionCanBePublishedAndReusedWithoutAnExecutableFirstNode() {
        FlowInfo draft = fullDraft("empty", "空流程", "", FlowInfo.FLOW_CLASS_REGULAR);
        draft.setFlowJsonDesc(JSONObject.of("nodeList", new JSONArray(), "transList", new JSONArray()));
        String digest = net.locode.platform.workflow.service.FlowPublicationDigest.digest(draft);
        when(flowInfoDao.getFlowDefineWithReferencesById("empty", 0)).thenReturn(draft);
        when(flowInfoDao.getLastVersion("empty")).thenReturn(0);
        assertEquals(1, flowDefine.publishFlowDef("empty", digest));
        ArgumentCaptor<FlowInfo> saved = ArgumentCaptor.forClass(FlowInfo.class);
        verify(flowInfoDao).saveNewObject(saved.capture());
        FlowInfo published = saved.getValue();
        assertNull(published.getFirstNodeId());
        assertTrue(net.locode.platform.workflow.service.FlowPublicationDigest.hasPublishedDefinition(published));
        assertEquals(digest, net.locode.platform.workflow.service.FlowPublicationDigest.digest(published));

        when(flowInfoDao.getLastVersion("empty")).thenReturn(1);
        when(flowInfoDao.getFlowDefineWithReferencesById("empty", 1)).thenReturn(published);
        assertEquals(1, flowDefine.publishFlowDef("empty", digest));
        verify(flowInfoDao, times(1)).saveNewObject(any());
    }

    @Test
    void danglingTransitionDiagnosticsDoNotRejectReviewedPublication() {
        FlowInfo draft = fullDraft("dangling", "未完成连线", "", FlowInfo.FLOW_CLASS_REGULAR);
        draft.getFlowJsonDesc().getJSONArray("transList").getJSONObject(0)
                .put("endNodeId", "unfinished-target");
        String digest = net.locode.platform.workflow.service.FlowPublicationDigest.digest(draft);
        when(flowInfoDao.getFlowDefineWithReferencesById("dangling", 0)).thenReturn(draft);
        when(flowInfoDao.getLastVersion("dangling")).thenReturn(0);
        assertEquals(1, flowDefine.publishFlowDef("dangling", digest));
        ArgumentCaptor<FlowInfo> saved = ArgumentCaptor.forClass(FlowInfo.class);
        verify(flowInfoDao).saveNewObject(saved.capture());
        verify(flowInfoDao).saveObjectReferences(any());
        assertEquals("unfinished-target", saved.getValue().getTransList().get(0).getEndNodeId());
        assertEquals("unfinished-target", saved.getValue().getFlowJsonDesc().getJSONArray("transList")
                .getJSONObject(0).getString("endNodeId"));
        assertEquals(digest, net.locode.platform.workflow.service.FlowPublicationDigest.digest(saved.getValue()));
    }

    @Test
    void reviewedPublicationKeepsDigestAcrossGeneratedIdsButDetectsSemanticChanges() {
        FlowInfo draft = fullDraft("reviewed", "审批", "初稿", FlowInfo.FLOW_CLASS_REGULAR);
        String originalJson = draft.getFlowJsonDesc().toJSONString();
        String digest = net.locode.platform.workflow.service.FlowPublicationDigest.digest(draft);
        assertEquals(originalJson, draft.getFlowJsonDesc().toJSONString());
        when(flowInfoDao.getFlowDefineWithReferencesById("reviewed", 0)).thenReturn(draft);
        when(flowInfoDao.getLastVersion("reviewed")).thenReturn(0);
        assertEquals(1, flowDefine.publishFlowDef("reviewed", digest));
        ArgumentCaptor<FlowInfo> saved = ArgumentCaptor.forClass(FlowInfo.class);
        verify(flowInfoDao).saveNewObject(saved.capture());
        FlowInfo published = saved.getValue();
        assertNotNull(published.getFirstNodeId());
        assertEquals(3, published.getNodeList().size());
        assertNotEquals(originalJson, published.getFlowJsonDesc().toJSONString());
        assertEquals(digest, net.locode.platform.workflow.service.FlowPublicationDigest.digest(published));
        assertEquals(digest, net.locode.platform.workflow.service.FlowPublicationDigest.digest(draft));
        assertEquals(originalJson, draft.getFlowJsonDesc().toJSONString(), "Publication must retain the imported draft node/transition IDs");
        published.getFlowJsonDesc().getJSONArray("transList").getJSONObject(0).put("condition", "changed");
        assertNotEquals(digest, net.locode.platform.workflow.service.FlowPublicationDigest.digest(published));
    }

    @Test
    void matchingRunnablePublicationDoesNotCreateAnotherVersion() {
        FlowInfo draft = fullDraft("reviewed", "审批", "初稿", FlowInfo.FLOW_CLASS_REGULAR);
        FlowInfo published = fullDraft("reviewed", "审批", "初稿", FlowInfo.FLOW_CLASS_REGULAR);
        draft.setLastUpdator("current-draft-updater");
        draft.setLastUpdateTime(new Date(2_000L));
        Date publishedUpdateTime = new Date(1_000L);
        published.setLastUpdator("original-version-updater");
        published.setLastUpdateTime(publishedUpdateTime);
        published.setFlowVersion(1);
        published.setFlowState(FlowInfo.FLOW_STATE_NORMAL);
        published.setFirstNodeId("n-opt");
        NodeInfo node = new NodeInfo();
        node.setNodeId("n-opt");
        published.getNodeList().add(node);
        when(flowInfoDao.getFlowDefineWithReferencesById("reviewed", 0)).thenReturn(draft);
        when(flowInfoDao.getLastVersion("reviewed")).thenReturn(1);
        when(flowInfoDao.getFlowDefineWithReferencesById("reviewed", 1)).thenReturn(published);
        String digest = net.locode.platform.workflow.service.FlowPublicationDigest.digest(draft);
        assertEquals(1, flowDefine.publishFlowDef("reviewed", digest));
        assertEquals("original-version-updater", published.getLastUpdator());
        assertEquals(publishedUpdateTime, published.getLastUpdateTime());
        verify(flowInfoDao, never()).saveNewObject(any());
        verify(flowInfoDao, never()).updateObject(any());
    }

    @Test
    void recycledFlowCannotBePublished() {
        FlowInfo draft = new FlowInfo();
        draft.setDeleted(true);
        when(flowInfoDao.getFlowDefineWithReferencesById("recycled", 0)).thenReturn(draft);
        assertThrows(ObjectException.class, () -> flowDefine.publishFlowDef("recycled", null));
        verify(flowInfoDao).lockFlowDraft("recycled");
        verify(flowInfoDao).getFlowDefineWithReferencesById("recycled", 0);
        verifyNoMoreInteractions(flowInfoDao);
    }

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
        Date draftUpdateTime = new Date(1_780_000_000_000L);
        draft.setLastUpdator("server-updater");
        draft.setLastUpdateTime(draftUpdateTime);
        draft.getFlowJsonDesc().put("lastUpdator", "forged-graph-updater");
        draft.getFlowJsonDesc().put("lastUpdateTime", new Date(1_000L));

        when(flowInfoDao.getFlowDefineWithReferencesById("flow1", 0)).thenReturn(draft);
        when(flowInfoDao.getLastVersion("flow1")).thenReturn(3);

        int newVersion = flowDefine.publishFlowDef("flow1", null);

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
        assertEquals("server-updater", saved.getLastUpdator());
        assertEquals(draftUpdateTime, saved.getLastUpdateTime());

        // 版本号递增、状态、发布时间、flowCode 不变
        assertEquals(4, saved.getFlowVersion());
        assertEquals(FlowInfo.FLOW_STATE_NORMAL, saved.getFlowState());
        assertNotNull(saved.getFlowPublishTime());
        assertEquals("flow1", saved.getFlowCode());

        // 同时保存引用（节点 / 流转）
        verify(flowInfoDao).saveObjectReferences(saved);

        // 发布前必须先锁定草稿行，串行化并发发布
        verify(flowInfoDao).lockFlowDraft("flow1");
        // 锁定必须发生在读取草稿之前
        var inOrder = inOrder(flowInfoDao);
        inOrder.verify(flowInfoDao).lockFlowDraft("flow1");
        inOrder.verify(flowInfoDao).getFlowDefineWithReferencesById("flow1", 0);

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

        int newVersion = flowDefine.publishFlowDef("flow2", null);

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

        int newVersion = flowDefine.publishFlowDef("flow-first", null);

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

        int result = flowDefine.publishFlowDef("missing", null);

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

        assertThrows(ObjectException.class, () -> flowDefine.publishFlowDef("flow-empty", null));
        verify(flowInfoDao, never()).saveNewObject(any());
    }

    @Test
    void preparesIndependentCopyWithoutSavingOrChangingTheSource() {
        FlowCopyCommand command = new FlowCopyCommand();
        command.setFlowCode("source");
        command.setVersion(2);
        command.setFlowName("复制后的流程");
        FlowInfo source = new FlowInfo();
        source.setFlowCode("source");
        source.setFlowVersion(2);
        source.setSourceId("import-source");
        source.setApplicationId("app");
        source.setModuleId("module");
        when(flowInfoDao.getFlowDefineById("source", 2)).thenReturn(source);
        FlowInfo copy = flowDefine.prepareFlowCopy(command);
        assertNull(copy.getFlowCode());
        assertNull(copy.getSourceId());
        assertEquals(0, copy.getFlowVersion());
        assertEquals("复制后的流程", copy.getFlowName());
        assertEquals("module", copy.getModuleId());
        assertEquals("source", source.getFlowCode());
        assertEquals(2, source.getFlowVersion());
        verify(flowInfoDao, never()).saveNewObject(any());
    }

    @Test
    void preparesDraftByDefaultAndReturnsNullForMissingSource() {
        FlowCopyCommand command = new FlowCopyCommand();
        command.setFlowCode("missing");
        assertNull(flowDefine.prepareFlowCopy(command));
        verify(flowInfoDao).getFlowDefineById("missing", 0);
        verify(flowInfoDao, never()).saveNewObject(any());
    }

    // -------------------- helpers --------------------

    /** 构造一个字段填满的草稿（版本 0），携带最简流程 JSON。 */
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
     * 构造最简流程 JSON：
     * 开始节点(A) → 业务节点(C) → 结束节点(F)，两条流转。
     *
     * <p>业务节点 optCode / roleType / roleCode 都非空，作为正常配置样本。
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
