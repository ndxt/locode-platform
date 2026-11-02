import java.sql.*;
import java.io.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;

public class RealDatabaseFixtureProbe {
 static void check(boolean condition,String name,List<String> passed){if(!condition)throw new AssertionError(name);passed.add(name);}
 public static void main(String[] args)throws Exception {
  String password=new BufferedReader(new InputStreamReader(System.in)).readLine();List<String> passed=new ArrayList<>();int observedScale=-1;String observedValue="";
  try(Connection c=DriverManager.getConnection("jdbc:postgresql://127.0.0.1:5432/jsswtsp_oracle_mig?currentSchema=jsswtsp","jsswtsp_mig",password)) {
   try(Statement q=c.createStatement()){q.execute("CREATE TEMP TABLE swt_synthetic_tx_probe(id integer primary key,amount numeric(20,4),label text,at_time timestamp,nullable_value text)");}
   c.setAutoCommit(false);
   LocalDateTime time=LocalDateTime.of(2026,11,2,12,34,56);
   try(PreparedStatement p=c.prepareStatement("INSERT INTO swt_synthetic_tx_probe VALUES(?,?,?,?,?)")) {
    p.setInt(1,1);p.setBigDecimal(2,new BigDecimal("12345.6700"));p.setString(3,"国产合成测试😀");p.setTimestamp(4,Timestamp.valueOf(time));p.setNull(5,Types.VARCHAR);p.addBatch();
    p.setInt(1,2);p.setBigDecimal(2,new BigDecimal("9999999999999999.9900"));p.setString(3,"仅用于临时表");p.setTimestamp(4,Timestamp.valueOf(time.plusSeconds(1)));p.setString(5,"");p.addBatch();
    check(p.executeBatch().length==2,"batch insert",passed);
   }
   try(Statement q=c.createStatement();ResultSet r=q.executeQuery("SELECT * FROM swt_synthetic_tx_probe ORDER BY id LIMIT 1 OFFSET 0")) {
    check(r.next()&&r.getInt(1)==1,"sorted pagination",passed);
    observedScale=r.getBigDecimal(2).scale();observedValue=r.getBigDecimal(2).toPlainString();
    check(r.getBigDecimal(2).compareTo(new BigDecimal("12345.6700"))==0,"exact decimal value",passed);
    check(r.getString(3).equals("国产合成测试😀"),"Chinese and supplementary Unicode",passed);
    check(r.getTimestamp(4).toLocalDateTime().equals(time),"timestamp roundtrip",passed);
    check(r.getString(5)==null,"SQL null",passed);
   }
   try(Statement q=c.createStatement();ResultSet r=q.executeQuery("SELECT amount,nullable_value FROM swt_synthetic_tx_probe WHERE id=2")) {
    check(r.next()&&r.getBigDecimal(1).compareTo(new BigDecimal("9999999999999999.9900"))==0,"20-digit numeric precision",passed);
    check("".equals(r.getString(2)),"PG empty string remains distinct from null",passed);
   }
   boolean rejected=false;
   try(Statement q=c.createStatement()){q.executeUpdate("INSERT INTO swt_synthetic_tx_probe(id) VALUES(1)");}catch(SQLException expected){rejected="23505".equals(expected.getSQLState());}
   check(rejected,"constraint failure",passed);c.rollback();
   try(Statement q=c.createStatement();ResultSet r=q.executeQuery("SELECT count(*) FROM swt_synthetic_tx_probe")){check(r.next()&&r.getLong(1)==0,"all batch writes rolled back after failure",passed);}
   try(Statement q=c.createStatement()){check(q.executeUpdate("INSERT INTO swt_synthetic_tx_probe(id) VALUES(3)")==1,"connection usable after rollback",passed);}c.rollback();
  }
  String names=passed.stream().map(x->"\""+x+"\"").reduce((a,b)->a+","+b).orElse("");
  System.out.println("{\"database\":\"jsswtsp_oracle_mig\",\"temporaryTableOnly\":true,\"historicalRecordsModified\":false,\"requestedNumeric\":\"12345.6700\",\"observedJdbcValue\":\""+observedValue+"\",\"observedJdbcScale\":"+observedScale+",\"fixedTrailingZeroFormattingPassed\":"+(observedScale==4&&observedValue.equals("12345.6700"))+",\"passed\":"+passed.size()+",\"checks\":["+names+"]}");
 }
}
