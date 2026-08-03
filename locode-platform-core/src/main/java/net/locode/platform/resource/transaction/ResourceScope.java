package net.locode.platform.resource.transaction;

import java.util.concurrent.CompletionStage;

/**
 * 通用资源生命周期 scope。它只负责资源复用、异步任务等待和释放，
 * 不承诺 Redis、HTTP、ES、FTP 等资源具备事务回滚能力。
 */
public interface ResourceScope extends AutoCloseable {

    boolean isOwner();

    void registerAsyncTask(CompletionStage<?> task);

    @Override
    void close();
}
