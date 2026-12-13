import SwPromise = require("..");
import DefaultImport from "..";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends
    (<T>() => T extends B ? 1 : 2) ? true : false;
type Expect<T extends true> = T;

type Job =
    | { state: "ready"; id: number }
    | { state: "failed"; error: string; retry?: boolean };
declare const job: Promise<Job>;

const handle = SwPromise.matcher<Job>()
    .caseObject({ state: "failed", retry: true }, j => j.error.toUpperCase())
    .caseProperty("state", "ready", j => j.id)
    .default(() => null)
    .compile();
type Direct = Expect<Equal<ReturnType<typeof handle>, string | number | null>>;
const ordinary = job.then(handle);
type Native = Expect<Equal<typeof ordinary, Promise<string | number | null>>>;

const routed = DefaultImport.resolve(job)
    .caseObject({ state: "ready" }, async j => j.id)
    .caseProperty("state", "failed", j => j.error)
    .switch();
type NoDefault = Expect<Equal<typeof routed, SwPromise<number | string | undefined>>>;

const guarded = SwPromise.matcher<number | string>()
    .when((v): v is string => typeof v === "string", v => v.toUpperCase())
    .default(() => false)
    .compile();
type Guarded = Expect<Equal<ReturnType<typeof guarded>, string | boolean>>;

const asyncMatch = SwPromise.matcher<number>()
    .when(async n => n > 0, n => n * 2)
    .default(() => null)
    .compile();
const asyncResult = asyncMatch(1);
type Async = Expect<Equal<typeof asyncResult, Promise<number> | Promise<null>>>;

const mixed = SwPromise.matcher<number>()
    .strictCase(0, () => "zero")
    .when(async n => n > 0, async n => n * 2)
    .compile();
const directMixed = mixed(0);
type Mixed = Expect<Equal<typeof directMixed, string | Promise<number> | Promise<undefined>>>;
const nativeMixed = Promise.resolve(3).then(mixed);
type NativeMixed = Expect<Equal<typeof nativeMixed, Promise<string | number | undefined>>>;

const source = new SwPromise<number>(resolve => resolve(2));
const continued = source.then(n => n + 1).finally(() => {}).catch(() => 0)
    .case("3", n => n * 2)
    .caseLess(0, n => -n)
    .caseGreater(5, n => n)
    .default(() => "replaced")
    .default(() => 0)
    .switch(async n => n.toFixed(1), () => false);
type Continued = Expect<Equal<typeof continued, SwPromise<string | boolean>>>;
const tuple = SwPromise.all([source, Promise.resolve("x")] as const);
type Tuple = Expect<Equal<typeof tuple, SwPromise<[number, string]>>>;

// @ts-expect-error Unknown job property
SwPromise.resolve(job).caseProperty("stats", "ready", () => 1);
// @ts-expect-error Invalid state for this union
SwPromise.matcher<Job>().caseProperty("state", "cancelled", () => 1);
// @ts-expect-error A misspelled pattern key must not pass silently
SwPromise.matcher<Job>().caseObject({ state: "ready", identifer: 1 }, () => 1);
// @ts-expect-error Invalid object field value
SwPromise.matcher<Job>().caseObject({ state: "failed", retry: 1 }, () => 1);
// @ts-expect-error Predicate must produce a boolean
source.when(n => n + 2, () => true);
// @ts-expect-error An unbound matcher has no promise to switch on
SwPromise.matcher<number>().case(2, () => 1).switch();
// @ts-expect-error No default means a result may be undefined
const missing: SwPromise<number> = source.strictCase(2, n => n + 1).switch();
// @ts-expect-error Ready jobs have no error
SwPromise.resolve(job).caseProperty("state", "ready", j => j.error);
declare const key: string;
// @ts-expect-error A dynamic key does not prove the presence of unrelated properties
SwPromise.matcher().caseProperty(key, "value", j => j.unrelated);
declare const keyChoice: "first" | "second";
// @ts-expect-error Matching one of two keys does not prove both are present
SwPromise.matcher().caseProperty(keyChoice, 1, item => item.first + item.second);
