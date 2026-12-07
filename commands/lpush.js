
const { lpush } = require("../store");

const lpushHandler = (commandArgs) => {
    if (commandArgs.length < 2) {
        return {
            type: "error",
            value: "ERR wrong number of arguments for 'lpush' command"
        };
    }

    const key = commandArgs[0].toString("utf8");
    const values = commandArgs.slice(1);

    const length = lpush(key, ...values);

    return {
        type: "integer",
        value: length
    };
};

module.exports = lpushHandler;
