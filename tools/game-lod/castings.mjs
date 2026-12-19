// Castings and swept ribs for W22NDC. All coordinates are local to the part.
// The envelopes are in metres. Only the meshes, never physics, depend on LOD.
export const X = [1, 0, 0],
    Y = [0, 1, 0],
    Z = [0, 0, 1];
export const TAU = 2 * Math.PI;
export const add = (a, b) => a.map((v, i) => v + b[i]),
    sub = (a, b) => a.map((v, i) => v - b[i]),
    mul = (a, k) => a.map((v) => v * k);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => {
    const len = Math.hypot(...a);
    if (!(len > 1e-10)) throw Error('Degenerate tangent ' + a);
    return mul(a, 1 / len);
};
const point = (p, a, x, b, y, c, z) => p.map((v, i) => v + a[i] * x + b[i] * y + c[i] * z);
const normalise = (axis, ref) => unit(sub(ref, mul(axis, dot(axis, ref))));
const frame = (axis, hint) => {
    const w = unit(axis),
        u = normalise(w, hint ?? (Math.abs(w[0]) < 0.9 ? X : Y));
    return [u, cross(w, u), w];
};
const signedPow = (a, k) => Math.sign(a) * Math.pow(Math.abs(a), k);
const cos = Math.cos,
    sin = Math.sin;
function pathAt(controls, t) {
    const n = controls.length - 1,
        i = Math.min(n - 1, Math.floor(t * n)),
        d = t * n - i;
    const a = controls[Math.max(0, i - 1)],
        b = controls[i],
        c = controls[i + 1],
        e = controls[Math.min(n, i + 2)];
    return b.map(
        (v, k) =>
            v +
            0.5 * d * (c[k] - a[k] + d * (2 * a[k] - 5 * v + 4 * c[k] - e[k] + d * (3 * (v - c[k]) + e[k] - a[k])))
    );
}

// Values are linear reflectances. A few shared materials keep field draws low.
// The enamel uses a separate draw so selecting a side never tints the metal.
const material = (name, m, r, color = [1, 1, 1], extras, emissiveFactor) => ({
    name,
    pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: m, roughnessFactor: r },
    extras,
    emissiveFactor
});
const materials = [
    material('Satin titanium', 0.79, 0.335),
    material('Deep graphite', 0.54, 0.425),
    material('TEAM_LIGHT', 0.48, 0.255, [0.327, 0.005, 0.012], { enamel: true }, [0.04, 0.001, 0.002]),
    material('Ceramic lens', 0.41, 0.155),
    material('Cut lip', 0.86, 0.235),
    material('Actuator copper', 0.74, 0.277)
];
// First element selects the finish. Other components vary within one draw.
export const alloy = [0, 0.264, 0.241, 0.224],
    light = [0, 0.412, 0.386, 0.362],
    edge = [4, 0.551, 0.519, 0.487],
    dark = [0, 0.14, 0.132, 0.13],
    recess = [1, 0.041, 0.046, 0.054],
    steel = [1, 0.105, 0.119, 0.133],
    pad = [1, 0.012, 0.014, 0.017],
    enamel = [2, 1, 1, 1],
    copper = [5, 0.545, 0.213, 0.071],
    ruby = [3, 0.297, 0.008, 0.019],
    amber = [3, 0.973, 0.35, 0.024],
    blue = [3, 0.025, 0.129, 0.232],
    ink = [3, 0.013, 0.028, 0.05];

export class Casting {
    constructor(far = false, master = false) {
        this.far = far;
        this.master = master;
        this.verts = [];
        this.spans = new Map();
        this.section = 'Body';
        this.level = (distant, close, full) => (master ? full : far ? distant : close);
    }
    // Close meshes retain the moving barrel. Distant variants only pivot as a whole.
    group(name, elevates = false) {
        this.section = this.master ? name : elevates && !this.far ? 'Elevation' : 'Body';
    }
    part(finish) {
        let id = finish[0];
        if (!this.master && id > 3) id = 0;
        if (this.section === 'Elevation' && id === 1) id = 0;
        if (this.far && id !== 2) id = 0;
        const name = this.section + ':' + id;
        if (!this.spans.has(name)) this.spans.set(name, { id, section: this.section, tri: [] });
        return this.spans.get(name).tri;
    }
    // Closed angular rings along an axial or cyclic section. Equal pole points
    // share one vertex. Edge tangents use arc lengths to keep tight fillets round.
    loft(n, rows, fn, finish, loop = false) {
        const tri = this.part(finish),
            base = this.verts.length;
        const rings = Array.from({ length: rows }, (_, j) =>
            Array.from({ length: n }, (_, i) => fn((i * TAU) / n, j, i))
        );
        const ids = [];
        for (let j = 0; j < rows; j++) {
            const prev = rings[loop ? (j + rows - 1) % rows : Math.max(0, j - 1)],
                cur = rings[j],
                next = rings[loop ? (j + 1) % rows : Math.min(j + 1, rows - 1)];
            const pole = Math.hypot(...sub(cur[0], cur[n >> 1])) < 1e-9;
            const row = [];
            for (let i = 0; i < n; i++) {
                if (pole && i) {
                    row.push(row[0]);
                    continue;
                }
                const p = cur[i];
                let normal;
                if (pole) {
                    const near = j === 0 ? next : prev;
                    normal = unit(cross(sub(near[0], p), sub(near[1], p)));
                    if (j === 0) normal = mul(normal, -1);
                } else {
                    const a = cur[(i + n - 1) % n],
                        b = cur[(i + 1) % n];
                    const radial = add(unit(sub(p, a)), unit(sub(b, p)));
                    const longitudinal =
                        prev === cur
                            ? sub(next[i], p)
                            : next === cur
                              ? sub(p, prev[i])
                              : add(unit(sub(p, prev[i])), unit(sub(next[i], p)));
                    normal = unit(cross(radial, longitudinal));
                }
                row.push(this.verts.length);
                this.verts.push({ p, n: normal, c: finish });
            }
            ids.push(row);
        }
        for (let j = 0; j < (loop ? rows : rows - 1); j++) {
            const a = ids[j],
                b = ids[(j + 1) % rows];
            for (let i = 0; i < n; i++) {
                const k = (i + 1) % n;
                if (a[i] !== a[k]) tri.push(a[i], a[k], b[i]);
                if (b[i] !== b[k]) tri.push(b[i], a[k], b[k]);
            }
        }
        return base;
    }
    // Turning profile in [axial distance, radius]. An optional cross-section
    // warp shapes the web between bosses without making a planar decal.
    turn(p, w, profile, c, n = this.level(8, 16, 40), opts = {}) {
        const [u, v, z] = frame(w, opts.hint),
            k = opts.power ?? 1;
        this.loft(
            n,
            profile.length,
            (t, j) => {
                const [h, r, s = r] = profile[j],
                    scale = opts.lobes ? 1 + opts.lobes[1] * cos(t * opts.lobes[0] + (opts.phase ?? 0)) : 1;
                const x = r * signedPow(cos(t), k) * scale,
                    y = s * signedPow(sin(t), k) * scale;
                const q = point(p, u, x, v, y, z, h);
                return opts.warp ? opts.warp(q, t, j) : q;
            },
            c,
            opts.loop
        );
    }
    // Closed revolved shoulder, or a through-bored boss. Preserve the mounting
    // face and the outer rim even when the small chamfers disappear at distance.
    boss(p, w, r, depth, c = alloy, hole = 0, n = this.level(8, 16, 40), fillet = 0.12, opts = {}) {
        const h = depth / 2,
            b = Math.min(h * 0.78, (r - hole) * 0.39, r * fillet);
        let pr =
            this.far || !fillet
                ? [
                      [-h, r],
                      [h, r]
                  ]
                : [
                      [-h, r - b],
                      [-h + b, r],
                      [h - b, r],
                      [h, r - b]
                  ];
        if (this.master && fillet) {
            pr = [
                [-h, r - b],
                [-h + b * 0.29, r - b * 0.29],
                [-h + b, r],
                [h - b, r],
                [h - b * 0.29, r - b * 0.29],
                [h, r - b]
            ];
        }
        if (hole) {
            const inside = this.master
                ? [
                      [h, hole + b * 0.5],
                      [h - b * 0.5, hole],
                      [-h + b * 0.5, hole],
                      [-h, hole + b * 0.5]
                  ]
                : [
                      [h, hole],
                      [-h, hole]
                  ];
            this.turn(p, w, pr.concat(inside), c, n, { ...opts, loop: true });
        } else {
            this.turn(p, w, [[-h, 0], ...pr, [h, 0]], c, n, opts);
        }
    }
    orb(p, w, r, h, c, n = this.level(8, 14, 32), opt = {}) {
        const steps = this.level(4, 6, 14);
        const pr = Array.from({ length: steps + 1 }, (_, i) => [
            -h * cos((Math.PI * i) / steps),
            r * sin((Math.PI * i) / steps)
        ]);
        this.turn(p, w, pr, c, n, opt);
    }

    // A cast rib has a varying width and depth, parallel transported along the
    // centre line. Each end stays buried in its seat even when simplified.
    rib(controls, hint, c = alloy, opts = {}) {
        const steps = opts.steps ?? (controls.length - 1) * this.level(1, 2, 5);
        const n = opts.n ?? this.level(5, 8, 14);
        const frames = [];
        let ref = hint;
        for (let i = 0; i <= steps; i++) {
            const t = i / steps,
                p = pathAt(controls, t);
            const tangent = sub(
                pathAt(controls, Math.min(1, t + 0.001)).slice(0, 3),
                pathAt(controls, Math.max(0, t - 0.001)).slice(0, 3)
            );
            const [u, v, w] = frame(tangent, ref);
            ref = u;
            frames.push([p.slice(0, 3), u, v, w, p[3], p[4] ?? p[3]]);
        }
        const k = opts.power ?? 0.93;
        this.loft(
            n,
            steps + 3,
            (t, j) => {
                const [p, u, v, w, a, b] = frames[Math.min(steps, Math.max(0, j - 1))];
                if (!j || j === steps + 2) return p;
                return point(p, u, a * signedPow(cos(t), k), v, b * signedPow(sin(t), k), w, 0);
            },
            c
        );
    }
    // The inner and outer margins are separate ellipses. Their offsets and
    // varying section create a branching load path and an actual through-hole.
    web(p, u, v, rx, ry, ix, iy, depth, c = alloy, opt = {}) {
        const w = unit(cross(u, v)),
            n = opt.n ?? this.level(10, 20, 48);
        const bevel = opt.bevel ?? 0.2;
        const profile = this.far
            ? [
                  [0, -1],
                  [0, 1],
                  [1, 1],
                  [1, -1]
              ]
            : this.master
              ? [
                    [0, -0.55],
                    [0, 0.55],
                    [bevel * 0.32, 0.88],
                    [bevel, 1],
                    [1 - bevel, 1],
                    [1 - bevel * 0.32, 0.88],
                    [1, 0.55],
                    [1, -0.55],
                    [1 - bevel * 0.32, -0.88],
                    [1 - bevel, -1],
                    [bevel, -1],
                    [bevel * 0.32, -0.88]
                ]
              : [
                    [0, -0.68],
                    [0, 0.68],
                    [bevel, 1],
                    [1 - bevel, 1],
                    [1, 0.68],
                    [1, -0.68],
                    [1 - bevel, -1],
                    [bevel, -1]
                ];
        this.loft(
            n,
            profile.length,
            (t, j) => {
                const [m, h] = profile[j],
                    ex = signedPow(cos(t), opt.power ?? 1),
                    ey = signedPow(sin(t), opt.power ?? 1);
                const x = ex * (rx + (ix - rx) * m) + (opt.dx ?? 0) * m;
                let y = ey * (ry + (iy - ry) * m) + (opt.dy ?? 0) * m;
                y *= 1 + (opt.taper ?? 0) * ex;
                const z = h * depth * 0.5 * (1 + (opt.swell ?? 0) * cos(2 * t)) + (opt.arch ?? 0) * (1 - ex * ex);
                const q = point(p, u, x, v, y, w, z);
                return opt.warp ? opt.warp(q, t, m) : q;
            },
            c,
            true
        );
    }
    screw(p, w, r = 0.024) {
        if (this.far) return;
        this.boss(p, w, r, r * 0.49, recess, 0, this.master ? 14 : 7, 0.14);
        this.boss(
            add(p, mul(w, r * 0.22)),
            w,
            r * 0.82,
            r * 0.38,
            edge,
            this.master ? r * 0.42 : 0,
            this.master ? 12 : 6,
            0.12
        );
        if (this.master) this.boss(add(p, mul(w, r * 0.27)), w, r * 0.44, r * 0.09, pad, 0, 6, 0.06);
    }
    // glTF uses one vertex pool per draw. No texture loads, no runtime tessellation.
    finish(id, dims) {
        const min = [Infinity, Infinity, Infinity],
            max = min.map((x) => -x);
        for (const { p } of this.verts)
            for (let k = 0; k < 3; k++) {
                min[k] = Math.min(min[k], p[k]);
                max[k] = Math.max(max[k], p[k]);
            }
        const scale = dims.map((d, k) => d / (max[k] - min[k]));
        const base = [-dims[0] / 2, 0, -dims[2] / 2];
        const doc = {
            asset: { version: '2.0', generator: 'W22NDC' },
            scene: 0,
            scenes: [{ nodes: [0] }],
            nodes: [{ name: id }],
            meshes: [],
            materials: [],
            buffers: [{ byteLength: 0 }],
            bufferViews: [],
            accessors: []
        };
        if (!this.master) {
            doc.extensionsUsed = ['KHR_mesh_quantization'];
            doc.extensionsRequired = ['KHR_mesh_quantization'];
        }
        const binary = [],
            root = doc.nodes[0],
            parts = new Map(),
            finishes = new Map();
        let tris = 0;
        const write = (buffer, target, byteStride) => {
            const offset = doc.buffers[0].byteLength;
            binary.push(buffer);
            doc.buffers[0].byteLength += buffer.length;
            return (
                doc.bufferViews.push({
                    buffer: 0,
                    byteOffset: offset,
                    byteLength: buffer.length,
                    target,
                    byteStride
                }) - 1
            );
        };
        for (const { id: mat, section, tri } of this.spans.values()) {
            if (!parts.has(section)) {
                const index = doc.meshes.push({ name: section, primitives: [] }) - 1;
                parts.set(section, index);
                if (this.master || section !== 'Body') {
                    root.children ??= [];
                    root.children.push(doc.nodes.push({ name: section, mesh: index }) - 1);
                } else root.mesh = index;
            }
            if (!finishes.has(mat)) finishes.set(mat, doc.materials.push(materials[mat]) - 1);
            const vertices = new Map(),
                idx = [];
            for (const src of tri) {
                if (!vertices.has(src)) vertices.set(src, vertices.size);
                idx.push(vertices.get(src));
            }
            const n = vertices.size,
                stride = this.master ? 28 : 20,
                verts = Buffer.alloc(n * stride);
            const lo = [Infinity, Infinity, Infinity],
                hi = lo.map((v) => -v);
            for (const [src, i] of vertices) {
                const { p, n: normal, c } = this.verts[src],
                    off = i * stride;
                const norm = unit(normal.map((v, k) => v / scale[k]));
                for (let k = 0; k < 3; k++) {
                    const xyz = Math.fround((p[k] - min[k]) * scale[k] + base[k]);
                    if (!Number.isFinite(xyz)) throw Error('Invalid position ' + id);
                    verts.writeFloatLE(xyz, off + k * 4);
                    if (this.master) verts.writeFloatLE(norm[k], off + 12 + k * 4);
                    else verts.writeInt8(Math.round(norm[k] * 127), off + 12 + k);
                    verts[off + stride - 4 + k] = Math.round(255 * c[k + 1]);
                    lo[k] = Math.min(lo[k], xyz);
                    hi[k] = Math.max(hi[k], xyz);
                }
            }
            const large = n >= 65535,
                len = large ? 4 : 2;
            const indices = Buffer.alloc((idx.length * len + 3) & ~3);
            for (let i = 0; i < idx.length; i++) indices.writeUIntLE(idx[i], i * len, len);
            const v = write(verts, 34962, stride),
                b = write(indices, 34963),
                a = doc.accessors.length;
            doc.accessors.push(
                { bufferView: v, byteOffset: 0, componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi },
                {
                    bufferView: v,
                    byteOffset: 12,
                    componentType: this.master ? 5126 : 5120,
                    count: n,
                    type: 'VEC3',
                    normalized: !this.master
                },
                {
                    bufferView: v,
                    byteOffset: stride - 4,
                    componentType: 5121,
                    count: n,
                    type: 'VEC3',
                    normalized: true
                },
                { bufferView: b, componentType: large ? 5125 : 5123, count: idx.length, type: 'SCALAR' }
            );
            doc.meshes[parts.get(section)].primitives.push({
                attributes: { POSITION: a, NORMAL: a + 1, COLOR_0: a + 2 },
                indices: a + 3,
                material: finishes.get(mat)
            });
            tris += idx.length / 3;
        }
        const json = Buffer.from(JSON.stringify(doc)),
            pad = Buffer.alloc((4 - (json.length % 4)) % 4, 32),
            length = doc.buffers[0].byteLength;
        const header = Buffer.alloc(20),
            bin = Buffer.alloc(8);
        [0x46546c67, 2, 28 + json.length + pad.length + length, json.length + pad.length, 0x4e4f534a].forEach(
            (v, i) => header.writeUInt32LE(v, 4 * i)
        );
        bin.writeUInt32LE(length);
        bin.writeUInt32LE(0x004e4942, 4);
        return { data: Buffer.concat([header, json, pad, bin, ...binary]), tris, calls: this.spans.size };
    }
}
