import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.165.0/examples/jsm/controls/OrbitControls.js";

const STORAGE_KEY = "pink-world-tracker-v1";
const CITY_SOURCE = "https://countriesnow.space/api/v0.1/countries";
const COUNTRY_SOURCE = "https://restcountries.com/v3.1/all?fields=name,cca2,flag,latlng";

const fallbackCountries = [
  { country: "France", cities: ["Paris", "Lyon", "Marseille", "Nice", "Bordeaux", "Lille", "Toulouse"] },
  { country: "Japan", cities: ["Tokyo", "Kyoto", "Osaka", "Nara", "Yokohama", "Sapporo"] },
  { country: "United States", cities: ["New York", "Los Angeles", "Chicago", "Miami", "San Francisco", "Seattle"] },
  { country: "Italy", cities: ["Rome", "Florence", "Venice", "Milan", "Naples", "Bologna"] },
  { country: "Spain", cities: ["Madrid", "Barcelona", "Seville", "Valencia", "Bilbao", "Granada"] },
  { country: "Morocco", cities: ["Marrakech", "Casablanca", "Fes", "Rabat", "Tangier", "Essaouira"] },
];

const state = {
  countries: [],
  countryMeta: new Map(),
  visited: new Set(),
  customCities: {},
  openCountry: "",
  query: "",
  filter: "all",
};

const els = {
  countryList: document.querySelector("#countryList"),
  countryTemplate: document.querySelector("#countryTemplate"),
  statusLine: document.querySelector("#statusLine"),
  searchInput: document.querySelector("#searchInput"),
  filterSelect: document.querySelector("#filterSelect"),
  worldPercent: document.querySelector("#worldPercent"),
  worldMeter: document.querySelector("#worldMeter"),
  worldDetail: document.querySelector("#worldDetail"),
  countriesTouched: document.querySelector("#countriesTouched"),
  countriesMeter: document.querySelector("#countriesMeter"),
  countriesDetail: document.querySelector("#countriesDetail"),
  topCountry: document.querySelector("#topCountry"),
  topCountryMeter: document.querySelector("#topCountryMeter"),
  topCountryDetail: document.querySelector("#topCountryDetail"),
  exportButton: document.querySelector("#exportButton"),
  importInput: document.querySelector("#importInput"),
  resetGlobe: document.querySelector("#resetGlobe"),
};

let globe = null;

init();

async function init() {
  loadProgress();
  setupEvents();
  setupGlobe();

  const [countries, meta] = await Promise.all([fetchCityData(), fetchCountryMeta()]);
  state.countryMeta = meta;
  state.countries = countries
    .map((item) => ({
      country: item.country,
      cities: uniqueSorted([...(item.cities || []), ...(state.customCities[item.country] || [])]),
    }))
    .sort((a, b) => a.country.localeCompare(b.country, "fr"));

  els.statusLine.textContent = `${state.countries.length} pays charges. Les villes cochees restent sauvegardees dans ce navigateur.`;
  render();
}

function setupEvents() {
  els.searchInput.addEventListener("input", (event) => {
    state.query = event.target.value.trim().toLowerCase();
    renderCountries();
  });

  els.filterSelect.addEventListener("change", (event) => {
    state.filter = event.target.value;
    renderCountries();
  });

  els.exportButton.addEventListener("click", exportProgress);
  els.importInput.addEventListener("change", importProgress);
  els.resetGlobe.addEventListener("click", () => globe?.reset());
}

async function fetchCityData() {
  try {
    const response = await fetch(CITY_SOURCE);
    if (!response.ok) throw new Error("city source unavailable");
    const payload = await response.json();
    return Array.isArray(payload.data) ? payload.data : fallbackCountries;
  } catch {
    els.statusLine.textContent = "Mode secours: la source mondiale est indisponible, une base reduite est chargee.";
    return fallbackCountries;
  }
}

async function fetchCountryMeta() {
  const map = new Map();
  try {
    const response = await fetch(COUNTRY_SOURCE);
    if (!response.ok) throw new Error("country source unavailable");
    const payload = await response.json();
    payload.forEach((country) => {
      const name = country.name?.common;
      if (!name) return;
      map.set(name, {
        flag: country.flag || "",
        latlng: country.latlng || null,
        code: country.cca2 || "",
      });
    });
  } catch {
    fallbackCountries.forEach((country, index) => {
      map.set(country.country, { flag: "🌸", latlng: [20 - index * 8, -10 + index * 28], code: "" });
    });
  }
  return map;
}

function render() {
  renderStats();
  renderCountries();
  globe?.updateMarkers(getVisitedCountryCoordinates());
}

function renderStats() {
  const totalCities = state.countries.reduce((sum, country) => sum + country.cities.length, 0);
  const visitedCities = countValidVisitedCities();
  const worldPercent = percent(visitedCities, totalCities);
  const touchedCountries = state.countries.filter((country) => getVisitedCount(country) > 0).length;
  const touchedPercent = percent(touchedCountries, state.countries.length);
  const top = getTopCountry();

  els.worldPercent.textContent = `${worldPercent}%`;
  els.worldMeter.style.width = `${worldPercent}%`;
  els.worldDetail.textContent = `${visitedCities} ville${visitedCities > 1 ? "s" : ""} cochee${visitedCities > 1 ? "s" : ""} sur ${totalCities}`;

  els.countriesTouched.textContent = `${touchedCountries}`;
  els.countriesMeter.style.width = `${touchedPercent}%`;
  els.countriesDetail.textContent = `${touchedPercent}% des pays charges`;

  els.topCountry.textContent = top ? top.country : "Aucun";
  els.topCountryMeter.style.width = `${top?.percent || 0}%`;
  els.topCountryDetail.textContent = top
    ? `${top.visited}/${top.total} villes, soit ${top.percent}%`
    : "Coche une premiere ville";
}

function renderCountries() {
  const fragment = document.createDocumentFragment();
  const visibleCountries = getFilteredCountries();

  visibleCountries.slice(0, 180).forEach((country) => {
    const node = els.countryTemplate.content.firstElementChild.cloneNode(true);
    const meta = state.countryMeta.get(country.country);
    const visited = getVisitedCount(country);
    const countryPercent = percent(visited, country.cities.length);
    const isOpen = state.openCountry === country.country || state.query.length > 1;

    node.classList.toggle("open", isOpen);
    node.querySelector(".flag").textContent = meta?.flag || "♡";
    node.querySelector(".country-name").textContent = country.country;
    node.querySelector(".country-percent").textContent = `${countryPercent}%`;
    node.querySelector(".country-progress span").style.width = `${countryPercent}%`;

    node.querySelector(".country-top").addEventListener("click", () => {
      state.openCountry = state.openCountry === country.country ? "" : country.country;
      renderCountries();
    });

    const cityInput = node.querySelector(".city-input");
    node.querySelector(".add-city").addEventListener("click", () => addCustomCity(country.country, cityInput.value));
    cityInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") addCustomCity(country.country, cityInput.value);
    });

    if (isOpen) renderCityList(node.querySelector(".city-list"), country);

    fragment.append(node);
  });

  els.countryList.replaceChildren(fragment);
  const limited = visibleCountries.length > 180 ? " Les 180 premiers resultats sont affiches: affine la recherche." : "";
  els.statusLine.textContent = `${visibleCountries.length} pays correspondent.${limited}`;
}

function renderCityList(cityList, country) {
  const cities = getVisibleCities(country);
  cities.slice(0, 350).forEach((city) => {
    const id = cityKey(country.country, city);
    const label = document.createElement("label");
    label.className = "city-item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = state.visited.has(id);
    checkbox.addEventListener("change", () => {
      checkbox.checked ? state.visited.add(id) : state.visited.delete(id);
      saveProgress();
      render();
    });

    const text = document.createElement("span");
    text.textContent = city;

    label.append(checkbox, text);
    cityList.append(label);
  });

  if (cities.length > 350) {
    const limit = document.createElement("p");
    limit.className = "city-limit";
    limit.textContent = `${cities.length} villes disponibles. Affine la recherche pour cocher une ville precise.`;
    cityList.append(limit);
  }
}

function getFilteredCountries() {
  return state.countries
    .map((country) => ({ country, rank: getSearchRank(country) }))
    .filter(({ country, rank }) => {
      const visited = getVisitedCount(country);
      const countryPercent = percent(visited, country.cities.length);
      const matchesFilter =
        state.filter === "all" ||
        (state.filter === "started" && visited > 0 && countryPercent < 100) ||
        (state.filter === "completed" && countryPercent === 100) ||
        (state.filter === "empty" && visited === 0);

      return matchesFilter && (!state.query || rank < 4);
    })
    .sort((a, b) => a.rank - b.rank || a.country.country.localeCompare(b.country.country, "fr"))
    .map(({ country }) => country);
}

function getVisibleCities(country) {
  if (!state.query || country.country.toLowerCase().includes(state.query)) return country.cities;
  return country.cities.filter((city) => city.toLowerCase().includes(state.query));
}

function getSearchRank(country) {
  if (!state.query) return 0;
  const countryName = country.country.toLowerCase();
  if (countryName === state.query) return 0;
  if (countryName.startsWith(state.query)) return 1;
  if (countryName.includes(state.query)) return 2;
  return country.cities.some((city) => city.toLowerCase().includes(state.query)) ? 3 : 4;
}

function addCustomCity(countryName, rawCity) {
  const city = rawCity.trim();
  if (!city) return;
  const country = state.countries.find((item) => item.country === countryName);
  if (!country) return;
  country.cities = uniqueSorted([...country.cities, city]);
  state.customCities[countryName] = uniqueSorted([...(state.customCities[countryName] || []), city]);
  saveProgress();
  state.openCountry = countryName;
  render();
}

function getVisitedCount(country) {
  return country.cities.filter((city) => state.visited.has(cityKey(country.country, city))).length;
}

function countValidVisitedCities() {
  const validKeys = new Set();
  state.countries.forEach((country) => {
    country.cities.forEach((city) => validKeys.add(cityKey(country.country, city)));
  });
  return [...state.visited].filter((key) => validKeys.has(key)).length;
}

function getTopCountry() {
  return state.countries
    .map((country) => ({
      country: country.country,
      visited: getVisitedCount(country),
      total: country.cities.length,
      percent: percent(getVisitedCount(country), country.cities.length),
    }))
    .filter((country) => country.visited > 0)
    .sort((a, b) => b.percent - a.percent || b.visited - a.visited)[0];
}

function getVisitedCountryCoordinates() {
  return state.countries
    .filter((country) => getVisitedCount(country) > 0)
    .map((country) => {
      const meta = state.countryMeta.get(country.country);
      return meta?.latlng ? { name: country.country, lat: meta.latlng[0], lng: meta.latlng[1] } : null;
    })
    .filter(Boolean);
}

function saveProgress() {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      visited: [...state.visited],
      customCities: state.customCities,
    }),
  );
}

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    state.visited = new Set(saved.visited || []);
    state.customCities = saved.customCities || {};
  } catch {
    state.visited = new Set();
    state.customCities = {};
  }
}

function exportProgress() {
  const blob = new Blob([localStorage.getItem(STORAGE_KEY) || "{}"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "mes-voyages.json";
  link.click();
  URL.revokeObjectURL(url);
}

async function importProgress(event) {
  const [file] = event.target.files;
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    state.visited = new Set(data.visited || []);
    state.customCities = data.customCities || {};
    saveProgress();
    render();
  } finally {
    event.target.value = "";
  }
}

function setupGlobe() {
  const container = document.querySelector("#globe");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0.25, 3.15);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.append(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 2.1;
  controls.maxDistance = 4.8;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.35;

  const globeGroup = new THREE.Group();
  scene.add(globeGroup);

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(1, 96, 96),
    new THREE.MeshStandardMaterial({
      color: 0xffb3d1,
      roughness: 0.72,
      metalness: 0.04,
    }),
  );
  globeGroup.add(sphere);

  const wire = new THREE.Mesh(
    new THREE.SphereGeometry(1.006, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.2 }),
  );
  globeGroup.add(wire);

  const markers = new THREE.Group();
  globeGroup.add(markers);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xff7ab8, 2.4));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(3, 2, 4);
  scene.add(keyLight);

  function resize() {
    const rect = container.getBoundingClientRect();
    const size = Math.max(1, Math.floor(Math.min(rect.width, rect.height || rect.width)));
    renderer.setSize(size, size, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
  }

  function updateMarkers(coords) {
    markers.clear();
    coords.forEach((coord) => {
      const point = latLngToVector(coord.lat, coord.lng, 1.04);
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.025, 16, 16),
        new THREE.MeshBasicMaterial({ color: 0xdb2777 }),
      );
      dot.position.copy(point);
      markers.add(dot);
    });
  }

  function animate() {
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }

  window.addEventListener("resize", resize);
  resize();
  animate();

  globe = {
    updateMarkers,
    reset() {
      controls.reset();
      camera.position.set(0, 0.25, 3.15);
    },
  };
}

function latLngToVector(lat, lng, radius) {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

function percent(value, total) {
  return total > 0 ? Math.round((value / total) * 100) : 0;
}

function cityKey(country, city) {
  return `${country}::${city}`.toLowerCase();
}

function uniqueSorted(items) {
  return [...new Set(items.filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
}
