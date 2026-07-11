import pandas as pd
import random

rows = []

days = [
    "Monday", "Tuesday", "Wednesday",
    "Thursday", "Friday", "Saturday", "Sunday"
]

weather = [
    "Sunny",
    "Cloudy",
    "Rainy",
    "Foggy"
]

vehicles = [
    "Car",
    "Bike",
    "Bus",
    "Truck"
]

# Generate 50,000 records
for i in range(50000):

    hour = random.randint(0, 23)
    minute = random.randint(0, 59)

    time = f"{hour:02}:{minute:02}"

    day = random.choice(days)
    climate = random.choice(weather)
    vehicle = random.choice(vehicles)

    # ==========================
    # Distance (km)
    # ==========================

    distance = round(random.uniform(2, 50), 1)

    # ==========================
    # Traffic Score
    # ==========================

    score = 0

    # Morning Rush Hour
    if 7 <= hour <= 10:
        score += 2

    # Evening Rush Hour
    if 17 <= hour <= 20:
        score += 2

    # Weekend
    if day in ["Saturday", "Sunday"]:
        score += 1

    # Weather
    if climate == "Rainy":
        score += 2
    elif climate == "Foggy":
        score += 3
    elif climate == "Cloudy":
        score += 1

    # Vehicle
    if vehicle == "Truck":
        score += 2
    elif vehicle == "Bus":
        score += 1

    # Long Distance
    if distance > 30:
        score += 2
    elif distance > 15:
        score += 1

    # ==========================
    # Traffic Label
    # ==========================

    if score <= 2:
        traffic = "Light"
        avg_speed = random.randint(45, 60)

    elif score <= 5:
        traffic = "Moderate"
        avg_speed = random.randint(30, 45)

    else:
        traffic = "Heavy"
        avg_speed = random.randint(10, 30)

    # ==========================
    # Duration (minutes)
    # ==========================

    duration = round((distance / avg_speed) * 60)

    rows.append([
        time,
        day,
        climate,
        vehicle,
        distance,
        duration,
        traffic
    ])

# ==========================
# Create DataFrame
# ==========================

df = pd.DataFrame(
    rows,
    columns=[
        "Time",
        "Day",
        "Weather",
        "Vehicle",
        "Distance",
        "Duration",
        "Traffic"
    ]
)

import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

dataset_path = os.path.join(BASE_DIR, "dataset", "traffic_data.csv")

df.to_csv(dataset_path, index=False)

print("Dataset Created Successfully!")
print(df.head())

print("\nTotal Records:", len(df))