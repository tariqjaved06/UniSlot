"""Provisional room matches using the recorded Islamabad campus inventory."""

COMPUTER_PRACTICALS = frozenset({
    "AIC354", "AIC378", "AIC456", "BIO310", "CSC101", "CSC103", "CSC211", "CSC232", "CSC241",
    "CSC262", "CSC270", "CSC302", "CSC323", "CSC336", "CSC365", "CSC418", "CSC441",
    "DSC306", "MTH375",
})
LAB_CANDIDATES = {
    "PHY106": {"PHY-APPLIED-LAB"},
    "PHY310": {"PHY-OPTICS-LAB"},
    "EEE121": {"AB1-CIRCUIT-LAB"},
    "EEE222": {"AB1-CIRCUIT-LAB"},
    "EEE324": {"PHY-EMBEDDED-LAB"},
    "EEE342": {"PHY-EMBEDDED-LAB"},
}
CLASSROOM_PRACTICALS = frozenset({"HUM161", "HUM162"})


def provisional_labs(course_code, inventory):
    if course_code in COMPUTER_PRACTICALS:
        # These rooms have recorded workstations. Specialized software and access need review.
        return {room["room_id"] for room in inventory
                if room["lab_kind"] == "computer" and room["working_stations"] and room["building_code"] == "AB2"}
    return {room["room_id"] for room in inventory
            if room["room_id"] in LAB_CANDIDATES.get(course_code, ()) and room["working_stations"]}
