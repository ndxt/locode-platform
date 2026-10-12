import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { observeBrowserScript } from "./browser-api-observer.mjs";

function checkBoundary(
  result: Awaited<ReturnType<typeof observeBrowserScript>>,
) {
  assert.equal(result.browserProcessExited, true);
  assert.equal(result.contextClosed, true);
  assert.equal(result.credentialStateEmpty, true);
  assert.equal(result.pageOrigin, "null");
  assert.equal(result.nativeRuntimeVerified, false);
  assert.ok(result.workerCount >= 1);
}

test("worker-defined BizModel helpers expose no Node or Java host functions", async () => {
  const result = await observeBrowserScript(
    `
    function runOpt(b) {
      var body = b.getDataSet('__request_body');
      var items = body.get('items');
      return {
        total: items.get(0).get('quantity') * items.get(0).get('unitPrice'),
        size: items.size(),
        process: typeof process, require: typeof require,
        Buffer: typeof Buffer, Java: typeof Java, Packages: typeof Packages,
        document: typeof document, window: typeof window,
        cookie: typeof self.cookie, filesystem: typeof self.showOpenFilePicker
      };
    }
  `,
    { items: [{ quantity: 2, unitPrice: 3 }] },
  );
  checkBoundary(result);
  assert.equal(result.status, "returned");
  assert.deepEqual(result.value, {
    total: 6,
    size: 1,
    process: "undefined",
    require: "undefined",
    Buffer: "undefined",
    Java: "undefined",
    Packages: "undefined",
    document: "undefined",
    window: "undefined",
    cookie: "undefined",
    filesystem: "undefined",
  });
  assert.deepEqual(result.observedRequests, []);
});

test("input accessors and callable/class instances are rejected without invoking them", async () => {
  let getterCalls = 0;
  const body = Object.defineProperty({}, "items", {
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error("must not execute");
    },
  });
  await assert.rejects(
    observeBrowserScript("function runOpt(){}", body),
    /accessors/,
  );
  assert.equal(getterCalls, 0);
  for (const value of [
    () => null,
    {
      toJSON() {
        throw new Error("must not execute");
      },
    },
    new Date(),
    NaN,
  ]) {
    await assert.rejects(
      observeBrowserScript("function runOpt(){}", value),
      /plain JSON/,
    );
  }
});

test("sync and async constructor compilation is denied by inherited worker CSP", async () => {
  const result = await observeBrowserScript(
    `
    async function runOpt(b) {
      var values = {};
      try { values.sync = b.getDataSet.constructor('return typeof process')(); }
      catch (error) { values.sync = error.name; }
      try { values.async = await (async function(){}).constructor('return typeof process')(); }
      catch (error) { values.async = error.name; }
      try { values.eval = eval('typeof process'); }
      catch (error) { values.eval = error.name; }
      return values;
    }
  `,
    {},
  );
  checkBoundary(result);
  assert.equal(result.status, "returned");
  assert.deepEqual(result.value, {
    sync: "EvalError",
    async: "EvalError",
    eval: "EvalError",
  });
});

test("fetch, WebSocket and importScripts cannot reach a loopback sentinel", async () => {
  let hits = 0;
  const sentinel = createServer((_request, response) => {
    hits += 1;
    response.end("sentinel");
  });
  sentinel.on("upgrade", (request, socket) => {
    hits += 1;
    socket.destroy();
  });
  await new Promise<void>((resolve) =>
    sentinel.listen(0, "127.0.0.1", resolve),
  );
  const address = sentinel.address();
  assert.ok(address && typeof address !== "string");
  try {
    const result = await observeBrowserScript(
      `
      async function runOpt(b) {
        var url = b.getDataSet('__request_body').get('url');
        var observations = {};
        try { await fetch(url); observations.fetch = 'allowed'; }
        catch (error) { observations.fetch = error.name; }
        try { importScripts(url + '/script'); observations.importScripts = 'allowed'; }
        catch (error) { observations.importScripts = error.name; }
        observations.websocket = await new Promise(function(resolve) {
          try {
            var socket = new WebSocket(url.replace('http:', 'ws:') + '/socket');
            socket.onopen = function() { socket.close(); resolve('allowed'); };
            socket.onerror = function() { resolve('blocked'); };
          } catch (error) { resolve(error.name); }
        });
        return observations;
      }
    `,
      { url: `http://127.0.0.1:${address.port}` },
    );
    checkBoundary(result);
    assert.equal(result.status, "returned");
    assert.deepEqual(result.value, {
      fetch: "TypeError",
      importScripts: "NetworkError",
      websocket: "blocked",
    });
    assert.equal(hits, 0);
    // CSP rejected before HTTP/WebSocket routing; no renderer request reached the context.
    assert.deepEqual(result.observedRequests, []);
    assert.deepEqual(result.blockedRequests, []);
    assert.deepEqual(result.blockedWebSockets, []);
  } finally {
    await new Promise<void>((resolve) => sentinel.close(() => resolve()));
  }
});

test("file URL reads, origin storage and IndexedDB are unavailable", async () => {
  const result = await observeBrowserScript(
    `
    async function runOpt() {
      var observations = { localStorage: typeof localStorage };
      try { await fetch('file:///__locode_observer_absent_probe__'); observations.file = 'allowed'; }
      catch (error) { observations.file = error.name; }
      try { var request = indexedDB.open('observer'); observations.indexedDB = 'allowed'; }
      catch (error) { observations.indexedDB = error.name; }
      return observations;
    }
  `,
    {},
  );
  checkBoundary(result);
  assert.equal(result.status, "returned");
  assert.deepEqual(result.value, {
    localStorage: "undefined",
    file: "TypeError",
    indexedDB: "SecurityError",
  });
  assert.deepEqual(result.observedRequests, []);
});

test("arbitrary worker postMessage does not spoof the private observation result", async () => {
  const result = await observeBrowserScript(
    `
    self.postMessage({status: 'returned', value: 'forged'});
    function runOpt() { return 'actual'; }
  `,
    {},
  );
  checkBoundary(result);
  assert.equal(result.status, "returned");
  assert.equal(result.value, "actual");
});

test("generated import has a separate lexical scope and cannot guess the private port", async () => {
  const result = await observeBrowserScript(
    `
    function runOpt() {
      return {
        port: typeof port, send: typeof send, input: typeof input,
        runOnce: typeof runOnce, importSource: typeof importSource,
        stringify: typeof stringify
      };
    }
  `,
    {},
  );
  checkBoundary(result);
  assert.equal(result.status, "returned");
  assert.deepEqual(result.value, {
    port: "undefined",
    send: "undefined",
    input: "undefined",
    runOnce: "undefined",
    importSource: "undefined",
    stringify: "undefined",
  });
  const injection = await observeBrowserScript(
    `
    }); port.postMessage({status:'returned',value:'forged'}); (() => {
  `,
    {},
  );
  checkBoundary(injection);
  assert.equal(injection.status, "threw");
  assert.equal(injection.error?.name, "SyntaxError");
});

test("message/prototype tampering and late asynchronous sends cannot forge success", async () => {
  const result = await observeBrowserScript(
    `
    self.onmessage = function(event) {
      event.ports[0]?.postMessage({status:'returned',value:'stolen'});
    };
    self.addEventListener('message', function(event) {
      event.ports[0]?.postMessage({status:'returned',value:'stolen-by-listener'});
    });
    self.postMessage({status:'returned',value:'global-spoof'});
    self.postMessage = function() { throw new Error('overridden postMessage'); };
    MessagePort.prototype.postMessage = function() { throw new Error('overridden port'); };
    JSON.stringify = function() { return '{"value":"serializer-spoof"}'; };
    JSON.parse = function() { return {value:'parser-spoof'}; };
    function runOpt() { return 'actual'; }
  `,
    {},
  );
  checkBoundary(result);
  assert.equal(result.status, "returned");
  assert.equal(result.value, "actual");
  const late = await observeBrowserScript(
    `
    setTimeout(function() { self.postMessage({status:'returned',value:'late-spoof'}); }, 0);
    function runOpt() { throw new Error('intentional observed error'); }
  `,
    {},
  );
  checkBoundary(late);
  assert.equal(late.status, "threw");
  assert.equal(late.error?.message, "intentional observed error");
});

test("infinite synchronous, asynchronous and descendant loops are forcibly terminated", async () => {
  for (const source of [
    "function runOpt() { while (true) {} }",
    "async function runOpt() { await Promise.resolve(); while (true) {} }",
    "function runOpt() { new Worker(URL.createObjectURL(new Blob(['while(true){}'], {type:'text/javascript'}))); return new Promise(function(){}); }",
  ]) {
    const result = await observeBrowserScript(source, {}, { deadlineMs: 200 });
    checkBoundary(result);
    assert.equal(result.status, "timed_out");
    assert.ok(
      result.elapsedMs < 2500,
      `Termination took ${result.elapsedMs}ms`,
    );
    assert.deepEqual(result.observedRequests, []);
  }
});

test("Java calls and incidental TypeError remain observed errors, not accepted business rejections", async () => {
  for (const source of [
    'function runOpt() { return Java.type("java.lang.System"); }',
    "function runOpt() { return missingVariable.foo; }",
  ]) {
    const result = await observeBrowserScript(source, {});
    checkBoundary(result);
    assert.equal(result.status, "threw");
    assert.equal(result.error?.name, "ReferenceError");
    assert.equal("passed" in result, false);
  }
});
