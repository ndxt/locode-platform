package net.locode.platform.framework.controller;

import com.centit.support.algorithm.DatetimeOpt;
import org.springframework.beans.propertyeditors.PropertiesEditor;

import java.util.Date;

public class DatePropertiesEditor extends PropertiesEditor {

    @Override
    public void setAsText(String text) throws IllegalArgumentException {
        Date value = DatetimeOpt.smartPraseDate(text);
        if(value!=null) {
            setValue(value);
        }
    }

}
