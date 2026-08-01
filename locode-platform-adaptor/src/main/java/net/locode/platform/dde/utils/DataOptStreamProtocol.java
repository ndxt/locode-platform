package net.locode.platform.dde.utils;

import net.locode.platform.dde.model.DataOptCheckpoint;
import net.locode.platform.dde.model.DataOptRecordBatch;
import net.locode.platform.dde.model.DataOptStreamAck;

/** 流式协议的纯校验工具，不执行消费、提交或重试。 */
public final class DataOptStreamProtocol {

    private DataOptStreamProtocol() {
    }

    public static void validateBatch(DataOptRecordBatch<?> batch, long maxRecords) {
        if (batch == null || batch.getBatchId() == null || batch.getBatchId().isBlank()) {
            throw new IllegalArgumentException("批次和批次 ID 不能为空");
        }
        if (batch.getSequence() < 0 || batch.getRecords() == null) {
            throw new IllegalArgumentException("批次序号或记录列表无效");
        }
        if (maxRecords >= 0 && batch.getRecords().size() > maxRecords) {
            throw new IllegalArgumentException("批次记录数超过限额");
        }
    }

    public static void validateAck(DataOptRecordBatch<?> batch, DataOptStreamAck ack) {
        if (batch == null || ack == null) {
            throw new IllegalArgumentException("批次和确认不能为空");
        }
        if (!java.util.Objects.equals(batch.getBatchId(), ack.getBatchId())
            || batch.getSequence() != ack.getSequence()) {
            throw new IllegalArgumentException("确认与批次不匹配");
        }
        if (!DataOptStreamAck.ACK.equals(ack.getStatus())
            && !DataOptStreamAck.NACK.equals(ack.getStatus())
            && !DataOptStreamAck.ABORT.equals(ack.getStatus())) {
            throw new IllegalArgumentException("未知批次确认状态");
        }
        if (DataOptStreamAck.ACK.equals(ack.getStatus())) {
            validateCheckpoint(batch.getNextCheckpoint(), ack.getCheckpoint());
        }
    }

    public static void validateCheckpoint(DataOptCheckpoint expected, DataOptCheckpoint actual) {
        if (expected == null || actual == null) {
            throw new IllegalArgumentException("ACK 必须携带下一检查点");
        }
        if (!java.util.Objects.equals(expected.getStreamId(), actual.getStreamId())
            || !java.util.Objects.equals(expected.getToken(), actual.getToken())
            || expected.getSequence() != actual.getSequence()
            || expected.getVersion() != actual.getVersion()) {
            throw new IllegalArgumentException("检查点与批次不匹配");
        }
    }

    public static void validateCheckpointAdvance(DataOptCheckpoint previous,
                                                  DataOptCheckpoint next) {
        if (previous == null || next == null
            || !java.util.Objects.equals(previous.getStreamId(), next.getStreamId())
            || next.getSequence() <= previous.getSequence()
            || next.getVersion() < previous.getVersion()) {
            throw new IllegalArgumentException("检查点未向前推进或流标识不一致");
        }
    }
}
