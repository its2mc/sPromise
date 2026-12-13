export = SwPromise;

// A direct call stays synchronous until an async predicate is reached.
// After that point the remaining handlers run inside a promise continuation.
type Result<Async extends boolean, R> = Async extends true ? Promise<Awaited<R>> : R;
type Keys<T> = unknown extends T ? PropertyKey : T extends object ? keyof T : never;
type At<T, K> = unknown extends T ? unknown : T extends object ? K extends keyof T ? T[K] : never : never;
type Pattern<T> = { [K in Keys<T>]?: At<T, K> };
type Property<K extends PropertyKey, V> = K extends unknown
    ? string extends K ? object : number extends K ? object : symbol extends K ? object : Record<K, V>
    : never;
type Handler<T, R> = (value: T) => R;
// A native .then() call needs one common resolution type for mixed sync/async handlers.
// Keep the precise union for direct calls via the first signature.
type ForThen<R> = [Extract<R, Promise<unknown>>] extends [never] ? R
    : Exclude<R, Promise<unknown>> | Promise<Awaited<R>>;
type Compiled<T, R> = Handler<T, R> & Handler<T, ForThen<R>>;

// R collects matched results. F is tracked separately because the last default wins.
type Builder<T, R, F, Bound extends boolean, Async extends boolean> =
    Cases<T, R, F, Bound, Async> & {
        compile(): Compiled<T, R | Result<Async, F>>;
    } & (Bound extends true ? Switch<R | F> : unknown);

type Add<T, R, F, Bound extends boolean, Async extends boolean, Out> =
    Builder<T, R | Result<Async, Out>, F, Bound, Async>;

interface Cases<T, R, F, Bound extends boolean, Async extends boolean> {
    /** JavaScript loose equality (==). The input retains its original type. */
    case<Out = undefined>(expected: unknown, handler?: Handler<T, Out>): Add<T, R, F, Bound, Async, Out>;
    strictCase<const V, Out = undefined>(expected: V, handler?: Handler<T & V, Out>): Add<T, R, F, Bound, Async, Out>;
    caseGreater<Out = undefined>(limit: unknown, handler?: Handler<T, Out>): Add<T, R, F, Bound, Async, Out>;
    caseLess<Out = undefined>(limit: unknown, handler?: Handler<T, Out>): Add<T, R, F, Bound, Async, Out>;

    /** Check predicates in order. Type guards narrow the matching handler. */
    when<S extends T, Out = undefined>(predicate: (value: T) => value is S,
        handler?: Handler<S, Out>): Add<T, R, F, Bound, Async, Out>;
    when<Out = undefined>(predicate: Handler<T, boolean>,
        handler?: Handler<T, Out>): Add<T, R, F, Bound, Async, Out>;
    when<Out = undefined>(predicate: Handler<T, PromiseLike<boolean>>,
        handler?: Handler<T, Out>): Add<T, R, F, Bound, true, Out>;
    when<Out = undefined>(predicate: Handler<T, boolean | PromiseLike<boolean>>,
        handler?: Handler<T, Out>): Add<T, R, F, Bound, boolean, Out>;

    /** Match every own, enumerable property of a shallow pattern with ===. */
    caseObject<const P extends Pattern<T>, Out = undefined>(
        pattern: P & Record<Exclude<keyof P, Keys<T>>, never>,
        handler?: Handler<T & P, Out>
    ): Add<T, R, F, Bound, Async, Out>;
    /** The key must be present on the input itself, even when the expected value is undefined. */
    caseProperty<K extends Keys<T>, const V extends At<T, K>, Out = undefined>(
        key: K, expected: V, handler?: Handler<T & Property<K, V>, Out>
    ): Add<T, R, F, Bound, Async, Out>;
    default<Out = undefined>(handler?: Handler<T, Out>): Builder<T, R, Out, Bound, Async>;
}

interface Switch<R> {
    switch(): SwPromise<Awaited<R>>;
    switch<Failure = never>(
        onFulfilled: undefined | null,
        onRejected?: Handler<any, Failure> | null
    ): SwPromise<Awaited<R> | Awaited<Failure>>;
    switch<Success, Failure = never>(
        onFulfilled: Handler<Awaited<R>, Success>,
        onRejected?: Handler<any, Failure> | null
    ): SwPromise<Awaited<Success> | Awaited<Failure>>;
}

interface SwPromise<T> extends Cases<T, never, undefined, true, false>, Switch<undefined> {}

declare class SwPromise<T> extends Promise<T> {
    static matcher<T = unknown>(): Builder<T, never, undefined, false, false>;
    static resolve(): SwPromise<void>;
    static resolve<T>(value: T | PromiseLike<T>): SwPromise<Awaited<T>>;
    static reject<T = never>(reason?: any): SwPromise<T>;
    static all<T extends readonly unknown[] | []>(values: T): SwPromise<{ -readonly [K in keyof T]: Awaited<T[K]> }>;
    static all<T>(values: Iterable<T | PromiseLike<T>>): SwPromise<Awaited<T>[]>;
    static race<T extends readonly unknown[] | []>(values: T): SwPromise<Awaited<T[number]>>;
    static race<T>(values: Iterable<T | PromiseLike<T>>): SwPromise<Awaited<T>>;
    static allSettled<T extends readonly unknown[] | []>(values: T):
        SwPromise<{ -readonly [K in keyof T]: PromiseSettledResult<Awaited<T[K]>> }>;
    static allSettled<T>(values: Iterable<T | PromiseLike<T>>): SwPromise<PromiseSettledResult<Awaited<T>>[]>;
    static any<T extends readonly unknown[] | []>(values: T): SwPromise<Awaited<T[number]>>;
    static any<T>(values: Iterable<T | PromiseLike<T>>): SwPromise<Awaited<T>>;

    then<Success = T, Failure = never>(
        onFulfilled?: Handler<T, Success | PromiseLike<Success>> | null,
        onRejected?: Handler<any, Failure | PromiseLike<Failure>> | null
    ): SwPromise<Success | Failure>;
    catch<Failure = never>(onRejected?: Handler<any, Failure | PromiseLike<Failure>> | null): SwPromise<T | Failure>;
    finally(onFinally?: (() => void) | null): SwPromise<T>;
}
