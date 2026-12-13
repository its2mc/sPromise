"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { setImmediate: tick, setTimeout: delay } = require("node:timers/promises");

// Pass "native" for a Promise control, or the path to another checkout's index.js.
const [target = require.resolve(".."), workload] = process.argv.slice(2);
const sizes = { plain: 100_000, source: 4_000, result: 4_000 };

function median(values) {
    return values.sort((a, b) => a - b)[1];
}

function report() {
    console.log(process.version, process.arch, target, "(median of three processes after GC)");
    for (const [name, count] of Object.entries(sizes)) {
        const samples = Array.from({ length: 3 }, () => JSON.parse(execFileSync(process.execPath,
            ["--expose-gc", __filename, target, name], { encoding: "utf8" })));
        const mib = median(samples.map(s => s.bytes)) / 2 ** 20;
        const live = median(samples.map(s => s.live));
        console.log(name, count, mib.toFixed(2), "MiB", live, "captured arrays retained");
    }
}

async function heapUsed() {
    // Drain promise jobs, end the WeakRef creation job and let V8 settle.
    await delay(50);
    global.gc();
    await tick();
    global.gc();
    return process.memoryUsage().heapUsed;
}

async function measure() {
    const P = target === "native" ? Promise : require(path.resolve(target));
    const refs = [];
    let calls = 0;

    function makeHandler(i, width) {
        const payload = Array(width).fill(i);
        refs.push(new WeakRef(payload));
        return () => {
            calls++;
            return payload[0];
        };
    }

    function run(count, width) {
        const held = new Array(count);
        for (let i = 0; i < count; i++) {
            const source = P.resolve(i);
            if (workload === "plain") {
                held[i] = source;
                continue;
            }
            const handler = makeHandler(i, width);
            const result = P === Promise
                ? source.then(value => value === i ? handler() : undefined)
                : source.strictCase(i, handler).switch();
            held[i] = workload === "source" ? source : result;
        }
        return held;
    }

    run(1_000, 8); // Warm up before measuring.
    await tick();
    calls = 0;
    refs.length = 0;
    const before = await heapUsed();
    const held = run(sizes[workload], 2_048);
    const bytes = (await heapUsed()) - before;
    const live = refs.filter(ref => ref.deref() !== undefined).length;
    assert.equal(held.length, sizes[workload]);
    assert.equal(calls, workload === "plain" ? 0 : held.length);
    console.log(JSON.stringify({ bytes, live }));
}

if (workload) measure();
else report();
