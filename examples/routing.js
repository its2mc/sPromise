"use strict";

const SwPromise = require("..");

const route = SwPromise.matcher()
    .caseObject({ status: 503, method: "GET" }, () => "retry")
    .caseProperty("status", 429, () => "wait")
    .when(r => r.status >= 500, () => "investigate")
    .default(() => "continue")
    .compile();

for (const response of [
    { method: "GET", status: 503 },
    { method: "POST", status: 503 },
    { method: "GET", status: 429 },
    { method: "GET", status: 200 }
]) {
    console.log(response.method, response.status, "->", route(response));
}
