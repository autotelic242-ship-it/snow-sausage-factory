window.V8 = window.V8 || {};

V8.ObjectPool = class ObjectPool {
  constructor(factory, reset, initialSize = 0) {
    this.factory = factory;
    this.reset = reset || (() => {});
    this.free = [];
    this.created = 0;
    for (let i = 0; i < initialSize; i += 1) this.free.push(this.#create());
  }

  #create() {
    this.created += 1;
    return this.factory();
  }

  acquire(values = null) {
    const item = this.free.pop() || this.#create();
    this.reset(item);
    if (values) Object.assign(item, values);
    return item;
  }

  release(item) {
    this.reset(item);
    this.free.push(item);
  }

  stats() {
    return { created: this.created, free: this.free.length };
  }
};
