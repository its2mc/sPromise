"use strict";

const SwPromise = require("..");

const count = new SwPromise(resolve => setImmediate(resolve, 3));

count
    .strictCase(0, () => "No matches")
    .strictCase(1, () => "One match")
    .caseGreater(1, n => `${n} matches`)
    .default(n => { throw new RangeError(`Unexpected count: ${n}`); })
    .switch(message => message.toUpperCase())
    .then(console.log)
    .catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
