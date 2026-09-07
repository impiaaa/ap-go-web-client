import type GeoJSON from "geojson";
import i18next from "i18next";
import maplibregl, { type GeoJSONSource } from "maplibre-gl";
import { prefs } from "./globals";
import {
  isValidPolygon,
  type LngLatPair,
  polygonBounds,
  polygonCenter,
} from "./play-area";
import type { AreaMode } from "./types";
import { roundCoordinates } from "./utils";

const SOURCE_ID = "play-area-polygon";
const FILL_ID = "play-area-fill";
const LINE_ID = "play-area-line";

function emptyPolygon(): GeoJSON.FeatureCollection {
  return { features: [], type: "FeatureCollection" };
}

function ringFeature(
  vertices: LngLatPair[],
  closed: boolean,
): GeoJSON.FeatureCollection {
  if (vertices.length === 0) {
    return emptyPolygon();
  }
  const coords = closed && vertices.length >= 3 ? [...vertices, vertices[0]] : vertices;
  if (closed && vertices.length >= 3) {
    return {
      features: [
        {
          geometry: { coordinates: [coords], type: "Polygon" },
          properties: {},
          type: "Feature",
        },
      ],
      type: "FeatureCollection",
    };
  }
  return {
    features: [
      {
        geometry: { coordinates: coords, type: "LineString" },
        properties: {},
        type: "Feature",
      },
    ],
    type: "FeatureCollection",
  };
}

export function ensurePlayAreaLayers(map: maplibregl.Map) {
  if (!map.isStyleLoaded() || map.getSource(SOURCE_ID)) {
    return;
  }
  map.addSource(SOURCE_ID, {
    data: emptyPolygon(),
    type: "geojson",
  });
  map.addLayer({
    id: FILL_ID,
    paint: {
      "fill-color": "#3ba6ff",
      "fill-opacity": 0.18,
    },
    source: SOURCE_ID,
    type: "fill",
    filter: ["==", ["geometry-type"], "Polygon"],
  });
  map.addLayer({
    id: LINE_ID,
    paint: {
      "line-color": "#005f9c",
      "line-width": 2,
    },
    source: SOURCE_ID,
    type: "line",
  });
}

export function setPlayAreaData(
  map: maplibregl.Map,
  vertices: LngLatPair[],
  closed: boolean,
) {
  if (!map.isStyleLoaded()) {
    return;
  }
  const source = map.getSource<GeoJSONSource>(SOURCE_ID);
  source?.setData(ringFeature(vertices, closed));
}

export function applyPlayAreaOverlay(map: maplibregl.Map) {
  if (!map.isStyleLoaded()) {
    map.once("load", () => applyPlayAreaOverlay(map));
    return;
  }
  ensurePlayAreaLayers(map);
  if (prefs.area_mode === "polygon" && isValidPolygon(prefs.polygon)) {
    setPlayAreaData(map, prefs.polygon!, true);
  } else {
    setPlayAreaData(map, [], false);
  }
}

export function bindPlayAreaEditor(map: maplibregl.Map) {
  let mode: AreaMode = prefs.area_mode;
  let vertices: LngLatPair[] =
    prefs.polygon && prefs.polygon.length >= 3 ? [...prefs.polygon] : [];
  let closed = isValidPolygon(vertices);
  const vertex_markers: maplibregl.Marker[] = [];
  let center_marker: maplibregl.Marker | null = null;

  const radius_radio = document.getElementById(
    "area-mode-radius",
  ) as HTMLInputElement;
  const polygon_radio = document.getElementById(
    "area-mode-polygon",
  ) as HTMLInputElement;
  const polygon_tools = document.getElementById("polygon-tools")!;
  const hint = document.getElementById("set-home-hint")!;
  const overlay = document.getElementById("set-home-crosshair");

  const refreshHint = () => {
    hint.textContent = i18next.t(
      mode === "polygon"
        ? "connect.set-home-dialog.hint.polygon"
        : "connect.set-home-dialog.hint.radius",
      mode === "polygon"
        ? "Tap to add corners. Tap the first point to close. Center is the centroid if it sits inside, otherwise the nearest vertex."
        : "Center the map on home. Checks generate within the YAML radius.",
    );
  };

  const clearMarkers = () => {
    vertex_markers.forEach((marker) => {
      marker.remove();
    });
    vertex_markers.length = 0;
    center_marker?.remove();
    center_marker = null;
  };

  const refreshCenterMarker = () => {
    center_marker?.remove();
    center_marker = null;
    if (mode !== "polygon" || !closed || vertices.length < 3) {
      return;
    }
    const el = document.createElement("div");
    el.className = "polygon-vertex";
    el.style.background = "goldenrod";
    el.title = i18next.t(
      "connect.set-home-dialog.center",
      "Generated center",
    );
    center_marker = new maplibregl.Marker({ element: el, draggable: false })
      .setLngLat(polygonCenter(vertices))
      .addTo(map);
  };

  const refresh = () => {
    setPlayAreaData(
      map,
      mode === "polygon" ? vertices : [],
      mode === "polygon" && closed,
    );
    clearMarkers();
    if (mode === "polygon") {
      vertices.forEach((vertex, index) => {
        const el = document.createElement("div");
        el.className = "polygon-vertex";
        if (index === 0) el.classList.add("first");
        const marker = new maplibregl.Marker({
          draggable: closed,
          element: el,
        })
          .setLngLat(vertex)
          .addTo(map);
        marker.on("dragend", () => {
          vertices[index] = roundCoordinates(marker.getLngLat());
          refresh();
        });
        if (index === 0 && !closed && vertices.length >= 3) {
          el.addEventListener("click", (event) => {
            event.stopPropagation();
            closed = true;
            refresh();
          });
        }
        vertex_markers.push(marker);
      });
      refreshCenterMarker();
    }
    if (overlay) {
      overlay.hidden = mode === "polygon";
    }
    polygon_tools.hidden = mode !== "polygon";
    map.getCanvas().style.cursor = mode === "polygon" && !closed ? "crosshair" : "";
    refreshHint();
  };

  const setMode = (next: AreaMode) => {
    mode = next;
    radius_radio.checked = next === "radius";
    polygon_radio.checked = next === "polygon";
    refresh();
  };

  const onStyleReady = () => {
    ensurePlayAreaLayers(map);
    if (mode === "polygon" && vertices.length >= 3) {
      map.fitBounds(polygonBounds(vertices), { padding: 48, maxZoom: 16 });
    }
    setMode(mode);
  };
  if (map.isStyleLoaded()) {
    onStyleReady();
  } else {
    map.once("load", onStyleReady);
    radius_radio.checked = mode === "radius";
    polygon_radio.checked = mode === "polygon";
    if (overlay) {
      overlay.hidden = mode === "polygon";
    }
    polygon_tools.hidden = mode !== "polygon";
    refreshHint();
  }

  map.on("click", (event) => {
    if (mode !== "polygon" || closed) {
      return;
    }
    if (vertices.length >= 3) {
      const first = map.project(vertices[0]);
      const dx = first.x - event.point.x;
      const dy = first.y - event.point.y;
      if (dx * dx + dy * dy < 18 * 18) {
        closed = true;
        refresh();
        return;
      }
    }
    vertices.push(roundCoordinates(event.lngLat));
    refresh();
  });

  radius_radio.addEventListener("change", () => {
    if (radius_radio.checked) setMode("radius");
  });
  polygon_radio.addEventListener("change", () => {
    if (polygon_radio.checked) setMode("polygon");
  });
  document.getElementById("polygon-undo")?.addEventListener("click", () => {
    if (closed) {
      closed = false;
    } else {
      vertices.pop();
    }
    refresh();
  });
  document.getElementById("polygon-clear")?.addEventListener("click", () => {
    vertices = [];
    closed = false;
    refresh();
  });

  return {
    save(): { area_mode: AreaMode; home: LngLatPair; polygon: LngLatPair[] | null } | string {
      if (mode === "polygon") {
        if (!closed || !isValidPolygon(vertices)) {
          return i18next.t(
            "connect.error.no-polygon",
            "Draw a play-area polygon",
          );
        }
        return {
          area_mode: "polygon",
          home: polygonCenter(vertices),
          polygon: vertices.map((vertex) => roundCoordinates(vertex)),
        };
      }
      return {
        area_mode: "radius",
        home: roundCoordinates(map.getCenter()),
        polygon: prefs.polygon,
      };
    },
  };
}
