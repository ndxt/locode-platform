package net.locode.platform.file.service.impl;

import com.alibaba.fastjson2.JSONObject;
import net.locode.platform.file.dao.FileInfoDao;
import net.locode.platform.file.dao.FileStoreInfoDao;
import net.locode.platform.file.po.FileInfo;
import net.locode.platform.file.service.FileInfoOpt;
import net.locode.platform.file.service.FileStore;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;

@Service("fileInfoOpt")
@Transactional
public class FileInfoOptImpl implements FileInfoOpt {
    @Autowired
    private FileInfoDao fileInfoDao;

    @Autowired
    private FileStoreInfoDao fileStoreInfoDao;

    @Autowired
    private FileStore fileStore;

    @Override
    public FileInfo getFileInfo(String fileId) {
        return null;
    }

    @Override
    public String saveFile(FileInfo fileInfo, InputStream is) throws IOException {
        return "";
    }

    @Override
    public void updateFileInfo(FileInfo fileInfo) {

    }

    @Override
    public JSONObject fetchFileAsDataset(String fileId) throws IOException {
        return null;
    }

    @Override
    public InputStream loadFileStream(String fileId) throws IOException {
        return null;
    }

    @Override
    public File loadFile(String fileId) throws IOException {
        return null;
    }
}
