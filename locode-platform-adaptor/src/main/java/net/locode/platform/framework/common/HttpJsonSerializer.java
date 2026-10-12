package net.locode.platform.framework.common;

import com.alibaba.fastjson2.JSONWriter;
import com.alibaba.fastjson2.filter.PropertyPreFilter;
import com.alibaba.fastjson2.filter.ValueFilter;
import com.alibaba.fastjson2.writer.ObjectWriter;
import com.alibaba.fastjson2.writer.ObjectWriterProvider;

/** Preserves integral identities at the HTTP JSON boundary without changing business values. */
public final class HttpJsonSerializer {

    private static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;

    private static final ObjectWriter<Long> LONG_WRITER =
        (writer, value, fieldName, fieldType, features) -> writeLong(writer, (Long) value);

    // Bean field writers can bypass a registered numeric writer, including primitive long fields.
    private static final ValueFilter LONG_VALUE_FILTER = (object, name, value) ->
        value instanceof Long number && isUnsafe(number) ? number.toString() : value;

    // This provider is private to HTTP output. JSONFactory's default provider is never modified.
    private static final ObjectWriterProvider HTTP_WRITERS = createHttpWriters();

    private HttpJsonSerializer() {
    }

    public static String toJSONString(Object value, PropertyPreFilter propertyPreFilter) {
        JSONWriter.Context context = new JSONWriter.Context(
            HTTP_WRITERS, JSONWriter.Feature.WriteMapNullValue);
        context.setValueFilter(LONG_VALUE_FILTER);
        if (propertyPreFilter != null) {
            context.setPropertyPreFilter(propertyPreFilter);
        }
        try (JSONWriter writer = JSONWriter.of(context)) {
            writer.writeAny(value);
            return writer.toString();
        }
    }

    private static ObjectWriterProvider createHttpWriters() {
        ObjectWriterProvider provider = new ObjectWriterProvider();
        provider.register(Long.class, LONG_WRITER);
        provider.register(long.class, LONG_WRITER);
        // Fastjson's boxed-array writer otherwise emits long elements directly as JSON numbers.
        provider.register(Long[].class, (writer, value, fieldName, fieldType, features) -> {
            writer.startArray();
            Long[] numbers = (Long[]) value;
            for (int index = 0; index < numbers.length; index++) {
                if (index > 0) {
                    writer.writeComma();
                }
                writeLong(writer, numbers[index]);
            }
            writer.endArray();
        });
        return provider;
    }

    private static void writeLong(JSONWriter writer, Long value) {
        if (value == null) {
            writer.writeNull();
        } else if (isUnsafe(value)) {
            writer.writeString(value.toString());
        } else {
            writer.writeInt64(value);
        }
    }

    private static boolean isUnsafe(long value) {
        return value > MAX_SAFE_INTEGER || value < -MAX_SAFE_INTEGER;
    }
}
