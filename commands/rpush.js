const { rpush } = require("../store");

const rpushHandler = (commandArgs) => {
    if (commandArgs.length < 2) {
        return {
            type: "error",
            value: "ERR wrong number of arguments for 'rpush' command"
        };
    }

    const key = commandArgs[0].toString("utf8");
    const values = commandArgs.slice(1);

    const length = rpush(key, ...values);

    return {
        type: "integer",
        value: length
    };
};

module.exports = rpushHandler;