# SwPromise

Route a value to the first matching handler. Use the same rules in a native
promise chain, in a SwPromise chain, or as an ordinary JavaScript function.
SwPromise includes TypeScript declarations and has no runtime dependencies.

## Try the v2 beta

The package name stays `@its2uraps/swpromise`. The examples below use the
v2 API. The 1.x release lacks the new matcher and types.
From this checkout, run `node examples/routing.js` without installing anything.
After the beta is published, install it with `npm install @its2uraps/swpromise@beta`.

```js
const SwPromise = require("@its2uraps/swpromise");

const route = SwPromise.matcher()
    .caseObject({ status: 503, method: "GET" }, () => "retry")
    .caseProperty("status", 429, () => "wait")
    .when(r => r.status >= 500, () => "investigate")
    .default(() => "continue")
    .compile();

console.log(route({ status: 503, method: "GET" }));  // retry
console.log(route({ status: 503, method: "POST" })); // investigate
Promise.resolve({ status: 429 }).then(route).then(console.log); // wait
```

The first and third rules both accept a GET that returns 503. Only the first
runs. These handlers classify a response. Your application decides what to do
with the result.

For a single local decision, a regular `switch` or `if` is often simpler.
A compiled matcher is useful when several callers need the same ordered rules.
See [the Mongoose example](examples/mongoose.js) for use with a query's own promise.

## Branch inside a chain

```js
const SwPromise = require("@its2uraps/swpromise");

SwPromise.resolve(Promise.resolve(3))
    .strictCase("3", () => "a string")
    .caseGreater(1, count => `${count} matches`)
    .strictCase(1, () => "one match")
    .default(() => "no matches")
    .switch()
    .then(console.log) // 3 matches
    .catch(console.error);
```

Start with `SwPromise.resolve(valueOrPromise)` or `new SwPromise(executor)`.
Each registration returns a new builder. Keep chaining, or save the returned
builder to extend it in different ways. Call `.switch()` on the completed
branch before using `await`, `.then()`, `.catch()` or `.finally()`. The result
is another SwPromise, so you can branch again.

## Matching rules

| Registration | Test against the input |
| --- | --- |
| `.strictCase(expected, handler)` | `value === expected`, including object identity |
| `.case(expected, handler)` | `value == expected`, with JavaScript coercion |
| `.caseGreater(limit, handler)` | `value > limit` |
| `.caseLess(limit, handler)` | `value < limit` |
| `.when(predicate, handler)` | The predicate returns `true` or resolves to `true` |
| `.caseProperty(key, expected, handler)` | An own property with this key exists and its value is strictly equal to `expected` |
| `.caseObject(pattern, handler)` | All enumerable own keys in a plain object pattern match own properties by strict equality |
| `.default(handler)` | No case matched, even if the case list is empty |

- Prefer `.strictCase()` for the equality rules of a JavaScript `switch`.
  A loose case can match several inputs, for example `0 == false`.
- Evaluation stops at the first match. Each handler receives the whole input.
  Use an arrow function or a bound method if you need a particular `this`.
  An omitted handler, a missing return or a miss without a default produces
  `undefined`. The last default on a branch wins.
- Property checks skip primitives and null. Symbol keys work. A missing property
  differs from one set to `undefined`. Extra fields are allowed. Object patterns
  capture their values when registered and compare nested objects by reference.
  Use `.when(x => x.user?.active === true, handler)` for a nested check.

## Async predicates and errors

```js
const SwPromise = require("@its2uraps/swpromise");

function assignQueue(job, hasCapacity) {
    return SwPromise.resolve(job)
        .caseProperty("cancelled", true, () => "skip")
        .when(async j => hasCapacity(j.region), () => "local")
        .default(() => "overflow")
        .switch();
}

assignQueue({ region: "seoul" }, async () => false).then(console.log); // overflow
```

Predicates must return a boolean or a promise-like value resolving to a boolean.
Checks run in order. If a check rejects, matching stops and the error propagates.
A direct call to a compiled matcher stays synchronous until it reaches an async
predicate or returns an async handler's result. Use `await` for either form.

A rejected source skips all cases. In a promise chain, thrown errors and rejected
handlers reach `.catch()`. Calling `.switch(onFulfilled, onRejected)` is equivalent
to `.switch().then(onFulfilled, onRejected)`. To catch an exception thrown by
`onFulfilled` itself, add a subsequent `.catch()`.

## TypeScript

Use TypeScript 5 or newer with the ES2020 library or later. Use the default
import with ES module interop, or `import SwPromise = require("@its2uraps/swpromise")`
in CommonJS. No separate types package is needed.

```ts
import SwPromise from "@its2uraps/swpromise";

type Job = { state: "done"; id: number } | { state: "failed"; error: string };

const describe = SwPromise.matcher<Job>()
    .caseObject({ state: "failed" }, job => job.error)
    .caseProperty("state", "done", job => job.id)
    .default(() => null)
    .compile();

const result = describe({ state: "done", id: 7 }); // string | number | null
```

Type guards in `.when()` narrow the handler input too. A switch without a
default includes `undefined` in its result type. There is no exhaustiveness
check. Keep `strictNullChecks` enabled to see missing outcomes.

## Migrating from 1.x

- The exported class is now called `SwPromise`. The CommonJS export and package
  path are unchanged. Existing local import names still work.
- Registrations are immutable. Replace `source.case(1, handle); source.switch()`
  with `source.case(1, handle).switch()`. This also applies when adding to a
  saved builder.
- `.switch()` now resolves to the selected handler's result. If you supply a
  success callback, its return value becomes the next result. Return asynchronous
  work so that the chain waits for it.
- `.catch()` follows native promise behavior. Previously ignored errors can
  surface as rejections. The constructor requires a valid executor.
- Range comparisons put the fulfilled value on the left. If you relied on the
  reversed comparisons in the original code, swap `.caseGreater()` and `.caseLess()`.
- Falsy keys such as `false`, `""`, `null` and `undefined` now register. The
  default runs on a miss. Handlers receive the fulfilled value.

## Development

Use `npm install` and `npm test` to run the runtime and strict TypeScript tests.
For JavaScript tests only, use `node --test`. This checkout was verified on Node 22.

```sh
npm run bench:memory
npm run bench:memory -- native
```

To compare another checkout, run `node benchmark/memory.js ../other/index.js`.
The benchmark reports the median change in JavaScript heap usage after garbage
collection across three fresh processes per scenario. It holds either 100,000
settled promises or 4,000 sources or results whose handlers each captured an
array of 2,048 numbers. Weak references track how many arrays survive.

Results vary with the runtime and exclude peak memory. A pending switch needs
its handlers until the input settles. Saving a builder or compiled function
keeps its handlers available for reuse.

