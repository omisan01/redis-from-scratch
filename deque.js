class Deque {
    constructor() {
        this.items = new Map();
        this.head = 0;
        this.tail = 0
    }

    get length() {
        return this.tail - this.head
    }

    pushFront(value) {
        this.head--;
        this.items.set(this.head, value)
        return this.length
    }

    pushBack(value) {
        this.items.set(this.tail, value)
        this.tail++;
        return this.length
    }

    popFront() {
        if (this.length === 0) return undefined;
        const value = this.items.get(this.head);
        this.items.delete(this.head)
        this.head++;
        return value
    }

    popBack() {
        if (this.length === 0) return undefined;
        this.tail--
        const value = this.items.get(this.tail);
        this.items.delete(this.tail)
        return value
    }

    range(start, stop) {
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(stop)) {
            throw new TypeError("Range indexes must be safe integers");
        }
        const len = this.length;
        if (start < 0) start += len;
        if (stop < 0) stop += len;
        start = Math.max(start, 0);
        stop = Math.min(stop, len - 1);
        if (start > stop || start >= len || stop < 0) return [];

        const result = [];
        for (let i = start; i <= stop; i++) {
            result.push(this.items.get(this.head + i));
        }
        return result;
    }
}

module.exports = Deque