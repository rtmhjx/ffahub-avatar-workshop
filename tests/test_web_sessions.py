"""The public site directs users to Coo, including old bookmarked routes."""
from html.parser import HTMLParser

from fastapi.testclient import TestClient
from server.app import app


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []
        self.links = []

    def handle_starttag(self, tag, attrs):
        self.tags.append(tag)
        if tag == 'a':
            self.links.append(dict(attrs).get('href'))


def test_public_page_points_to_the_world_with_old_cookies(tmp_path, monkeypatch):
    monkeypatch.setenv("WORKSHOP_DATA_DIR", str(tmp_path))
    with TestClient(app) as http:
        http.cookies.set('workshop_ffa_session', 'expired-legacy-session')
        page = http.get('/#/submit')
        assert page.status_code == 200
        assert '形象包工坊 → 工坊市场' in page.text
        html = Page()
        html.feed(page.text)
        assert not {'script', 'form', 'iframe'} & set(html.tags)
        assert all('/api/auth' not in link for link in html.links)
        assert http.get('/api/packs').status_code == 401
