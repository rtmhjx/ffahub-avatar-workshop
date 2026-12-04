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
  assert.fail("Native panel did not reach the expected Bot scope");
};
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
};

test(
  "late A list cannot reappear after a native Bot A → B → A switch",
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
    let owner = "bot-a",
      revision = 1,
      holdNext = true;
    const pending = deferred(),
      started = deferred();
    const author = () => ({
      id: owner,
      name: owner,
      kind: "bot",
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
            botPairing: true,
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
    signalAccount("bot-b");
    await waitFor(() => panelText().includes("当前结果2"));
    signalAccount("bot-a");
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
    const user = { id: "staff", kind: "bot", role: "reviewer", name: "审核员" };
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
