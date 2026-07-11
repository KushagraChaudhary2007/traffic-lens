"""Traffic Lens Flask application and journey-analysis API."""

from __future__ import annotations

import sqlite3
from datetime import datetime
from pathlib import Path

import joblib
from flask import Flask, jsonify, render_template, request

BASE_DIR = Path(__file__).resolve().parent
DATABASE_PATH = BASE_DIR / "trafficlens.db"
MODEL_DIR = BASE_DIR / "models"
if not MODEL_DIR.exists():
    MODEL_DIR = BASE_DIR / "templates" / "models"  # Legacy project location.

app = Flask(__name__)

model = joblib.load(MODEL_DIR / "traffic_model.pkl")
encoders = {
    name: joblib.load(MODEL_DIR / f"{name}_encoder.pkl")
    for name in ("time", "day", "weather", "vehicle", "traffic")
}

TRAFFIC_PROFILES = {
    "Light": {
        "congestion_index": 12,
        "risk_level": "Low",
        "reliability": 92,
        "delay_factor": 0.05,
    },
    "Moderate": {
        "congestion_index": 48,
        "risk_level": "Medium",
        "reliability": 76,
        "delay_factor": 0.18,
    },
    "Heavy": {
        "congestion_index": 82,
        "risk_level": "High",
        "reliability": 52,
        "delay_factor": 0.38,
    },
}
VEHICLE_PROFILES = {
    "Bike": {"mileage": 45, "fuel_price": 100, "co2_factor": 2.10},
    "Car": {"mileage": 14, "fuel_price": 100, "co2_factor": 2.31},
    "Bus": {"mileage": 4, "fuel_price": 92, "co2_factor": 2.68},
    "Truck": {"mileage": 3, "fuel_price": 92, "co2_factor": 2.68},
}


def initialize_database() -> None:
    """Create the completed-journey store used by real-time GPS tracking."""
    with sqlite3.connect(DATABASE_PATH) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS journeys (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source TEXT NOT NULL,
                destination TEXT NOT NULL,
                distance_km REAL NOT NULL,
                traffic_prediction TEXT NOT NULL,
                fuel_liters REAL NOT NULL,
                co2_kg REAL NOT NULL,
                started_at TEXT NOT NULL,
                completed_at TEXT NOT NULL
            )
            """
        )


initialize_database()


def nearest_trained_time(time_value: str) -> str:
    """Map browser time input to the closest time class used by the model."""
    hour = int(time_value.split(":", 1)[0])
    return min(encoders["time"].classes_, key=lambda item: abs(int(item.split(":")[0]) - hour))


def predict_traffic(time_value: str, day: str, weather: str, vehicle: str) -> tuple[str, int]:
    features = [[
        encoders["time"].transform([nearest_trained_time(time_value)])[0],
        encoders["day"].transform([day])[0],
        encoders["weather"].transform([weather])[0],
        encoders["vehicle"].transform([vehicle])[0],
    ]]
    prediction = model.predict(features)
    confidence = round(float(max(model.predict_proba(features)[0])) * 100)
    return encoders["traffic"].inverse_transform(prediction)[0], confidence


def journey_insights(hour: int, weather: str, vehicle: str, traffic: str) -> list[str]:
    insights = [f"The model predicts {traffic.lower()} traffic for this departure window."]
    if 7 <= hour <= 10 or 17 <= hour <= 20:
        insights.append("Your selected time overlaps with a typical peak commuting period.")
    if weather in {"Rainy", "Foggy"}:
        insights.append(f"{weather} conditions can reduce visibility and increase braking distance.")
    if vehicle in {"Bus", "Truck"}:
        insights.append("Allow additional time for the slower movement of heavy vehicles.")
    return insights


def suggested_departure(hour: int, traffic: str) -> str:
    offset = -1 if traffic == "Heavy" else 1 if traffic == "Moderate" else 0
    return f"{(hour + offset) % 24:02d}:00"


def validate_journey(data: object) -> tuple[dict | None, str | None]:
    if not isinstance(data, dict):
        return None, "A JSON request body is required."
    fields = ("source", "destination", "time", "day", "weather", "vehicle")
    journey = {field: str(data.get(field, "")).strip() for field in fields}
    if not all(journey.values()):
        return None, "Please complete every journey field."
    try:
        datetime.strptime(journey["time"], "%H:%M")
    except ValueError:
        return None, "Enter a valid departure time."
    for name in ("day", "weather", "vehicle"):
        if journey[name] not in encoders[name].classes_:
            return None, f"Invalid {name} selection."

    coordinate_fields = ("source_lat", "source_lon", "destination_lat", "destination_lon")
    submitted_coordinates = {field: data.get(field) for field in coordinate_fields}

    if any(value not in (None, "") for value in submitted_coordinates.values()):
        try:
            journey["coordinates"] = {
                "source": {
                    "lat": float(submitted_coordinates["source_lat"]),
                    "lon": float(submitted_coordinates["source_lon"]),
                },
                "destination": {
                    "lat": float(submitted_coordinates["destination_lat"]),
                    "lon": float(submitted_coordinates["destination_lon"]),
                },
            }
        except (TypeError, ValueError):
            return None, "Select both locations from the search suggestions."

    return journey, None


@app.get("/")
def home():
    return render_template("index.html")


@app.get("/journey-analyzer")
def journey_analyzer():
    return render_template("predict.html")


@app.post("/journey-analysis")
def journey_analysis():
    journey, error = validate_journey(request.get_json(silent=True))
    if error:
        return jsonify(success=False, error=error), 400

    traffic, confidence = predict_traffic(journey["time"], journey["day"], journey["weather"], journey["vehicle"])
    profile = TRAFFIC_PROFILES[traffic]
    hour = int(journey["time"].split(":", 1)[0])
    recommendations = {
        "Light": "Conditions look favorable. This is a good time to start your journey.",
        "Moderate": "Keep a small time buffer and consider leaving a little later if your schedule permits.",
        "Heavy": "Avoid this peak window when possible; leaving around an hour earlier should reduce congestion.",
    }
    return jsonify(
        success=True,
        journey=journey,
        prediction={
            "traffic": traffic,
            "confidence": confidence,
            "congestion_index": profile["congestion_index"],
            "risk_level": profile["risk_level"],
            "route_reliability": profile["reliability"],
            "delay_factor": profile["delay_factor"],
            "suggested_departure": suggested_departure(hour, traffic),
        },
        insights=journey_insights(hour, journey["weather"], journey["vehicle"], traffic),
        recommendation=recommendations[traffic],
        vehicle=VEHICLE_PROFILES[journey["vehicle"]],
    )


@app.post("/completed-journeys")
def save_completed_journey():
    """Persist a GPS-tracked journey when the device reaches its destination."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(success=False, error="A JSON request body is required."), 400

    required_fields = ("source", "destination", "traffic", "started_at")
    journey = {field: str(data.get(field, "")).strip() for field in required_fields}
    if not all(journey.values()):
        return jsonify(success=False, error="Incomplete completed-journey data."), 400

    try:
        distance_km = float(data["distance_km"])
        fuel_liters = float(data["fuel_liters"])
        co2_kg = float(data["co2_kg"])
    except (KeyError, TypeError, ValueError):
        return jsonify(success=False, error="Invalid completed-journey measurements."), 400

    if min(distance_km, fuel_liters, co2_kg) < 0:
        return jsonify(success=False, error="Journey measurements cannot be negative."), 400

    completed_at = datetime.now().isoformat(timespec="seconds")
    with sqlite3.connect(DATABASE_PATH) as connection:
        cursor = connection.execute(
            """
            INSERT INTO journeys (
                source, destination, distance_km, traffic_prediction,
                fuel_liters, co2_kg, started_at, completed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                journey["source"],
                journey["destination"],
                distance_km,
                journey["traffic"],
                fuel_liters,
                co2_kg,
                journey["started_at"],
                completed_at,
            ),
        )

    return jsonify(success=True, journey_id=cursor.lastrowid, completed_at=completed_at)


@app.post("/predict-api")
def predict_api():
    """Compact prediction endpoint retained for integrations."""
    data = request.get_json(silent=True) or {}
    journey, error = validate_journey({**data, "source": "API", "destination": "API"})
    if error:
        return jsonify(success=False, error=error), 400
    traffic, confidence = predict_traffic(journey["time"], journey["day"], journey["weather"], journey["vehicle"])
    return jsonify(success=True, traffic=traffic, confidence=confidence)


if __name__ == "__main__":
    app.run(debug=True)
