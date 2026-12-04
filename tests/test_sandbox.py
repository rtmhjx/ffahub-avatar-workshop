from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from server import sandbox


@pytest.mark.parametrize("failure", [TimeoutError(), OSError(), {}, {"status":200,"result":{}}])
def test_incomplete_av_never_reaches_image(monkeypatch,tmp_path,failure):
    monkeypatch.setattr(sandbox, "sys", SimpleNamespace(platform="linux"))
    (tmp_path/"input.json").write_text('{"previewCount":0}')
    calls=[]
    def invoke(folder,count,stage):
        calls.append(stage)
        if stage=="inspect":
            return {"status":200,"result":{"sha256":"a"*64,"scan":{}}}
        if isinstance(failure,Exception):
            raise failure
        return failure
    monkeypatch.setattr(sandbox,"_invoke",invoke)
    with pytest.raises(HTTPException) as err:
        sandbox.run(tmp_path)
    assert err.value.status_code==503
    assert calls==["inspect","av"]


def test_image_worker_cannot_change_verdict():
    inspected=dict(name="x",size=7,sha256="digest",scan={"level":"active"},files=[{"id":"file-0"}])
    images=dict(previewSizes=[3],previewHashes=["abc"],scan={},reviewItems=[{"id":"forged"}])
    result=sandbox.combine(inspected,images)
    assert result["scan"]==inspected["scan"]
    assert [v["id"] for v in result["reviewItems"]]==["archive","preview-0","file-0"]
