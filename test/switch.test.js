"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const SwPromise = require("..");

test("the original constructor and loose/strict example still work", async () => {
    const source = new SwPromise(resolve => setImmediate(resolve, 3));
    const result = source
        .strictCase("3", () => "wrong")
        .case("3", () => "loose")
        .strictCase(3, () => "too late")
        .switch();

    assert.ok(result instanceof SwPromise);
    assert.notEqual(result, source);
    assert.equal(await result, "loose");
    assert.equal(await source, 3);
});

test("the first match stops even comparisons with later cases", async () => {
    const result = await SwPromise.resolve(5)
        .strictCase(5, () => 0)
        .caseLess(Symbol("cannot be ordered"), assert.fail)
        .default(assert.fail)
        .switch();
    assert.equal(result, 0);
});

test("all falsy values can be matched and passed to a handler", async () => {
    for (const value of [false, "", 0, 0n, null, undefined]) {
        const result = await SwPromise.resolve(value)
            .strictCase(value, input => [input])
            .default(assert.fail)
            .switch();
        assert.deepEqual(result, [value]);
    }
    assert.equal(await SwPromise.resolve(0).case(false, () => "equal").switch(), "equal");
    assert.equal(await SwPromise.resolve(NaN).strictCase(NaN, assert.fail).switch(), undefined);
});

test("range cases compare the resolved value with the threshold", async () => {
    function compare(value) {
        return SwPromise.resolve(value)
            .caseGreater(4, () => "above")
            .caseLess(4, () => "below")
            .default(() => "equal")
            .switch();
    }
    assert.equal(await compare(5), "above");
    assert.equal(await compare(3), "below");
    assert.equal(await compare(4), "equal");
    assert.equal(await SwPromise.resolve(-5).caseLess(0, Math.abs).switch(), 5);
});

test("fallback works with or without cases and receives the original value", async () => {
    const source = SwPromise.resolve(2);
    assert.equal(await source.case(1, assert.fail).default(async n => n + 1).switch(), 3);
    assert.equal(await source.default(n => n * 2).switch(), 4);
    assert.equal(await source.case(1, assert.fail).switch(), undefined);
    assert.equal(await source.switch(), undefined);
    assert.equal(await source.case(2).default(assert.fail).switch(), undefined);
});

test("handlers keep closures and explicit bindings without an implicit receiver", async () => {
    const input = { id: 9 };
    const offset = 3;
    function read(value) {
        return this.base + value.id + offset;
    }
    const result = await SwPromise.resolve(input)
        .strictCase({ id: 9 }, assert.fail)
        .strictCase(input, read.bind({ base: 4 }))
        .switch();
    assert.equal(result, 16);
    assert.equal(await SwPromise.resolve(1).case(1, function () { return this; }).switch(), undefined);
});

test("two unfinished switches on one pending promise are independent", async () => {
    let finish;
    const source = new SwPromise(resolve => { finish = resolve; });
    const left = source.case(1, () => "left");
    const right = source.case(1, () => "right");
    const results = Promise.all([left.switch(), right.switch(), source]);
    finish(1);
    assert.deepEqual(await results, ["left", "right", 1]);
});

test("a saved branch can be extended without altering its original cases", async () => {
    const cases = SwPromise.resolve(1).default(() => "before");
    const first = cases.switch();
    const extended = cases.case(1, () => "after");
    assert.equal(await first, "before");
    assert.equal(await cases.switch(), "before");
    assert.equal(await extended.switch(), "after");
});

test("thenables and async callbacks settle before subsequent switches", async () => {
    const steps = [];
    const result = await SwPromise.resolve(Promise.resolve(2))
        .then(x => x + 1)
        .case(3, x => ({ then: resolve => setImmediate(resolve, x * 2) }))
        .switch(async n => {
            steps.push(n);
            return n + 1;
        })
        .finally(() => steps.push("finally"))
        .strictCase(7, async n => n * 2)
        .switch();
    assert.equal(result, 14);
    assert.deepEqual(steps, [6, "finally"]);
});

test("rejected inputs skip cases and can recover through native catch", async () => {
    const error = new Error("source");
    const recovered = SwPromise.reject(error)
        .case(1, assert.fail)
        .default(assert.fail)
        .switch()
        .catch(reason => {
            assert.equal(reason, error);
            return "recovered";
        });
    assert.equal(await recovered.strictCase("recovered", () => true).switch(), true);
});

test("comparison, handler, fallback and callback failures stay in the chain", async () => {
    const error = new Error("failure");
    const fail = () => { throw error; };
    const source = SwPromise.resolve(1);
    await assert.rejects(source.case({ valueOf: fail }, assert.fail).switch(), error);
    await assert.rejects(source.case(1, fail).switch(), error);
    await assert.rejects(source.case(1, async () => fail()).switch(), error);
    await assert.rejects(source.default(fail).switch(), error);
    await assert.rejects(source.switch(fail, () => "should not recover"), error);
    await assert.rejects(source.switch(async () => fail()), error);
});

test("switch accepts a rejection handler for both input and branch failures", async () => {
    const error = new Error("failed");
    const recover = reason => reason.message;
    assert.equal(await SwPromise.reject(error).switch(assert.fail, recover), "failed");
    assert.equal(await SwPromise.resolve(1)
        .case(1, () => Promise.reject(error))
        .switch(undefined, recover), "failed");
    await assert.rejects(SwPromise.reject(error).switch(undefined, reason => {
        throw reason;
    }), error);
});

test("a throwing then getter and a self-referential result reject like native promises", async () => {
    const error = new Error("cannot read then");
    const source = SwPromise.resolve(1);
    const invalid = { get then() { throw error; } };
    await assert.rejects(source.case(1, () => invalid).switch(), error);
    const cycle = source.case(1, () => cycle).switch();
    await assert.rejects(cycle, TypeError);
});

test("one compiled matcher works in independent native promise chains", async () => {
    const cases = SwPromise.matcher()
        .strictCase(0, () => "empty")
        .caseGreater(1, async n => `${n} items`)
        .default(() => "one");
    const describe = cases.compile();
    const extended = cases.strictCase(1, () => "changed").default(() => "new default");
    const results = await Promise.all([0, 1, 2].map(n => Promise.resolve(n).then(describe)));
    assert.deepEqual(results, ["empty", "one", "2 items"]);
    assert.equal(extended.compile()(1), "changed");
    assert.equal(extended.compile()(-1), "new default");
    assert.equal(cases.compile()(1), "one");
    assert.equal(describe(-1), "one");
});

test("the Mongoose example accepts a model without changing its promise implementation", async () => {
    const describeMatches = require("../examples/mongoose");
    const filter = { active: true };
    for (const [count, expected] of [[0, "No matches"], [1, "One match"], [3, "3 matches"]]) {
        const model = {
            countDocuments(query) {
                assert.equal(query, filter);
                return { exec: () => Promise.resolve(count) };
            }
        };
        assert.equal(await describeMatches(model, filter), expected);
    }
});
