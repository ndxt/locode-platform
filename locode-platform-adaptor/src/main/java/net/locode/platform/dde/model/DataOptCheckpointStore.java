package net.locode.platform.dde.model;

/**
 * 项目实现的检查点存储边界。平台只定义协议，不在平台库自动保存 checkpoint。
 */
public interface DataOptCheckpointStore {

    DataOptCheckpoint load(String streamId);

    /** expectedVersion 用于项目侧实现乐观并发控制。 */
    boolean save(DataOptCheckpoint checkpoint, long expectedVersion);
}
