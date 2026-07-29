package net.locode.platform.resource.transaction;

/** JDBC 本地事务边界；多数据源提交仍是 best-effort，不提供 XA 原子性。 */
public interface JdbcTransaction {

    void commit() throws Exception;

    void rollback(Throwable originalException);
}
