import sys
import pytest

@pytest.fixture(autouse=True)
def trusted_windows_fixtures_only(monkeypatch,request):
    if sys.platform != "win32" or request.node.path.name == "test_sandbox.py":
        return
    # Tests only. This module is excluded from the release and Linux always
    # uses the real parser. No production env switch disables isolation.
    from server import sandbox
    from parser_fixture import run
    monkeypatch.setattr(sandbox,"run",run)
