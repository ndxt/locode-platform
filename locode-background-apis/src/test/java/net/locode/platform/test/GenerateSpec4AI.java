package net.locode.platform.test;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.JSONWriter;
import com.centit.support.file.FileIOOpt;
import org.apache.commons.lang3.StringUtils;

import java.io.File;
import java.io.IOException;

public class GenerateSpec4AI {

    public static JSONObject makeCatalog(){
        File aiOld = new File("/Users/codefan/projects/centit/locode/document/dde/com-spec-4-ai-old");
        JSONObject comCatalog = new JSONObject();
        for(File file : aiOld.listFiles()){
            if(file.isDirectory()){
                String catalogName = file.getName();
                for(File file2 : file.listFiles()){
                    if(file2.isFile()){
                        String fileName = file2.getName();
                        comCatalog.put(fileName.substring(0, fileName.length()-3), catalogName);
                    }
                }
            }
        }
        //System.out.println(comCatalog.toJSONString(JSONWriter.Feature.PrettyFormat));
        return comCatalog;
    }
    public static void main(String[] args) throws IOException {
        JSONObject comCatalog = makeCatalog();
        JSONObject jsonObject = JSONObject.parseObject(
                FileIOOpt.readStringFromFile("/Users/codefan/projects/centit/locode/document/dde/API-Spec-OLD.json")
        );
        JSONArray compents = jsonObject.getJSONObject("dataOptDescJson").getJSONArray("nodes");
        for(int i = 0; i < compents.size(); i++){
            JSONObject node = compents.getJSONObject(i);
            String nodeId = node.getString("type");
            if(StringUtils.equalsAny(nodeId, "start","results")) continue;
            String nodeName = node.getJSONObject("properties").getString("typeName");

            String specAi = "## " + nodeName +
                    "\n\n" +
                    "### 功能说明\n" +
                    "\n" +
                    "### 示例json \n" +
                    "\n" +
                    "### 旧版json \n" +
                    "```json \n" +
                    node.toJSONString(JSONWriter.Feature.PrettyFormat) + "\n```\n";

            FileIOOpt.writeStringToFile(specAi, "/Users/codefan/projects/centit/locode/document/dde/components_spec/"
                   +  comCatalog.getString(nodeId) +"/" + nodeId + ".md");

        }
        System.out.println("Done!");
    }
}
