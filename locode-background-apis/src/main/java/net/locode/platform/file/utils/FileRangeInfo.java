package net.locode.platform.file.utils;

import jakarta.servlet.http.HttpServletRequest;
import lombok.Data;
import net.locode.platform.framework.common.WebOptUtils;
import org.apache.commons.lang3.StringUtils;

import java.io.Serial;
import java.io.Serializable;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Data
public class FileRangeInfo implements Serializable {
    public static final long FILE_BLOCK_SIZE = 10 * 1024 * 1024;
    @Serial
    private static final long serialVersionUID = 1L;

    private long rangeStart;
    /*rangeStart+FILE_BLOCK_SIZE>fileSize?
                    fileSize:
                    rangeStart+FILE_BLOCK_SIZE;*/
    private long rangeEnd;
    private long fileSize;

    //static final Pattern RANGE_PATTERN = Pattern.compile("bytes \\d+-\\d+/\\d+");
    /**
     * 获取Range参数
     * @param req HttpServletRequest
     * @return FileRangeInfo
     */
    public static FileRangeInfo parseRange(HttpServletRequest req){
        //request.getHeader("Range")
        return parseRange(WebOptUtils.getRequestFirstOneHeader(req,
            "Range","Content-Range","range","content-range"));
    }

    public static FileRangeInfo parseRange(String range){
        if(StringUtils.isBlank(range)) {
            return null;
        }
        Matcher m = Pattern.compile("\\d+").matcher(range);
        if (m.find()) {
            long from = Long.parseLong(m.group(0));
            if(m.find()){
                long to = Long.parseLong(m.group(0));
                if(m.find()){
                    long size = Long.parseLong(m.group(0));
                    if(size>0 && to>=size)
                        to=size-1;
                    return new FileRangeInfo(from, to, size);
                }
                return new FileRangeInfo(from, to, -1);
            }
            return new FileRangeInfo(from,-1, -1);
        }
        return null;//new FileRangeInfo(0, -1, -1);
    }

    public FileRangeInfo(long from, long to, long size){
        this.rangeStart = from;
        this.rangeEnd = to;
        this.fileSize = size;
    }

    public FileRangeInfo(){
        this(0,-1,-1);
    }

    @Override
    public String toString(){
        return  (rangeStart<0?"": String.valueOf(rangeStart))
                + "-" + (rangeEnd<=0?"": String.valueOf(rangeEnd))
                + "/" + (fileSize<=0?"": String.valueOf(fileSize));
    }

    public String getResponseRange(){
        return  "bytes " + (rangeStart<0?"": String.valueOf(rangeStart))
                + "-" + (rangeEnd<=0?"": String.valueOf(rangeEnd))
                + "/" + (fileSize<=0?"": String.valueOf(fileSize));
    }

    public long getPartSize() {
        return rangeEnd - rangeStart + 1;
    }

}
