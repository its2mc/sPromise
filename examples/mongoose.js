"use strict";

const SwPromise = require("..");

const describeCount = SwPromise.matcher()
    .strictCase(0, () => "No matches")
    .strictCase(1, () => "One match")
    .default(count => `${count} matches`)
    .compile();

// Pass a connected Mongoose model, e.g. describeMatches(User, { active: true }).
module.exports = function describeMatches(Model, filter = {}) {
    return Model.countDocuments(filter).exec().then(describeCount);
};
