// W22NDC field equipment. +Y up, the native weapon axis points towards -X.
// Each distance uses an independent mesh with the same base plane and envelope.
import {
    Casting,
    X,
    Y,
    Z,
    TAU,
    add,
    mul,
    unit,
    alloy,
    light,
    edge,
    dark,
    recess,
    steel,
    pad,
    enamel,
    copper,
    ruby,
    amber,
    blue,
    ink
} from './castings.mjs';
import { envelopes } from '../../public/mount-plan.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const machined = [
    'tool',
    'plate',
    'plate-light',
    'gun-precision',
    'anti-air',
    'art',
    'ammo-ap',
    'ammo-aa',
    'ammo-art',
    'contact',
    'drop',
    'press',
    'bearing',
    'rotor',
    'regulator'
];

export function moduleModel(id, far = false, master = false) {
    if (!machined.includes(id)) throw Error('Undefined FFA part ' + id);
    const g = new Casting(far, master),
        L = g.level,
        D = [-1, 1],
        circle = L(8, 16, 40);
    const around = (n, f, angle = 0) => {
        for (let i = 0; i < n; ++i) {
            const t = angle + (TAU * i) / n;
            f(Math.cos(t), Math.sin(t), t, i);
        }
    };
    const radial = (t, r, y, side = 0) => [
        Math.cos(t) * r - Math.sin(t) * side,
        y,
        Math.sin(t) * r + Math.cos(t) * side
    ];
    const hub = (p, axis, r, depth, ring = alloy) => {
        const at = (f) => add(p, mul(axis, depth * f));
        g.boss(at(0.28), axis, r, 0.59 * depth, ring, 0, circle);
        g.boss(at(0.66), axis, r * 0.83, depth * 0.34, recess, 0, circle);
        g.boss(at(0.83), axis, r * 0.685, depth * 0.29, edge, 0, circle);
        if (!far) g.boss(at(0.945), axis, r * 0.427, depth * 0.169, dark, 0, L(6, 10, 20));
        if (master) {
            g.boss(at(1), axis, r * 0.32, depth * 0.114, steel, 0, 6);
            g.boss(at(1.05), axis, r * 0.2, depth * 0.08, pad, 0, 6);
        }
    };
    // Platform reference is the centre of the thrust bearing at y=0.
    function pedestal(x, r, h) {
        g.group('Slew bearing');
        const p = [x, 0, 0],
            n = L(10, 24, 52);
        g.turn(
            p,
            Y,
            [
                [0, 0],
                [0, r * 0.91],
                [0.08 * h, r],
                [0.3 * h, r],
                [0.38 * h, r * 0.87],
                [0.38 * h, 0]
            ],
            steel,
            n
        );
        g.boss([x, 0.5 * h, 0], Y, r * 0.91, 0.38 * h, enamel, 0, n);
        g.turn(
            p,
            Y,
            [
                [h * 0.6, 0],
                [h * 0.6, r * 0.92],
                [h * 0.72, r * 0.99],
                [h * 0.91, r * 0.95],
                [h, r * 0.74],
                [h, 0]
            ],
            alloy,
            n
        );
        if (!far) {
            g.boss([x, h * 0.344, 0], Y, r * 0.942, h * 0.103, edge, r * 0.847, n);
            g.boss([x, h, 0], Y, r * 0.665, h * 0.18, recess, 0, n);
            if (master) {
                around(12, (u, v) => g.screw([x + u * r * 0.84, h * 0.975, v * r * 0.84], Y, r * 0.047));
                around(24, (u, v) =>
                    g.boss([x + u * r * 0.955, h * 0.21, v * r * 0.955], Y, r * 0.063, h * 0.223, dark, 0, 6)
                );
            }
        }
    }
    // A turned, recessed optical port. Keep glass behind the protective lip.
    function port(p, axis, r, lens, open = false) {
        const at = (f) => add(p, mul(axis, r * f)),
            n = L(8, 16, 40);
        g.boss(at(-0.14), axis, r, 0.29 * r, edge, r * 0.718, n, 0.088);
        g.boss(at(-0.295), axis, r * 0.79, 0.39 * r, recess, r * 0.606, n, 0.06);
        g.orb(at(-0.312), axis, r * 0.62, r * (open ? 0.072 : 0.263), lens, n);
        if (!far) g.boss(at(-0.142), axis, r * 0.733, r * 0.059, open ? dark : copper, r * 0.62, n, 0.053);
        if (master && open) {
            g.boss(at(-0.216), axis, r * 0.63, r * 0.08, steel, r * 0.417, n);
            around(8, (u, v, t) => {
                const uAxis = Math.abs(axis[0]) > 0.75 ? unit([-axis[1], axis[0], 0]) : unit([axis[1], -axis[0], 0]);
                if (Math.abs(axis[2]) < 0.001)
                    g.screw(add(add(at(0.004), mul(uAxis, u * r * 0.858)), [0, 0, v * r * 0.858]), axis, r * 0.048);
            });
        }
    }
    function precision() {
        pedestal(0.3385, 0.329, 0.135);
        for (const s of D) {
            g.group('Trunnions');
            const at = (z) => [0.336, 0.507, s * z];
            g.web([0.327, 0.323, s * 0.195], Y, X, 0.248, 0.199, 0.124, 0.092, 0.116, alloy, {
                taper: -0.27,
                dx: -0.036,
                swell: 0.35,
                warp: (q) => [q[0], q[1], q[2] + s * (q[1] - 0.3) * 0.125]
            });
            g.rib(
                [
                    [0.13, 0.089, s * 0.133, 0.055, 0.048],
                    [0.203, 0.148, s * 0.173, 0.055, 0.057],
                    [0.305, 0.129, s * 0.2, 0.04, 0.05],
                    [0.494, 0.09, s * 0.121, 0.054, 0.047]
                ],
                Z,
                light
            );
            hub(at(0.186), [0, 0, s], 0.155, 0.171);
            if (!far)
                g.rib(
                    [
                        [0.17, 0.172, s * 0.155, 0.017],
                        [0.199, 0.285, s * 0.163, 0.014],
                        [0.27, 0.438, s * 0.209, 0.028]
                    ],
                    Z,
                    enamel
                );
        }
        g.group('Receiver', true);
        const y = 0.526;
        g.turn(
            [0, y, 0],
            X,
            [
                [-0.309, 0],
                [-0.309, 0.119],
                [-0.166, 0.149],
                [0.053, 0.168],
                [0.301, 0.178],
                [0.467, 0.162],
                [0.579, 0.102],
                [0.58, 0]
            ],
            recess,
            circle
        );
        g.boss([0.34, y, 0], X, 0.166, 0.317, enamel, 0, circle, 0.24);
        for (const s of D) {
            // The sides of the optical cradle are structural loops with a common rear spine.
            g.web([0.025, 0.559, s * 0.129], X, Y, 0.653, 0.238, 0.491, 0.161, 0.103, alloy, {
                power: 0.91,
                taper: 0.43,
                dx: -0.085,
                dy: -0.016,
                swell: 0.18,
                warp: (q, t, m) => [
                    q[0],
                    q[1] + 0.021 * (1 - Math.cos(t) ** 2),
                    q[2] + s * (0.035 * Math.cos(t) - 0.049 * Math.cos(t * 2))
                ]
            });
            g.rib(
                [
                    [0.284, 0.683, s * 0.135, 0.065, 0.061],
                    [0.387, 0.744, s * 0.107, 0.056, 0.073],
                    [0.54, 0.722, s * 0.093, 0.073, 0.064],
                    [0.633, 0.56, s * 0.079, 0.082, 0.046]
                ],
                Z,
                light
            );
            if (!far)
                g.rib(
                    [
                        [-0.43, 0.67, s * 0.084, 0.02, 0.025],
                        [-0.16, 0.728, s * 0.106, 0.015, 0.022],
                        [0.131, 0.779, s * 0.147, 0.021, 0.033],
                        [0.343, 0.723, s * 0.112, 0.017, 0.024]
                    ],
                    Z,
                    enamel
                );
        }
        g.group('Collimator', true);
        g.turn(
            [0, y, 0],
            X,
            [
                [-0.616, 0],
                [-0.616, 0.091],
                [-0.447, 0.101],
                [-0.229, 0.128],
                [-0.079, 0.138],
                [-0.047, 0.118],
                [-0.047, 0]
            ],
            blue,
            circle
        );
        g.boss([-0.167, y, 0], X, 0.154, 0.068, dark, 0, circle);
        g.boss([-0.481, y, 0], X, 0.117, 0.052, edge, 0, circle);
        port([-0.68, y, 0], [-1, 0, 0], 0.136, ink, true);
        if (!far) {
            g.boss([-0.577, y, 0], X, 0.118, 0.053, steel, 0.086, circle);
            g.boss([-0.257, y, 0], X, 0.135, 0.019, copper, 0, circle);
            g.boss([0.591, y, 0], X, 0.115, 0.071, dark, 0, circle);
            for (const s of D) g.screw([0.513, 0.703, 0.136 * s], mul(Z, s), 0.026);
            if (master)
                for (let i = 0; i < 7; i++)
                    g.boss([-0.217 + i * 0.016, y, 0], X, 0.141, 0.007, copper, 0, circle, 0.021);
        }
    }
    function antiair() {
        pedestal(0.0305, 0.196, 0.05);
        for (const s of D) {
            g.group('Elevation cradle');
            g.web([0.069, 0.126, s * 0.142], X, Y, 0.124, 0.092, 0.063, 0.043, 0.041, alloy, {
                taper: 0.245,
                dx: -0.013,
                dy: -0.018,
                swell: 0.18,
                warp: (q) => [q[0], q[1], q[2] - (s * 0.027 * (q[1] - 0.12)) / 0.12]
            });
            g.rib(
                [
                    [-0.079, 0.034, s * 0.056, 0.038, 0.018],
                    [-0.021, 0.067, s * 0.123, 0.024, 0.021],
                    [0.123, 0.034, s * 0.109, 0.029, 0.015]
                ],
                Z,
                dark
            );
            hub([0.091, 0.149, s * 0.131], [0, 0, s], 0.064, 0.087);
            g.group(s < 0 ? 'Port optic' : 'Starboard optic', true);
            const dir = unit([-0.93, 0.366, 0]),
                p = [0.078, 0.146, s * 0.078];
            const get = (k) => add(p, mul(dir, k));
            const start = get(-0.105);
            g.turn(
                p,
                dir,
                [
                    [-0.124, 0],
                    [-0.115, 0.043],
                    [-0.052, 0.07],
                    [0.04, 0.066],
                    [0.17, 0.048],
                    [0.261, 0.055],
                    [0.277, 0.046],
                    [0.277, 0]
                ],
                steel,
                circle
            );
            g.boss(get(-0.036), dir, 0.073, 0.105, enamel, 0, circle, 0.24);
            g.boss(get(0.128), dir, 0.052, 0.084, blue, 0, circle, 0.15);
            port(get(0.301), dir, 0.058, amber, true);
            for (const side of D)
                g.rib(
                    [
                        [...add(start, [0, 0.008, side * 0.018]), 0.034, 0.046],
                        [...add(get(-0.017), [0.012, 0.07, side * 0.027]), 0.04, 0.022],
                        [...add(get(0.111), [0.016, 0.057, side * 0.036]), 0.024, 0.012],
                        [...add(get(0.216), [0.009, 0.041, side * 0.036]), 0.014, 0.011],
                        [...add(get(0.274), [0, 0.001, side * 0.041]), 0.024, 0.033]
                    ],
                    Z,
                    alloy
                );
            if (!far) {
                g.boss(get(0.229), dir, 0.057, 0.032, edge, 0, circle);
                g.boss(get(0.037), dir, 0.069, 0.018, light, 0, circle);
                g.rib(
                    [
                        [0.144, 0.112, s * 0.07, 0.027, 0.029],
                        [0.098, 0.091, s * 0.089, 0.033, 0.012],
                        [-0.017, 0.107, s * 0.089, 0.016, 0.009],
                        [-0.156, 0.192, s * 0.077, 0.025, 0.018]
                    ],
                    Z,
                    dark
                );
                if (master)
                    for (let k = 0; k < 4; k++) g.boss(get(0.052 + 0.011 * k), dir, 0.062, 0.007, copper, 0, circle);
            }
        }
    }
    function artillery() {
        pedestal(0.464, 0.53, 0.202);
        const p = [0.441, 0.666, 0],
            dir = unit([-1, 0.246, 0]),
            at = (k) => add(p, mul(dir, k));
        for (const s of D) {
            g.group('Trunnions');
            g.web([0.434, 0.426, s * 0.35], X, Y, 0.346, 0.347, 0.165, 0.14, 0.164, alloy, {
                dx: -0.031,
                dy: -0.076,
                taper: 0.08,
                swell: 0.21,
                warp: (q) => [q[0], q[1], q[2] + s * (q[1] - 0.44) * 0.14]
            });
            g.rib(
                [
                    [0.135, 0.129, s * 0.215, 0.105, 0.07],
                    [0.216, 0.223, s * 0.317, 0.064, 0.075],
                    [0.377, 0.234, s * 0.344, 0.057, 0.061],
                    [0.72, 0.112, s * 0.259, 0.09, 0.078]
                ],
                Z,
                light
            );
            hub([0.43, 0.647, s * 0.306], [0, 0, s], 0.235, 0.259);
            if (!far)
                g.rib(
                    [
                        [0.173, 0.199, s * 0.282, 0.042, 0.042],
                        [0.184, 0.412, s * 0.32, 0.037, 0.039],
                        [0.32, 0.556, s * 0.342, 0.067, 0.083]
                    ],
                    Z,
                    enamel
                );
        }
        g.group('Magnetic chamber', true);
        g.turn(
            p,
            dir,
            [
                [-0.526, 0],
                [-0.494, 0.136],
                [-0.359, 0.281],
                [-0.139, 0.359],
                [0.169, 0.345],
                [0.392, 0.277],
                [0.581, 0.241],
                [0.707, 0.223],
                [0.809, 0.214],
                [0.809, 0]
            ],
            recess,
            circle
        );
        g.boss(at(-0.177), dir, 0.358, 0.515, enamel, 0, circle, 0.35);
        g.boss(at(0.744), dir, 0.25, 0.482, steel, 0, circle, 0.32);
        g.boss(at(0.981), dir, 0.233, 0.34, amber, 0, circle, 0.14);
        g.boss(at(1.194), dir, 0.284, 0.227, recess, 0, circle, 0.13);
        g.group('Petal shroud', true);
        around(
            4,
            (u, v, t) => {
                const side = [dir[1] * u, -dir[0] * u, v],
                    a = [-dir[1] * v, dir[0] * v, u];
                const rail = (k, r, d, e) => [...add(at(k), mul(side, r)), d, e];
                g.rib(
                    [
                        rail(-0.443, 0.099, 0.151, 0.093),
                        rail(-0.32, 0.321, 0.201, 0.094),
                        rail(-0.094, 0.409, 0.149, 0.061),
                        rail(0.21, 0.426, 0.116, 0.048),
                        rail(0.588, 0.351, 0.087, 0.036),
                        rail(0.961, 0.303, 0.063, 0.047),
                        rail(1.271, 0.276, 0.153, 0.075),
                        rail(1.438, 0.212, 0.118, 0.074)
                    ],
                    a,
                    alloy
                );
                if (!far) {
                    g.rib(
                        [
                            rail(-0.398, 0.184, 0.076, 0.057),
                            rail(-0.34, 0.323, 0.119, 0.047),
                            rail(-0.124, 0.402, 0.074, 0.035),
                            rail(0.184, 0.417, 0.044, 0.023),
                            rail(0.481, 0.364, 0.014, 0.017)
                        ],
                        a,
                        enamel
                    );
                    g.rib(
                        [
                            rail(1.266, 0.256, 0.089, 0.056),
                            rail(1.338, 0.307, 0.077, 0.034),
                            rail(1.451, 0.204, 0.062, 0.043)
                        ],
                        a,
                        light
                    );
                }
            },
            Math.PI * 0.25
        );
        for (const x of far ? [0.181, 0.65] : [0.185, 0.443, 0.655, 1.121]) {
            const r = x < 0.2 ? 0.399 : x < 0.52 ? 0.355 : x < 0.9 ? 0.323 : 0.298;
            g.boss(at(x), dir, r, 0.071, dark, r * 0.73, circle, 0.151);
            if (master) g.boss(at(x + 0.037), dir, r * 0.977, 0.019, edge, r * 0.825, circle);
        }
        g.group('Discharge', true);
        port(at(1.467), dir, 0.289, amber, true);
        if (!far) g.boss(at(1.332), dir, 0.292, 0.129, edge, 0.209, circle);
        if (master) for (let j = 0; j < 7; j++) g.boss(at(0.587 + 0.037 * j), dir, 0.276, 0.015, copper, 0, circle);
    }
    function piercer() {
        // An elongated removable cartridge with paired locking rings.
        const p = [0, 0.18, 0],
            n = L(10, 20, 44);
        g.boss([0, 0.021, 0], Y, 0.194, 0.042, steel, 0, circle, 0.18, {
            power: 0.72,
            hint: X,
            warp: (q) => [q[0] * 1.23, q[1], q[2] * 0.69]
        });
        g.group('Sleeve');
        g.turn(
            p,
            X,
            [
                [-0.32, 0],
                [-0.317, 0.089],
                [-0.243, 0.137],
                [-0.177, 0.139],
                [0.177, 0.139],
                [0.243, 0.137],
                [0.317, 0.089],
                [0.32, 0]
            ],
            enamel,
            n,
            { power: 0.86, warp: (q) => [q[0], q[1], q[2] * 1.33] }
        );
        for (const s of D) {
            g.group(s < 0 ? 'Breech' : 'Lock');
            const plane = (f) => [s * f, 0.18, 0];
            g.boss(plane(0.196), X, 0.178, 0.083, alloy, 0.127, n, 0.1, {
                power: 0.85,
                warp: (q) => [q[0], q[1], q[2] * 1.32]
            });
            g.boss(plane(0.306), X, 0.105, 0.067, steel, 0, circle);
            g.boss(plane(0.338), X, 0.09, 0.024, edge, 0, circle);
            if (!far) {
                g.boss(plane(0.25), X, 0.144, 0.009, dark, 0.128, n, 0.06, {
                    warp: (q) => [q[0], q[1], q[2] * 1.28]
                });
                for (const d of D) {
                    g.boss([s * 0.196, 0.18, d * 0.208], Z, 0.049, 0.043, dark, 0, L(8, 12, 24));
                    g.screw([s * 0.196, 0.18, d * 0.23], mul(Z, d), 0.029);
                }
                if (s === -1) {
                    g.boss(plane(0.35), X, 0.062, 0.007, recess, 0, 12);
                    g.boss(plane(0.352), X, 0.042, 0.008, copper, 0, 12);
                }
            }
        }
        g.group('Cage');
        around(
            4,
            (u, v, t) => {
                const h = [0, -v, u],
                    k = 1.327;
                const r = (x, z, a, b) => [x, 0.18 + u * z, v * k * z, a, b];
                g.rib(
                    [
                        r(-0.311, 0.076, 0.067, 0.028),
                        r(-0.226, 0.141, 0.066, 0.03),
                        r(-0.162, 0.152, 0.055, 0.029),
                        r(0, 0.15, 0.029, 0.017),
                        r(0.162, 0.152, 0.055, 0.029),
                        r(0.226, 0.141, 0.066, 0.03),
                        r(0.311, 0.076, 0.067, 0.028)
                    ],
                    h,
                    alloy
                );
            },
            Math.PI * 0.25
        );
    }
    function cellPair() {
        // Two individually keyed Anti-air cartridges in a single figure-eight shoe.
        g.boss([0, 0.018, 0], Y, 0.142, 0.036, dark, 0, L(10, 20, 40), 0.165, { power: 0.66 });
        g.boss([0, 0.029, 0], Y, 0.148, 0.014, edge, 0, L(10, 20, 40), 0.065, { power: 0.66 });
        for (const s of D) {
            g.group(s < 0 ? 'Port canister' : 'Starboard canister');
            const p = [0, 0, s * 0.0725],
                n = L(8, 14, 30);
            const opt = { power: 0.85, warp: (q) => [q[0] * 1.513, q[1], q[2]] };
            g.turn(
                p,
                Y,
                [
                    [0.028, 0],
                    [0.03, 0.06],
                    [0.093, 0.072],
                    [0.205, 0.07],
                    [0.27, 0.063],
                    [0.28, 0.052],
                    [0.28, 0]
                ],
                enamel,
                n,
                opt
            );
            g.boss([0, 0.258, p[2]], Y, 0.07, 0.044, steel, 0, n, 0.136, opt);
            g.boss([0, 0.281, p[2]], Y, 0.061, 0.027, light, 0.04, n, 0.158, opt);
            g.orb([0, 0.286, p[2]], Y, 0.04, 0.013, pad, n, opt);
            for (const side of D) {
                g.rib(
                    [
                        [side * 0.081, 0.027, p[2], 0.062, 0.037],
                        [side * 0.115, 0.062, p[2], 0.035, 0.029],
                        [side * 0.12, 0.167, p[2], 0.023, 0.017],
                        [side * 0.107, 0.238, p[2], 0.041, 0.025],
                        [side * 0.065, 0.269, p[2], 0.042, 0.016]
                    ],
                    Z,
                    alloy
                );
                if (!far) g.screw([side * 0.138, 0.067, p[2]], mul(X, side), 0.019);
            }
            if (!far) {
                g.web([0, 0.145, s * 0.134], X, Y, 0.123, 0.119, 0.086, 0.095, 0.023, dark, {
                    power: 0.81,
                    warp: (q) => [q[0], q[1], q[2] - s * 0.043 * (q[0] / 0.118) ** 2]
                });
                g.boss([0, 0.286, p[2]], Y, 0.038, 0.027, copper, 0, n, 0.124, opt);
            }
        }
    }
    function drum() {
        g.group('Magazine carrier');
        const p = [0, 0, 0],
            n = L(12, 30, 66);
        g.turn(
            p,
            Y,
            [
                [0.0, 0],
                [0, 0.318],
                [0.02, 0.37],
                [0.071, 0.38],
                [0.102, 0.35],
                [0.11, 0]
            ],
            steel,
            n,
            { lobes: [6, 0.046] }
        );
        g.group('Cartridge drum');
        g.turn(
            p,
            Y,
            [
                [0.076, 0],
                [0.076, 0.312],
                [0.146, 0.344],
                [0.246, 0.307],
                [0.324, 0.207],
                [0.408, 0.179],
                [0.408, 0]
            ],
            enamel,
            n
        );
        g.boss([0, 0.409, 0], Y, 0.215, 0.094, alloy, 0.143, n);
        g.boss([0, 0.437, 0], Y, 0.149, 0.046, recess, 0.119, n);
        if (!far) {
            g.boss([0, 0.399, 0], Y, 0.215, 0.032, edge, 0.201, n);
            g.boss([0, 0.386, 0], Y, 0.13, 0.087, steel, 0.109, n);
        }
        around(6, (u, v, t) => {
            const h = [-v, 0, u],
                d = [u, 0, v];
            const seq = (r, y, w, k) => [...radial(t, r, y), w, k];
            g.rib(
                [
                    seq(0.298, 0.065, 0.114, 0.066),
                    seq(0.347, 0.118, 0.089, 0.059),
                    seq(0.329, 0.205, 0.048, 0.045),
                    seq(0.252, 0.298, 0.05, 0.035),
                    seq(0.18, 0.373, 0.093, 0.044)
                ],
                h,
                alloy
            );
            if (!far) {
                g.screw(radial(t, 0.389, 0.132), d, 0.032);
                const a = t + TAU / 12;
                g.web(
                    radial(a, 0.313, 0.166),
                    [-Math.sin(a), 0, Math.cos(a)],
                    [-Math.cos(a) * 0.401, 0.916, -Math.sin(a) * 0.401],
                    0.147,
                    0.106,
                    0.112,
                    0.077,
                    0.028,
                    dark,
                    { power: 0.83, n: L(8, 12, 26), warp: (q) => [q[0] * 0.987, q[1], q[2] * 0.987] }
                );
            }
        });
    }
    function armourCase(small) {
        // The part on a rack is the packed cassette. On the machine its coloured
        // latch remains accessible on the side of the fitted armour.
        const n = L(12, 28, 64),
            p = [0, 0, 0],
            edgeShape = { power: 0.362, hint: X };
        g.turn(
            p,
            Y,
            [
                [0, 0],
                [0, 0.616],
                [0.024, 0.68],
                [0.088, 0.68],
                [0.112, 0.627],
                [0.113, 0]
            ],
            steel,
            n,
            edgeShape
        );
        g.group('Stack');
        const layers = small ? 2 : 3;
        for (let i = 0; i < layers; i++) {
            const d = 0.117 / layers;
            g.boss(
                [0, 0.086 + d * (i + 0.54), 0],
                Y,
                0.658 - i * 0.021,
                d * 1.14,
                i % 2 ? dark : alloy,
                0,
                n,
                0.019,
                edgeShape
            );
        }
        g.group('Crown');
        g.boss([0, 0.197, 0], Y, 0.579, 0.055, enamel, 0, n, 0.084, { power: 0.466, hint: X });
        g.web([0, 0.194, 0], X, Z, 0.661, 0.662, 0.532, 0.54, 0.088, light, {
            n,
            power: 0.386,
            arch: 0.006,
            swell: 0.093
        });
        const rows = small ? 3 : 5;
        for (let j = 0; j < rows; j++) {
            const w = (j / (rows - 1) - 0.5) * 0.823;
            const l = 0.564 - 0.36 * w * w,
                th = small ? 0.121 : 0.075;
            g.rib(
                [
                    [-l, 0.203, w, th * 0.54, 0.044],
                    [-l * 0.696, 0.257, w, th, 0.047],
                    [-0.029, 0.274, w, th * 0.883, 0.03],
                    [l * 0.698, 0.252, w, th, 0.045],
                    [l, 0.209, w, th * 0.61, 0.044]
                ],
                Z,
                j % 2 ? steel : light,
                { power: 0.55 }
            );
        }
        for (const s of D) {
            g.rib(
                [
                    [s * 0.486, 0.17, -0.573, 0.054, 0.052],
                    [s * 0.408, 0.251, -0.328, 0.045, 0.056],
                    [s * 0.346, 0.299, 0, 0.065, 0.044],
                    [s * 0.408, 0.251, 0.328, 0.045, 0.056],
                    [s * 0.486, 0.17, 0.573, 0.054, 0.052]
                ],
                X,
                alloy,
                { power: 0.77 }
            );
            if (master) g.screw([s * 0.343, 0.32, 0], Y, 0.042);
            if (!far)
                for (const d of D) {
                    g.boss([s * 0.519, 0.23, d * 0.501], Y, 0.078, 0.073, dark, 0, L(6, 10, 24));
                    g.screw([s * 0.519, 0.268, d * 0.501], Y, 0.059);
                }
        }
    }
    function bumper() {
        // Paired transducers protected by a continuous horseshoe impact bumper.
        const a = unit([-1, 0, 0]),
            n = L(10, 18, 44);
        const opt = { power: 0.68, hint: Y, warp: (q) => [q[0], q[1], q[2] * 1.68] };
        g.boss([0.183, 0.15, 0], X, 0.139, 0.104, dark, 0, n, 0.158, opt);
        g.boss([0.216, 0.15, 0], X, 0.116, 0.06, steel, 0, n, 0.076, opt);
        g.rib(
            [
                [-0.078, 0.151, -0.194, 0.058, 0.042],
                [0.037, 0.156, -0.113, 0.112, 0.12],
                [0.077, 0.15, 0, 0.135, 0.14],
                [0.037, 0.156, 0.113, 0.112, 0.12],
                [-0.078, 0.151, 0.194, 0.058, 0.042]
            ],
            Y,
            steel
        );
        g.group('Contacts');
        for (const s of D) {
            const z = 0.115 * s;
            g.boss([-0.039, 0.149, z], X, 0.093, 0.231, enamel, 0, n, 0.28);
            g.boss([-0.113, 0.149, z], X, 0.109, 0.131, alloy, 0, n, 0.22, { power: 0.82 });
            g.boss([-0.163, 0.149, z], X, 0.098, 0.066, recess, 0, n, 0.09, { power: 0.84 });
            port([-0.208, 0.149, z], a, 0.089, ruby);
            if (!far) {
                g.screw([0.155, 0.146, s * 0.231], mul(Z, s), 0.037);
                g.boss([-0.022, 0.152, z], X, 0.098, 0.027, edge, 0, n);
            }
            for (const side of D)
                g.rib(
                    [
                        [0.178, 0.15 + s * 0.043, side * 0.116, 0.089, 0.059],
                        [0.112, 0.15 + s * 0.089, side * 0.159, 0.058, 0.046],
                        [-0.024, 0.15 + s * 0.12, side * 0.155, 0.04, 0.021],
                        [-0.136, 0.15 + s * 0.102, side * 0.106, 0.059, 0.024],
                        [-0.161, 0.15 + s * 0.077, side * 0.015, 0.019, 0.022]
                    ],
                    Z,
                    alloy
                );
        }
        g.rib(
            [
                [-0.129, 0.052, 0, 0.036, 0.034],
                [-0.197, 0.084, 0, 0.031, 0.032],
                [-0.213, 0.15, 0, 0.015, 0.022],
                [-0.197, 0.216, 0, 0.031, 0.032],
                [-0.129, 0.248, 0, 0.036, 0.034]
            ],
            Z,
            light
        );
    }
    function drop() {
        // Release jaws remain on the belly socket when the pod drops.
        g.group('Detent');
        g.boss([0, 0.277, 0], Y, 0.164, 0.046, steel, 0, circle);
        g.boss([0, 0.255, 0], Y, 0.188, 0.021, edge, 0, circle);
        g.group('Drop pod');
        const p = [0, 0, 0],
            n = L(12, 24, 52);
        g.turn(
            p,
            Y,
            [
                [0.0, 0],
                [0.013, 0.09],
                [0.058, 0.172],
                [0.107, 0.22],
                [0.153, 0.219],
                [0.212, 0.166],
                [0.231, 0]
            ],
            enamel,
            n
        );
        g.boss([0, 0.018, 0], Y, 0.094, 0.049, steel, 0, n);
        if (!far) g.boss([0, -0.006, 0], Y, 0.046, 0.017, dark, 0.023, n);
        g.boss([0, 0.211, 0], Y, 0.193, 0.059, dark, 0, n);
        if (!far) g.boss([0, 0.107, 0], Y, 0.224, 0.017, ruby, 0, n);
        around(4, (u, v, t) => {
            const h = [-v, 0, u];
            const arc = (r, y, w, k) => [...radial(t, r, y), w, k];
            g.rib(
                [
                    arc(0.044, 0.018, 0.058, 0.017),
                    arc(0.14, 0.047, 0.046, 0.016),
                    arc(0.229, 0.134, 0.033, 0.021),
                    arc(0.212, 0.205, 0.048, 0.025),
                    arc(0.14, 0.246, 0.078, 0.024)
                ],
                h,
                alloy
            );
            if (!far) {
                hub(radial(t, 0.202, 0.16), [u, 0, v], 0.042, 0.05, light);
                if (master) g.screw(radial(t, 0.144, 0.259), Y, 0.022);
            }
        });
    }
    function service() {
        pedestal(-0.0572, 0.155, 0.064);
        g.group('Swivel');
        const p = [-0.068, 0.176, 0],
            n = L(10, 16, 36);
        g.turn(
            p,
            X,
            [
                [-0.156, 0],
                [-0.149, 0.068],
                [-0.106, 0.108],
                [0.066, 0.116],
                [0.129, 0.077],
                [0.13, 0]
            ],
            enamel,
            n
        );
        g.boss([-0.125, 0.176, 0], X, 0.114, 0.066, alloy, 0, n);
        g.boss([0.002, 0.176, 0], X, 0.119, 0.047, dark, 0, n);
        for (const s of D) {
            g.web([-0.053, 0.124, s * 0.118], X, Y, 0.125, 0.089, 0.071, 0.036, 0.056, alloy, {
                taper: 0.18,
                swell: 0.172,
                dx: -0.018,
                dy: -0.006
            });
            hub([-0.044, 0.163, s * 0.111], [0, 0, s], 0.068, 0.049);
            g.group(s < 0 ? 'Left jaw' : 'Right jaw');
            g.rib(
                [
                    [0.025, 0.168, s * 0.089, 0.045, 0.033],
                    [0.078, 0.182, s * 0.158, 0.031, 0.029],
                    [0.162, 0.166, s * 0.201, 0.043, 0.031],
                    [0.212, 0.153, s * 0.168, 0.026, 0.031],
                    [0.221, 0.144, s * 0.131, 0.016, 0.018]
                ],
                Y,
                alloy
            );
            if (!far) {
                g.boss([0.225, 0.143, s * 0.119], Z, 0.029, 0.047, steel, 0, n);
                g.screw([0.165, 0.199, s * 0.201], Y, 0.022);
            }
        }
        g.group('Inductor');
        g.boss([0.081, 0.176, 0], X, 0.071, 0.139, steel, 0, n);
        g.boss([0.131, 0.176, 0], X, 0.059, 0.109, copper, 0, n);
        g.boss([0.183, 0.176, 0], X, 0.041, 0.089, edge, 0, n);
        port([0.242, 0.176, 0], X, 0.046, blue);
        if (!far)
            for (let i = 0; i < 4; i++)
                g.boss([0.069 + 0.021 * i, 0.176, 0], X, 0.077 - 0.003 * i, 0.01, edge, 0, n);
    }
    function race(inner, outer) {
        const n = L(16, 32, 72);
        g.group('Base flange');
        g.boss([0, 0.034, 0], Y, outer, 0.068, alloy, inner, n, 0.053);
        g.boss([0, 0.063, 0], Y, outer * 0.96, 0.016, recess, inner * 1.042, n, 0.019);
        if (!far) {
            g.boss([0, 0.028, 0], Y, outer * 1.006, 0.011, edge, outer * 0.97, n, 0.012);
            if (master) around(12, (u, v) => g.screw([u * outer * 0.916, 0.071, v * outer * 0.916], Y, 0.019));
        }
    }
    function bearing() {
        const n = L(16, 36, 72);
        race(0.23, 0.537);
        g.group('Inner bearing');
        g.turn(
            [0, 0, 0],
            Y,
            [
                [0.064, 0.328],
                [0.102, 0.337],
                [0.124, 0.307],
                [0.193, 0.307],
                [0.244, 0.337],
                [0.275, 0.329],
                [0.298, 0.313],
                [0.298, 0.241],
                [0.269, 0.229],
                [0.074, 0.229]
            ],
            alloy,
            n,
            { loop: true }
        );
        g.boss([0, 0.281, 0], Y, 0.273, 0.041, steel, 0.232, n, 0.042);
        g.group('Load race');
        g.boss([0, 0.082, 0], Y, 0.474, 0.048, steel, 0.304, n, 0.039);
        around(16, (u, v) => {
            g.orb([u * 0.387, 0.163, v * 0.387], Y, 0.074, 0.074, edge, L(6, 10, 22));
        });
        g.group('Lock ring');
        g.boss([0, 0.155, 0], Y, 0.522, 0.17, dark, 0.467, n, 0.053);
        g.boss([0, 0.155, 0], Y, 0.526, 0.063, enamel, 0.497, n, 0.021);
        g.boss([0, 0.222, 0], Y, 0.545, 0.052, alloy, 0.46, n, 0.04);
        around(6, (u, v, t) => {
            g.rib(
                [
                    [u * 0.505, 0.068, v * 0.505, 0.082, 0.039],
                    [u * 0.523, 0.154, v * 0.523, 0.043, 0.027],
                    [u * 0.501, 0.232, v * 0.501, 0.078, 0.038]
                ],
                [-v, 0, u],
                light
            );
            g.screw([u * 0.493, 0.244, v * 0.493], Y, 0.038);
        });
    }
    function flywheel() {
        const n = L(16, 36, 84);
        g.group('Axle');
        g.boss([0, 0.15, 0], Y, 0.166, 0.3, alloy, 0.079, n, 0.153);
        g.boss([0, 0.151, 0], Y, 0.089, 0.286, recess, 0.051, n, 0.08);
        g.group('Rim');
        g.turn(
            [0, 0, 0],
            Y,
            [
                [0.016, 0.498],
                [0.029, 0.54],
                [0.055, 0.548],
                [0.228, 0.548],
                [0.265, 0.529],
                [0.274, 0.486],
                [0.246, 0.443],
                [0.064, 0.443],
                [0.019, 0.474]
            ],
            dark,
            n,
            { loop: true }
        );
        g.boss([0, 0.151, 0], Y, 0.551, 0.097, enamel, 0.502, n, 0.042);
        if (!far) {
            for (const y of [0.077, 0.219]) g.boss([0, y, 0], Y, 0.555, 0.025, edge, 0.49, n, 0.025);
            g.boss([0, 0.27, 0], Y, 0.138, 0.059, edge, 0.086, n);
        }
        g.group('Spokes');
        around(5, (u, v, t) => {
            const pt = (a, r, y, d, b) => [...radial(t + a, r, y), d, b];
            g.rib(
                [
                    pt(-0.37, 0.11, 0.15, 0.123, 0.082),
                    pt(-0.17, 0.239, 0.151, 0.079, 0.047),
                    pt(0.088, 0.346, 0.15, 0.072, 0.036),
                    pt(0.22, 0.401, 0.15, 0.087, 0.051),
                    pt(0.276, 0.487, 0.15, 0.116, 0.094)
                ],
                Y,
                alloy
            );
            if (!far) {
                g.rib(
                    [
                        pt(-0.264, 0.177, 0.238, 0.024, 0.026),
                        pt(-0.17, 0.231, 0.222, 0.019, 0.012),
                        pt(0.087, 0.343, 0.215, 0.014, 0.009),
                        pt(0.213, 0.399, 0.233, 0.021, 0.022),
                        pt(0.251, 0.453, 0.247, 0.031, 0.041)
                    ],
                    Y,
                    light
                );
                g.screw(radial(t + 0.274, 0.474, 0.256), Y, 0.026);
            }
        });
    }
    function governor() {
        const n = L(16, 32, 72);
        race(0.182, 0.492);
        g.group('Valve');
        g.boss([0, 0.136, 0], Y, 0.427, 0.15, recess, 0, n);
        g.boss([0, 0.206, 0], Y, 0.327, 0.055, enamel, 0, n);
        g.boss([0, 0.236, 0], Y, 0.22, 0.077, edge, 0.139, n);
        g.orb([0, 0.22, 0], Y, 0.147, 0.079, blue, n);
        if (!far) g.boss([0, 0.255, 0], Y, 0.146, 0.039, steel, 0.125, n);
        g.group('Stator');
        around(6, (u, v, t) => {
            const h = [-v, 0, u];
            g.web(radial(t, 0.36, 0.19), [u, 0, v], h, 0.185, 0.126, 0.118, 0.074, 0.093, alloy, {
                taper: 0.33,
                dx: 0.033,
                n: L(8, 16, 34),
                arch: 0.011,
                warp: (q) => [q[0], q[1] - 0.314 * (q[0] * u + q[2] * v - 0.36), q[2]]
            });
            g.screw(radial(t, 0.508, 0.183), Y, 0.031);
            g.rib(
                [
                    [u * 0.228, 0.214, v * 0.228, 0.077, 0.028],
                    [u * 0.289, 0.249, v * 0.289, 0.039, 0.043],
                    [u * 0.372, 0.214, v * 0.372, 0.028, 0.031],
                    [u * 0.47, 0.152, v * 0.47, 0.054, 0.037]
                ],
                h,
                steel
            );
            if (!far)
                g.rib(
                    [
                        [u * 0.275, 0.255, v * 0.275, 0.019, 0.022],
                        [u * 0.32, 0.261, v * 0.32, 0.011, 0.014],
                        [u * 0.426, 0.199, v * 0.426, 0.014, 0.017]
                    ],
                    h,
                    copper
                );
        });
    }
    function ram() {
        const n = L(16, 36, 84);
        g.group('Impact ram');
        g.turn(
            [0, 0, 0],
            Y,
            [
                [0, 0],
                [0, 0.541],
                [0.047, 0.639],
                [0.169, 0.674],
                [0.221, 0.608],
                [0.231, 0]
            ],
            steel,
            n
        );
        g.boss([0, 0.46, 0], Y, 0.53, 0.71, edge, 0, n);
        g.boss([0, 0.476, 0], Y, 0.59, 0.19, enamel, 0, n);
        if (!far)
            for (const y of [0.302, 0.339, 0.628, 0.664])
                g.boss([0, y, 0], Y, 0.571, 0.024, copper, 0.459, n, 0.016);
        g.group('Die');
        g.boss([0, 0.755, 0], Y, 0.738, 0.284, alloy, 0.531, n, 0.076);
        g.boss([0, 0.862, 0], Y, 0.531, 0.079, recess, 0, n);
        g.boss([0, 0.899, 0], Y, 0.392, 0.024, dark, 0, n);
        g.group('Load frame');
        g.boss([0, 0.601, 0], Y, 1.633, 0.286, dark, 1.363, n, 0.057);
        g.boss([0, 0.554, 0], Y, 1.64, 0.073, enamel, 1.572, n, 0.03);
        if (!far) g.boss([0, 0.748, 0], Y, 1.619, 0.095, edge, 1.437, n, 0.026);
        around(6, (u, v, t) => {
            const a = [u, 0, v],
                b = [-v, 0, u];
            g.web(radial(t, 1.137, 0.68), a, b, 0.596, 0.377, 0.369, 0.221, 0.245, alloy, {
                taper: 0.185,
                dx: 0.023,
                n: L(10, 18, 40),
                swell: 0.26,
                arch: 0.081,
                warp: (q) => [q[0], q[1] - 0.084 * (q[0] * u + q[2] * v - 1.11), q[2]]
            });
            g.rib(
                [
                    [u * 1.46, 0.75, v * 1.46, 0.189, 0.111],
                    [u * 1.607, 0.593, v * 1.607, 0.132, 0.093],
                    [u * 1.477, 0.371, v * 1.477, 0.101, 0.077],
                    [u * 1.144, 0.271, v * 1.144, 0.124, 0.082],
                    [u * 0.69, 0.477, v * 0.69, 0.24, 0.091]
                ],
                b,
                steel
            );
            if (!far) {
                g.boss(radial(t, 1.562, 0.728), Y, 0.136, 0.181, steel, 0, L(8, 12, 24));
                g.screw(radial(t, 1.562, 0.81), Y, 0.081);
                if (master) {
                    for (const s of D) g.screw(radial(t, 0.714, 0.866, s * 0.166), Y, 0.049);
                    g.rib(
                        [
                            [u * 1.463, 0.331, v * 1.463, 0.061, 0.041],
                            [u * 1.276, 0.249, v * 1.276, 0.043, 0.044],
                            [u * 1.064, 0.235, v * 1.064, 0.052, 0.044],
                            [u * 0.75, 0.382, v * 0.75, 0.076, 0.056]
                        ],
                        b,
                        enamel
                    );
                }
            }
        });
    }
    if (id === 'gun-precision') precision();
    else if (id === 'anti-air') antiair();
    else if (id === 'art') artillery();
    else if (id.startsWith('plate')) armourCase(id === 'plate-light');
    else if (id === 'ammo-ap') piercer();
    else if (id === 'ammo-aa') cellPair();
    else if (id === 'ammo-art') drum();
    else if (id === 'contact') bumper();
    else if (id === 'drop') drop();
    else if (id === 'tool') service();
    else if (id === 'press') ram();
    else if (id === 'bearing') bearing();
    else if (id === 'rotor') flywheel();
    else if (id === 'regulator') governor();
    // Underslung parts mount to the belly by their zero plane. Keep the
    // detent and die on the hull side, the pod and piston on the ground side.
    if (id === 'drop' || id === 'press')
        for (const v of g.verts) {
            v.p[1] *= -1;
            v.p[2] *= -1;
            v.n[1] *= -1;
            v.n[2] *= -1;
        }
    return g.finish(id, envelopes[id]);
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
    const master = process.argv.includes('--masters');
    const dest =
        process.argv.slice(2).find((arg) => arg !== '--masters') ?? join(import.meta.dirname, '../../public/models');
    if (master && process.argv.length < 4) throw Error('Provide a separate directory for the studio masters');
    for (const dir of master ? [''] : ['game', 'distant']) mkdirSync(join(dest, dir), { recursive: true });
    for (const id of machined) {
        const row = [id];
        for (const far of master ? [false] : [false, true]) {
            const { data, tris } = moduleModel(id, far, master);
            writeFileSync(join(dest, master ? '' : far ? 'distant' : 'game', id + '.glb'), data);
            row.push(tris);
        }
        console.log(...row);
    }
}
