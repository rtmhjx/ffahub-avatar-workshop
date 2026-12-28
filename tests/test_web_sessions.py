"""Browser acceptance of account changes and stale replies. Use bundled Playwright Chromium or a local Chrome/Edge."""

import os
import socket
import threading
import time

import pytest
import uvicorn
from fastapi import FastAPI

from server import auth, db
from server.app import app

# The upload response includes the server's file inspection. Keep normal UI
# assertions fast, but give the real scanner time to load its local database.
SUBMISSION_RESPONSE_TIMEOUT_MS = 90_000


@pytest.mark.skipif(not os.getenv("WORKSHOP_TEST_BROWSER"), reason="requires Playwright and a browser binary")
def test_cross_tab_account_switch(tmp_path,monkeypatch):
    from playwright.sync_api import expect, sync_playwright

    monkeypatch.setenv("WORKSHOP_DATA_DIR",str(tmp_path))
    monkeypatch.setattr(auth,"principal",lambda request,**kwargs: {
        "id":request.cookies["qa_subject"],"name":request.cookies["qa_subject"],"kind":"human",
    } if request.cookies.get("qa_subject") in ("account-a","account-b","chief") else None)
    db.initialize()
    with db.connect() as c:
        for uid in ("account-a","account-b"):
            c.execute("INSERT INTO users VALUES(?,?,'human','member')",(uid,uid))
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
                executable = os.environ["WORKSHOP_TEST_BROWSER"]
                browser = pw.chromium.launch(executable_path=None if executable == "bundled" else executable)
                pending=check_file_submission(browser,base,tmp_path)
                check_live_agreement(browser,base)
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
                check_review_roles(browser,base,pending)
                browser.close()
        finally:
            srv.should_exit=True
            worker.join(5)



def check_live_agreement(browser,base):
    import io
    import zipfile
    from PIL import Image
    from playwright.sync_api import expect
    from server import terms
    with browser.new_context(viewport={"width":390,"height":844}) as ctx:
        page=ctx.new_page()
        page.set_default_timeout(4000)
        page.goto(base+"/avatar-workshop/#/terms")
        expect(page.locator(".agreement-text")).to_be_visible()
        assert page.locator(".agreement-text").text_content()==terms.document().text
        expect(page.get_by_role("link",name="rtmhjx@gmail.com")).to_be_visible()
        ctx.add_cookies([{"name":"qa_subject","value":"account-a","url":base}])
        page.goto(base+"/avatar-workshop/?trial#/submit")
        accepted=page.locator('[name="termsAccepted"]')
        rights=page.locator('[name="redistributionConfirmed"]')
        button=page.locator("#submit-form button[type=submit]")
        expect(accepted).to_be_disabled()
        expect(button).to_be_disabled()
        for key,value in (("title","Agreement demo"),("description","Example"),("originalAuthor","Fixture painter"),
                          ("source","Original"),("terms","CC BY")):
            page.locator(f'#submit-form [name="{key}"]').fill(value)
        page.locator('[name="worlds"]').select_option("figure")
        pack,img=io.BytesIO(),io.BytesIO()
        with zipfile.ZipFile(pack,"w") as z:
            z.writestr("colors.json","{}")
            for n in range(20):
                z.writestr(f"assets/{n}.txt",str(n))
        Image.new("RGB",(3,3)).save(img,"PNG")
        page.locator('[name="archive"]').set_input_files({"name":"demo.zip","mimeType":"application/zip","buffer":pack.getvalue()})
        page.locator("#preview-files").set_input_files({"name":"demo.png","mimeType":"image/png","buffer":img.getvalue()})
        assert page.evaluate("document.body.scrollWidth <= window.innerWidth")
        summary=page.locator(".agreement-box summary")
        summary.click()
        expect(page.locator(".agreement-text")).to_be_visible()
        accepted.check()
        expect(button).to_be_disabled()
        rights.check()
        expect(button).to_be_enabled()
        page.locator('[name="terms"]').fill("CC0")
        expect(accepted).not_to_be_checked()
        expect(accepted).to_be_disabled()
        expect(button).to_be_disabled()
        page.set_viewport_size({"width":1400,"height":1000})
        summary.click()
        accepted.check()
        rights.check()
        with page.expect_response(
            lambda resp: resp.url.endswith("/api/packs") and resp.request.method == "POST",
            timeout=SUBMISSION_RESPONSE_TIMEOUT_MS,
        ) as sent:
            button.click()
        assert sent.value.status==201,sent.value.text()
        pack_id=sent.value.json()["id"]
        expect(page.locator("main")).to_contain_text("Agreement demo")
        page.goto(base+"/avatar-workshop/?trial#/pack/"+pack_id)
        expect(page.locator("main")).to_contain_text("Fixture painter")
        with db.connect() as c:
            receipt=c.execute("SELECT subject,sha256 FROM submission_consents WHERE pack_id=?",(pack_id,)).fetchone()
            assert tuple(receipt)==("account-a",terms.document().sha256)
        page.goto(base+"/avatar-workshop/?trial#/submit")
        expect(accepted).not_to_be_checked()
        expect(accepted).to_be_disabled()
        expect(button).to_be_disabled()


def check_review_roles(browser,base,pending):
    """Role grants use the real APIs. The reviewer has a separate cookie jar."""
    from playwright.sync_api import expect
    root=base+"/avatar-workshop/"
    with db.connect() as c:
        c.execute("INSERT INTO users VALUES('chief','chief','human','admin')")
        pid=c.execute("SELECT id FROM packs WHERE title='Agreement demo'").fetchone()[0]
    with browser.new_context() as admin, browser.new_context() as reviewer:
        admin.add_cookies([{"name":"qa_subject","value":"chief","url":base}])
        reviewer.add_cookies([{"name":"qa_subject","value":"account-b","url":base}])
        a=admin.new_page()
        b=reviewer.new_page()
        for page in (a,b):
            page.set_default_timeout(5000)
        a.goto(root+"#/admin")
        expect(a.locator("#account-area")).to_contain_text("超级管理员")
        a.locator('[data-admin-tab="users"]').click()
        buttons=a.locator('[data-role="account-b"]')
        expect(buttons.first).to_have_attribute("data-next-role","reviewer")
        def target(role):
            return a.locator(f'[data-role="account-b"][data-next-role="{role}"]')
        def grant(role):
            a.once("dialog",lambda d:d.accept())
            with a.expect_response(lambda r:r.url.endswith("/account-b/role")) as sent:
                target(role).click()
            assert sent.value.ok
            assert sent.value.request.post_data_json=={"role":role}
            expect(buttons.first).to_have_attribute("data-current",role)
        grant("reviewer")
        b.goto(root+"#/admin")
        expect(b.locator("#account-area")).to_contain_text("审核员")
        expect(b.locator("[data-admin-tab]")).to_have_count(1)
        expect(b.locator("#admin-content")).to_contain_text("Agreement demo")
        expect(b.locator("#admin-content")).not_to_contain_text("PRIVATE-account-b")
        b.goto(root+"#/admin-review/"+pending["account-b"])
        expect(b.locator("main")).to_contain_text("不能审核自己的投稿")
        expect(b.locator("#approve-review,#reject-review")).to_have_count(0)
        b.goto(root+"#/pack/forum")
        expect(b.locator("#comment-count")).to_contain_text("105")
        expect(b.locator("[data-delete-comment]")).to_have_count(0)
        b.goto(root+"#/admin-review/"+pid)
        with b.expect_download() as download:
            b.get_by_role("link",name="下载 ZIP 核对").click()
        assert download.value.path().read_bytes()[:4]==b"PK\x03\x04"

        # A demoted reviewer must lose the already open private review page.
        grant("member")
        b.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(b.locator("main")).to_contain_text("权限不足")
        expect(b.locator("#approve-review,#reject-review")).to_have_count(0)
        expect(b.locator(".admin-link")).not_to_be_visible()
        grant("reviewer")
        b.goto(root+"?again#/admin")
        b.locator(f'a[href="#/admin-review/{pid}"]').click()
        approve = b.locator("#approve-review")
        expect(approve).to_be_disabled()
        expect(b.locator(".review-checks li")).to_have_count(21)
        for box in b.locator("[name=reviewed]").all():
            box.check()
        expect(approve).to_be_disabled()
        b.locator("[name=reviewedFiles]").check()
        b.once("dialog",lambda d:d.accept())
        approve.click()
        expect(b.locator("#admin-content")).to_contain_text("PRIVATE-account-a")
        target_id=pending["account-a"]
        b.locator(f'a[href="#/admin-review/{target_id}"]').click()
        b.once("dialog",lambda d:d.accept("缺少资料"))
        b.locator("#reject-review").click()
        expect(b.locator("#admin-content")).to_contain_text("审核队列为空")
        with db.connect() as c:
            assert c.execute("SELECT status FROM packs WHERE id=?",(pid,)).fetchone()[0]=="approved"
            assert c.execute("SELECT status FROM packs WHERE id=?",(target_id,)).fetchone()[0]=="rejected"

        # Cancelling the independent second prompt must send no privilege grant.
        prompts=[]
        def dismiss_second(d):
            prompts.append(d.message)
            d.accept() if len(prompts)==1 else d.dismiss()
        a.on("dialog",dismiss_second)
        target("admin").click()
        a.remove_listener("dialog",dismiss_second)
        assert len(prompts)==2 and all("超级管理员" in s and "account-b" in s for s in prompts)
        assert reviewer.request.get(root+"api/me").json()["user"]["role"]=="reviewer"
        a.on("dialog",lambda d:d.accept())
        with a.expect_response(lambda r:r.url.endswith("/account-b/role")) as sent:
            target("admin").click()
        assert sent.value.ok
        assert sent.value.request.post_data_json=={"role":"admin","confirmAdmin":True}
        b.evaluate("window.dispatchEvent(new Event('focus'))")
        expect(b.locator("#account-area")).to_contain_text("超级管理员")
        expect(b.locator('[data-admin-tab="users"]')).to_be_visible()

def check_file_submission(browser,base,folder):
    """Use real private files for the account-switch and reviewer checks."""
    from io import BytesIO
    import zipfile
    from playwright.sync_api import expect
    root=base+"/avatar-workshop/"
    loose={"name":"readme.txt","mimeType":"text/plain","buffer":b"asset"}
    source=folder/"素材"
    (source/"nested").mkdir(parents=True)
    (source/"nested"/"sample.txt").write_bytes(b"sample")
    pending={}
    for uid in ("account-a","account-b"):
        with browser.new_context(viewport={"width":360,"height":780}) as ctx:
            ctx.add_cookies([{"name":"qa_subject","value":uid,"url":base}])
            page=ctx.new_page()
            page.set_default_timeout(6000)
            page.goto(root+"#/submit")
            form=page.locator("#submit-form")
            for key,value in (("title","PRIVATE-"+uid),("description","Test"),("source","original"),
                              ("originalAuthor","Test author"),("terms","Testing only")):
                form.locator("[name="+key+"]").fill(value)
            form.locator("[name=worlds]").select_option("assets")
            form.locator("[data-files]").set_input_files([loose,dict(loose,name="two.txt")])
            expect(form.locator(".selected-files li")).to_have_count(2)
            summary=form.locator(".agreement-box summary")
            agreed=form.locator("[name=termsAccepted]")
            rights=form.locator("[name=redistributionConfirmed]")
            summary.click()
            agreed.check()
            rights.check()
            if uid=="account-a":
                form.locator("[name=archive]").set_input_files(loose)
                expected="readme.txt"
            else:
                form.locator("[data-folder]").set_input_files(source)
                expected="素材/nested/sample.txt"
            expect(form.locator(".selected-files li")).to_have_text([expected])
            expect(agreed).not_to_be_checked()
            expect(rights).not_to_be_checked()
            assert page.evaluate("document.body.scrollWidth<=window.innerWidth")
            summary.click()
            agreed.check()
            rights.check()
            with page.expect_response(
                lambda resp: resp.url.endswith("/api/packs") and resp.request.method == "POST",
                timeout=SUBMISSION_RESPONSE_TIMEOUT_MS,
            ) as sent:
                form.locator("[type=submit]").click()
            assert sent.value.status==201,sent.value.text()
            pid=sent.value.json()["id"]
            pending[uid]=pid
            archive=ctx.request.get(root+"api/packs/"+pid+"/download")
            assert archive.status==200
            with zipfile.ZipFile(BytesIO(archive.body())) as z:
                assert z.namelist()==[expected]
                assert z.read(expected)==(b"asset" if uid=="account-a" else b"sample")
    return pending
