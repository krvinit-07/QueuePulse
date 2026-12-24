from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_register_login_and_me(client: TestClient) -> None:
    user, token = register_and_login(client, full_name="Vinit Kumar", email="vinit@example.com")
    assert user["email"] == "vinit@example.com"
    assert user["role"] == "user"

    dup = client.post(
        "/api/v1/auth/register",
        json={"full_name": "Vinit", "email": "vinit@example.com", "password": "secret123"},
    )
    assert dup.status_code == 409

    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "vinit@example.com", "password": "wrong"},
    )
    assert bad_login.status_code == 401

    login_res = client.post(
        "/api/v1/auth/login",
        json={"email": "vinit@example.com", "password": "secret123"},
    )
    assert login_res.status_code == 200
    assert login_res.json()["access_token"]

    me_res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["full_name"] == "Vinit Kumar"


def test_rbac_blocks_regular_user_from_staff_endpoints(client: TestClient) -> None:
    _, user_token = register_and_login(client, full_name="Regular User", email="u1@example.com", role="user")
    res = client.post(
        "/api/v1/centers",
        headers={"Authorization": f"Bearer {user_token}"},
        json={"name": "Main Clinic", "category": "Clinic", "location": "Block A", "avg_service_minutes": 6},
    )
    assert res.status_code == 403
