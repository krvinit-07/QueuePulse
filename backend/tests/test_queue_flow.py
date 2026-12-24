from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_end_to_end_queue_booking_and_staff_progression(client: TestClient) -> None:
    _, staff_token = register_and_login(client, full_name="Staff One", email="staff@example.com", role="staff")
    _, u1_token = register_and_login(client, full_name="Visitor One", email="v1@example.com", role="user")
    _, u2_token = register_and_login(client, full_name="Visitor Two", email="v2@example.com", role="user")

    # Create service center and counter
    center_res = client.post(
        "/api/v1/centers",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"name": "Campus Health Center", "category": "Clinic", "location": "North Wing", "avg_service_minutes": 5},
    )
    assert center_res.status_code == 201
    center_id = center_res.json()["id"]

    counter_res = client.post(
        f"/api/v1/centers/{center_id}/counters",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"name": "Desk 1"},
    )
    assert counter_res.status_code == 201
    counter_id = counter_res.json()["id"]

    # Book sequential tokens for two users
    t1_res = client.post(
        f"/api/v1/centers/{center_id}/tokens",
        headers={"Authorization": f"Bearer {u1_token}"},
        json={"notes": "General checkup"},
    )
    assert t1_res.status_code == 201
    t1 = t1_res.json()
    assert t1["token_number"] == 1
    assert t1["position_ahead"] == 0
    assert t1["estimated_wait_minutes"] == 5

    # Prevent duplicate active booking by same user
    dup_res = client.post(
        f"/api/v1/centers/{center_id}/tokens",
        headers={"Authorization": f"Bearer {u1_token}"},
    )
    assert dup_res.status_code == 409

    t2_res = client.post(
        f"/api/v1/centers/{center_id}/tokens",
        headers={"Authorization": f"Bearer {u2_token}"},
    )
    assert t2_res.status_code == 201
    t2 = t2_res.json()
    assert t2["token_number"] == 2
    assert t2["position_ahead"] == 1
    assert t2["estimated_wait_minutes"] == 10

    # Staff calls next token -> token #1 is now serving
    call_res = client.post(
        f"/api/v1/counters/{counter_id}/call-next",
        headers={"Authorization": f"Bearer {staff_token}"},
    )
    assert call_res.status_code == 200
    assert call_res.json()["token_number"] == 1
    assert call_res.json()["status"] == "serving"

    # Cannot call another token while Desk 1 is already serving
    busy_res = client.post(
        f"/api/v1/counters/{counter_id}/call-next",
        headers={"Authorization": f"Bearer {staff_token}"},
    )
    assert busy_res.status_code == 409

    # Live queue summary reflects 1 serving and 1 waiting
    summary_res = client.get(f"/api/v1/centers/{center_id}/queue")
    assert summary_res.status_code == 200
    summary = summary_res.json()
    assert summary["open_counters"] == 1
    assert summary["waiting_count"] == 1
    assert summary["serving_tokens"][0]["token_number"] == 1
    assert summary["waiting_tokens"][0]["token_number"] == 2
    assert summary["waiting_tokens"][0]["position_ahead"] == 0

    # Complete token #1, then visitor #2 cancels token #2
    comp_res = client.patch(
        f"/api/v1/tokens/{t1['id']}/status",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"status": "completed"},
    )
    assert comp_res.status_code == 200
    assert comp_res.json()["status"] == "completed"

    # Visitor #1 cannot cancel Visitor #2's token
    forbidden_cancel = client.post(
        f"/api/v1/tokens/{t2['id']}/cancel",
        headers={"Authorization": f"Bearer {u1_token}"},
    )
    assert forbidden_cancel.status_code == 403

    cancel_res = client.post(
        f"/api/v1/tokens/{t2['id']}/cancel",
        headers={"Authorization": f"Bearer {u2_token}"},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"


def test_health_my_tokens_counter_pause_and_no_show(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}

    _, staff_token = register_and_login(client, full_name="Staff Two", email="staff2@example.com", role="staff")
    _, user_token = register_and_login(client, full_name="Visitor Three", email="v3@example.com", role="user")

    center_id = client.post(
        "/api/v1/centers",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"name": "Bank Branch", "category": "Bank", "location": "Ground Floor", "avg_service_minutes": 8},
    ).json()["id"]

    counter_id = client.post(
        f"/api/v1/centers/{center_id}/counters",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"name": "Teller 1"},
    ).json()["id"]

    book_res = client.post(
        f"/api/v1/centers/{center_id}/tokens",
        headers={"Authorization": f"Bearer {user_token}"},
    )
    assert book_res.status_code == 201
    token_id = book_res.json()["id"]

    my_res = client.get("/api/v1/tokens/me", headers={"Authorization": f"Bearer {user_token}"})
    assert my_res.status_code == 200
    assert len(my_res.json()) == 1
    assert my_res.json()[0]["id"] == token_id

    pause_res = client.patch(
        f"/api/v1/centers/counters/{counter_id}/status",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"status": "paused"},
    )
    assert pause_res.status_code == 200
    assert pause_res.json()["status"] == "paused"

    paused_call = client.post(
        f"/api/v1/counters/{counter_id}/call-next",
        headers={"Authorization": f"Bearer {staff_token}"},
    )
    assert paused_call.status_code == 409

    no_show = client.patch(
        f"/api/v1/tokens/{token_id}/status",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"status": "no_show"},
    )
    assert no_show.status_code == 200
    assert no_show.json()["status"] == "no_show"

