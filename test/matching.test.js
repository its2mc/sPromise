"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const SwPromise = require("..");

test("invalid patterns and non-boolean predicates fail instead of selecting a case", async () => {
    const match = SwPromise.matcher();
    for (const value of [null, "key", [1], new Date()]) {
        assert.throws(() => match.caseObject(value, assert.fail), TypeError);
    }
    assert.throws(() => match.when(null, assert.fail), TypeError);
    await assert.rejects(SwPromise.resolve(2).when(async () => "false", assert.fail).switch(), TypeError);
    const pattern = Object.assign(Object.create(null), { id: 7 });
    assert.equal(match.caseObject(pattern, x => x.id).compile()({ id: 7 }), 7);
});

test("a promise-like predicate can decline a match and resume at the next rule", async () => {
    const later = { then(resolve) { setImmediate(resolve, false); } };
    const result = SwPromise.resolve({ key: "value" })
        .when(() => later, assert.fail)
        .caseProperty("key", "value", () => 42)
        .switch();
    assert.equal(await result, 42);
});

test("a compiled matcher stays synchronous until it reaches asynchronous work", async () => {
    const classify = SwPromise.matcher()
        .when(n => n === 0, () => "zero")
        .when(async n => n > 0, n => n * 2)
        .default(n => n)
        .compile();

    assert.equal(classify(0), "zero");
    const positive = classify(3);
    assert.equal(typeof positive.then, "function");
    assert.deepEqual(await Promise.all([positive, classify(-1), classify(2)]), [6, -1, 4]);
});

test("predicates run in order and stop after the first successful check", async () => {
    const steps = [];
    const result = await SwPromise.resolve(5)
        .when(async n => {
            await Promise.resolve();
            steps.push("first");
            return n < 0;
        }, assert.fail)
        .when(async n => {
            steps.push("second");
            return n > 0;
        }, async n => n + 1)
        .when(assert.fail, assert.fail)
        .default(assert.fail)
        .switch();

    assert.equal(result, 6);
    assert.deepEqual(steps, ["first", "second"]);
});

test("a failed predicate propagates its error without running the fallback", async () => {
    const error = new Error("check failed");
    const fail = () => { throw error; };
    const check = SwPromise.matcher().when(fail, assert.fail).default(assert.fail).compile();
    assert.throws(() => check(1), error);
    await assert.rejects(SwPromise.resolve(1).when(fail, assert.fail).switch(), error);
    await assert.rejects(SwPromise.resolve(1)
        .when(async () => fail(), assert.fail)
        .default(assert.fail)
        .switch(), error);
});

test("different match types share one ordered list and receive the whole input", async () => {
    const input = { status: 429, retryAfter: 5 };
    const result = await SwPromise.resolve(input)
        .when(async response => response.status >= 500, assert.fail)
        .caseObject({ status: 429 }, response => response)
        .caseProperty("retryAfter", 5, assert.fail)
        .switch();
    assert.equal(result, input);
});

test("object patterns use all enumerable string and symbol keys at registration time", () => {
    const key = Symbol("source");
    const pattern = { type: "event", [key]: 1 };
    Object.defineProperty(pattern, "hidden", { value: true });
    const cases = SwPromise.matcher().caseObject(pattern, event => event.id);
    pattern.type = "changed";
    delete pattern[key];
    const readId = cases.compile();

    assert.equal(readId({ type: "event", [key]: 1, id: 9 }), 9);
    assert.equal(readId({ type: "event", [key]: "1", id: 9 }), undefined);
    assert.equal(readId({ type: "changed", [key]: 1, id: 9 }), undefined);
});

test("object matching compares nested values by identity", async () => {
    const owner = { id: 7 };
    const result = await SwPromise.resolve({ owner })
        .caseObject({ owner: { id: 7 } }, assert.fail)
        .caseObject({ owner }, value => value.owner)
        .switch();
    assert.equal(result, owner);
});

test("missing and inherited properties differ from own properties set to undefined", () => {
    const byObject = SwPromise.matcher().caseObject({ label: undefined }, () => true).compile();
    const byKey = SwPromise.matcher().caseProperty("label", undefined, () => true).compile();
    for (const match of [byObject, byKey]) {
        assert.equal(match({ label: undefined }), true);
        assert.equal(match({}), undefined);
        assert.equal(match(Object.create({ label: undefined })), undefined);
    }
});

test("property cases support symbol keys and objects without a prototype", async () => {
    const key = Symbol("enabled");
    const item = Object.create(null);
    item[key] = false;
    const result = await SwPromise.resolve(item)
        .caseProperty(key, 0, assert.fail)
        .caseProperty(key, false, value => value)
        .switch();
    assert.equal(result, item);
});

test("object and property checks skip nullish and primitive inputs", () => {
    const match = SwPromise.matcher()
        .caseObject({ length: 1 }, assert.fail)
        .caseProperty("length", 1, assert.fail)
        .default(() => "skipped")
        .compile();
    for (const value of [null, undefined, "x", 0, false, Symbol("x")]) {
        assert.equal(match(value), "skipped");
    }
});

test("property access failures reject the switch", async () => {
    const error = new Error("unavailable");
    const input = { get status() { throw error; } };
    await assert.rejects(SwPromise.resolve(input)
        .caseProperty("status", 200, assert.fail)
        .switch(), error);
});
