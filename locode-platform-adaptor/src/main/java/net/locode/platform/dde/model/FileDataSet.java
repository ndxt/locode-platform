package net.locode.platform.dde.model;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.alibaba.fastjson2.annotation.JSONField;
import com.centit.support.algorithm.CollectionsOpt;
import com.centit.support.algorithm.NumberBaseOpt;
import com.centit.support.algorithm.StringBaseOpt;
import com.centit.support.file.FileIOOpt;
import com.centit.support.file.FileType;
import lombok.Getter;
import lombok.Setter;
import net.locode.platform.dde.utils.ConstantValue;
import net.locode.platform.file.po.FileInfo;
import org.apache.commons.lang3.StringUtils;

import java.io.File;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

@SuppressWarnings("ALL")
public class FileDataSet  {

    @Setter @Getter
    private Map<String, Object> data;

    public FileDataSet() {
        this.data = null;// Collections.emptyList();
    }

    public FileDataSet(String fileName, long fileSize, Object fileData) {
        this.setFileContent(fileName, fileSize, fileData);
    }

    public void setFileInfo(FileInfo fileInfo) {
        JSONObject obj = (JSONObject)JSON.toJSON(fileInfo);
        setFileInfo(obj);
    }

    public void setFileInfo(Map<String, Object> fileInfo) {
        if(this.data == null || this.data.isEmpty()){
            this.data = fileInfo;
        } else {
            this.data = CollectionsOpt.unionTwoMap(
                fileInfo , (Map<String, Object>) this.data);
        }
    }

    public void setFileContent(String fileName, long fileSize, Object fileData){
        if(this.data == null){
            this.data = new HashMap<>(8);
        }
        this.data.put(ConstantValue.FILE_NAME, fileName);
        if(fileSize > 0) {
            ((Map<String, Object>) this.data).put(ConstantValue.FILE_SIZE, fileSize);
        }
        this.data.put(ConstantValue.FILE_CONTENT, fileData);
    }

    public void setFileData(Object fileData){
        if(this.data == null){
            this.data = new HashMap<>(8);
        }
        this.data.put(ConstantValue.FILE_CONTENT, fileData);
    }

    public void setFileName(String fileName){
        if(this.data == null){
            this.data = new HashMap<>(8);
        }
        this.data.put(ConstantValue.FILE_NAME, fileName);
    }

    public String getFileName(){
        if(this.data==null){
            return null;
        }
        return StringBaseOpt.castObjectToString(
            this.data.get(ConstantValue.FILE_NAME));
    }

    public String getFileNameWithPath(){
        String folderPath = getFolderPath();
        if(StringUtils.isBlank(folderPath)) return getFileName();
        if(folderPath.endsWith("/") || folderPath.endsWith("\\")){
            return folderPath + getFileName();
        }
        return folderPath + File.pathSeparator + getFileName();
    }

    public void setFolderPath(String folderPath){
        if(this.data == null){
            this.data = new HashMap<>(8);
        }
        this.data.put(ConstantValue.FILE_FOLDER_PATH, folderPath);
    }

    public String getFolderPath(){
        if(this.data==null){
            return null;
        }
        return StringBaseOpt.castObjectToString(
                this.data.get(ConstantValue.FILE_FOLDER_PATH));
    }

    public long getFileSize(){
        if(this.data==null){
            return 0;
        }
        return NumberBaseOpt.castObjectToInteger(
            this.data.get(ConstantValue.FILE_SIZE),0);
    }

    public void setFieldValue(String fieldName, Object fieldValue){
        if(this.data == null){
            this.data = new HashMap<>(8);
        }
        this.data.put(fieldName, fieldValue);
    }

    public Object getFieldValue(String fieldName){
        if(this.data==null){
            return null;
        }
        return this.data.get(fieldName);
    }

    public String getFileType(){
        if(this.data==null){
            return null;
        }
        String fileType = StringBaseOpt.castObjectToString(
            this.data.get("fileType"));
        if(StringUtils.isNotBlank(fileType))
            return fileType;
        return FileType.getFileExtName(getFileName());
    }

    public String getFieldString(String fieldName){
        if(this.data==null){
            return null;
        }
        return StringBaseOpt.castObjectToString(this.data.get(fieldName));
    }

    @JSONField(serialize = false)
    public InputStream getFileInputStream(){
        if(this.data==null){
            return null;
        }
        Object fileObj = this.data.get(ConstantValue.FILE_CONTENT);
        return FileIOOpt.castObjectToInputStream(fileObj);
    }

    public String toDebugString(){
        if(this.getFileSize()<=1024)
            return JSON.toJSONString(this.data);
        JSONObject obj = new JSONObject();
        for(Map.Entry<String, Object> ent : this.data.entrySet()){
            if(ConstantValue.FILE_CONTENT.equals(ent.getKey())){
                obj.put(ConstantValue.FILE_CONTENT, "File content is ignored.");
            }else {
                obj.put(ent.getKey(), ent.getValue());
            }
        }
        return JSON.toJSONString(obj);
    }

    public static FileDataSet mapDataToFile(Map<String, Object> objectMap) {
        if (objectMap == null)
            return null;
        if (objectMap.containsKey(ConstantValue.FILE_CONTENT) && objectMap.containsKey(ConstantValue.FILE_NAME)) {
            FileDataSet fileDataset = new FileDataSet();
            fileDataset.setFileInfo(objectMap);
            return fileDataset;
        }
        return null;
    }
}
