"use strict";

const LOCATION_SEARCH_ENDPOINT = "https://nominatim.openstreetmap.org/search";
const SEARCH_DEBOUNCE_MS = 350;
const MINIMUM_SEARCH_LENGTH = 3;

async function reverseGeocodeCurrentLocation(latitude, longitude) {
  const parameters = new URLSearchParams({
    format: "jsonv2",
    lat: String(latitude),
    lon: String(longitude),
  });
  const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${parameters}`);

  if (!response.ok) {
    throw new Error("Reverse geocoding is unavailable.");
  }

  const location = await response.json();

  return location.display_name || "Current location";
}

function currentLocationErrorMessage(error) {
  if (error.code === error.PERMISSION_DENIED) {
    return "Location permission was denied. Allow access to use your current position as the origin.";
  }

  if (error.code === error.POSITION_UNAVAILABLE) {
    return "Your current location is unavailable. Check GPS or network access and try again.";
  }

  if (error.code === error.TIMEOUT) {
    return "Finding your current location timed out. Please try again.";
  }

  return "Your current location could not be retrieved.";
}

function formatLocationTitle(place) {
  const address = place.address || {};

  return address.name
    || address.amenity
    || address.shop
    || address.tourism
    || place.display_name.split(",")[0];
}

function coordinatesFor(fieldName) {
  return {
    lat: document.getElementById(`${fieldName}Lat`).value,
    lon: document.getElementById(`${fieldName}Lon`).value,
  };
}

function setupLocationSearch(fieldName) {
  const input = document.getElementById(fieldName);
  const field = input.closest(".location-field");
  const suggestions = document.getElementById(`${fieldName}Suggestions`);
  const latitudeInput = document.getElementById(`${fieldName}Lat`);
  const longitudeInput = document.getElementById(`${fieldName}Lon`);
  let debounceTimer;
  let requestController;
  let results = [];
  let activeIndex = -1;

  function clearSelection() {
    latitudeInput.value = "";
    longitudeInput.value = "";
  }

  function closeSuggestions() {
    suggestions.classList.remove("is-open");
    suggestions.replaceChildren();
    input.setAttribute("aria-expanded", "false");
    activeIndex = -1;
  }

  function selectResult(place) {
    input.value = place.display_name;
    latitudeInput.value = place.lat;
    longitudeInput.value = place.lon;
    closeSuggestions();
    input.setCustomValidity("");
  }

  function updateActiveOption() {
    [...suggestions.querySelectorAll(".location-option")].forEach((option, index) => {
      option.classList.toggle("is-active", index === activeIndex);
      option.setAttribute("aria-selected", String(index === activeIndex));
    });
  }

  function renderResults() {
    suggestions.replaceChildren();

    if (!results.length) {
      const emptyState = document.createElement("span");
      emptyState.className = "location-empty";
      emptyState.textContent = "No matching place found. Try a more specific area, city, or landmark.";
      suggestions.append(emptyState);
    } else {
      results.forEach((place, index) => {
        const option = document.createElement("button");
        const title = document.createElement("span");
        const detail = document.createElement("span");

        option.type = "button";
        option.className = "location-option";
        option.id = `${fieldName}-option-${index}`;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");

        title.className = "location-option-title";
        title.textContent = formatLocationTitle(place);
        detail.className = "location-option-detail";
        detail.textContent = place.display_name;

        option.append(title, detail);
        option.addEventListener("mousedown", (event) => {
          event.preventDefault();
          selectResult(place);
        });
        suggestions.append(option);
      });
    }

    suggestions.classList.add("is-open");
    input.setAttribute("aria-expanded", "true");
  }

  async function searchLocations(query) {
    requestController?.abort();
    requestController = new AbortController();
    field.classList.add("is-searching");

    const parameters = new URLSearchParams({
      format: "jsonv2",
      addressdetails: "1",
      limit: "6",
      q: query,
    });

    try {
      const response = await fetch(`${LOCATION_SEARCH_ENDPOINT}?${parameters}`, {
        signal: requestController.signal,
      });

      if (!response.ok) {
        throw new Error("Location search is temporarily unavailable.");
      }

      results = await response.json();
      activeIndex = -1;
      renderResults();
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }

      results = [];
      suggestions.replaceChildren();
      const errorState = document.createElement("span");
      errorState.className = "location-empty";
      errorState.textContent = "Location search is unavailable. Please try again in a moment.";
      suggestions.append(errorState);
      suggestions.classList.add("is-open");
      input.setAttribute("aria-expanded", "true");
    } finally {
      field.classList.remove("is-searching");
    }
  }

  input.addEventListener("input", () => {
    const query = input.value.trim();

    clearSelection();
    input.setCustomValidity("");
    clearTimeout(debounceTimer);

    if (query.length < MINIMUM_SEARCH_LENGTH) {
      requestController?.abort();
      closeSuggestions();
      return;
    }

    debounceTimer = setTimeout(() => searchLocations(query), SEARCH_DEBOUNCE_MS);
  });

  input.addEventListener("keydown", (event) => {
    if (!suggestions.classList.contains("is-open") || !results.length) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % results.length;
      updateActiveOption();
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + results.length) % results.length;
      updateActiveOption();
    }

    if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      selectResult(results[activeIndex]);
    }

    if (event.key === "Escape") {
      closeSuggestions();
    }
  });

  input.addEventListener("blur", () => {
    window.setTimeout(closeSuggestions, 150);
  });

  return {
    isSelected() {
      const { lat, lon } = coordinatesFor(fieldName);
      return Boolean(lat && lon);
    },
  };
}

document.addEventListener("DOMContentLoaded", () => {
  const sourceSearch = setupLocationSearch("source");
  const destinationSearch = setupLocationSearch("destination");
  const form = document.getElementById("journeyForm");
  const currentLocationButton = document.getElementById("useCurrentLocation");
  const sourceInput = document.getElementById("source");
  const sourceLatitude = document.getElementById("sourceLat");
  const sourceLongitude = document.getElementById("sourceLon");
  const formMessage = document.getElementById("formMessage");

  currentLocationButton.addEventListener("click", () => {
    if (!navigator.geolocation) {
      formMessage.textContent = "Current location is not supported by this browser.";
      return;
    }

    const originalButtonText = currentLocationButton.textContent;

    formMessage.textContent = "";
    currentLocationButton.disabled = true;
    currentLocationButton.textContent = "Finding current location…";

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;

        sourceLatitude.value = String(latitude);
        sourceLongitude.value = String(longitude);
        sourceInput.value = "Current location";
        sourceInput.setCustomValidity("");

        try {
          sourceInput.value = await reverseGeocodeCurrentLocation(latitude, longitude);
        } catch {
          // Exact coordinates are already saved, so routing can proceed without an address label.
        } finally {
          currentLocationButton.disabled = false;
          currentLocationButton.textContent = originalButtonText;
        }
      },
      (error) => {
        formMessage.textContent = currentLocationErrorMessage(error);
        currentLocationButton.disabled = false;
        currentLocationButton.textContent = originalButtonText;
      },
      {
        enableHighAccuracy: true,
        maximumAge: 30000,
        timeout: 15000,
      },
    );
  });

  form.addEventListener("submit", (event) => {
    if (sourceSearch.isSelected() && destinationSearch.isSelected()) {
      return;
    }

    event.preventDefault();
    const invalidInput = sourceSearch.isSelected()
      ? document.getElementById("destination")
      : document.getElementById("source");

    invalidInput.setCustomValidity("Select a location from the search suggestions.");
    invalidInput.reportValidity();
    window.showToast?.("Select both locations from the search suggestions.", "error");
  });
});
