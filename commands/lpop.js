const { lpop } = require("../store");

const lpopHandler = (commandArgs) => {
    const key = commandArgs[0].toString("utf8");

    const value = lpop(key);

    if (value === null) {
        return {
            type: "nullBulkString"
        };
    }

    return {
        type: "bulkString",
        value
    };
};

module.exports = lpopHandler;