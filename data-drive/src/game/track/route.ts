/**
 * A route is just a list of points in local metres (x east, y up, z south).
 * The demo road is hand-made. Later, a GPS activity can be projected into this
 * same shape, so nothing downstream (track, terrain, physics) needs to know
 * where the points came from.
 */
export interface RoutePoint {
  x: number;
  y: number;
  z: number;
}

import type { SkyThemeId } from '../render/sky';

export interface Route {
  id: string;
  name: string;
  /** Only closed loops are supported in this milestone. */
  closed: true;
  halfWidth: number;
  shoulder: number;
  theme?: SkyThemeId;
  points: RoutePoint[];
}

const p = (x: number, y: number, z: number): RoutePoint => ({ x, y, z });

export const DEMO_ROUTE: Route = {
  id: 'ember-pass',
  name: 'Ember Pass',
  closed: true,
  halfWidth: 6,
  shoulder: 1.5,
  theme: 'sunset',
  points: [
    // Valley straight (start / finish)
    p(-160, 0, 300),
    p(-20, 0, 306),
    p(120, 1, 302),
    // Climbing left-hander
    p(245, 5, 282),
    p(322, 10, 222),
    p(338, 16, 142),
    // S-bend
    p(292, 21, 72),
    p(322, 27, -2),
    p(390, 32, -62),
    p(392, 38, -158),
    // Summit hairpin
    p(335, 43, -222),
    p(256, 45, -212),
    p(214, 47, -148),
    p(146, 49, -112),
    p(84, 52, -148),
    p(68, 54, -232),
    // Ridge run
    p(16, 55, -296),
    p(-70, 52, -304),
    p(-132, 48, -250),
    p(-200, 44, -264),
    p(-282, 38, -238),
    // Descent with switchback
    p(-298, 31, -164),
    p(-232, 27, -100),
    p(-262, 22, -30),
    p(-354, 16, 14),
    p(-378, 10, 112),
    p(-330, 4, 222),
    p(-258, 1, 286),
  ],
};

export const COASTLINE_ROUTE: Route = {
  id: 'coastline-run',
  name: 'Coastline Run',
  closed: true,
  halfWidth: 6.5,
  shoulder: 1.5,
  theme: 'coastal',
  points: [
    p(-200, 0, 260),
    p(-40, 0, 270),
    p(140, 2, 260),
    p(290, 5, 210),
    p(370, 9, 110),
    p(380, 12, -10),
    p(310, 10, -120),
    p(210, 7, -190),
    p(120, 4, -250),
    p(-10, 2, -280),
    p(-140, 5, -260),
    p(-260, 8, -210),
    p(-350, 11, -130),
    p(-370, 9, -10),
    p(-330, 5, 110),
    p(-280, 2, 200),
  ],
};

export const APEX_CIRCUIT_ROUTE: Route = {
  id: 'apex-circuit',
  name: 'Apex Circuit',
  closed: true,
  halfWidth: 7.5,
  shoulder: 1.8,
  theme: 'twilight',
  points: [
    p(-220, 0, 200),
    p(-40, 0, 200),
    p(160, 0, 200),
    p(280, 1, 180),
    p(320, 2, 110),
    p(280, 2, 30),
    p(170, 1, 20),
    p(90, 0, -20),
    p(110, 1, -110),
    p(210, 2, -160),
    p(260, 3, -230),
    p(180, 3, -290),
    p(20, 2, -270),
    p(-90, 1, -220),
    p(-140, 1, -120),
    p(-230, 2, -90),
    p(-300, 2, -20),
    p(-290, 1, 100),
  ],
};

export const ALPINE_SWITCHBACKS_ROUTE: Route = {
  id: 'alpine-switchbacks',
  name: 'Alpine Switchbacks',
  closed: true,
  halfWidth: 5.5,
  shoulder: 1.4,
  theme: 'alpine',
  points: [
    p(-160, 0, 260),
    p(0, 0, 260),
    p(150, 4, 240),
    p(250, 12, 180),
    p(270, 22, 100),
    p(190, 28, 40),
    p(80, 34, 60),
    p(40, 40, -10),
    p(140, 46, -70),
    p(240, 52, -110),
    p(220, 58, -190),
    p(110, 62, -240),
    p(-20, 60, -220),
    p(-100, 54, -270),
    p(-220, 46, -240),
    p(-260, 36, -150),
    p(-190, 28, -80),
    p(-270, 20, -10),
    p(-310, 12, 90),
    p(-260, 4, 190),
  ],
};

export const BUILTIN_ROUTES: Route[] = [
  DEMO_ROUTE,
  COASTLINE_ROUTE,
  APEX_CIRCUIT_ROUTE,
  ALPINE_SWITCHBACKS_ROUTE,
];

