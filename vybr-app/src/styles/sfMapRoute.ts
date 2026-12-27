export interface MapWaypoint {
  id: number;
  x: number;
  y: number;
  streetName: string;
  neighborhood: string;
  walkMinsFromPrev: number;
  distanceLabel: string;
}

export interface NeighborhoodLabel {
  name: string;
  x: number;
  y: number;
}

export const MAP_WIDTH = 2400;
export const MAP_HEIGHT = 1800;

/** Northeastern San Francisco peninsula terrain silhouette */
export const SF_LAND_PATH =
  "M 0 1800 L 0 280 L 140 280 L 290 270 L 460 285 L 620 265 L 780 280 L 940 275 L 1110 260 L 1260 285 L 1410 265 L 1540 245 L 1660 260 L 1765 320 L 1855 410 L 1915 510 L 1965 620 L 2015 735 L 2040 855 L 2010 980 L 2050 1115 L 2095 1250 L 2070 1390 L 2035 1540 L 2020 1800 Z";

export const SF_ELEVATION_PATH =
  "M 420 620 Q 680 510 960 560 T 1420 640 Q 1380 820 1120 880 T 580 830 Z";

export const SF_PARKS: ReadonlyArray<{ name: string; d: string }> = [
  {
    name: "Presidio",
    d: "M 130 330 L 520 315 L 545 560 L 280 595 L 115 520 Z",
  },
  {
    name: "Golden Gate Park",
    d: "M 0 910 L 430 905 L 430 1055 L 0 1060 Z",
  },
  {
    name: "Alamo Square",
    d: "M 775 885 L 895 885 L 895 975 L 775 975 Z",
  },
  {
    name: "Lafayette Park",
    d: "M 865 570 L 985 570 L 985 650 L 865 650 Z",
  },
  {
    name: "Washington Square",
    d: "M 1395 430 L 1475 430 L 1475 495 L 1395 495 Z",
  },
  {
    name: "Yerba Buena Gardens",
    d: "M 1495 910 L 1605 910 L 1605 995 L 1495 995 Z",
  },
  {
    name: "Mission Dolores Park",
    d: "M 920 1245 L 1055 1245 L 1055 1390 L 920 1390 Z",
  },
  {
    name: "Rincon Park",
    d: "M 1920 795 L 1995 810 L 1985 955 L 1910 940 Z",
  },
];

export const SF_NEIGHBORHOODS: ReadonlyArray<NeighborhoodLabel> = [
  { name: "EMBARCADERO", x: 1855, y: 690 },
  { name: "FINANCIAL DISTRICT", x: 1625, y: 660 },
  { name: "CHINATOWN", x: 1410, y: 600 },
  { name: "NORTH BEACH", x: 1395, y: 405 },
  { name: "FISHERMAN'S WHARF", x: 1185, y: 315 },
  { name: "NOB HILL", x: 1215, y: 615 },
  { name: "RUSSIAN HILL", x: 1110, y: 455 },
  { name: "MARINA", x: 755, y: 380 },
  { name: "PACIFIC HEIGHTS", x: 825, y: 540 },
  { name: "HAYES VALLEY", x: 955, y: 980 },
  { name: "SOMA", x: 1510, y: 1095 },
  { name: "MISSION DISTRICT", x: 1170, y: 1395 },
  { name: "CASTRO", x: 755, y: 1295 },
  { name: "ALAMO SQUARE", x: 835, y: 930 },
];

/** Ordered continuous walking loop of 36 iconic SF stops */
export const SF_WAYPOINTS: ReadonlyArray<MapWaypoint> = [
  { id: 0, x: 1930, y: 690, streetName: "Ferry Building", neighborhood: "Embarcadero", walkMinsFromPrev: 3, distanceLabel: "0.2 mi" },
  { id: 1, x: 1845, y: 745, streetName: "Embarcadero Plaza", neighborhood: "Embarcadero", walkMinsFromPrev: 2, distanceLabel: "0.1 mi" },
  { id: 2, x: 1740, y: 805, streetName: "Salesforce Park", neighborhood: "SoMa", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 3, x: 1650, y: 730, streetName: "Montgomery St", neighborhood: "Financial District", walkMinsFromPrev: 3, distanceLabel: "0.2 mi" },
  { id: 4, x: 1575, y: 645, streetName: "Transamerica Pyramid", neighborhood: "Financial District", walkMinsFromPrev: 3, distanceLabel: "0.2 mi" },
  { id: 5, x: 1495, y: 625, streetName: "Portsmouth Square", neighborhood: "Chinatown", walkMinsFromPrev: 2, distanceLabel: "0.1 mi" },
  { id: 6, x: 1420, y: 560, streetName: "Grant Ave", neighborhood: "Chinatown", walkMinsFromPrev: 3, distanceLabel: "0.1 mi" },
  { id: 7, x: 1430, y: 465, streetName: "Washington Square", neighborhood: "North Beach", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 8, x: 1525, y: 390, streetName: "Coit Tower Steps", neighborhood: "Telegraph Hill", walkMinsFromPrev: 5, distanceLabel: "0.3 mi" },
  { id: 9, x: 1400, y: 335, streetName: "Filbert St", neighborhood: "North Beach", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 10, x: 1255, y: 395, streetName: "Lombard St", neighborhood: "Russian Hill", walkMinsFromPrev: 5, distanceLabel: "0.3 mi" },
  { id: 11, x: 1145, y: 315, streetName: "Ghirardelli Square", neighborhood: "Fisherman's Wharf", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 12, x: 1020, y: 300, streetName: "Aquatic Park", neighborhood: "Fisherman's Wharf", walkMinsFromPrev: 3, distanceLabel: "0.2 mi" },
  { id: 13, x: 890, y: 315, streetName: "Fort Mason", neighborhood: "Marina", walkMinsFromPrev: 5, distanceLabel: "0.3 mi" },
  { id: 14, x: 745, y: 335, streetName: "Marina Green", neighborhood: "Marina", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 15, x: 590, y: 365, streetName: "Crissy Field", neighborhood: "Presidio", walkMinsFromPrev: 5, distanceLabel: "0.3 mi" },
  { id: 16, x: 515, y: 445, streetName: "Palace of Fine Arts", neighborhood: "Marina", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 17, x: 640, y: 515, streetName: "Chestnut St", neighborhood: "Marina", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 18, x: 740, y: 595, streetName: "Fillmore St", neighborhood: "Pacific Heights", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 19, x: 910, y: 615, streetName: "Lafayette Park", neighborhood: "Pacific Heights", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 20, x: 775, y: 710, streetName: "Alta Plaza", neighborhood: "Pacific Heights", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 21, x: 790, y: 825, streetName: "Divisadero St", neighborhood: "Western Addition", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 22, x: 835, y: 925, streetName: "Alamo Square", neighborhood: "Alamo Square", walkMinsFromPrev: 3, distanceLabel: "0.2 mi" },
  { id: 23, x: 960, y: 980, streetName: "Hayes Valley", neighborhood: "Hayes Valley", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 24, x: 1125, y: 940, streetName: "Civic Center", neighborhood: "Civic Center", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 25, x: 1275, y: 910, streetName: "Market & 7th", neighborhood: "SoMa", walkMinsFromPrev: 3, distanceLabel: "0.2 mi" },
  { id: 26, x: 1185, y: 1090, streetName: "Folsom St", neighborhood: "SoMa", walkMinsFromPrev: 5, distanceLabel: "0.3 mi" },
  { id: 27, x: 990, y: 1290, streetName: "Mission Dolores", neighborhood: "Mission District", walkMinsFromPrev: 7, distanceLabel: "0.4 mi" },
  { id: 28, x: 1085, y: 1350, streetName: "Valencia St", neighborhood: "Mission District", walkMinsFromPrev: 3, distanceLabel: "0.2 mi" },
  { id: 29, x: 1165, y: 1475, streetName: "24th St Mission", neighborhood: "Mission District", walkMinsFromPrev: 4, distanceLabel: "0.2 mi" },
  { id: 30, x: 1385, y: 1435, streetName: "Potrero Ave", neighborhood: "Potrero Hill", walkMinsFromPrev: 6, distanceLabel: "0.3 mi" },
  { id: 31, x: 1615, y: 1380, streetName: "Potrero Hill", neighborhood: "Potrero Hill", walkMinsFromPrev: 5, distanceLabel: "0.3 mi" },
  { id: 32, x: 1860, y: 1345, streetName: "Chase Center", neighborhood: "Mission Bay", walkMinsFromPrev: 6, distanceLabel: "0.3 mi" },
  { id: 33, x: 1920, y: 1155, streetName: "Oracle Park", neighborhood: "Mission Bay", walkMinsFromPrev: 5, distanceLabel: "0.3 mi" },
  { id: 34, x: 1945, y: 930, streetName: "Rincon Park", neighborhood: "Embarcadero", walkMinsFromPrev: 6, distanceLabel: "0.3 mi" },
  { id: 35, x: 1955, y: 805, streetName: "Cupid's Span", neighborhood: "Embarcadero", walkMinsFromPrev: 3, distanceLabel: "0.2 mi" },
];
