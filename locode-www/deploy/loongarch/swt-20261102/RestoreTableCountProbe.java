import java.sql.*;
import java.io.*;
import java.util.*;

public class RestoreTableCountProbe {
 public static void main(String[] args)throws Exception {
  String password=new BufferedReader(new InputStreamReader(System.in)).readLine();
  String base="jdbc:postgresql://127.0.0.1:5432/";long sourceRows=0,restoredRows=0;int tables=0;
  try(Connection source=DriverManager.getConnection(base+"jsswtsp_oracle_mig?currentSchema=jsswtsp","jsswtsp_mig",password);Connection restored=DriverManager.getConnection(base+"locode_restore_swtfinal1102_d3?currentSchema=jsswtsp","jsswtsp_mig",password)) {
   source.setReadOnly(true);restored.setReadOnly(true);List<String> names=new ArrayList<>();
   try(Statement q=source.createStatement();ResultSet r=q.executeQuery("SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='jsswtsp' AND c.relkind='r' ORDER BY c.relname")){while(r.next())names.add(r.getString(1));}
   if(names.size()!=192)throw new AssertionError("Unexpected table inventory");
   for(String name:names){String sql="SELECT count(*) FROM jsswtsp.\""+name.replace("\"","\"\"")+"\"";long a,b;
    try(Statement q=source.createStatement();ResultSet r=q.executeQuery(sql)){r.next();a=r.getLong(1);}
    try(Statement q=restored.createStatement();ResultSet r=q.executeQuery(sql)){r.next();b=r.getLong(1);}
    if(a!=b)throw new AssertionError("Source and restored table counts differ: "+name);tables++;sourceRows+=a;restoredRows+=b;
   }
  }
  System.out.println("{\"sourceDatabase\":\"jsswtsp_oracle_mig\",\"restoredDatabase\":\"locode_restore_swtfinal1102_d3\",\"schema\":\"jsswtsp\",\"tablesCompared\":"+tables+",\"sourceRows\":"+sourceRows+",\"restoredRows\":"+restoredRows+",\"mismatchedTables\":0,\"readOnly\":true,\"allRowCountsMatch\":true,\"allBlobContentsRehashed\":false}");
 }
}
