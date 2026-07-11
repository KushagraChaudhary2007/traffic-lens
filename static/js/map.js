"use strict";

let map;
let routeControl;
let activeRouteBounds;
let gpsWatchId;
let liveLocationMarker;
let locationAccuracyCircle;
let previousGpsPosition;
let trackingRouteState;

function setMapLoading(isLoading, message = "Preparing map") {
  const loadingState = document.getElementById("mapLoadingState");
  const loadingText = document.getElementById("mapLoadingText");

  loadingText.textContent = message;
  loadingState.classList.toggle("is-visible", isLoading);
}

function formatRouteDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return hours ? `${hours} hr ${remainingMinutes} min` : `${remainingMinutes} min`;
}

function createMarkerIcon(type) {
  const isDestination = type === "destination";
  const markerLabel = isDestination ? "●" : "●";

  return L.divIcon({
    className: "",
    iconSize: [34, 34],
    iconAnchor: [17, 34],
    popupAnchor: [0, -33],
    html: `<span class="map-marker map-marker--${type}"><span>${markerLabel}</span></span>`,
  });
}

function addRecenterControl() {
  const RecenterControl = L.Control.extend({
    options: { position: "bottomright" },
    onAdd() {
      const button = L.DomUtil.create("button", "map-recenter-button");

      button.type = "button";
      button.title = "Fit map to route";
      button.setAttribute("aria-label", "Fit map to route");
      button.textContent = "⌖";
      L.DomEvent.disableClickPropagation(button);
      L.DomEvent.on(button, "click", () => {
        if (activeRouteBounds) {
          map.fitBounds(activeRouteBounds, {
            padding: [42, 42],
            animate: true,
            duration: 0.7,
          });
        }
      });

      return button;
    },
  });

  new RecenterControl().addTo(map);
}

function initializeMap() {
  map = L.map("map", { zoomControl: false }).setView([20.5937, 78.9629], 5);

  L.control.zoom({ position: "bottomright" }).addTo(map);
  addRecenterControl();
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap contributors",
  }).addTo(map);

  map.whenReady(() => {
    setMapLoading(false);
  });
}

function locationFromCoordinates(coordinates) {
  if (!coordinates?.lat || !coordinates?.lon) {
    return null;
  }

  const latitude = Number(coordinates.lat);
  const longitude = Number(coordinates.lon);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  return L.latLng(latitude, longitude);
}

async function geocodeLocation(location) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  let response;

  try {
    response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(location)}`,
      { signal: controller.signal },
    );
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Location lookup timed out. Please check your connection and try again.");
    }

    throw new Error("Location lookup is unavailable. Please check your internet connection and try again.");
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw new Error("Location lookup is unavailable. Please try again shortly.");
  }

  const places = await response.json();

  if (!places.length) {
    throw new Error(`We could not locate “${location}”. Please use a more specific place name.`);
  }

  return L.latLng(Number(places[0].lat), Number(places[0].lon));
}

async function resolveLocation(locationName, coordinates) {
  return locationFromCoordinates(coordinates) || geocodeLocation(locationName);
}

function routePopupContent(route, routeContext) {
  const distance = (route.summary.totalDistance / 1000).toFixed(1);
  const baseMinutes = Math.round(route.summary.totalTime / 60);
  const delayFactor = routeContext.prediction.delay_factor;
  const etaMinutes = Math.round(baseMinutes * (1 + delayFactor));

  return `
    <div class="route-popup-title">Route overview</div>
    <div class="route-popup-detail">${distance} km · Estimated arrival in ${formatRouteDuration(etaMinutes)}</div>
  `;
}

async function createRoute(
  source,
  destination,
  sourceCoordinates,
  destinationCoordinates,
  routeContext,
) {
  setMapLoading(true, "Finding the best driving route");

  try {
    const [start, end] = await Promise.all([
      resolveLocation(source, sourceCoordinates),
      resolveLocation(destination, destinationCoordinates),
    ]);

    if (routeControl) {
      map.removeControl(routeControl);
    }

    return await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        if (routeControl) {
          map.removeControl(routeControl);
        }

        reject(new Error("Route calculation timed out. Please try again."));
      }, 15000);

      routeControl = L.Routing.control({
        waypoints: [start, end],
        addWaypoints: false,
        draggableWaypoints: false,
        routeWhileDragging: false,
        show: false,
        lineOptions: {
          styles: [
            { color: "#ffffff", opacity: 0.9, weight: 9 },
            {
              color: "#2563eb",
              opacity: 1,
              weight: 5,
              className: "traffic-route-line",
              dashArray: "12 14",
            },
          ],
        },
        createMarker: (index, waypoint) => {
          const type = index ? "destination" : "origin";
          const locationName = index ? destination : source;

          return L.marker(waypoint.latLng, {
            icon: createMarkerIcon(type),
            title: index ? "Destination" : "Origin",
          }).bindPopup(`<strong>${index ? "Destination" : "Origin"}</strong><br>${locationName}`);
        },
      })
        .on("routesfound", (event) => {
          clearTimeout(timeout);
          const route = event.routes[0];

          activeRouteBounds = L.latLngBounds(route.coordinates);
          map.fitBounds(activeRouteBounds, {
            padding: [42, 42],
            animate: true,
            duration: 0.8,
          });
          L.popup({
            className: "map-route-popup",
            closeButton: false,
            autoClose: false,
            closeOnClick: false,
          })
            .setLatLng(activeRouteBounds.getCenter())
            .setContent(routePopupContent(route, routeContext))
            .openOn(map);
          resolve(route);
        })
        .on("routingerror", () => {
          clearTimeout(timeout);
          reject(new Error("A driving route could not be calculated for these locations."));
        })
        .addTo(map);
    });
  } finally {
    setMapLoading(false);
  }
}

function calculateRouteDistance(routeCoordinates) {
  return routeCoordinates.slice(1).reduce((total, coordinate, index) => {
    return total + map.distance(routeCoordinates[index], coordinate);
  }, 0);
}

function nearestRoutePoint(routeCoordinates, position) {
  return routeCoordinates.reduce((nearest, coordinate, index) => {
    const distance = map.distance(position, coordinate);

    return distance < nearest.distance
      ? { distance, index, coordinate }
      : nearest;
  }, { distance: Number.POSITIVE_INFINITY, index: 0, coordinate: routeCoordinates[0] });
}

function routeDistanceAfter(routeCoordinates, startIndex) {
  return routeCoordinates.slice(startIndex + 1).reduce((total, coordinate, index) => {
    return total + map.distance(routeCoordinates[startIndex + index], coordinate);
  }, 0);
}

function gpsErrorMessage(error) {
  if (error.code === error.PERMISSION_DENIED) {
    return "Location permission was denied. Allow location access to use live journey tracking.";
  }

  if (error.code === error.POSITION_UNAVAILABLE) {
    return "Your device cannot determine a reliable location right now. Try moving to an area with better GPS signal.";
  }

  if (error.code === error.TIMEOUT) {
    return "Live location timed out. Check your GPS signal and try again.";
  }

  return "Live location tracking is unavailable on this device.";
}

function stopGpsTracking() {
  if (gpsWatchId !== undefined) {
    navigator.geolocation.clearWatch(gpsWatchId);
  }

  gpsWatchId = undefined;
  previousGpsPosition = undefined;
  trackingRouteState = undefined;
}

function startGpsTracking(route, routeContext, callbacks) {
  if (!navigator.geolocation) {
    callbacks.onError("Live GPS is not available in this browser.");
    return false;
  }

  stopGpsTracking();
  const routeCoordinates = route.coordinates;
  const routePathDistance = calculateRouteDistance(routeCoordinates);
  const routeDistance = route.summary.totalDistance;
  const baseEtaMinutes = Math.round(
    (route.summary.totalTime / 60) * (1 + routeContext.prediction.delay_factor),
  );
  let hasReachedDestination = false;

  trackingRouteState = {
    routeCoordinates,
    routePathDistance,
    routeDistance,
    baseEtaMinutes,
    startedAt: Date.now(),
  };
  gpsWatchId = navigator.geolocation.watchPosition(
    (position) => {
      const currentPosition = L.latLng(position.coords.latitude, position.coords.longitude);
      const nearest = nearestRoutePoint(routeCoordinates, currentPosition);
      const remainingPathDistance = routeDistanceAfter(routeCoordinates, nearest.index);
      const routeRatioRemaining = remainingPathDistance / routePathDistance;
      const remainingDistance = Math.max(
        0,
        routeDistance * routeRatioRemaining + nearest.distance,
      );
      const progress = Math.max(0, Math.min(100, 100 * (1 - remainingDistance / routeDistance)));
      const elapsedSeconds = previousGpsPosition
        ? (position.timestamp - previousGpsPosition.timestamp) / 1000
        : 0;
      const measuredSpeed = previousGpsPosition && elapsedSeconds > 0
        ? map.distance(previousGpsPosition.position, currentPosition) / elapsedSeconds
        : 0;
      const speedKph = Number.isFinite(position.coords.speed) && position.coords.speed >= 0
        ? position.coords.speed * 3.6
        : measuredSpeed * 3.6;
      const journeyElapsedSeconds = Math.max(1, (position.timestamp - trackingRouteState.startedAt) / 1000);
      const averageSpeedKph = Math.max(
        0,
        (routeDistance - remainingDistance) / journeyElapsedSeconds * 3.6,
      );
      const etaMinutes = speedKph >= 3
        ? Math.max(1, Math.round((remainingDistance / 1000) / speedKph * 60))
        : Math.max(1, Math.round(baseEtaMinutes * (remainingDistance / routeDistance)));

      previousGpsPosition = { position: currentPosition, timestamp: position.timestamp };

      if (!liveLocationMarker) {
        liveLocationMarker = L.marker(currentPosition, {
          icon: L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9], html: '<span class="live-location-marker"></span>' }),
          title: "Your live location",
        }).addTo(map);
        locationAccuracyCircle = L.circle(currentPosition, {
          radius: position.coords.accuracy,
          color: "#0ea5e9",
          fillColor: "#0ea5e9",
          fillOpacity: 0.1,
          weight: 1,
        }).addTo(map);
        map.flyTo(currentPosition, Math.max(map.getZoom(), 15), { duration: 0.8 });
      } else {
        liveLocationMarker.setLatLng(currentPosition);
        locationAccuracyCircle.setLatLng(currentPosition).setRadius(position.coords.accuracy);
        map.panTo(currentPosition, { animate: true, duration: 0.5 });
      }

      const trackingUpdate = {
        remainingDistance,
        etaMinutes,
        speedKph: averageSpeedKph || speedKph,
        progress,
      };
      callbacks.onUpdate(trackingUpdate);

      if (!hasReachedDestination && remainingDistance <= 75) {
        hasReachedDestination = true;
        stopGpsTracking();
        callbacks.onComplete(trackingUpdate);
      }
    },
    (error) => {
      stopGpsTracking();
      callbacks.onError(gpsErrorMessage(error));
    },
    {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 15000,
    },
  );

  return true;
}

document.addEventListener("DOMContentLoaded", initializeMap);
