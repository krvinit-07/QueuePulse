from concurrent.futures import ThreadPoolExecutor
from fastapi.testclient import TestClient

from tests.conftest import register_and_login


def test_atomic_slot_booking_prevents_double_booking(client: TestClient) -> None:
    _, staff_token = register_and_login(client, full_name="Clinic Staff", email="cstaff@example.com", role="staff")
    _, p1_token = register_and_login(client, full_name="Patient 1", email="p1@example.com", role="user")
    _, p2_token = register_and_login(client, full_name="Patient 2", email="p2@example.com", role="user")

    center_id = client.post(
        "/api/v1/centers",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"name": "City Clinic", "category": "Clinic", "location": "Room 101", "avg_service_minutes": 10},
    ).json()["id"]

    slot_res = client.post(
        f"/api/v1/centers/{center_id}/slots",
        headers={"Authorization": f"Bearer {staff_token}"},
        json={"slot_date": "2026-12-25", "start_time": "09:00", "end_time": "09:15"},
    )
    assert slot_res.status_code == 201
    slot_id = slot_res.json()["id"]

    # Concurrent double-booking race: only 1 patient may win (200), the other must get 409 Conflict
    def book_with(tok: str) -> int:
        return client.post(
            f"/api/v1/slots/{slot_id}/book",
            headers={"Authorization": f"Bearer {tok}"},
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(book_with, [p1_token, p2_token]))

    assert sorted(statuses) == [200, 409]

    # Staff checks in the booked slot -> issues live queue token #1
    checkin = client.post(
        f"/api/v1/slots/{slot_id}/check-in",
        headers={"Authorization": f"Bearer {staff_token}"},
    )
    assert checkin.status_code == 200
    assert checkin.json()["token_number"] == 1
    assert checkin.json()["notes"] == "Slot 09:00-09:15"
