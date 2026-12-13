"""API behaviour that does not need a database: routing, validation and serving the React build."""

import pytest
from fastapi.testclient import TestClient

from app import main


@pytest.fixture
def client():
    return TestClient(main.app)


@pytest.fixture
def built_frontend(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("<!doctype html><title>UniSlot</title>", encoding="utf-8")
    (tmp_path / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    monkeypatch.setattr(main, "dist", tmp_path)
    return tmp_path


def test_unknown_api_route_is_a_json_404(client):
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    assert response.headers["content-type"].startswith("application/json")


def test_validation_errors_are_one_readable_sentence(client):
    response = client.post("/api/terms", json={"season": "Winter", "year": 2029})
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert isinstance(detail, str) and "season" in detail


def test_generate_refuses_the_imported_historical_term(client):
    response = client.post("/api/generate", params={"term": "Fall 2026"}, json={"departments": ["CS"]})
    assert response.status_code == 422
    assert "historical" in response.json()["detail"]


def test_generate_rejects_unknown_departments(client):
    response = client.post("/api/generate", params={"term": "Spring 2027"}, json={"departments": ["BIO"]})
    assert response.status_code == 422


@pytest.mark.parametrize("path", ["/", "/timetable", "/workspace", "/about", "/some/future/page"])
def test_client_side_routes_serve_the_react_app(client, built_frontend, path):
    response = client.get(path)
    assert response.status_code == 200
    assert "<title>UniSlot</title>" in response.text
    assert response.headers["cache-control"] == "no-cache"


def test_public_files_and_missing_files(client, built_frontend):
    assert client.get("/favicon.svg").text == "<svg/>"
    assert client.get("/missing-image.png").status_code == 404


def test_files_outside_the_build_are_never_served(client, built_frontend):
    response = client.get("/..%2F..%2Fpyproject.toml")
    assert response.status_code == 404


def test_docs_are_not_swallowed_by_the_react_fallback(client):
    assert client.get("/openapi.json").json()["info"]["title"] == "UniSlot API"
