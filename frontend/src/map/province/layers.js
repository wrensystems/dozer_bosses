export const LAYERS = {
  communities: {
    label: "Communities",
    color: "#285b4a",
    group: "Reference",
    on: true,
  },
  healthcare: {
    label: "Healthcare facilities",
    color: "#006e74",
    group: "Reference",
    on: false,
  },
  roads: {
    label: "Numbered roads & ferries",
    color: "#986b3e",
    group: "Reference",
    on: true,
  },
  hydro: {
    label: "Rivers & lakes",
    color: "#39839e",
    group: "Reference",
    on: true,
  },
  districts: {
    label: "Municipal districts",
    color: "#687569",
    group: "Reference",
    on: false,
  },
  boundary: {
    label: "Provincial boundary",
    color: "#4c6755",
    group: "Reference",
    on: true,
  },
  wildfires: {
    label: "Reported wildfire locations",
    color: "#c83e21",
    group: "Official reports",
    on: true,
  },
  perimeters: {
    label: "Reported fire perimeters",
    color: "#c83e21",
    group: "Official reports",
    on: true,
  },
  alerts: {
    label: "Alberta Emergency Alerts",
    color: "#953b71",
    group: "Official reports",
    on: true,
  },
  history: {
    label: "Historical fire points",
    color: "#90632e",
    group: "Historical",
    on: false,
  },
  archivedArea: {
    label: "Historical perimeters",
    color: "#99612b",
    group: "Historical",
    on: false,
  },
};
export const FEEDS = ["wildfires", "perimeters", "alerts"];
export const VIEW_TYPES = {
  communities: "Communities",
  healthcare: "Healthcare",
  geography: "Geography",
  history: "Historical fires",
  wildfires: "Reported fires",
  alerts: "Emergency alerts",
};
