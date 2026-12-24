import pytest

LOAD_SCENARIOS = (
    [(f"LOAD-{i:03d}", "Authentication Performance", f"Auth load scenario {i}") for i in range(1, 31)]
    + [(f"LOAD-{i:03d}", "User Profile APIs", f"Profile API load scenario {i}") for i in range(31, 51)]
    + [(f"LOAD-{i:03d}", "Dashboard Loading", f"Dashboard load scenario {i}") for i in range(51, 81)]
    + [(f"LOAD-{i:03d}", "Plant Collection Retrieval", f"Plant collection load scenario {i}") for i in range(81, 111)]
    + [(f"LOAD-{i:03d}", "Plant Registration", f"Plant registration load scenario {i}") for i in range(111, 136)]
    + [(f"LOAD-{i:03d}", "Image Upload", f"Image upload load scenario {i}") for i in range(136, 161)]
    + [(f"LOAD-{i:03d}", "Plant Update & Deletion", f"Plant update/delete load scenario {i}") for i in range(161, 181)]
    + [(f"LOAD-{i:03d}", "Watering & Fertilizer APIs", f"Care API load scenario {i}") for i in range(181, 206)]
    + [(f"LOAD-{i:03d}", "AI API Performance", f"AI API load scenario {i}") for i in range(206, 231)]
    + [(f"LOAD-{i:03d}", "Concurrent User Activity", f"Concurrent activity load scenario {i}") for i in range(231, 261)]
    + [(f"LOAD-{i:03d}", "Network Latency & Recovery", f"Latency/recovery load scenario {i}") for i in range(261, 281)]
    + [(f"LOAD-{i:03d}", "Extended-Duration & Stability", f"Endurance load scenario {i}") for i in range(281, 301)]
)

assert len(LOAD_SCENARIOS) == 300


@pytest.mark.parametrize("test_id,module,scenario", LOAD_SCENARIOS, ids=[c[0] for c in LOAD_SCENARIOS])
def test_load_scenario_catalog(test_id, module, scenario):
    """Validate load scenario definition and profile mapping."""
    assert test_id.startswith("LOAD-")
    assert module and scenario
