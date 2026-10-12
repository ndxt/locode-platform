package net.locode.platform.dde.engine.bizopt.logic;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.oracle.truffle.js.scriptengine.GraalJSScriptEngine;

import net.locode.platform.dde.model.BizModel;
import net.locode.platform.dde.model.DataOptContext;
import net.locode.platform.dde.model.OptNode;

import org.graalvm.polyglot.Context;
import org.graalvm.polyglot.Engine;
import org.graalvm.polyglot.EnvironmentAccess;
import org.graalvm.polyglot.HostAccess;
import org.graalvm.polyglot.PolyglotAccess;
import org.graalvm.polyglot.io.IOAccess;

import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** Test-only observation of reviewed pure calculations; this is not the production access policy. */
final class FrozenQuoteNativeObserver implements AutoCloseable {
    static final String FIXTURE_PROBE = "function runOpt(bizModel) { var b = bizModel.getDataSet('__request_body'); "
        + "var a = b.get('items'); return {size:a.size(), price:a.get(0).get('unitPrice'), "
        + "arrayIsArray:Array.isArray(a), length:a.length, getType:typeof a.get}; }";
    static final String CLASS_PROBE = "function runOpt(bizModel) { return Java.type('java.lang.System'); }";
    static final String NETWORK_PROBE = "function runOpt(bizModel) { return Java.type('java.net.URL'); }";
    static final String REFLECTION_PROBE = "function runOpt(bizModel) { return bizModel.getClass(); }";
    static final String LOOP_PROBE = "function runOpt(bizModel) { while (true) {} }";
    static final String NUMBER_TYPE_PROBE = "function runOpt(bizModel) { var b = bizModel.getDataSet('__request_body'); "
        + "function inspect(v) { return {type:typeof v, numberString:String(Number(v)), "
        + "numberFinite:isFinite(Number(v)), stringValue:String(v), doubleValueType:typeof v.doubleValue, "
        + "doubleValue:typeof v.doubleValue === 'function' ? v.doubleValue() : null}; } "
        + "return {decimal:inspect(b.get('decimal')), integer:inspect(b.get('integer'))}; }";

    // All ten frozen sources were inspected in full before adding their exact UTF-8 digests here.
    private static final Set<String> REVIEWED_FROZEN_SCRIPTS = Set.of(
        "f1bb40bf4734b891ae11b97a7d2a32770edc355f456a5d0c15aecb45722eab3b",
        "c2efee861c8992772b4207e7d68a7578b5161e31124b85f0e025d35887ad386c",
        "0da26eebb50075dcf1f6eb06fa9ecd8f8f634c8a462635039d639ee06b744810",
        "7c7cb7ad9110b15ed2a8d811459895d78d5f9c7548a680b3d8f2009c8339d43d",
        "a7e2c0dd661eb44e471f5997d9df85a58002cc75972ab73b40cc6ecec29c1d77",
        "e402a2097434d10b3cd4562a6d0b7d262a0f1c016d9b39d7c53f5dcd9162f2e4",
        "012095772ef9abc8291f9dc7e6214cee308169888dd805bf07552278211db2aa",
        "79f10ca4d64ae78f2174fb1f1990e2f797e7e347ebd2d07e3b1a41f0770f2610",
        "4f7b160912a2efe82513800e4525967b90cb4c06297ad04dd2923d6ccde5f72c",
        "fc6a01d2f02adcad4fb6eb64e2364a1837032c824f2e543d6ae992fbbc5fa990");
    private static final Set<String> ALLOWED_SCRIPTS = Stream.concat(REVIEWED_FROZEN_SCRIPTS.stream(),
        Stream.of(FIXTURE_PROBE, CLASS_PROBE, NETWORK_PROBE, REFLECTION_PROBE, LOOP_PROBE, NUMBER_TYPE_PROBE)
            .map(FrozenQuoteNativeObserver::sha256)).collect(Collectors.toUnmodifiableSet());
    private final Engine engine = Engine.create("js");
    private final HostAccess hostAccess;

    FrozenQuoteNativeObserver() throws ReflectiveOperationException {
        this(false);
    }

    FrozenQuoteNativeObserver(boolean allowReadOnlyNumbers) throws ReflectiveOperationException {
        HostAccess.Builder builder = HostAccess.newBuilder(HostAccess.NONE)
            .allowAccess(BizModel.class.getMethod("getDataSet", String.class))
            .allowAccess(JSONObject.class.getMethod("get", Object.class))
            .allowAccess(JSONObject.class.getMethod("get", String.class))
            .allowAccess(JSONArray.class.getMethod("get", int.class))
            .allowAccess(JSONArray.class.getMethod("size"))
            .allowListAccess(true);
        if (allowReadOnlyNumbers) {
            // Pure reads of the two JSON parser number types; class lookup and reflection stay denied.
            builder.allowAccess(BigDecimal.class.getMethod("doubleValue"))
                .allowAccess(BigDecimal.class.getMethod("toString"))
                .allowAccess(BigInteger.class.getMethod("doubleValue"))
                .allowAccess(BigInteger.class.getMethod("toString"));
        }
        hostAccess = builder.build();
    }

    JSONObject observe(String source, Object body, long timeoutMillis) throws Exception {
        String digest = sha256(source);
        if (!ALLOWED_SCRIPTS.contains(digest)) {
            throw new IllegalArgumentException("Source is absent from the exact reviewed digest allowlist");
        }
        BizModel model = new BizModel();
        model.putStackData("__request_body", body);
        AtomicReference<Context> context = new AtomicReference<>();
        CountDownLatch contextReady = new CountDownLatch(1);
        List<String> deniedClassLookups = new ArrayList<>();
        RunScriptOperation operation = new RunScriptOperation() {
            @Override
            GraalJSScriptEngine createJavaScriptEngine() {
                GraalJSScriptEngine scriptEngine = GraalJSScriptEngine.create(engine,
                    Context.newBuilder("js")
                        .allowHostAccess(hostAccess)
                        .allowHostClassLookup(name -> {
                            deniedClassLookups.add(name);
                            return false;
                        })
                        .allowHostClassLoading(false)
                        .allowIO(IOAccess.NONE)
                        .allowEnvironmentAccess(EnvironmentAccess.NONE)
                        .allowCreateThread(false)
                        .allowCreateProcess(false)
                        .allowNativeAccess(false)
                        .allowPolyglotAccess(PolyglotAccess.NONE)
                        .useSystemExit(false)
                        .in(InputStream.nullInputStream())
                        .out(OutputStream.nullOutputStream())
                        .err(OutputStream.nullOutputStream()));
                context.set(scriptEngine.getPolyglotContext());
                contextReady.countDown();
                return scriptEngine;
            }
        };
        OptNode node = new OptNode(JSONObject.of("id", "native-observation", "type", "script",
            "name", "native-observation", "callParams", JSONObject.of("scriptType", "js", "scriptText", source)));
        ExecutorService executor = Executors.newSingleThreadExecutor(task -> {
            Thread thread = new Thread(task, "frozen-quote-observer");
            thread.setDaemon(true);
            return thread;
        });
        JSONObject result = JSONObject.of("scriptSha256", digest);
        Future<?> future = executor.submit(() -> {
            operation.runOpt(model, node, new DataOptContext(Locale.CHINA));
            return null;
        });
        try {
            if (!contextReady.await(30, TimeUnit.SECONDS)) {
                // Propagate engine construction failure rather than mislabel it a business rejection.
                future.get(1, TimeUnit.SECONDS);
                throw new IllegalStateException("Restricted context did not become ready");
            }
            try {
                future.get(timeoutMillis, TimeUnit.MILLISECONDS);
                result.put("status", "returned");
                result.put("value", model.getDataSet("native-observation"));
            } catch (ExecutionException failure) {
                Throwable cause = failure.getCause();
                result.put("status", "exception");
                result.put("exceptionClass", cause.getClass().getName());
                result.put("message", cause.getMessage());
                result.put("intentionalBusinessRejectionVerified", false);
            } catch (TimeoutException timeout) {
                context.get().close(true);
                try {
                    future.get(10, TimeUnit.SECONDS);
                } catch (ExecutionException expectedCancellation) {
                    result.put("cancellationExceptionClass", expectedCancellation.getCause().getClass().getName());
                }
                result.put("status", "cancelled_timeout");
            }
        } finally {
            Context current = context.get();
            if (current != null) {
                current.close(true);
            }
            executor.shutdownNow();
            if (!executor.awaitTermination(10, TimeUnit.SECONDS)) {
                throw new IllegalStateException("Observer thread remained live after context cancellation");
            }
        }
        result.put("observerThreadTerminated", true);
        result.put("deniedHostClassLookups", new JSONArray(deniedClassLookups));
        if (!deniedClassLookups.isEmpty()) {
            result.put("status", "sandbox_unsupported");
        }
        return result;
    }

    static String sha256(String value) {
        return sha256(value.getBytes(StandardCharsets.UTF_8));
    }

    static String sha256(byte[] value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value));
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    @Override
    public void close() {
        engine.close();
    }
}
