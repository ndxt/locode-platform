package net.locode.platform.dde.engine.bizopt.logic;

import com.centit.support.common.ObjectException;

import net.locode.platform.dde.model.BizModel;
import net.locode.platform.framework.common.I18nSupport;
import net.locode.platform.framework.common.ImmutableResponseData;
import net.locode.platform.framework.common.ResponseData;
import net.locode.platform.framework.common.ResponseSingleData;

import org.graalvm.polyglot.Value;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Copies script data while its context is open, retaining shared references within one invocation. */
final class ScriptDataSnapshot {
    private final Map<Value, Object> guestCopies = new HashMap<>();
    private final Map<Object, Object> hostCopies = new IdentityHashMap<>();

    Object detach(Object value) {
        if (value == null || value instanceof String || value instanceof Number
                || value instanceof Boolean || value instanceof Character) {
            return value;
        }

        Value scriptValue = value instanceof Value polyglotValue ? polyglotValue : Value.asValue(value);
        if (!scriptValue.isHostObject()) {
            return detachGuest(scriptValue);
        }

        Object hostValue = scriptValue.asHostObject();
        if (hostCopies.containsKey(hostValue)) {
            return hostCopies.get(hostValue);
        }
        hostCopies.put(hostValue, hostValue);
        if (hostValue instanceof Map<?, ?> map) {
            return detachMap(map);
        }
        if (hostValue instanceof List<?> list) {
            return detachList(list);
        }
        if (hostValue instanceof Object[] array) {
            for (int i = 0; i < array.length; i++) {
                array[i] = detach(array[i]);
            }
        } else if (hostValue instanceof ResponseData response) {
            Object data = detach(response.getData());
            if (data != response.getData()) {
                if (response instanceof ResponseSingleData mutableResponse) {
                    mutableResponse.setData(data);
                } else {
                    ResponseData copy = new ImmutableResponseData(response.getCode(), response.getMessage(), data);
                    hostCopies.put(hostValue, copy);
                    return copy;
                }
            }
        }
        return hostValue;
    }

    @SuppressWarnings("unchecked")
    void detachModel(BizModel model) {
        detach(model.getBizData());
        model.restoreStackData((Map<String, Object>) detach(model.getStackData()));
        model.getOptResult().setResultObject(detach(model.getOptResult().getResultObject()));
        model.getOptResult().mapStepResponses(response -> (ResponseData) detach(response));
    }

    private Object detachGuest(Value value) {
        if (value.isNull()) {
            return null;
        }
        if (value.isHostObject()) {
            return detach(value.asHostObject());
        }
        if (value.isBoolean()) {
            return value.asBoolean();
        }
        if (value.isString()) {
            return value.asString();
        }
        if (value.isNumber()) {
            return value.as(Number.class);
        }
        if (value.canExecute() || value.canInstantiate()) {
            throw notData();
        }
        if (guestCopies.containsKey(value)) {
            return guestCopies.get(value);
        }
        if (value.isInstant()) {
            Date date = Date.from(value.asInstant());
            guestCopies.put(value, date);
            return date;
        }
        if (value.hasArrayElements()) {
            if (value.getArraySize() > Integer.MAX_VALUE) {
                throw notData();
            }
            List<Object> copy = new ArrayList<>();
            guestCopies.put(value, copy);
            for (long i = 0; i < value.getArraySize(); i++) {
                copy.add(detachGuest(value.getArrayElement(i)));
            }
            return copy;
        }
        if (value.hasMembers() && !value.hasHashEntries()) {
            Map<String, Object> copy = new LinkedHashMap<>();
            guestCopies.put(value, copy);
            for (String key : value.getMemberKeys()) {
                copy.put(key, detachGuest(value.getMember(key)));
            }
            return copy;
        }
        throw notData();
    }

    @SuppressWarnings("unchecked")
    private Object detachMap(Map<?, ?> source) {
        Map<Object, Object> target = (Map<Object, Object>) source;
        for (Map.Entry<?, ?> entry : source.entrySet()) {
            Object previous = entry.getValue();
            Object detached = detach(previous);
            if (previous != detached) {
                try {
                    target.put(entry.getKey(), detached);
                } catch (UnsupportedOperationException ex) {
                    target = new LinkedHashMap<>(target);
                    hostCopies.put(source, target);
                    target.put(entry.getKey(), detached);
                }
            }
        }
        return target;
    }

    @SuppressWarnings("unchecked")
    private Object detachList(List<?> source) {
        List<Object> target = (List<Object>) source;
        for (int i = 0; i < source.size(); i++) {
            Object previous = source.get(i);
            Object detached = detach(previous);
            if (previous != detached) {
                try {
                    target.set(i, detached);
                } catch (UnsupportedOperationException ex) {
                    target = new ArrayList<>(target);
                    hostCopies.put(source, target);
                    target.set(i, detached);
                }
            }
        }
        return target;
    }

    private ObjectException notData() {
        return new ObjectException(ObjectException.DATA_VALIDATE_ERROR,
                I18nSupport.getMessage("dde.614.script_value_not_data"));
    }
}
