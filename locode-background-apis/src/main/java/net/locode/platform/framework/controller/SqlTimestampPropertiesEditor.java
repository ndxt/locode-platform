package net.locode.platform.framework.controller;

import com.centit.support.algorithm.DatetimeOpt;
import org.springframework.beans.propertyeditors.PropertiesEditor;

import java.sql.Timestamp;
import java.util.Date;

public class SqlTimestampPropertiesEditor extends PropertiesEditor {

    @Override
    public void setAsText(String text) throws IllegalArgumentException {
        Date dt = DatetimeOpt.smartPraseDate(text);
        if(dt!=null){
            Timestamp value = new Timestamp(dt.getTime() );
            setValue(value);
        }
    }

}
