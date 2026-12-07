const { lrange } = require("../store");

const lrangeHandler = (commandArgs) => {
    const key = commandArgs[0].toString("utf8");

    const start = Number(commandArgs[1].toString("utf8"));
    const stop = Number(commandArgs[2].toString("utf8"));

    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(stop)) {
        return {
            type: "error",
            value: "ERR value is not an integer or out of range"
        };
    }

    const values = lrange(key, start, stop);

    return {
        type: "array",
        value: values
    };
};

module.exports = lrangeHandler;