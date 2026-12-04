"""Browser acceptance of account changes and stale replies. Set WORKSHOP_TEST_BROWSER to Chrome/Edge."""

import os
import socket
import threading
import time

import pytest
import uvicorn
from fastapi import FastAPI

from server import auth, db
from server.app import app


@pytest.mark.skipif(not os.getenv("WORKSHOP_TEST_BROWSER"), reason="requires Playwright and a browser binary")
def test_cross_tab_account_switch(tmp_path,monkeypatch):
    from playwright.sync_api import expect, sync_playwright

    monkeypatch.setenv("WORKSHOP_DATA_DIR",str(tmp_path))
    monkeypatch.setattr(auth,"principal",lambda request: {
        "id":request.cookies["qa_subject"],"name":request.cookies["qa_subject"],"kind":"human",
    } if request.cookies.get("qa_subject") in ("account-a","account-b") else None)
    db.initialize()
    with db.connect() as c:
        for uid in ("account-a","account-b"):
            c.execute("INSERT INTO users VALUES(?,?,'human','member')",(uid,uid))
            c.execute("""INSERT INTO packs(id,title,description,author_id,source,terms,status,created_at)
                VALUES(?,?,'',?,'QA','QA','pending',unixepoch())""",(uid,"PRIVATE-"+uid,uid))
        c.execute("""INSERT INTO packs(id,title,description,author_id,source,terms,status,created_at)
            VALUES('forum','评论验收','','account-a','QA','QA','approved',unixepoch())""")
        c.executemany("INSERT INTO comments VALUES(?,'forum','account-a',NULL,'较早的反馈',1,0)",
                      [(f"old-{i}",) for i in range(104)])

    host = FastAPI()
    host.mount("/avatar-workshop",app)
    with socket.socket() as listener:
        listener.bind(("127.0.0.1",0))
        listener.listen()
        base = f"http://127.0.0.1:{listener.getsockname()[1]}"
        monkeypatch.setenv("WORKSHOP_PUBLIC_URL",base+"/avatar-workshop")
        srv=uvicorn.Server(uvicorn.Config(host,log_level="warning",access_log=False))
        worker=threading.Thread(target=srv.run,kwargs={"sockets":[listener]},daemon=True)
        worker.start()
        try:
            for _ in range(100):
                if srv.started:
                    break
                time.sleep(0.03)
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=os.environ["WORKSHOP_TEST_BROWSER"])
                ctx=browser.new_context()
                page=ctx.new_page()
                second=ctx.new_page()
                def switch(uid):
                    ctx.add_cookies([{"name":"qa_subject","value":uid,"url":base}])
                    # Reproduce a second tab completing a new top-level login.
                    second.goto(base+"/avatar-workshop/")
                    expect(second.locator("#account-area")).to_contain_text(uid)
                    page.bring_to_front()
                    page.evaluate("window.dispatchEvent(new Event('focus'))")
                switch("account-a")
                page.goto(base+"/avatar-workshop/#/mine")
                expect(page.locator("main")).to_contain_text("PRIVATE-account-a")
                switch("account-b")
                expect(page.locator("main")).not_to_contain_text("PRIVATE-account-a")
                page.goto(base+"/avatar-workshop/#/mine")
                expect(page.locator("main")).to_contain_text("PRIVATE-account-b")
                page.goto(base+"/avatar-workshop/#/submit")
                page.locator('[name="title"]').fill("PRIVATE-DRAFT-B")
                switch("account-a")
                expect(page.locator("#account-area")).to_contain_text("account-a")
                assert "PRIVATE-DRAFT-B" not in page.locator("input").evaluate_all("els=>els.map(e=>e.value)")
                page.goto(base+"/avatar-workshop/#/mine")
                expect(page.locator("main")).to_contain_text("PRIVATE-account-a")
                expect(page.locator("main")).not_to_contain_text("PRIVATE-account-b")
                # Hold the old account's actual response until the new identity is active.
                page.goto(base+"/avatar-workshop/#/terms")
                page.evaluate("""() => {
                    const send = window.fetch;
                    let hold = true;
                    window.fetch = async (...args) => {
                        const reply = await send(...args);
                        if (hold && new URL(reply.url).pathname.endsWith('/api/mine')) {
                            hold = false;
                            await new Promise(resolve => {
                                window.releaseOldList = resolve;
                                document.documentElement.dataset.oldList = 'held';
                            });
                        }
                        return reply;
                    };
                    location.hash = '#/mine';
                }""")
                expect(page.locator("html")).to_have_attribute("data-old-list","held")
                switch("account-b")
                expect(page.locator("#account-area")).to_contain_text("account-b")
                page.evaluate("window.releaseOldList?.()")
                expect(page.locator("main")).not_to_contain_text("PRIVATE-account-a")
                page.goto(base+"/avatar-workshop/#/mine")
                expect(page.locator("main")).to_contain_text("PRIVATE-account-b")
                page.goto(base+"/avatar-workshop/#/pack/forum")
                expect(page.locator("#comment-count")).to_contain_text("104")
                page.locator("#comment-form textarea").fill("第105条反馈")
                page.locator("#comment-form button").click()
                expect(page.locator("#comments-list")).to_contain_text("第105条反馈")
                expect(page.locator("#comment-count")).to_contain_text("105")
                for _ in range(3):
                    page.locator("#load-more-comments").click()
                    page.wait_for_load_state("networkidle")
                expect(page.locator(".comment-body",has_text="第105条反馈")).to_have_count(1)
                expect(page.locator("#comments-list article")).to_have_count(105)
                browser.close()
        finally:
            srv.should_exit=True
            worker.join(5)
