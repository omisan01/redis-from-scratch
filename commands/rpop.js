const { rpop } = require("../store");

const rpopHandler = (commandArgs) => {
    const key = commandArgs[0].toString("utf8");

    const value = rpop(key);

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

module.exports = rpopHandler;