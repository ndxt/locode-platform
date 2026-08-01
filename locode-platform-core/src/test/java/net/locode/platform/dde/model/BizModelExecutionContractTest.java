package net.locode.platform.dde.model;

import com.centit.support.common.ObjectException;
import net.locode.platform.dde.utils.BizOptUtil;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseSingleData;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;

class BizModelExecutionContractTest {

    @Test
    void exposesNullLastReturnBeforeAnyNodeRuns() {
        BizModel bizModel = new BizModel();

        Assertions.assertNull(bizModel.getDataSet(ConstantValue.LAST_RETURN_TAG));
        Assertions.assertSame(ResponseData.successResponse,
            bizModel.getDataSet(ConstantValue.LAST_ERROR_TAG));
        Assertions.assertFalse(bizModel.getOptResult().hasErrors());
    }

    @Test
    void keepsNodeDatasetSeparateFromExecutionResponse() {
        BizModel bizModel = new BizModel();
        List<Map<String, Object>> nodeData = List.of(Map.of("id", 1), Map.of("id", 2));
        ResponseData response = BizOptUtil.createResponseSuccessData(nodeData.size());

        bizModel.putDataSet("node1", nodeData);
        bizModel.getOptResult().setStepResponse("node1", response);

        Assertions.assertSame(nodeData, bizModel.getDataSet("node1"));
        Assertions.assertSame(response, bizModel.getDataSet(ConstantValue.LAST_RETURN_TAG));
        Assertions.assertFalse(bizModel.getOptResult().hasErrors());
        Assertions.assertSame(ResponseData.successResponse,
            bizModel.getDataSet(ConstantValue.LAST_ERROR_TAG));
    }

    @Test
    void exposesTheLatestErrorWithoutReplacingNodeData() {
        BizModel bizModel = new BizModel();
        Map<String, Object> nodeData = Map.of("businessResult", false);
        ResponseData error = ResponseData.makeErrorMessage(
            ResponseData.ERROR_FIELD_INPUT_NOT_VALID, "invalid configuration");

        bizModel.putDataSet("node1", nodeData);
        bizModel.getOptResult().setStepResponse("node1", error);

        Assertions.assertSame(nodeData, bizModel.getDataSet("node1"));
        Assertions.assertSame(error, bizModel.getDataSet(ConstantValue.LAST_RETURN_TAG));
        Assertions.assertSame(error, bizModel.getDataSet(ConstantValue.LAST_ERROR_TAG));
        Assertions.assertEquals(1, bizModel.getOptResult().errorCount());
    }

    @Test
    void keepsEarlierErrorsAfterALaterSuccessfulResponse() {
        BizModel bizModel = new BizModel();
        ResponseData error = ResponseData.makeErrorMessage(
            ResponseData.ERROR_PROCESS_FAILED, "first node failed");
        ResponseData success = BizOptUtil.createResponseSuccessData(1);

        bizModel.getOptResult().setStepResponse("node1", error);
        bizModel.getOptResult().setStepResponse("node2", success);

        Assertions.assertSame(success, bizModel.getDataSet(ConstantValue.LAST_RETURN_TAG));
        Assertions.assertSame(error, bizModel.getDataSet(ConstantValue.LAST_ERROR_TAG));
        Assertions.assertTrue(bizModel.getOptResult().hasErrors());
        Assertions.assertEquals(1, bizModel.getOptResult().errorCount());
    }

    @Test
    void treatsHttpOkAsANonErrorWhileStillExposingTheLatestResponse() {
        BizModel bizModel = new BizModel();
        ResponseData httpSuccess = new ResponseSingleData(ResponseData.HTTP_OK);

        bizModel.getOptResult().setStepResponse("http", httpSuccess);

        Assertions.assertSame(httpSuccess, bizModel.getDataSet(ConstantValue.LAST_RETURN_TAG));
        Assertions.assertSame(ResponseData.successResponse,
            bizModel.getDataSet(ConstantValue.LAST_ERROR_TAG));
        Assertions.assertFalse(bizModel.getOptResult().hasErrors());
    }

    @Test
    void keepsStackDataSeparateFromBusinessDatasets() {
        BizModel bizModel = new BizModel();
        Map<String, Object> requestParams = Map.of("tenant", "tenant-a");

        bizModel.putStackData(ConstantValue.REQUEST_PARAMS_TAG, requestParams);
        bizModel.putDataSet("node1", requestParams);

        Assertions.assertSame(requestParams,
            bizModel.getDataSet(ConstantValue.REQUEST_PARAMS_TAG));
        Assertions.assertSame(requestParams, bizModel.getDataSet("node1"));
    }

    @Test
    void rejectsStackKeysWithoutTheInternalPrefix() {
        BizModel bizModel = new BizModel();

        Assertions.assertThrows(ObjectException.class,
            () -> bizModel.putStackData("requestParams", Map.of()));
    }

    @Test
    void copyOnWriteDiscardsInPlaceChangesWhenRolledBack() {
        BizModel bizModel = new BizModel();
        Map<String, Object> row = new HashMap<>();
        row.put("status", "old");
        List<Map<String, Object>> rows = new ArrayList<>();
        rows.add(row);
        bizModel.putDataSet("input", rows);

        bizModel.beginCopyOnWrite();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> workingRows = (List<Map<String, Object>>) bizModel.getDataSet("input");
        workingRows.get(0).put("status", "new");
        bizModel.rollbackCopyOnWrite();

        Assertions.assertEquals("old", rows.get(0).get("status"));
        Assertions.assertEquals("old",
            ((List<Map<String, Object>>) bizModel.getDataSet("input")).get(0).get("status"));
    }

    @Test
    void copyOnWritePublishesChangesOnlyAfterCommit() {
        BizModel bizModel = new BizModel();
        Map<String, Object> row = new HashMap<>();
        row.put("status", "old");
        bizModel.putDataSet("input", new ArrayList<>(List.of(row)));

        bizModel.beginCopyOnWrite();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> workingRows = (List<Map<String, Object>>) bizModel.getDataSet("input");
        workingRows.get(0).put("status", "new");
        bizModel.commitCopyOnWrite();

        Assertions.assertEquals("new",
            ((List<Map<String, Object>>) bizModel.getDataSet("input")).get(0).get("status"));
    }

    @Test
    void descriptorIsSideChannelAndDoesNotWrapTheDataset() {
        BizModel bizModel = new BizModel();
        List<Map<String, Object>> rows = List.of(Map.of("id", 1));
        DatasetDescriptor descriptor = DatasetDescriptor.forDataset("input", rows);
        descriptor.setDeclaredShape(DatasetDescriptor.SHAPE_LIST);

        bizModel.putDataSet("input", rows);
        bizModel.recordDatasetDescriptor("input", descriptor);

        Assertions.assertSame(rows, bizModel.getDataSet("input"));
        Assertions.assertEquals(DatasetDescriptor.SHAPE_LIST,
            bizModel.getDatasetDescriptor("input").getDeclaredShape());
        Assertions.assertEquals(1,
            bizModel.getDatasetDescriptor("input").getRowCount());
    }

    @Test
    void directBizDataMutationIsAlsoIsolatedUntilCommit() {
        BizModel bizModel = new BizModel();
        Map<String, Object> row = new HashMap<>();
        row.put("status", "old");
        bizModel.putDataSet("input", new ArrayList<>(List.of(row)));

        bizModel.beginCopyOnWrite();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> workingRows = (List<Map<String, Object>>) bizModel.getBizData().get("input");
        workingRows.get(0).put("status", "new");
        bizModel.rollbackCopyOnWrite();

        Assertions.assertEquals("old", row.get("status"));
    }

    @Test
    void committedDatasetRemovalAlsoRemovesItsDescriptor() {
        BizModel bizModel = new BizModel();
        bizModel.putDataSet("input", List.of(Map.of("id", 1)));
        bizModel.recordDatasetDescriptor("input", DatasetDescriptor.forDataset("input", bizModel.getDataSet("input")));

        bizModel.beginCopyOnWrite();
        bizModel.removeDataSet("input");
        bizModel.commitCopyOnWrite();

        Assertions.assertNull(bizModel.getDataSet("input"));
        Assertions.assertNull(bizModel.getDatasetDescriptor("input"));
    }

    @Test
    void aggregatesNodeExecutionCountsSeparatelyFromResponsePieceCounts() {
        DataOptResult result = new DataOptResult();
        NodeExecutionMetrics successMetrics = new NodeExecutionMetrics();
        successMetrics.setSuccessCount(4);
        successMetrics.setWarningCount(2);
        NodeOutcome success = new NodeOutcome();
        success.setStatusClass(NodeOutcome.STATUS_SUCCESS);
        success.setMetrics(successMetrics);
        result.recordNodeOutcome(success);

        NodeOutcome failure = new NodeOutcome();
        failure.setStatusClass(NodeOutcome.STATUS_SYSTEM_ERROR);
        failure.setMetrics(new NodeExecutionMetrics());
        result.recordNodeOutcome(failure);

        Assertions.assertEquals(2, result.getNodeExecutionCount());
        Assertions.assertEquals(1, result.getSuccessfulNodeCount());
        Assertions.assertEquals(1, result.getFailedNodeCount());
        Assertions.assertEquals(4, result.getNodeSuccessCount());
        Assertions.assertEquals(2, result.getNodeWarningCount());
        Assertions.assertEquals(1, result.getWarningNodeCount());
    }

    @Test
    void redactionPolicyCanBeExtendedByDatasetDescriptorFields() {
        DataOptRedactionPolicy policy = new DataOptRedactionPolicy();
        policy.addSensitiveFieldName("customerName");
        Assertions.assertTrue(policy.isSensitiveField("customerName"));
        Assertions.assertTrue(policy.copy().isSensitiveField("customerName"));
    }
}
