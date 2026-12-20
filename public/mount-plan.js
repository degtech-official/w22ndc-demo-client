// Visual assembly contract for the client and Studio. Metres, +X bow,
// +Y up, -Z port. The origin of a part is its footprint centre at y=0.
// Nothing here changes fit rules, inventory, physics, or server coordinates.
const pi = Math.PI;
const hulls = {
    xs: { l: 0.6, w: 0.7, h: 0.158, y: 0.177, arm: [0.2397, 0.15, 0.3002, 0.196], gear: 0.34 },
    s: { l: 1, w: 0.6, h: 0.213, y: 0.223, arm: [0.3647, 0.076, 0.2444, 0.267], gear: 0.44 },
    m: { l: 4, w: 2, h: 1.28, y: 0.535, arm: [1.671, 0.675, 0.748, 0.858], gear: 0.83 },
    l: { l: 7, w: 3.5, h: 0.938, y: 0.65, arm: [3.086, 0.661, 0.48, 1.08], gear: 1 }
};
const tracks = { light: [0.94, 0.27, 0.19], medium: [3.6, 1.1, 0.56], large: [3, 1.28, 0.78] };
export const envelopes = {
    'hull-xs': [0.7, 0.158, 0.6],
    'hull-s': [1, 0.213, 0.6],
    'hull-m': [4, 1.28, 2],
    'hull-l': [7, 0.938, 3.5],
    ...Object.fromEntries(
        Object.entries(tracks).flatMap(([v, d]) => [
            ['left-' + v, d],
            ['right-' + v, d]
        ])
    ),
    'motor-light': [0.48, 0.415, 0.324],
    'motor-heavy': [0.7, 0.56, 0.48],
    jet: [0.57, 0.389, 0.389],
    manipulator: [3.05, 0.98, 0.51],
    cell: [0.33, 0.155, 0.147],
    'traction-cell': [1.32, 0.647, 0.753],
    cpu: [0.19, 0.044, 0.152],
    wave: [0.36, 0.223, 0.21],
    radio: [0.25, 0.127, 0.151],
    locator: [0.27, 0.304, 0.333],
    'training-gun': [0.43, 0.357, 0.54],
    'gun-light': [0.55, 0.331, 0.322],
    'gun-medium': [1.36, 0.842, 0.714],
    'gun-heavy': [2.55, 1.085, 2.55],
    'ammo-training': [0.28, 0.144, 0.28],
    'ammo-light': [0.39, 0.135, 0.135],
    'ammo-medium': [0.7, 0.362, 0.47],
    'ammo-heavy': [1.07, 0.606, 0.606],
    'gun-precision': [1.36, 0.842, 0.714],
    'ammo-ap': [0.7, 0.362, 0.47],
    tool: [0.4583, 0.3, 0.4583],
    plate: [1.4142, 0.3, 1.4142],
    'plate-light': [0.2, 0.05, 0.2],
    'anti-air': [0.4648, 0.3, 0.4648],
    'ammo-aa': [0.3162, 0.3, 0.3162],
    contact: [0.469, 0.3, 0.469],
    drop: [0.5, 0.3, 0.5],
    art: [2.1, 1.24, 1.143],
    'ammo-art': [0.8062, 0.46, 0.8062],
    press: [3.4641, 0.91, 3.4641],
    rotor: [1.0954, 0.3, 1.0954],
    regulator: [1.0954, 0.3, 1.0954],
    bearing: [1.0954, 0.3, 1.0954],
    'conveyor-components': [2.05, 1.196, 1.096],
    'bridge-crane': [4.5, 2.094, 1.373],
    artifact: [0.43, 0.282, 0.223],
    scrap: [0.43, 0.27, 0.251]
};
const order = [
    'left-light',
    'right-light',
    'left-medium',
    'right-medium',
    'left-large',
    'right-large',
    'motor-heavy',
    'motor-light',
    'jet',
    'manipulator',
    'cpu',
    'wave',
    'radio',
    'cell',
    'traction-cell',
    'locator',
    'bearing',
    'press',
    'rotor',
    'regulator',
    'gun-heavy',
    'gun-medium',
    'gun-precision',
    'gun-light',
    'training-gun',
    'anti-air',
    'art',
    'ammo-heavy',
    'ammo-medium',
    'ammo-ap',
    'ammo-light',
    'ammo-training',
    'ammo-aa',
    'ammo-art',
    'conveyor-components',
    'tool',
    'plate',
    'plate-light',
    'contact',
    'drop',
    'artifact',
    'scrap',
    'bridge-crane'
];
const priority = new Map(order.map((k, i) => [k, i]));
const side = (i) => (i % 2 === 0 ? -1 : 1);
const number = (n) => (Number.isFinite(n) && n > 0 ? n : 1);
const trackType = (k) => /^(left|right)-/.test(k);
const scaleOf = (p) => (Array.isArray(p.scale) ? p.scale : [p.scale, p.scale, p.scale]);

// Apply the same XYZ Euler convention as the Three.js renderer and GLB export.
export function mountPoint(p, point) {
    const scale = scaleOf(p);
    let [x, y, z] = point.map((n, i) => n * scale[i]);
    const turn = (a, b, t) => [a * Math.cos(t) - b * Math.sin(t), a * Math.sin(t) + b * Math.cos(t)];
    if (p.tilt) [x, y] = turn(x, y, p.tilt);
    if (p.yaw) [z, x] = turn(z, x, p.yaw);
    if (p.roll) [y, z] = turn(y, z, p.roll);
    return [x + p.at[0], y + p.at[1], z + p.at[2]];
}
export function mountBounds(p) {
    const [x, y, z] = envelopes[p.key],
        min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
    for (const a of [-x / 2, x / 2])
        for (const b of [0, y])
            for (const c of [-z / 2, z / 2]) {
                const v = mountPoint(p, [a, b, c]);
                for (let i = 0; i < 3; i++) {
                    min[i] = Math.min(min[i], v[i]);
                    max[i] = Math.max(max[i], v[i]);
                }
            }
    return { min, max };
}
const overlaps = (a, b, margin) =>
    a.min.every((x, i) => Math.min(a.max[i], b.max[i]) - Math.max(x, b.min[i]) > -margin);

// Mesh-space dimensions in metres. The bearing and the bore need not share an axis.
export const weaponGeometry = {
    'training-gun': { pivot: 0, muzzle: [-0.106, 0.201, 0], radius: 0.018 },
    'gun-light': { pivot: 0, muzzle: [-0.27, 0.1655, 0], radius: 0.022 },
    'gun-medium': { pivot: 0, muzzle: [-0.6694, 0.5118, 0], radius: 0.038 },
    'gun-heavy': { pivot: 0, muzzle: [-1.265, 0.4466, 0.0373], radius: 0.065 },
    'gun-precision': { pivot: 0.3402, muzzle: [-0.6768, 0.5284, 0], radius: 0.035 },
    'anti-air': { pivot: 0.029, muzzle: [-0.211, 0.249, 0.082], radius: 0.016 },
    art: { pivot: 0.503, muzzle: [-0.98, 0.976, 0], radius: 0.07 }
};

// Rotate about the actual bearing. The hull and its bracing stay put.
export function turretPose(p, relativeHeading) {
    const { pivot } = weaponGeometry[p.key];
    const arm = pivot * p.scale;
    const yaw = p.yaw - relativeHeading;
    return {
        yaw,
        at: [
            p.at[0] + arm * (Math.cos(p.yaw) - Math.cos(yaw)),
            p.at[1],
            p.at[2] + arm * (Math.sin(yaw) - Math.sin(p.yaw))
        ]
    };
}

// Elevation pivots are in the part's native coordinates. Only move the cradle.
const trunnions = {
    'training-gun': [0, 0.201, 0, -0.75, 0.98],
    'gun-precision': [0.338, 0.509, 0, -0.34, 1.15],
    'anti-air': [0.091, 0.145, 0.36, 0, 1.42],
    art: [0.467, 0.621, 0.23, -0.06, 1.12]
};

export function barrelPose(key, elevation, recoil = 0) {
    const [x, y, rest, low, high] = trunnions[key];
    const pitch = Math.max(low, Math.min(high, elevation ?? rest));
    const tilt = rest - pitch;
    const c = Math.cos(tilt),
        s = Math.sin(tilt);
    const d = recoil * weaponGeometry[key].radius * 0.63;
    return {
        tilt,
        at: [x * (1 - c) + s * y + d * Math.cos(pitch), y * (1 - c) - s * x - d * Math.sin(pitch), 0]
    };
}

// [x, z, surface height, standoff, visual scale, yaw, slope] in the fitted hull.
// The M's service bridge falls towards its nose. The XS power rails straddle
// the central duct. The L's payload ring stays clear of the service trays.
const trays = {
    xs: {
        cpu: [0.113, 0, 0.142, 0.019, 0.402],
        wave: [-0.18, 0, 0.132, 0.011, 0.39],
        cell: [-0.027, 0.193, 0.147, 0.014, 0.432],
        'traction-cell': [-0.027, 0.193, 0.147, 0.014, 0.113],
        locator: [0.218, 0, 0.157, 0.025, 0.486],
        gun: [0.326, 0, 0.141, 0.015, 0.34],
        ammo: [-0.193, -0.133, 0.129, 0.013, 0.323]
    },
    s: {
        cpu: [0.329, 0, 0.1, 0.008, 0.445],
        wave: [-0.2, 0, 0.073, 0.08, 0.493],
        cell: [0.204, 0, 0.085, 0.025, 0.546, pi / 2],
        'traction-cell': [0.204, 0, 0.085, 0.025, 0.142, pi / 2],
        locator: [0.2, -0.195, 0.075, 0.046, 0.493],
        gun: [0.536, 0, 0.087, 0.048, 0.534],
        ammo: [-0.105, 0.153, 0.07, 0.057, 0.56]
    },
    m: {
        cpu: [1.363, -0.384, 0.337, 0.052, 1.37, pi, 0.209],
        cell: [1.363, 0.384, 0.337, 0.052, 1.368, pi, 0.209],
        wave: [1.363, 0, 0.337, 0.058, 1.08, pi, 0.209],
        'traction-cell': [0.176, 0, 0.33, 0.06, 0.653],
        locator: [-0.048, -0.746, 0.457, 0.252, 1.24],
        gun: [-0.872, 0, 0.419, 0.236, 0.848],
        ammo: [-1.741, 0, 0.329, 0.064, 0.689]
    },
    l: {
        cpu: [-2.162, 0, 0.659, 0.075, 1.54],
        wave: [-2.68, 0, 0.713, 0.049, 1.37],
        cell: [-2.452, 0.823, 0.687, 0.047, 1.94],
        'traction-cell': [-2.45, 0.818, 0.687, 0.05, 0.738],
        locator: [2.947, 0, 0.659, 0.102, 1.49],
        gun: [-0.076, 0, 0.686, 0.078, 0.892],
        ammo: [2.013, 0, 0.659, 0.066, 1]
    }
};

// Allocate by role in a canonical order. Return the caller's order so a picked
// mesh always points to the same module, including in exploded and hover views.
export function planMounts(keys, frameScale = [1, 1, 1], visualScales = []) {
    if (!Array.isArray(keys) || keys.some((k) => typeof k !== 'string')) return null;
    // The calculator can edit the mounting footprint independently. Keep the
    // pivot fixed and cap the display size at the socket's working dimensions.
    let visual = 1;
    const hi = keys.findIndex((k) => Object.hasOwn(hulls, k.slice(5)) && k.startsWith('hull-'));
    if (hi < 0 || keys.some((k, i) => i !== hi && !priority.has(k))) return null;
    const size = keys[hi].slice(5),
        h = hulls[size],
        t = trays[size],
        small = size === 'xs' || size === 's';
    const [length, height, width] = frameScale.map(number);
    const sx = size === 'xs' ? width : length,
        sz = size === 'xs' ? length : width;
    const unit = Math.min(1, sx, sz),
        gear = Math.min(unit, height);
    const axles = keys.filter(trackType),
        drives = keys.filter((k) => k.startsWith('motor-'));
    const jetCount = keys.filter((k) => k === 'jet').length;
    const power = keys.filter((k) => k === 'cell' || k === 'traction-cell');
    const lift = size === 's' ? 0.346 : size === 'xs' ? 0.265 : size === 'l' ? 1.064 : 0.69;
    const base = jetCount && !axles.length ? Math.max(h.y, lift) * unit : h.y * unit;
    const yaw = size === 'xs' ? -pi / 2 : pi;
    const hull = {
        key: keys[hi],
        at: [0, base, 0],
        yaw,
        scale: frameScale.every((v) => v === 1) ? 1 : [length, height, width],
        slot: 'frame'
    };
    const out = Array(keys.length),
        used = [],
        counts = new Map();
    const rowCount = { power: 0, drive: 0, signal: 0, mission: 0, payload: 0 };
    out[hi] = hull;
    const tube = small ? 0.026 : size === 'm' ? 0.095 : 0.14;
    const sorted = keys
        .map((key, i) => ({ key, i }))
        .filter((v) => v.i !== hi)
        .sort((a, b) => priority.get(a.key) - priority.get(b.key));
    function fits(p) {
        const bounds = mountBounds(p);
        return (
            bounds.min[1] >= -1e-6 && !used.some((other) => overlaps(bounds, other, Math.min(0.004, gear * 0.003)))
        );
    }
    function make(key, slot, x, y, z, k, turn = pi, tilt = 0, roll = 0) {
        return { key, slot, at: [x, y, z], yaw: turn, scale: k, tilt, roll, fix: [] };
    }
    function accept(i, p) {
        out[i] = p;
        used.push(mountBounds(p));
    }
    function beam(p, a, b, d, finish = 'metal') {
        if (Math.hypot(...a.map((v, i) => v - b[i])) > 1e-6) p.fix.push(['beam', a, b, d, finish]);
    }
    function bed(p, c, w, d, thick, style = 'pad', tilt = 0) {
        p.fix.push([style, c, w, d, thick, tilt]);
    }
    const deckY = (y) => base + height * y;
    function pedestal(p, x, z, ground, y, w, d, style = 'pad', slope = 0) {
        // A flange at the structural joint and a captive shoe under the module.
        const h0 = Math.min(y - ground, Math.min(w, d) * 0.174);
        if (h0 <= 0) return;
        bed(p, [x, y, z], w, d, h0, style, slope);
        if (y - ground > h0 * 1.025) {
            beam(p, [x, ground - h0 * 0.13, z], [x, y - h0 * 0.45, z], Math.min(w, d) * 0.54, 'post');
            bed(p, [x, ground + h0 * 0.39, z], w * 0.81, d * 0.81, h0 * 0.62, style);
        }
    }
    function socket(key, label, values, cap = Infinity) {
        const [px, pz, surface, standoff, ratio, turn = pi, rise = 0] = values;
        const x = px * sx,
            z = pz * sz,
            y = deckY(surface) + standoff * gear;
        const pitch = Math.atan((Math.tan(rise) * height) / sx);
        const dim = envelopes[key];
        const k = Math.min(ratio * visual, cap / Math.max(dim[0], dim[2])) * gear;
        const p = make(key, label, x, y, z, k, turn, pitch);
        const depth = dim[turn === pi / 2 ? 0 : 2] * k,
            w = dim[turn === pi / 2 ? 2 : 0] * k;
        const round = label === 'mast' || label === 'turret' || label === 'crown';
        const shoe = round ? Math.min(w, depth) : 0;
        pedestal(
            p,
            x,
            z,
            deckY(surface),
            y,
            round ? shoe * 0.81 : w * 0.968,
            round ? shoe * 0.81 : depth * 0.93,
            round ? 'disc' : 'pad',
            -pitch
        );
        // The feet of the radio are recessed. A centre boss also reaches the
        // solid bottom remaining in the decimated long-distance mesh.
        if (
            label === 'comms' ||
            label === 'magazine' ||
            (size === 'm' && label === 'controller') ||
            (key === 'cell' && (size === 'm' || size === 'l'))
        ) {
            const depthInFrame =
                size === 'l' && label === 'magazine'
                    ? 0.116
                    : (size === 'm' && label === 'magazine') || key === 'cell'
                      ? 0.068
                      : 0.016;
            beam(
                p,
                [x, deckY(surface) - depthInFrame * gear, z],
                [x, y + 0.026 * k, z],
                Math.min(w, depth) * 0.56,
                'post'
            );
        }
        return p;
    }
    const hw = h.w * 0.5 * sz;
    let port = hw,
        starboard = hw,
        trackTop = 0;
    function track(key, n) {
        const sign = key.startsWith('left-') ? -1 : 1;
        const [len, H, W] = envelopes[key];
        const count = size === 'l' && axles.filter((k) => k === key).length > 1 ? 2 : 1;
        const k = Math.min(unit * visual, ((h.l * 0.99) / len / count) * sx);
        const offset = sign < 0 ? port : starboard;
        const row = Math.floor(n / count),
            d = small ? 0.011 : 0.032;
        const x = count === 1 ? 0 : side(n) * h.l * 0.223 * sx;
        const b = hw + row * (W * k + d * unit);
        const z = sign * (b + W * k * 0.5 + d * unit);
        const p = make(key, 'running-' + (sign < 0 ? 'port' : 'starboard') + '-' + n, x, 0, z, k, 0);
        const edge = Math.max(offset, Math.abs(z) + (W * k) / 2);
        if (sign < 0) port = edge;
        else starboard = edge;
        trackTop = Math.max(trackTop, H * k);
        // Two separate bearing carriers couple the fixed hubs to the side members.
        for (const dir of [-1, 1]) {
            const u = x + dir * len * k * 0.348;
            const y = (H * k) / 2,
                z0 =
                    sign * hw * (size === 'm' ? 0.748 : size === 'l' ? 0.75 : size === 's' && u < 0 ? 0.254 : 0.572);
            const seat = [u, y, sign * (Math.abs(z) - W * k * 0.31)];
            const inner = [u, base + (small ? 0.047 : size === 'l' ? 0.25 : 0.138) * height, z0];
            const thick = Math.min(tube * unit * 1.39, H * k * 0.19);
            beam(p, inner, [u, y, z0], thick, 'post');
            beam(p, [u, y, z0], seat, thick, 'axle');
        }
        return p;
    }
    function drive(key, n) {
        if (n >= (size === 'l' ? 8 : small ? 2 : 4)) return;
        const [L, H, W] = envelopes[key];
        const k =
            Math.min(
                h.gear *
                    visual *
                    (key === 'motor-light' && !small ? 1.26 : key === 'motor-heavy' && small ? 0.729 : 1),
                (h.y * 0.582) / H
            ) * unit;
        const station = small ? n : Math.floor(n / 2);
        const s = small ? 1 : side(n),
            z = small ? 0 : s * (size === 'm' ? 0.615 : 1.16) * sz;
        const x = small
            ? (station ? 0.326 : -0.326) * (size === 'xs' ? 0.58 : 1) * sx
            : size === 'm'
              ? (station ? -1.25 : 1.25) * sx
              : [-2.612, 2.612, -0.508, 0.508][station] * sx;
        // Suspend the drive from the lower frame. Its output lines up
        // with the hub, with a clear skid gap under the motor housing.
        const mid = base - H * k * 0.526;
        const p = make(key, 'drive-' + n, x, mid - H * k * 0.5, z, k, (s * pi) / 2);
        const ends = small ? [-1, 1] : [s];
        for (const e of ends) {
            const tip = z + e * L * k * 0.42;
            beam(p, [x, mid, tip], [x, mid, e * hw * 0.85], W * k * 0.272, 'axle');
            beam(
                p,
                [x, mid, e * hw * 0.85],
                [
                    x,
                    deckY(small ? 0.054 : size === 'l' ? 0.313 : 0.126),
                    e * hw * (size === 's' && x < 0 ? 0.254 : 0.75)
                ],
                W * k * 0.224,
                'post'
            );
        }
        bed(
            p,
            [x, base + 0.009 * gear, z],
            W * k * 0.82,
            L * k * 0.74,
            Math.max(0.004, base + 0.009 * gear - mid - H * k * 0.478),
            'pad'
        );
        return p;
    }

    function propulsor(key, n) {
        // Forward-facing intake, stern-facing nozzle. The turbine axis is
        // horizontal in both single- and twin-engine configurations.
        const paired = jetCount > 1 || axles.length || drives.length;
        const ratio = { xs: 0.465, s: 0.622, m: 1.04, l: 1.63 }[size];
        const k = Math.min(ratio * gear * visual, (base * 0.756) / 0.389);
        const radius = 0.389 * k * 0.5;
        const x = { xs: -0.169, s: -0.242, m: -0.876, l: -1.73 }[size] * sx;
        const z = paired ? side(n) * (Math.max(port, starboard) + (1.275 + Math.floor(n / 2) * 2.26) * radius) : 0;
        const mid = paired ? deckY(small ? 0.022 : 0.084) : base - radius - 0.018 * gear;
        const p = make(key, 'thrust-' + n, x, mid - radius, z, k, pi);
        // Keep the inlet, moving fan and exhaust duct free. Two yokes are
        // secured independently to the structural side rails.
        const bolts = paired ? [side(n)] : [-1, 1];
        for (const sign of bolts) {
            for (const u of [-0.102, 0.092]) {
                const px = x + u * k;
                const y = deckY(small ? 0.052 : 0.276);
                const foot = sign * hw * (size === 's' ? 0.24 : small ? 0.41 : 0.769);
                const neck = z + sign * radius * (paired ? -0.79 : 0.618);
                const shoulder = mid + radius * (paired ? 0.064 : 0.562);
                const stud = 0.225 * radius;
                beam(p, [px, y, foot], [px, shoulder, neck], stud, 'brace');
                beam(p, [px, shoulder, neck], [px, shoulder, neck + sign * stud * (paired ? -1.32 : 1.32)], stud * 1.37, 'axle');
            }
        }
        return p;
    }
    function arm(key, n) {
        const [px, top, pz, ratio] = h.arm;
        const s = side(n),
            k = ratio * gear * visual,
            x = px * sx,
            z = s * pz * sz;
        const up = Math.max(deckY(top) + 0.071 * k, trackTop + 0.026 * k);
        // Link_1 and the mounting disc share this centre in every LOD.
        const p = make(key, 'shoulder-' + (s < 0 ? 'port' : 'starboard'), x + 1.26255 * k, up, z, k, 0);
        pedestal(p, x, z, deckY(top) - 0.021 * k, up, 0.526 * k, 0.526 * k, 'disc');
        return p;
    }
    function battery(key, n) {
        const isHeavy = key === 'traction-cell';
        const tray = t[key],
            k = tray[4];
        if (size === 'm' && isHeavy) {
            if (n > 1) return;
            return socket(key, 'traction-' + n, [
                0.176,
                power.filter((v) => v === 'traction-cell').length === 1 ? 0 : side(n) * 0.274,
                0.339,
                0.062,
                k
            ]);
        }
        if (size === 'l' && power.length === 1 && isHeavy) {
            // A single traction pack spans the two service sockets, keeping its mass central.
            return socket(key, 'traction-main', [-1.533, 0, 0.604, 0.125, 0.655, pi / 2]);
        }
        if (!n) return socket(key, 'power-0', tray);
        if (n === 1 && (size === 'xs' || size === 'l'))
            return socket(key, 'power-1', [tray[0], -tray[1], ...tray.slice(2)]);
        if (n === 1 && size === 's')
            return socket(key, 'power-1', [0.192, 0.161, 0.076, 0.026, isHeavy ? 0.133 : 0.465]);
        if (size === 'm' && !isHeavy && n < 4)
            return socket(key, 'power-' + n, [0.51, 0.344 * (n - 2), 0.332, 0.042, 1.12]);
    }
    function bridge(p, x, z, top, w, d) {
        const frame = hw * (size === 'm' ? 0.736 : 0.74);
        const depth = Math.min(tube * 1.25 * unit, d * 0.46, w * 0.52);
        for (const s of [-1, 1]) {
            const u = x + s * Math.max(depth * 0.735, w * 0.301);
            for (const sign of [-1, 1]) {
                const foot = [u, deckY(size === 'm' ? 0.34 : 0.53), sign * frame];
                beam(p, foot, [u, top - depth / 2, sign * frame], depth * 0.76, 'post');
            }
            beam(p, [u, top - depth / 2, -frame], [u, top - depth / 2, frame], depth, 'brace');
        }
    }
    function front(key, n) {
        const dim = envelopes[key];
        const nose =
            h.l * 0.5 * sx + (keys.some((k) => k === 'plate' || k === 'plate-light') ? 2.66 * tube * gear : 0);
        const height = base + (small ? 0.038 : size === 'l' ? 0.412 : 0.103) * gear;
        const x = nose + tube * 0.68 * gear;
        if (key === 'tool') {
            if (n) return;
            const y = deckY({ xs: 0.166, s: 0.118, m: 0.191, l: 0.421 }[size]);
            const k = { xs: 0.406, s: 0.55, m: 1.04, l: 1.43 }[size] * gear;
            // The tool points forward in its native mesh. Its rear shell
            // clears the nose even at the largest head-to-frame ratio.
            const pivot = Math.max(x + 0.016 * k, nose + 0.179 * k + 0.008 * gear);
            const p = make(key, 'service-head', pivot + 0.068 * k, y, 0, k, 0);
            bed(p, [pivot, y, 0], 0.321 * k, 0.321 * k, 0.074 * k, 'disc');
            beam(p, [nose * 0.68, height, 0], [pivot, y - 0.055 * k, 0], 0.136 * k, 'brace');
            return p;
        }
        if (n) return;
        const k = gear * Math.min(1.08, (small ? 0.172 : size === 'm' ? 1.042 : 1.199) / dim[0]);
        const y = Math.max(dim[0] * k * 0.54, base - (small ? 0.045 : 0.004) * gear);
        const p = make(key, 'contact-face', x + dim[0] * k * 0.5, y - dim[1] * k * 0.5, 0, k);
        for (const s of [-1, 1]) {
            const z = s * dim[2] * k * 0.266;
            beam(p, [nose * 0.76, height, z], [x + 0.024 * k, y, z], tube * gear * 0.55, 'brace');
        }
        return p;
    }
    // Each plate arrives as a cassette. Installed cassettes lock one continuous
    // set of panels onto the rails. Additional sets reinforce that same shell.
    function protect() {
        const mass = armour.reduce((n, a) => n + (a.key === 'plate' ? 1 : 0.26), 0);
        const t = tube * gear;
        const x = h.l * sx * 0.5;
        const z = Math.max(port, starboard);
        const belt = Math.max(trackTop, base + h.h * height * (size === 'xs' ? 1 : 0.33));
        const deck = Math.max(trackTop + 1.89 * t, deckY({ xs: 0.192, s: 0.245, m: 0.896, l: 1.04 }[size]));
        const gap = t * (0.71 + Math.min(mass, 4) * 0.214);
        const cut = [],
            apertures = [];
        const shell = { x, z, hw, belt, deck, gap, t, mass, cut, apertures };
        // The tall rear eyes of the M sit beyond the plane of the deck.
        if (size === 'm')
            for (const sign of [-1, 1])
                cut.push([-x * 0.99, -x * 0.571, sign * hw * 0.81 - t * 2.35, sign * hw * 0.81 + t * 2.35]);
        for (const p of out.filter(Boolean).sort((a, b) => priority.get(a.key) - priority.get(b.key))) {
            if (p.slot === 'mast' && p.at[1] < deck + 1.79 * t) {
                const old = p.at[1];
                p.at[1] = deck + 1.79 * t;
                pedestal(p, p.at[0], p.at[2], old, p.at[1], 1.26 * t, 1.26 * t, 'disc');
                beam(p, [p.at[0], old - t * 0.19, p.at[2]], p.at, 0.75 * t, 'post');
            }
            const b = mountBounds(p);
            if (p === hull || trackType(p.key) || (b.max[1] < deck - t * 0.701 && p.key !== 'jet')) continue;
            const margin = t * 0.64;
            const x1 = b.min[0] - margin,
                x2 = b.max[0] + margin;
            const z1 = b.min[2] - margin,
                z2 = b.max[2] + margin;
            if (p.slot === 'turret' || p.slot === 'mast' || p.key === 'jet') {
                const px = p.at[0] - (weaponGeometry[p.key]?.pivot ?? 0) * p.scale,
                    pz = p.at[2];
                const r = Math.min(b.max[0] - b.min[0], b.max[2] - b.min[2]) * 0.545 + margin;
                cut.push([px - r, px + r, pz - r, pz + r]);
            } else cut.push([x1, x2, z1, z2]);
            if (b.min[1] < deck + t && (x2 >= x - t || x1 <= -x + t || z2 >= z - t || z1 <= -z + t))
                apertures.push([x1, x2, z1, z2, b.min[1] - margin, b.max[1] + margin]);
        }
        let first = true;
        for (let j = 0; j < armour.length; j++) {
            const { key, i } = armour[j],
                sign = j % 2 === 0 ? 1 : -1;
            const count = Math.ceil((armour.length - (sign < 0 ? 1 : 0)) / 2);
            const spacing = (x * 1.168) / count;
            const mid = (Math.floor(j / 2) - (count - 1) * 0.5) * spacing + (count === 1 ? x * 0.378 : 0);
            const k =
                Math.min(spacing * 0.612, hw * (key === 'plate' ? 0.474 : 0.398), 5.25 * t) / envelopes[key][0];
            const pad = hw * 0.688;
            const y = deck + t * 1.98;
            const p = make(key, 'armour-lock-' + j, mid, y, pad * sign, k, pi);
            if (!fits(p)) {
                for (let step = 1; step <= 20 && !fits(p); step++) {
                    const shift = side(step) * Math.ceil(step / 2) * x * 0.079;
                    p.at[0] = Math.max(-x * 0.81, Math.min(x * 0.81, mid + shift));
                }
                if (!fits(p)) {
                    p.at[0] = mid;
                    while (!fits(p)) p.at[2] += sign * t * 0.56;
                }
            }
            const u = p.at[0],
                beamY = deck - t * 0.125,
                inner = hw * sign * (small ? 0.572 : 0.827);
            const a = p.at[2];
            const seat = envelopes[key][0] * k;
            beam(p, [u, base + height * h.h * 0.26, inner], [u, beamY, inner], t * 0.62, 'post');
            beam(p, [u, beamY, inner], [u, y - t * 0.36, a], t * 0.74, 'brace');
            bed(p, [u, y, a], seat * 0.89, seat * 0.89, t * 1.247);
            bed(p, [u, y - t * 0.902, a], seat * 0.704, seat * 0.704, t * 0.94);
            if (first) p.fix.push(['armour', shell]);
            first = false;
            accept(i, p);
        }
        return deck + t * 1.96;
    }
    // The L has a through well. Cross members land on the two longitudinal
    // spars, leaving room for the ram to travel inside the open annulus.
    function span(p, x, top, r) {
        for (const s of [-1, 1]) {
            const a = x + s * r;
            const y = top - 0.057 * gear;
            beam(p, [a, y, -1.167 * sz], [a, y, 1.167 * sz], 0.129 * gear, 'brace');
            for (const z of [-1.128 * sz, 1.128 * sz])
                beam(p, [a, deckY(0.424), z], [a, y, z], 0.105 * gear, 'post');
        }
    }
    function release(key, n) {
        const sizeK = { xs: 0.282, s: 0.418, m: 0.864, l: 1 }[size] * gear;
        const em = key === 'press',
            k = em ? 0.434 * gear : sizeK;
        const x = em ? -0.077 * sx : (jetCount === 1 && small ? (size === 'xs' ? 0.15 : 0.223)
            : { xs: -0.185, s: -0.324, m: -0.863, l: 1.793 }[size]) * sx;
        const w = envelopes[key][0] * k;
        const z = n === 0 ? 0 : side(n - 1) * Math.ceil(n / 2) * w * 1.14;
        if (Math.abs(z) + w / 2 > hw) return;
        const y = base - (em ? 0.088 : 0.031) * gear;
        const p = make(key, em ? 'striker' : 'release-' + n, x, y, z, k, pi, 0, pi);
        const roof = deckY(em ? 0.456 : jetCount === 1 && small ? 0.55 * h.h : 0.21 * h.h);
        if (em) {
            span(p, x, roof, 0.42 * gear);
            for (const s of [-1, 1]) {
                const a = x + s * 0.42 * gear;
                for (const z of [-0.501 * gear, 0.501 * gear]) {
                    beam(p, [a, y - 0.092 * gear, z], [a, roof - 0.045 * gear, z], 0.109 * gear, 'post');
                }
            }
            return p;
        }
        bed(p, [x, base + 0.008 * gear, z], w * 0.68, w * 0.68, base - y + 0.012 * gear, 'disc');
        for (const s of [-1, 1]) {
            const seat = z + s * w * 0.196;
            beam(p, [x, y, seat], [x, roof, seat], w * 0.135, 'post');
        }
        return p;
    }
    function mount(key, n, bank) {
        if (key === 'tool' || key === 'contact') return front(key, n);
        if (key === 'drop' || (key === 'press' && size === 'l')) return release(key, n);
        if (trackType(key)) return track(key, n);
        if (key.startsWith('motor-')) return drive(key, bank);
        if (key === 'manipulator' && n < 2) return arm(key, n);
        if (key === 'jet') return propulsor(key, n);
        if (key === 'cell' || key === 'traction-cell') {
            const p = battery(key, bank);
            if (p && size === 'm' && key === 'traction-cell')
                bridge(p, p.at[0], p.at[2], p.at[1] - 0.018 * gear, 0.876 * gear, 0.54 * gear);
            return p;
        }
        if (n) return;
        if (key === 'radio' || key === 'wave') return socket(key, 'comms', t.wave);
        if (key === 'cpu') return socket(key, 'controller', t.cpu);
        if (key === 'locator' && size === 'l' && keys.some((k) => k.startsWith('gun-') || k === 'art'))
            return socket(key, 'mast', [2.347, -0.936, 0.57, 0.181, 1.49]);
        if (key === 'locator') return socket(key, 'mast', t.locator);
        if (Object.hasOwn(weaponGeometry, key)) {
            const station = t.gun.slice();
            if (key === 'anti-air' && size === 'm') station[4] = 1.36;
            const p = socket(key, 'turret', station, { xs: 0.187, s: 0.316, m: 1.38, l: 2.435 }[size]);
            if (size === 'l') p.at[0] += weaponGeometry[key].pivot * p.scale;
            return p;
        }
        if (key.startsWith('ammo-')) {
            const tray = size === 'l' ? [1.95, 0.912, 0.565, 0.231, 1] : t.ammo;
            const p = socket(key, 'magazine', tray, { xs: 0.093, s: 0.212, m: 0.653, l: 1.14 }[size]);
            // A small magazine on the L spans a lightening cut-out. Land
            // the diagonal on the outer longitudinal instead of the void.
            if (size === 'l' && envelopes[key][2] * p.scale < 0.53 * gear)
                beam(
                    p,
                    [p.at[0], deckY(0.405), 1.197 * sz],
                    [p.at[0], p.at[1] - 0.063 * gear, p.at[2]],
                    0.126 * gear,
                    'brace'
                );
            if (small)
                beam(
                    p,
                    [p.at[0], deckY(0.061), p.at[2]],
                    [0.015 * sx, deckY(0.064), p.at[2]],
                    0.025 * gear,
                    'brace'
                );
            return p;
        }
        if (key === 'conveyor-components' && size === 'l') {
            const p = socket(key, 'cargo', [-0.08, 0, 0.701, 0.058, 1.034]);
            bridge(p, p.at[0], 0, p.at[1] - 0.043 * gear, 1.83 * gear, 0.91 * gear);
            return p;
        }
        if (size === 'l' && key === 'bearing') {
            const p = socket(key, 'crown', [-0.077, 0, 0.701, 0.063, 1.69]);
            p.fix.length = 0;
            bed(p, p.at, 1.679 * gear, 1.679 * gear, 0.081 * gear, 'ring');
            span(p, p.at[0], p.at[1] - 0.061 * gear, 0.659 * gear);
            return p;
        }
        if (size === 'l' && ['regulator', 'rotor'].includes(key))
            return socket(key, 'drive-' + key, [-1.55, key === 'rotor' ? -0.736 : 0.736, 0.562, 0.174, 0.646]);
    }

    // Dedicated outboard rails for auxiliary equipment and nonstandard counts.
    // Allocate from the middle towards the ends in matched port/starboard bays.
    // Reserve the whole bay even if the current component is unusually small.
    const spacing = { xs: 0.164, s: 0.205, m: 0.618, l: 1.04 }[size] * unit;
    const perSide = 2 * Math.floor((0.42 * h.l * sx) / spacing) + 1;
    const bankSlot = (key) =>
        key === 'cell' || key === 'traction-cell'
            ? 'power'
            : key.startsWith('motor-')
              ? 'drive'
              : /cpu|wave|radio|locator/.test(key)
                ? 'signal'
                : /gun-|training-|art|anti-air|ammo-|tool|manipulator/.test(key)
                  ? 'mission'
                  : 'payload';
    const railHeight = Math.max(
        trackTop + gear * tube * 1.25,
        deckY({ xs: 0.17, s: 0.16, m: 0.68, l: 0.962 }[size])
    );
    function reserve(key) {
        const role = bankSlot(key),
            [l, H, w] = envelopes[key];
        const factor = Math.min((spacing * 0.865) / Math.max(l, w), gear * visual * (small ? 0.64 : 1));
        for (;;) {
            const n = rowCount[role]++,
                s = side(n),
                k = Math.floor(n / 2) % perSide;
            const row = Math.floor(n / (2 * perSide));
            const j = k === 0 ? 0 : Math.ceil(k / 2) * side(k);
            const x = j * spacing;
            const z = s * ((s < 0 ? port : starboard) + spacing * (row + 0.62));
            const y = railHeight + gear * tube * 0.42;
            const p = make(
                key,
                role + '-rail-' + n,
                x,
                y,
                z,
                factor,
                key === 'manipulator' ? 0 : key.startsWith('motor-') ? (s * pi) / 2 : pi
            );
            if (!fits(p)) continue;
            const t0 = Math.min(spacing * 0.14, tube * unit);
            beam(
                p,
                [x, deckY(h.h * (small ? 0.48 : 0.31)), s * hw * 0.731],
                [x, railHeight - t0 * 0.5, s * hw * 0.731],
                t0,
                'post'
            );
            beam(p, [x, railHeight - t0 * 0.5, s * hw * 0.731], [x, railHeight - t0 * 0.5, z], t0, 'brace');
            bed(
                p,
                [x, y, z],
                Math.max(l * factor, t0 * 1.58),
                Math.max(w * factor, t0 * 1.58),
                y - railHeight + t0 * 0.52
            );
            return p;
        }
    }
    const armour = [];
    let motors = 0,
        batteries = 0;
    for (const { key, i } of sorted) {
        if (key === 'plate' || key === 'plate-light') {
            armour.push({ key, i });
            continue;
        }
        visual = Math.min(1.25, Math.max(0.32, number(visualScales[i])));
        const n = counts.get(key) ?? 0;
        counts.set(key, n + 1);
        const bank = key.startsWith('motor-')
            ? motors++
            : key === 'cell' || key === 'traction-cell'
              ? batteries++
              : n;
        let p = mount(key, n, bank);
        if (!p || !fits(p)) p = reserve(key);
        accept(i, p);
    }
    const cover = armour.length ? protect() : 0;
    // The highest fitted module sets the bore clearance in every azimuth.
    for (const p of out) {
        if (p.slot !== 'turret') continue;
        const { pivot, muzzle, radius } = weaponGeometry[p.key];
        const high = Math.max(...out.filter((o) => o !== p).map((o) => mountBounds(o).max[1]));
        const clearance = high + (small ? 0.009 : 0.042) * gear - (muzzle[1] - radius) * p.scale;
        const x = p.at[0] - pivot * p.scale;
        const z = p.at[2];
        const y = (p.at[1] = Math.max(
            p.at[1],
            clearance,
            cover + 0.28 * tube * gear,
            small ? deckY(h.h) + 0.012 * gear : 0
        ));
        p.fix.length = 0;
        if (size === 'm') {
            bridge(p, x, z, y - 0.071 * gear, 0.96 * gear, 0.61 * gear);
            bed(p, [x, y, z], 0.701 * gear, 0.701 * gear, 0.08 * gear, 'disc');
        } else {
            const [w, , d] = envelopes[p.key];
            const shoe = Math.min(w, d) * p.scale * 0.81;
            pedestal(p, x, z, deckY(t.gun[2]), y, shoe, shoe, 'disc');
            if (size === 'l') {
                span(p, x, y - 0.058 * gear, Math.min(0.62 * gear, d * p.scale * 0.318));
            } else {
                const start = [sx * (size === 'xs' ? 0.217 : 0.375), deckY(0.092), z];
                beam(p, start, [x, y - 0.012 * gear, z], 0.056 * gear, 'brace');
            }
        }
    }
    return out;
}

// Compact tuple convention used by the Studio and the offline GLB exporter.
export function studioParts(plan) {
    const rows = plan.map((p) => [p.key, ...p.at, p.yaw, p.scale, p.roll ?? 0, p.tilt ?? 0]);
    rows.plan = plan;
    return rows;
}
