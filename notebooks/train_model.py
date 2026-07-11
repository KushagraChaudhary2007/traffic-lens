import os
import joblib
import pandas as pd

from sklearn.model_selection import train_test_split
from sklearn.preprocessing import LabelEncoder
from sklearn.ensemble import RandomForestClassifier

# ==========================================
# Create folders if they don't exist
# ==========================================

os.makedirs("models", exist_ok=True)

# ==========================================
# Load Dataset
# ==========================================

df = pd.read_csv("dataset/traffic_data.csv")

print(df.head())

# ==========================================
# Label Encoders
# ==========================================

time_encoder = LabelEncoder()
day_encoder = LabelEncoder()
weather_encoder = LabelEncoder()
vehicle_encoder = LabelEncoder()
traffic_encoder = LabelEncoder()

df["Time"] = time_encoder.fit_transform(df["Time"])
df["Day"] = day_encoder.fit_transform(df["Day"])
df["Weather"] = weather_encoder.fit_transform(df["Weather"])
df["Vehicle"] = vehicle_encoder.fit_transform(df["Vehicle"])
df["Traffic"] = traffic_encoder.fit_transform(df["Traffic"])

# ==========================================
# Features & Target
# ==========================================

X = df[["Time", "Day", "Weather", "Vehicle"]]
y = df["Traffic"]

# ==========================================
# Train Test Split
# ==========================================

X_train, X_test, y_train, y_test = train_test_split(
    X,
    y,
    test_size=0.2,
    random_state=42
)

# ==========================================
# Train Model
# ==========================================

model = RandomForestClassifier(
    n_estimators=100,
    random_state=42
)

model.fit(X_train, y_train)

# ==========================================
# Accuracy
# ==========================================

accuracy = model.score(X_test, y_test)

print(f"\nModel Accuracy : {accuracy * 100:.2f}%")

# ==========================================
# Save Model
# ==========================================

joblib.dump(model, "models/traffic_model.pkl")

joblib.dump(time_encoder, "models/time_encoder.pkl")
joblib.dump(day_encoder, "models/day_encoder.pkl")
joblib.dump(weather_encoder, "models/weather_encoder.pkl")
joblib.dump(vehicle_encoder, "models/vehicle_encoder.pkl")
joblib.dump(traffic_encoder, "models/traffic_encoder.pkl")

print("\nModel Saved Successfully!")
print("Location: models/")