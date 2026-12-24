from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_websocket_broadcasts_queue_events(client: TestClient) -> None:
    _, staff_token = register_and_login(client, full_name="Staff WS", email="staffws@example.com", role="staff")
    _, user_token = register_and_login(client, full_name="User WS", email="userws@example.com", role="user")

    center_id = client.post(
        "/api/v1/centers",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"name": "Admin Office", "category": "Campus", "location": "Block B", "avg_service_minutes": 4},
    ).json()["id"]

    counter_id = client.post(
        f"/api/v1/centers/{center_id}/counters",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"name": "Counter A"},
    ).json()["id"]

    with client.websocket_connect(f"/ws/centers/{center_id}") as ws:
        book_res = client.post(
            f"/api/v1/centers/{center_id}/tokens",
            headers={"Authorization": f"Bearer {user_token}"},
        )
        assert book_res.status_code == 201
        event1 = ws.receive_json()
        assert event1["event"] == "token_booked"
        assert event1["token_number"] == 1

        call_res = client.post(
            f"/api/v1/counters/{counter_id}/call-next",
            headers={"Authorization": f"Bearer {staff_token}"},
        )
        assert call_res.status_code == 200
        event2 = ws.receive_json()
        assert event2["event"] == "token_called"
        assert event2["token_number"] == 1
