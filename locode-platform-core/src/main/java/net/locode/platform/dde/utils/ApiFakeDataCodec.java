package net.locode.platform.dde.utils;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONReader;
import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.reader.ObjectReader;

import java.lang.reflect.Type;

/** fakeData is stored as text; structured input must retain every explicit null. */
public final class ApiFakeDataCodec implements ObjectReader<String> {
    public static String toText(Object value) {
        if (value == null) return null;
        if (value instanceof String text) return text;
        return JSON.toJSONString(value, JSONWriter.Feature.WriteMapNullValue);
    }

    @Override
    public String readObject(JSONReader reader, Type fieldType, Object fieldName, long features) {
        return toText(reader.readAny());
    }
}
