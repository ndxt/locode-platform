package net.locode.platform.dde.engine.bizopt.data;

import jakarta.annotation.PostConstruct;
import net.locode.platform.dde.engine.BizOptFlow;
import net.locode.platform.dde.engine.bizopt.analysis.SchemaInspectOperation;
import net.locode.platform.dde.engine.bizopt.analysis.SqlAnalyzeOperation;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;

/**
 * 这个Bean只负责注册服务，注册数据与服务组件
 * @author codefan@sina.com
 */
@Component
public class ADataOperationRegister {

    @Autowired
    protected BizOptFlow bizOptFlow;

    @Autowired
    @Qualifier("metadataQueryOperation")
    protected MetadataQueryOperation metadataQueryOperation;

    @Autowired
    @Qualifier("metadataUpdateOperation")
    protected MetadataUpdateOperation metadataUpdateOperation;

    @Autowired
    @Qualifier("querySqlOperation")
    protected QuerySqlOperation querySqlOperation;

    @Autowired
    @Qualifier("runSqlOperation")
    protected RunSqlOperation runSqlOperation;

    @Autowired
    @Qualifier("writeSqlOperation")
    protected WriteSqlOperation writeSqlOperation;

    @Autowired
    @Qualifier("commitTransactionOperation")
    protected CommitTransactionOperation commitTransactionOperation;

    @Autowired
    @Qualifier("httpServiceOperation")
    protected HttpServiceOperation httpServiceOperation;

    @Autowired
    @Qualifier("esQueryOperation")
    protected EsQueryOperation esQueryOperation;

    @Autowired
    @Qualifier("esWriteOperation")
    protected EsWriteOperation esWriteOperation;

    @Autowired
    @Qualifier("redisReadOperation")
    protected RedisReadOperation redisReadOperation;

    @Autowired
    @Qualifier("redisWriteOperation")
    protected RedisWriteOperation redisWriteOperation;

    @Autowired
    @Qualifier("sqlAnalyzeOperation")
    protected SqlAnalyzeOperation sqlAnalyzeOperation;

    @Autowired
    @Qualifier("schemaInspectOperation")
    protected SchemaInspectOperation schemaInspectOperation;

    @PostConstruct
    void registerOperation(){
        bizOptFlow.registerOperation("query", metadataQueryOperation);
        bizOptFlow.registerOperation("update", metadataUpdateOperation);
        bizOptFlow.registerOperation("sqlQuery", querySqlOperation);
        bizOptFlow.registerOperation("sqlRun", runSqlOperation);
        bizOptFlow.registerOperation("sqlWrite", writeSqlOperation);
        bizOptFlow.registerOperation("commit", commitTransactionOperation);
        bizOptFlow.registerOperation("http", httpServiceOperation);
        bizOptFlow.registerOperation("esQuery", esQueryOperation);
        bizOptFlow.registerOperation("esWrite", esWriteOperation);
        bizOptFlow.registerOperation("redisRead", redisReadOperation);
        bizOptFlow.registerOperation("redisWrite", redisWriteOperation);
        bizOptFlow.registerOperation("sqlAnalyze", sqlAnalyzeOperation);
        bizOptFlow.registerOperation("schemaInspect", schemaInspectOperation);
    }
}
