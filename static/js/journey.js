"use strict";

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("journeyForm");
  const overlay = document.getElementById("loadingOverlay");
  const closeButton = document.getElementById("closeAnalysis");
  const progress = document.getElementById("progressBar");
  const steps = [...document.querySelectorAll("#analysisSteps li")];
  const message = document.getElementById("formMessage");
  const status = document.getElementById("routeStatus");
  const submitButton = form.querySelector(".primary-button[type='submit']");
  const startJourneyButton = document.getElementById("startJourneyButton");
  const stopJourneyButton = document.getElementById("stopJourneyButton");
  const trackingStatus = document.getElementById("trackingStatus");
  const trackingMessage = document.getElementById("trackingMessage");
  const remainingDistance = document.getElementById("remainingDistance");
  const liveEta = document.getElementById("liveEta");
  const liveSpeed = document.getElementById("liveSpeed");
  const journeyProgress = document.getElementById("journeyProgress");
  const journeyProgressBar = document.getElementById("journeyProgressBar");
  let currentJourney;
  let journeyStartedAt;
  const submitButtonLabel = submitButton.innerHTML;

  const dayNames = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];

  const now = new Date();

  document.getElementById("time").value =
    `${String(now.getHours()).padStart(2, "0")}:00`;

  document.getElementById("day").value =
    dayNames[now.getDay()];

  // Always start with overlay hidden
  overlay.classList.remove("show");

  function updateProgress(completed) {
    steps.forEach((step, index) =>
      step.classList.toggle("is-complete", index < completed)
    );

    progress.style.width = `${completed * 25}%`;
  }

  async function requestAnalysis(payload) {
    const controller = new AbortController();

    const timeout = setTimeout(() => controller.abort(), 8000);

    let response;

    try {
      response = await fetch("/journey-analysis", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error(
          "Traffic analysis timed out. Please try again."
        );
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error ||
          "The journey analysis could not be completed."
      );
    }

    return result;
  }

  function openOverlay() {
    overlay.classList.add("show");
  }

  function closeOverlay() {
    overlay.classList.remove("show");
  }

  function setSubmitButtonLoading(isLoading) {
    submitButton.disabled = isLoading;
    submitButton.classList.toggle("is-loading", isLoading);
    submitButton.innerHTML = isLoading ? "Analyzing…" : submitButtonLabel;
  }

  function setDashboardLoading(isLoading) {
    document.querySelectorAll(
      ".kpi-card, .analysis-panels .panel, .route-summary-section, .statistics-grid article",
    ).forEach((element) => {
      element.classList.toggle("dashboard-skeleton", isLoading);
    });
  }

  function validateFormFields() {
    const requiredFields = [...form.querySelectorAll("input[required], select[required]")];
    const invalidFields = requiredFields.filter((field) => !field.value.trim());

    requiredFields.forEach((field) => {
      field.classList.toggle("is-invalid", invalidFields.includes(field));
    });

    if (!invalidFields.length) {
      return true;
    }

    message.textContent = "Please complete the highlighted journey fields.";
    showToast("Please complete the highlighted journey fields.", "error");
    invalidFields[0].focus();
    return false;
  }

  function formatLiveEta(minutes) {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    return hours ? `${hours} hr ${remainingMinutes} min` : `${remainingMinutes} min`;
  }

  function updateTrackingValues(tracking) {
    remainingDistance.textContent = tracking.remainingDistance >= 1000
      ? `${(tracking.remainingDistance / 1000).toFixed(1)} km`
      : `${Math.round(tracking.remainingDistance)} m`;
    liveEta.textContent = formatLiveEta(tracking.etaMinutes);
    liveSpeed.textContent = `${Math.round(tracking.speedKph)} km/h`;
    journeyProgress.textContent = `${Math.round(tracking.progress)}%`;
    journeyProgressBar.style.width = `${tracking.progress}%`;
  }

  async function saveCompletedJourney(tracking) {
    const { analysis, route, payload } = currentJourney;
    const distanceKm = route.summary.totalDistance / 1000;
    const fuelLiters = distanceKm / analysis.vehicle.mileage;
    const co2Kg = fuelLiters * analysis.vehicle.co2_factor;
    const response = await fetch("/completed-journeys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: payload.source,
        destination: payload.destination,
        traffic: analysis.prediction.traffic,
        distance_km: distanceKm,
        fuel_liters: fuelLiters,
        co2_kg: co2Kg,
        started_at: journeyStartedAt,
        final_remaining_distance: tracking.remainingDistance,
      }),
    });

    if (!response.ok) {
      throw new Error("Journey reached, but it could not be saved automatically.");
    }
  }

  function resetTrackingInterface() {
    trackingStatus.textContent = "Route ready for GPS tracking";
    trackingMessage.textContent = "Start when you are ready. Your browser will request location permission.";
    remainingDistance.textContent = "--";
    liveEta.textContent = "--";
    liveSpeed.textContent = "--";
    journeyProgress.textContent = "--";
    journeyProgressBar.style.width = "0%";
    startJourneyButton.disabled = false;
    startJourneyButton.hidden = false;
    stopJourneyButton.hidden = true;
  }

  startJourneyButton.addEventListener("click", () => {
    if (!currentJourney) {
      return;
    }

    journeyStartedAt = new Date().toISOString();
    trackingStatus.textContent = "Requesting live location";
    trackingMessage.textContent = "Allow location access in your browser to begin real-time tracking.";
    startJourneyButton.disabled = true;

    const trackingStarted = startGpsTracking(
      currentJourney.route,
      currentJourney.analysis,
      {
        onUpdate(tracking) {
          trackingStatus.textContent = "Journey in progress";
          trackingMessage.textContent = "Following your live device location.";
          stopJourneyButton.hidden = false;
          updateTrackingValues(tracking);
        },
        async onComplete(tracking) {
          updateTrackingValues({ ...tracking, remainingDistance: 0, progress: 100 });
          trackingStatus.textContent = "Destination reached";
          trackingMessage.textContent = "Journey complete. Saving it automatically…";
          stopJourneyButton.hidden = true;

          try {
            await saveCompletedJourney(tracking);
            trackingMessage.textContent = "Journey complete and saved successfully.";
            showToast("Destination reached. Your journey was saved.", "success");
          } catch (error) {
            trackingMessage.textContent = error.message;
            showToast(error.message, "error");
          }
        },
        onError(errorMessage) {
          trackingStatus.textContent = "GPS unavailable";
          trackingMessage.textContent = errorMessage;
          startJourneyButton.disabled = false;
          stopJourneyButton.hidden = true;
          showToast(errorMessage, "error");
        },
      },
    );

    if (!trackingStarted) {
      startJourneyButton.disabled = false;
    }
  });

  stopJourneyButton.addEventListener("click", () => {
    stopGpsTracking();
    trackingStatus.textContent = "Journey tracking paused";
    trackingMessage.textContent = "Live GPS tracking has stopped. You can resume it when ready.";
    startJourneyButton.disabled = false;
    stopJourneyButton.hidden = true;
  });

  closeButton.addEventListener("click", closeOverlay);

  form.addEventListener("submit", async (event) => {
    if (event.defaultPrevented) {
      return;
    }

    event.preventDefault();

    if (!validateFormFields()) {
      return;
    }

    message.textContent = "";
    stopGpsTracking();
    currentJourney = undefined;
    startJourneyButton.disabled = true;
    stopJourneyButton.hidden = true;
    setSubmitButtonLoading(true);
    setDashboardLoading(true);

    openOverlay();

    const overlayTimeout = setTimeout(() => {
      closeOverlay();

      message.textContent =
        "Analysis took too long. Please try again.";

      status.textContent = "Needs attention";
      status.className = "status-badge is-error";
    }, 12000);

    updateProgress(0);

    status.textContent = "Analyzing";
    status.className = "status-badge is-working";

    const payload = Object.fromEntries(
      new FormData(form)
    );

    try {
      const analysis = await requestAnalysis(payload);

      updateProgress(1);

      const route = await createRoute(
        payload.source,
        payload.destination,
        {
          lat: payload.source_lat,
          lon: payload.source_lon,
        },
        {
          lat: payload.destination_lat,
          lon: payload.destination_lon,
        },
        analysis,
      );

      updateProgress(2);

      await new Promise((resolve) =>
        setTimeout(resolve, 180)
      );

      updateProgress(3);

      updateDashboard(analysis, route);

      currentJourney = { analysis, route, payload };
      resetTrackingInterface();

      updateProgress(4);

      status.textContent = "Route ready";
      status.className = "status-badge";
      showToast("Journey analysis is ready.", "success");
    } catch (error) {
      message.textContent = error.message;

      status.textContent = "Needs attention";
      status.className = "status-badge is-error";
      showToast(error.message, "error");
    } finally {
      clearTimeout(overlayTimeout);

      closeOverlay();
      setSubmitButtonLoading(false);
      setDashboardLoading(false);
    }
  });

  form.querySelectorAll("input, select").forEach((field) => {
    field.addEventListener("input", () => field.classList.remove("is-invalid"));
    field.addEventListener("change", () => field.classList.remove("is-invalid"));
  });

  // Prevent browser page cache from restoring overlay
  window.addEventListener("pageshow", () => {
    closeOverlay();
  });

  window.addEventListener("load", () => {
    closeOverlay();
  });
});
