package net.locode.platform.dde.engine.bizopt.system;

import com.alibaba.fastjson2.JSONObject;
import com.centit.support.common.ObjectException;
import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;
import net.locode.platform.dde.po.OptApiInfo;
import net.locode.platform.foundation.service.OptFlowNoInfoManager;
import net.locode.platform.resource.po.DataService;
import net.locode.platform.resource.service.MetaDataCache;
import net.locode.platform.resource.transaction.AbstractDBConnectPools;
import net.locode.platform.resource.transaction.AbstractSourceConnectThreadHolder;
import net.locode.platform.resource.transaction.TransactionScope;
import org.junit.jupiter.api.Assertions;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.StaticMessageSource;

import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

class ResourceSerialNumberH2Test {
    private static final String TABLE = "LOCODE_OPT_NUMBER_POOL";
    private static final String APP = "resource_test_app";

    static DataService resource() throws Exception {
        DataService source = new DataService();
        source.setServiceId("serial_resource_" + UUID.randomUUID());
        source.setServiceType(DataService.TYPE_DATABASE);
        source.setServiceUrl("jdbc:h2:mem:" + UUID.randomUUID() + ";MODE=Oracle;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000");
        source.setUsername("sa"); source.setPassword("");
        source.setExtProps(JSONObject.of("driverClassName", "org.h2.Driver", "minIdle", 0, "maxActive", 40));
        try (Connection connection = DriverManager.getConnection(source.getServiceUrl(), "sa", "")) {
            connection.createStatement().execute("create table " + TABLE + " (OWNER_CODE varchar(80),CODE_CODE varchar(32),"
                + "CODE_DATE date,CUR_NO bigint not null,CREATE_TIME timestamp,LAST_CODE_TIME timestamp,"
                + "primary key(OWNER_CODE,CODE_CODE,CODE_DATE))");
            connection.createStatement().execute("create table BUSINESS_ITEM (DJ_ID varchar(40) primary key)");
            connection.createStatement().execute("create table BUSINESS_FEEDBACK (DJ_ID varchar(40) primary key,ISSUED_NO bigint not null unique)");
        }
        return source;
    }
    static void field(Object object, String name, Object value) throws Exception {
        Field field = object.getClass().getDeclaredField(name); field.setAccessible(true); field.set(object,value);
    }
    static SerialNumberOperation operation(DataService source) throws Exception {
        SerialNumberOperation result = new SerialNumberOperation();
        MetaDataCache cache = (MetaDataCache) Proxy.newProxyInstance(MetaDataCache.class.getClassLoader(),
            new Class<?>[]{MetaDataCache.class}, (proxy,method,args) -> "getDataService".equals(method.getName())
                && source.getServiceId().equals(args[0]) ? source : null);
        field(result,"metaDataCache",cache); field(result,"messageSource",new StaticMessageSource());
        return result;
    }
    static Map<?,?> execute(SerialNumberOperation operation, DataService source, String code, String owner,
                            String type, long min, long max, Date date) throws Exception {
        JSONObject params = JSONObject.of("databaseId",source.getServiceId(),"codeCode",code,"owner",owner,
            "baseDateType","N","optTye",type,"minValue",min,"maxValue",max);
        if(date != null) { params.put("isBaseDate",true); params.put("codeBaseDate",date); }
        OptNode node = new OptNode(JSONObject.of("id","serial","type","serialNumber","callParams",params));
        DataOptContext context = new DataOptContext(Locale.ROOT);
        OptApiInfo api = new OptApiInfo(); api.setApplicationId(APP); context.setOptApiInfo(api);
        BizModel model = new BizModel(); operation.runOpt(model,node,context);
        return (Map<?,?>) model.getDataSet("serial");
    }
    static long newNumber(SerialNumberOperation operation, DataService source, String code, String owner, long min, long max) throws Exception {
        try (TransactionScope scope = AbstractSourceConnectThreadHolder.beginScope()) {
            Map<?,?> result=execute(operation,source,code,owner,"new",min,max,null);
            scope.commit(); return ((Number)result.get("no")).longValue();
        }
    }
    static long scalar(DataService source, String sql) throws Exception {
        try(Connection connection = DriverManager.getConnection(source.getServiceUrl(),"sa","");
            ResultSet result=connection.createStatement().executeQuery(sql)) { result.next(); return result.getLong(1); }
    }

    @Test void componentUsesSameResourceAndConcurrentInitializationIsUnique() throws Exception {
        DataService source=resource(); SerialNumberOperation a=operation(source),b=operation(source);
        ExecutorService workers=Executors.newFixedThreadPool(16);
        try {
            CyclicBarrier start=new CyclicBarrier(16); List<Future<Long>> tasks=new ArrayList<>();
            for(int i=0;i<32;i++){final int index=i;tasks.add(workers.submit(()->{
                if(index<16)start.await(10,TimeUnit.SECONDS);
                return newNumber(index%2==0?a:b,source,"RACE","",421,9999);
            }));}
            Set<Long> numbers=new HashSet<>(); for(Future<Long> task:tasks)numbers.add(task.get(20,TimeUnit.SECONDS));
            Assertions.assertEquals(32,numbers.size());
            Assertions.assertEquals(422,numbers.stream().mapToLong(Long::longValue).min().orElseThrow());
            Assertions.assertEquals(453,numbers.stream().mapToLong(Long::longValue).max().orElseThrow());
            Assertions.assertEquals(1,scalar(source,"select count(*) from "+TABLE));
            Assertions.assertEquals(453,scalar(source,"select CUR_NO from "+TABLE));
            Assertions.assertEquals(0,scalar(source,"select count(*) from BUSINESS_FEEDBACK"));
        } finally {workers.shutdownNow();}
    }

    @Test void newCounterAndBusinessWriteRollbackTogether() throws Exception {
        DataService source=resource(); SerialNumberOperation operation=operation(source);
        try(TransactionScope scope=AbstractSourceConnectThreadHolder.beginScope()) {
            Assertions.assertEquals(42L,execute(operation,source,"ROLLBACK","","new",41,9999,null).get("no"));
            Connection connection=AbstractSourceConnectThreadHolder.fetchConnect(source);
            connection.createStatement().executeUpdate("insert into BUSINESS_FEEDBACK values('rollback',42)");
            scope.rollback(new IllegalStateException("injected business failure"));
        }
        Assertions.assertEquals(0,scalar(source,"select count(*) from "+TABLE));
        Assertions.assertEquals(0,scalar(source,"select count(*) from BUSINESS_FEEDBACK"));
        Assertions.assertEquals(42,newNumber(operation,source,"ROLLBACK","",41,9999));
        try(TransactionScope scope=AbstractSourceConnectThreadHolder.beginScope()) {
            execute(operation,source,"ROLLBACK","","new",41,9999,null);
            scope.rollback(new IllegalStateException("after existing counter allocation"));
        }
        Assertions.assertEquals(42,scalar(source,"select CUR_NO from "+TABLE));
        Assertions.assertEquals(43,newNumber(operation,source,"ROLLBACK","",41,9999));
    }

    @Test void previewHasNoWritesAndNDoesNotResetAcrossYears() throws Exception {
        DataService source=resource(); SerialNumberOperation operation=operation(source);
        try(TransactionScope scope=AbstractSourceConnectThreadHolder.beginScope()) {
            Map<?,?> result=execute(operation,source,"PREVIEW","","view",41,9999,null);
            Assertions.assertEquals(42L,result.get("no")); Assertions.assertEquals(result.get("no"),result.get("lsh"));
            Assertions.assertEquals("",result.get("owner")); Assertions.assertEquals("PREVIEW",result.get("codeCode"));
            Assertions.assertNotNull(result.get("baseDate")); scope.commit();
        }
        Assertions.assertEquals(0,scalar(source,"select count(*) from "+TABLE));
        for(int year:new int[]{2025,2026,2027}) {
            Date date=java.sql.Date.valueOf(year+"-12-31");
            try(TransactionScope scope=AbstractSourceConnectThreadHolder.beginScope()) {
                execute(operation,source,"YEARS","","new",0,9999,date); scope.commit();
            }
        }
        Assertions.assertEquals(1,scalar(source,"select count(*) from "+TABLE));
        Assertions.assertEquals(3,scalar(source,"select CUR_NO from "+TABLE));
        Assertions.assertEquals(1,scalar(source,"select count(*) from "+TABLE+" where CODE_DATE=date '2000-01-01'"));
    }

    @Test void floorsAreMonotonicExhaustionDoesNotWriteAndTestPoolIsSeparate() throws Exception {
        DataService source=resource(); SerialNumberOperation operation=operation(source);
        Assertions.assertEquals(42,newNumber(operation,source,"BOUNDS","",41,9999));
        Assertions.assertEquals(51,newNumber(operation,source,"BOUNDS","",50,9999));
        Assertions.assertEquals(52,newNumber(operation,source,"BOUNDS","",0,9999));
        Assertions.assertThrows(ObjectException.class,()->newNumber(operation,source,"BOUNDS","",9999,9999));
        Assertions.assertEquals(52,scalar(source,"select CUR_NO from "+TABLE));
        Assertions.assertEquals(9999,newNumber(operation,source,"FULL","",9998,9999));
        Assertions.assertThrows(ObjectException.class,()->newNumber(operation,source,"FULL","",0,9999));
        Assertions.assertThrows(ObjectException.class,()->newNumber(operation,source,"EMPTY_FULL","",9999,9999));
        Assertions.assertEquals(2,scalar(source,"select count(*) from "+TABLE));
        Assertions.assertEquals(1,newNumber(operation,source,"BOUNDS","TEST_",0,9999));
        Assertions.assertEquals(52,scalar(source,"select CUR_NO from "+TABLE+" where OWNER_CODE='"+APP+"' and CODE_CODE='BOUNDS'"));
    }

    @Test void boundParsingAndSqlIdentifierAreStrict() throws Exception {
        Assertions.assertEquals(7,ResourceSerialNumber.parseBound("7","min",0));
        Assertions.assertThrows(ObjectException.class,()->ResourceSerialNumber.parseBound("1.2","min",0));
        Assertions.assertThrows(ObjectException.class,()->ResourceSerialNumber.parseBound("9223372036854775808","max",0));
        DataService source=resource();
        try(Connection connection=DriverManager.getConnection(source.getServiceUrl(),"sa","")) {
            connection.setAutoCommit(false);
            for(String table:new String[]{"", "POOL;delete from X", "POOL --comment", "schema..pool", "\"POOL\""}) {
                Assertions.assertThrows(ObjectException.class,()->ResourceSerialNumber.allocate(connection,table,APP,"X",OptFlowNoInfoManager.DefaultCodeDate,0,99,"new",null));
            }
            Assertions.assertThrows(ObjectException.class,()->ResourceSerialNumber.allocate(connection,TABLE,APP,"X",OptFlowNoInfoManager.DefaultCodeDate,-1,99,"new",null));
            Assertions.assertThrows(ObjectException.class,()->ResourceSerialNumber.allocate(connection,TABLE,APP,"X",OptFlowNoInfoManager.DefaultCodeDate,0,99,"assign",null));
            connection.setAutoCommit(true);
            Assertions.assertThrows(ObjectException.class,()->ResourceSerialNumber.allocate(connection,TABLE,APP,"X",OptFlowNoInfoManager.DefaultCodeDate,0,99,"new",null));
        }
        Assertions.assertEquals(0,scalar(source,"select count(*) from "+TABLE));
    }

    @Test void sameItemRetriesReuseBusinessRecordWithinSameResourceTransaction() throws Exception {
        DataService source=resource(); SerialNumberOperation a=operation(source),b=operation(source);
        try(Connection connection=DriverManager.getConnection(source.getServiceUrl(),"sa","")) {
            connection.createStatement().executeUpdate("insert into BUSINESS_ITEM values('same')");
        }
        ExecutorService workers=Executors.newFixedThreadPool(8);
        try {
            List<Future<Long>> tasks=new ArrayList<>();
            for(int i=0;i<8;i++){final int index=i;tasks.add(workers.submit(()->{
                try(TransactionScope scope=AbstractSourceConnectThreadHolder.beginScope()) {
                    Connection connection=AbstractSourceConnectThreadHolder.fetchConnect(source);
                    connection.createStatement().executeQuery("select DJ_ID from BUSINESS_ITEM where DJ_ID='same' for update").close();
                    long no;
                    try(ResultSet record=connection.createStatement().executeQuery("select ISSUED_NO from BUSINESS_FEEDBACK where DJ_ID='same'")) {
                        if(record.next()) no=record.getLong(1);
                        else {
                            no=((Number)execute(index%2==0?a:b,source,"IDEMPOTENT","","new",421,9999,null).get("no")).longValue();
                            connection.createStatement().executeUpdate("insert into BUSINESS_FEEDBACK values('same',"+no+")");
                        }
                    }
                    scope.commit(); return no;
                }
            }));}
            Set<Long> values=new HashSet<>(); for(Future<Long> task:tasks)values.add(task.get(20,TimeUnit.SECONDS));
            Assertions.assertEquals(Set.of(422L),values);
            Assertions.assertEquals(1,scalar(source,"select count(*) from BUSINESS_FEEDBACK"));
            Assertions.assertEquals(422,scalar(source,"select CUR_NO from "+TABLE));
        } finally {workers.shutdownNow();}
    }

    @Test void initializerUniqueConflictRestoresSavepointAndLocksCreatedRow() throws Exception {
        DataService source=resource(); CyclicBarrier beforeInsert=new CyclicBarrier(2);
        ExecutorService workers=Executors.newFixedThreadPool(2);
        try {
            List<Future<Long>> tasks=new ArrayList<>();
            for(int i=0;i<2;i++)tasks.add(workers.submit(()->{
                try(Connection real=DriverManager.getConnection(source.getServiceUrl(),"sa","")) {
                    real.setAutoCommit(false); final boolean[] initialRead={true};
                    Connection wrapped=(Connection)Proxy.newProxyInstance(Connection.class.getClassLoader(),new Class<?>[]{Connection.class},(proxy,method,args)->{
                        try {
                            Object value=method.invoke(real,args);
                            if("prepareStatement".equals(method.getName())&&args[0].toString().startsWith("select CUR_NO")&&initialRead[0]) {
                                initialRead[0]=false; PreparedStatement statement=(PreparedStatement)value;
                                return Proxy.newProxyInstance(PreparedStatement.class.getClassLoader(),new Class<?>[]{PreparedStatement.class},(p,m,a)->{
                                    try {
                                        Object result=m.invoke(statement,a);
                                        if("executeQuery".equals(m.getName())) {
                                            ResultSet rs=(ResultSet)result;
                                            return Proxy.newProxyInstance(ResultSet.class.getClassLoader(),new Class<?>[]{ResultSet.class},(rp,rm,ra)->{
                                                try { Object r=rm.invoke(rs,ra); if("next".equals(rm.getName())&&Boolean.FALSE.equals(r))beforeInsert.await(10,TimeUnit.SECONDS); return r; }
                                                catch(InvocationTargetException exception){throw exception.getCause();}
                                            });
                                        }
                                        return result;
                                    } catch(InvocationTargetException exception){throw exception.getCause();}
                                });
                            }
                            return value;
                        } catch(InvocationTargetException exception){throw exception.getCause();}
                    });
                    long no=ResourceSerialNumber.allocate(wrapped,TABLE,APP,"INITIAL",OptFlowNoInfoManager.DefaultCodeDate,421,9999,"new",null);
                    real.commit(); return no;
                }
            }));
            Set<Long> values=new HashSet<>(); for(Future<Long> task:tasks)values.add(task.get(20,TimeUnit.SECONDS));
            Assertions.assertEquals(Set.of(422L,423L),values); Assertions.assertEquals(423,scalar(source,"select CUR_NO from "+TABLE));
        } finally {workers.shutdownNow();}
    }

    public static void main(String[] args) throws Exception {
        int passed=0;
        try {
            for(var method:ResourceSerialNumberH2Test.class.getDeclaredMethods()) {
                if(method.getAnnotation(Test.class)==null) continue;
                try { method.invoke(new ResourceSerialNumberH2Test()); passed++; System.out.println("PASS "+method.getName()); }
                catch(InvocationTargetException failure){throw new AssertionError(method.getName(),failure.getCause());}
            }
            System.out.println("TESTS="+passed+";REAL_COMPONENT=SerialNumberOperation;REAL_DDE_SCOPE=true;PRODUCTION_WRITES=0");
        } finally {AbstractDBConnectPools.closeAllDataSources();}
    }
}
