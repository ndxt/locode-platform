package net.locode.platform.dde.utils;

import net.locode.platform.dde.model.DataOptCheckpoint;
import net.locode.platform.dde.model.DataOptRecordBatch;
import net.locode.platform.dde.model.DataOptStreamAck;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;

import java.util.List;

class DataOptStreamProtocolTest {

    @Test
    void acceptsAckForMatchingBatchAndCheckpoint() {
        DataOptCheckpoint checkpoint = checkpoint();
        DataOptRecordBatch<String> batch = new DataOptRecordBatch<>();
        batch.setBatchId("batch-1");
        batch.setSequence(1);
        batch.setRecords(List.of("a"));
        batch.setNextCheckpoint(checkpoint);

        DataOptStreamAck ack = new DataOptStreamAck();
        ack.setBatchId("batch-1");
        ack.setSequence(1);
        ack.setStatus(DataOptStreamAck.ACK);
        ack.setCheckpoint(checkpoint);

        Assertions.assertDoesNotThrow(() -> DataOptStreamProtocol.validateAck(batch, ack));
    }

    @Test
    void rejectsAckForAnotherCheckpoint() {
        DataOptRecordBatch<String> batch = new DataOptRecordBatch<>();
        batch.setBatchId("batch-1");
        batch.setSequence(1);
        batch.setNextCheckpoint(checkpoint());
        DataOptStreamAck ack = new DataOptStreamAck();
        ack.setBatchId("batch-1");
        ack.setSequence(1);
        ack.setStatus(DataOptStreamAck.ACK);
        DataOptCheckpoint other = checkpoint();
        other.setToken("different");
        ack.setCheckpoint(other);

        Assertions.assertThrows(IllegalArgumentException.class,
            () -> DataOptStreamProtocol.validateAck(batch, ack));
    }

    @Test
    void rejectsAckWhenCheckpointVersionDoesNotMatch() {
        DataOptCheckpoint expected = checkpoint();
        DataOptRecordBatch<String> batch = new DataOptRecordBatch<>();
        batch.setBatchId("batch-1");
        batch.setSequence(1);
        batch.setNextCheckpoint(expected);
        DataOptStreamAck ack = new DataOptStreamAck();
        ack.setBatchId("batch-1");
        ack.setSequence(1);
        ack.setStatus(DataOptStreamAck.ACK);
        DataOptCheckpoint actual = checkpoint();
        actual.setVersion(2);
        ack.setCheckpoint(actual);

        Assertions.assertThrows(IllegalArgumentException.class,
            () -> DataOptStreamProtocol.validateAck(batch, ack));
    }

    @Test
    void validatesBoundedBatchAndMonotonicCheckpointAdvance() {
        DataOptRecordBatch<String> batch = new DataOptRecordBatch<>();
        batch.setBatchId("batch-1");
        batch.setSequence(1);
        batch.setRecords(List.of("a", "b"));
        Assertions.assertDoesNotThrow(() -> DataOptStreamProtocol.validateBatch(batch, 2));
        Assertions.assertThrows(IllegalArgumentException.class,
            () -> DataOptStreamProtocol.validateBatch(batch, 1));

        DataOptCheckpoint previous = checkpoint();
        DataOptCheckpoint next = checkpoint();
        next.setSequence(previous.getSequence() + 1);
        Assertions.assertDoesNotThrow(
            () -> DataOptStreamProtocol.validateCheckpointAdvance(previous, next));
        next.setSequence(previous.getSequence());
        Assertions.assertThrows(IllegalArgumentException.class,
            () -> DataOptStreamProtocol.validateCheckpointAdvance(previous, next));
    }

    private static DataOptCheckpoint checkpoint() {
        DataOptCheckpoint checkpoint = new DataOptCheckpoint();
        checkpoint.setStreamId("stream-1");
        checkpoint.setToken("cursor-1");
        checkpoint.setSequence(2);
        checkpoint.setVersion(1);
        return checkpoint;
    }
}
