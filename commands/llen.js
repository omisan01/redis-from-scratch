const { llen } = require("../store");

const llenHandler = (commandArgs) => {
    const key = commandArgs[0].toString("utf8");

    const length = llen(key);

    return {
        type: "integer",
        value: length
    };
};

module.exports = llenHandler;