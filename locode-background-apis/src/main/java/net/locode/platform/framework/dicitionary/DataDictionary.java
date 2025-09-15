package net.locode.platform.framework.dicitionary;

import org.apache.commons.lang3.StringUtils;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class DataDictionary {
    List<OptionItem> optionItems;

    private DataDictionary(){
        this.optionItems = new ArrayList<>();
    }

    public static DataDictionary createDictionary() {
        return new DataDictionary();
    }

    public static Map<String, String> optionsToMap(List<OptionItem> optionItems) {
        Map<String, String> map = new HashMap<>();
        if(optionItems == null) return map;
        for(OptionItem item : optionItems){
            map.put(item.getValue(), item.getLabel());
        }
        return map;
    }

    public DataDictionary append(String label, String value) {
        return append(label, value, null);
    }

    public DataDictionary append(String label, String value, String group) {
        OptionItem item = new OptionItem();
        item.setLabel(label);
        item.setValue(value);
        item.setGroup(group);
        return append(item);
    }

    public DataDictionary append(OptionItem item) {
        this.optionItems.add(item);
        return this;
    }

    public List<OptionItem> toOptionList() {
        return this.optionItems;
    }

    public DataDictionary selected(String label) {
        for(OptionItem item : this.optionItems){
            item.setSelected(StringUtils.equals(label, item.getLabel()));
        }
        return this;
    }

    public DataDictionary clear(String label) {
        for(OptionItem item : this.optionItems){
            if(StringUtils.equals(label, item.getLabel())){
                item.setSelected(false);
            }
        }
        return this;
    }

    public DataDictionary disabled(String label) {
        for(OptionItem item : this.optionItems){
           if(StringUtils.equals(label, item.getLabel())){
               item.setDisabled(true);
           }
        }
        return this;
    }

    public DataDictionary enabled(String label) {
        for(OptionItem item : this.optionItems){
            if(StringUtils.equals(label, item.getLabel())){
                item.setDisabled(false);
            }
        }
        return this;
    }

}