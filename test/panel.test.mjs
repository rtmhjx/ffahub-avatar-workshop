import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import panel from "../world/panel.mjs";

const waitFor = async (test) => {
  for (let i = 0; i < 200; i++) {
    if (await test()) return;
    await pause(10);
  }
  assert.fail("Native panel did not reach the expected account scope");
};
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
};

test(
  "late A list cannot reappear after a personal account A → B → A switch",
  {
    skip: !process.env.WORKSHOP_TEST_JSDOM,
    timeout: 15000,
  },
  async (t) => {
    const { JSDOM } = createRequire(import.meta.url)(
      process.env.WORKSHOP_TEST_JSDOM,
    );
    const dom = new JSDOM('<!doctype html><main id="market"></main>', {
      url: "http://native.test/",
      pretendToBeVisual: true,
    });
    const win = dom.window,
      doc = win.document,
      root = doc.querySelector("#market");
    const oldDocument = globalThis.document,
      oldWindow = globalThis.window;
    globalThis.document = doc;
    globalThis.window = win;
    const controller = new win.AbortController();
    t.after(() => {
      controller.abort();
      dom.window.close();
      globalThis.document = oldDocument;
      globalThis.window = oldWindow;
    });
    let owner = "actor-a",
      revision = 1,
      holdNext = true;
    const pending = deferred(),
      started = deferred();
    const author = () => ({
      id: owner,
      name: owner,
      kind: "human",
      role: "member",
    });
    const item = (title) => ({
      id: "p1",
      title,
      description: "合成作品",
      author: author(),
      tags: [],
      worlds: [],
      previewCount: 0,
      coverIndex: 0,
    });
    const context = {
      root,
      language: "zh",
      memo: new Map(),
      signal: controller.signal,
      async invoke(method, args = []) {
        if (method === "marketState")
          return {
            url: "http://market.test/",
            scopeId: "s" + revision,
            user: author(),
          };
        if (method === "scopeId") return "s" + revision;
        if (method === "marketAction") {
          const [, action] = args;
          if (action === "list") {
            if (holdNext) {
              holdNext = false;
              started.resolve();
              return pending.promise;
            }
            return { items: [item("当前结果" + revision)], total: 1 };
          }
          return { items: [], total: 0 };
        }
        return null;
      },
      invokeBinary: () => Promise.resolve(new Blob()),
      ui: {
        sheet: () => {
          const el = doc.createElement("section");
          return { el, body: el };
        },
        msgline: (text) =>
          Object.assign(doc.createElement("p"), { textContent: text }),
        input: () => doc.createElement("input"),
      },
    };
    const mount = panel.panels.market.mount(context);
    await started.promise;
    function signalAccount(next) {
      owner = next;
      revision++;
      win.dispatchEvent(new win.Event("focus"));
      doc.dispatchEvent(new win.Event("visibilitychange"));
    }
    const panelText = () =>
      root.firstElementChild?.shadowRoot?.textContent || "";
    signalAccount("actor-b");
    await waitFor(() => panelText().includes("当前结果2"));
    signalAccount("actor-a");
    await waitFor(() => panelText().includes("当前结果3"));
    pending.resolve({ items: [item("上一个 A 已失效的结果")], total: 1 });
    await mount;
    await pause(30);
    assert.doesNotMatch(panelText(), /已失效的结果/);
    assert.match(panelText(), /当前结果3/);
  },
);

test(
  "legacy review checks stay local and own submissions are never actionable by a reviewer",
  {
    skip: !process.env.WORKSHOP_TEST_JSDOM,
    timeout: 15000,
  },
  async (t) => {
    const { JSDOM } = createRequire(import.meta.url)(
      process.env.WORKSHOP_TEST_JSDOM,
    );
    const dom = new JSDOM("<main></main>", { pretendToBeVisual: true });
    const root = dom.window.document.querySelector("main");
    const user = {
      id: "staff",
      kind: "human",
      role: "reviewer",
      name: "审核员",
    };
    const pending = {
      id: "other",
      author: { id: "creator" },
      title: "旧稿",
      status: "pending",
      previewCount: 0,
    };
    const own = { ...pending, id: "own", author: user };
    const received = [];
    const handle = await panel.panels.market.mount({
      root,
      invoke: async (method, args) => {
        if (method === "marketState") return { user, scopeId: "s" };
        const [, action, body] = args;
        if (action === "queue") return { items: [pending, own], total: 2 };
        if (action === "pack") return body.id === "own" ? own : pending;
        if (action === "review") {
          received.push(body);
          return { ok: true };
        }
        return { items: [], total: 0 };
      },
    });
    t.after(() => {
      handle.unmount();
      dom.window.close();
    });
    const shadow = root.firstElementChild.shadowRoot;
    const q = (selector) => shadow.querySelector(selector);
    q('[data-page="admin"]').click();
    await waitFor(() => q('[data-review="other"]'));
    const blocked = q('[data-review="own"]');
    assert.ok(blocked.disabled);
    // Re-check detail identity even when an old queue entry looks actionable.
    blocked.disabled = false;
    blocked.click();
    await waitFor(() => q('[data-act="review-back"]'));
    assert.equal(q('[data-act="review-reject"]'), null);
    q('[data-act="review-back"]').click();
    await waitFor(() => q('[data-review="other"]'));
    q('[data-review="other"]').click();
    await waitFor(() => q('[data-act="review-approve"]'));
    const approve = q('[data-act="review-approve"]');
    approve.click();
    assert.equal(received.length, 0);
    const checks = shadow.querySelectorAll("[name=reviewed]");
    assert.equal(checks.length, 3);
    for (const box of checks) box.click();
    approve.click();
    await waitFor(() => received.length === 1);
    assert.deepEqual(received[0], {
      id: "other",
      decision: "approve",
      reason: "",
    });
  },
);

test(
  "only a same-market connection page and a fresh human scope unlock the UI",
  {
    skip: !process.env.WORKSHOP_TEST_JSDOM,
  },
  async (t) => {
    const { JSDOM } = createRequire(import.meta.url)(
      process.env.WORKSHOP_TEST_JSDOM,
    );
    const dom = new JSDOM("<main></main>", { pretendToBeVisual: true });
    const root = dom.window.document.querySelector("main");
    let state = {
      url: "https://workshop.test/base/",
      connectUrl: "https://other.test/api/auth/connect",
      user: { kind: "bot", role: "admin", id: "old", name: "old" },
      scopeId: "obsolete",
    };
    const actions = [],
      exchanges = [];
    const view = await panel.panels.market.mount({
      root,
      invoke: async (method, args) => {
        if (method === "marketState") return state;
        if (method === "marketAction") {
          actions.push(args[1]);
          return { items: [], total: 0 };
        }
        if (method === "exchangeCode") {
          exchanges.push(args);
          state = {
            ...state,
            scopeId: "human",
            user: {
              kind: "human",
              name: "Reader",
              id: "reader",
              role: "member",
            },
          };
          return { expiresAt: Date.now() / 1000 + 120 };
        }
        if (method === "disconnect") {
          state = { ...state, scopeId: "guest", user: null };
          return { bound: false, revoked: false };
        }
        throw Error(method);
      },
    });
    t.after(() => {
      view.unmount();
      dom.window.close();
    });
    const q = (key) => root.firstElementChild.shadowRoot.querySelector(key);
    assert.deepEqual(actions, []);
    assert.equal(q('[data-page="admin"]'), null);
    assert.equal(q('[name="code"]'), null);
    state = {
      ...state,
      scopeId: "guest",
      user: null,
      connectUrl: state.url + "api/auth/connect",
    };
    dom.window.dispatchEvent(new dom.window.Event("focus"));
    await waitFor(() => q('[name="code"]'));
    const input = q('[name="code"]');
    input.value = "a".repeat(32);
    input.form.querySelector("[type=submit]").click();
    await waitFor(() => q("[data-act=tools]"));
    assert.deepEqual(exchanges, [["guest", "a".repeat(32)]]);
    assert.equal(input.value, "");
    assert.equal(q('[name="code"]'), null);
    assert.match(q("[data-act=tools]").textContent, /0\/3/);
    dom.window.confirm = () => true;
    q('[data-act="disconnect"]').click();
    await waitFor(() => q('[name="code"]'));
    assert.match(q(".content").textContent, /未确认服务器凭据已撤销/);
    assert.equal(q("[data-act=tools]"), null);
  },
);
