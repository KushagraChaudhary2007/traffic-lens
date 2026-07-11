"use strict";

function setValue(id, value) {
  document.getElementById(id).textContent = value;
}

function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);

  return hours
    ? `${hours} hr ${minutes % 60} min`
    : `${minutes} min`;
}

function animateMetric(id, value, formatValue) {
  const element = document.getElementById(id);
  const duration = 480;
  const startTime = performance.now();

  function renderFrame(timestamp) {
    const progress = Math.min((timestamp - startTime) / duration, 1);
    const easedProgress = 1 - (1 - progress) ** 3;

    element.textContent = formatValue(value * easedProgress);

    if (progress < 1) {
      window.requestAnimationFrame(renderFrame);
    }
  }

  window.requestAnimationFrame(renderFrame);
}

function updateDashboard(analysis, route) {
  const { prediction, journey, vehicle } = analysis;
  const distance = route.summary.totalDistance / 1000;
  const baseMinutes = Math.round(route.summary.totalTime / 60);
  const etaMinutes = Math.round(baseMinutes * (1 + prediction.delay_factor));
  const fuel = distance / vehicle.mileage;
  const averageSpeed = Math.max(8, distance / (etaMinutes / 60));
  const timeSaved = prediction.traffic === "Light"
    ? Math.round(baseMinutes * 0.15)
    : prediction.traffic === "Moderate"
      ? Math.round(baseMinutes * 0.08)
      : 0;
  const weatherPenalty = journey.weather === "Foggy"
    ? 12
    : journey.weather === "Rainy"
      ? 8
      : 0;
  const score = Math.max(
    40,
    Math.min(100, 100 - prediction.congestion_index / 2 - weatherPenalty),
  );
  const roundedScore = Math.round(score);
  const trafficValue = document.getElementById("trafficValue");
  const scoreCard = document.getElementById("scoreCard");
  const gaugeFill = document.getElementById("congestionGaugeFill");

  trafficValue.textContent = prediction.traffic;
  trafficValue.dataset.traffic = prediction.traffic.toLowerCase();
  setValue("trafficSubtitle", `${prediction.risk_level} congestion risk`);
  animateMetric("confidenceValue", prediction.confidence, (value) => `${Math.round(value)}%`);
  setValue("distanceValue", `${distance.toFixed(1)} km`);
  setValue("etaValue", formatDuration(etaMinutes));
  animateMetric("scoreValue", roundedScore, (value) => `${Math.round(value)}/100`);
  setValue("routeName", `${journey.source} → ${journey.destination}`);
  animateMetric("congestionValue", prediction.congestion_index, (value) => `${Math.round(value)}/100`);
  animateMetric("reliabilityValue", prediction.route_reliability, (value) => `${Math.round(value)}%`);
  setValue("fuelUsed", `${fuel.toFixed(2)} L`);
  setValue("fuelCost", `₹${Math.round(fuel * vehicle.fuel_price)}`);
  setValue("co2Emission", `${(fuel * vehicle.co2_factor).toFixed(2)} kg`);
  setValue("avgSpeed", `${averageSpeed.toFixed(1)} km/h`);
  setValue("timeSaved", `${timeSaved} min`);
  setValue("statisticsScore", `${roundedScore}/100`);
  setValue("recommendationTitle", `${prediction.traffic} traffic expected`);
  setValue("recommendationBox", analysis.recommendation);
  setValue("departureValue", prediction.suggested_departure);
  setValue("congestionGaugeLabel", `${prediction.traffic} · ${prediction.congestion_index}/100`);

  scoreCard.style.setProperty("--journey-score", roundedScore);
  gaugeFill.style.width = `${prediction.congestion_index}%`;
  gaugeFill.dataset.traffic = prediction.traffic.toLowerCase();

  document.getElementById("insightsList").innerHTML = analysis.insights
    .map((insight) => `<li>${insight}</li>`)
    .join("");
}
