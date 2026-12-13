/* 
 * This work has been done by Phillip Ochola Makanyengo
 * Email: its2uraps@gmail.com
 *
 * This work uses open source code and libraries and 
 * can therefore be replicated unless certain portions
 * are stated otherwise. 
 *
 * Please refer to the author when using the code.
 * 
 * Copyright (c) [2019], [Phillip Ochola Mak'Anyengo] <[its2uraps@gmail.com]>
 * 
 * Permission to use, copy, modify, and/or distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 * 
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
 * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
 * ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
 * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
 * OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 *
 */

"use strict";

// Keep the original loose comparison opt-in via .case().
const looseEqual = (value, expected) => value == expected;
const strictEqual = (value, expected) => value === expected;
const greater = (value, limit) => value > limit;
const less = (value, limit) => value < limit;
const check = (value, predicate) => predicate(value);
const noop = () => {};

function matchesProperties(value, entries) {
    if (value === null || typeof value !== "object") return false;
    for (const [key, expected] of entries) {
        if (!Object.prototype.hasOwnProperty.call(value, key) || value[key] !== expected) return false;
    }
    return true;
}

class Matcher {
    #last;
    #fallback;

    constructor(last, fallback = noop) {
        this.#last = last;
        this.#fallback = fallback;
    }

    _branch(last, fallback) {
        return new Matcher(last, fallback);
    }

    #add(matches, expected, handler = noop) {
        // Immutable branches share their prefix without copying an array on every addition.
        return this._branch({ matches, expected, handler, previous: this.#last }, this.#fallback);
    }

    case(expected, handler) {
        return this.#add(looseEqual, expected, handler);
    }

    strictCase(expected, handler) {
        return this.#add(strictEqual, expected, handler);
    }

    caseGreater(limit, handler) {
        return this.#add(greater, limit, handler);
    }

    caseLess(limit, handler) {
        return this.#add(less, limit, handler);
    }

    when(predicate, handler) {
        if (typeof predicate !== "function") throw new TypeError("Expected a predicate function");
        return this.#add(check, predicate, handler);
    }

    caseObject(pattern, handler) {
        const prototype = pattern && typeof pattern === "object" ? Object.getPrototypeOf(pattern) : undefined;
        if (prototype !== Object.prototype && prototype !== null) {
            throw new TypeError("Expected a plain object pattern");
        }
        const entries = Reflect.ownKeys(pattern)
            .filter(key => Object.prototype.propertyIsEnumerable.call(pattern, key))
            .map(key => [key, pattern[key]]);
        return this.#add(matchesProperties, entries, handler);
    }

    caseProperty(key, expected, handler) {
        return this.#add(matchesProperties, [[key, expected]], handler);
    }

    default(handler = noop) {
        return this._branch(this.#last, handler);
    }

    compile() {
        const cases = [];
        for (let rule = this.#last; rule; rule = rule.previous) cases.push(rule);
        cases.reverse();
        const fallback = this.#fallback;
        function dispatch(value, start) {
            for (let i = start; i < cases.length; i++) {
                const { matches, expected, handler } = cases[i];
                const matched = matches(value, expected);
                if (matched === true) return handler(value);
                if (matched === false) continue;

                // Resume only after this predicate settles. Later checks may have side effects.
                return Promise.resolve(matched).then(ok => {
                    if (typeof ok !== "boolean") throw new TypeError("A predicate must return a boolean");
                    return ok ? handler(value) : dispatch(value, i + 1);
                });
            }
            return fallback(value);
        }
        return value => dispatch(value, 0);
    }
}

class PendingSwitch extends Matcher {
    #source;

    constructor(source, last, fallback) {
        super(last, fallback);
        this.#source = source;
    }

    _branch(last, fallback) {
        return new PendingSwitch(this.#source, last, fallback);
    }

    switch(onFulfilled, onRejected) {
        const result = this.#source.then(this.compile());
        if (onFulfilled === undefined && onRejected === undefined) return result;
        return result.then(onFulfilled, onRejected);
    }
}

// The promise itself holds no cases. Each branch gets its own registrations.
class SwPromise extends Promise {
    static matcher() {
        return new Matcher();
    }

    case(expected, handler) {
        return new PendingSwitch(this).case(expected, handler);
    }

    strictCase(expected, handler) {
        return new PendingSwitch(this).strictCase(expected, handler);
    }

    caseGreater(limit, handler) {
        return new PendingSwitch(this).caseGreater(limit, handler);
    }

    caseLess(limit, handler) {
        return new PendingSwitch(this).caseLess(limit, handler);
    }

    when(predicate, handler) {
        return new PendingSwitch(this).when(predicate, handler);
    }

    caseObject(pattern, handler) {
        return new PendingSwitch(this).caseObject(pattern, handler);
    }

    caseProperty(key, expected, handler) {
        return new PendingSwitch(this).caseProperty(key, expected, handler);
    }

    default(handler) {
        return new PendingSwitch(this).default(handler);
    }

    switch(onFulfilled, onRejected) {
        return new PendingSwitch(this).switch(onFulfilled, onRejected);
    }
}

module.exports = SwPromise;
