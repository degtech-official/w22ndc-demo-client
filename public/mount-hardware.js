// Small indexed PBR mesh for mounting hardware. The same geometry is used
// in the live viewer, both map LODs, the Studio GLB export and design plates.
// All brackets for one hull are batched. They are never inventory parts.
const sum = (a, b) => a.map((v, i) => v + b[i]),
    diff = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, k) => a.map((x) => x * k);
const cross = ([x, y, z], [i, j, k]) => [y * k - z * j, z * i - x * k, x * j - y * i];
const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
const up = [0, 1, 0];
const paint = {
    cast: [0.225, 0.208, 0.188],
    edge: [0.52, 0.498, 0.462],
    recess: [0.028, 0.027, 0.031],
    rubber: [0.013, 0.018, 0.022],
    bolt: [0.62, 0.65, 0.68],
    stripe: [0.732, 0.234, 0.042]
};
const pi = Math.PI;

export class MechanicalMesh {
    constructor(low = false) {
        this.low = low;
        this.points = [];
        this.indices = [];
        this.min = [Infinity, Infinity, Infinity];
        this.max = [-Infinity, -Infinity, -Infinity];
    }
    face(vertices, colour) {
        const n = unit(cross(diff(vertices[1], vertices[0]), diff(vertices[2], vertices[0])));
        const start = this.points.length / 9;
        for (const v of vertices) {
            for (let d = 0; d < 3; d++) {
                this.min[d] = Math.min(this.min[d], v[d]);
                this.max[d] = Math.max(this.max[d], v[d]);
            }
            this.points.push(...v, ...n, ...colour);
        }
        for (let i = 2; i < vertices.length; i++) this.indices.push(start, start + i - 1, start + i);
    }
    // Sweep a closed profile along an arbitrary segment. The cross-section
    // is CCW in a right-handed local basis; the back cap reverses the winding.
    section(a, b, loop, colour, hint = [1, 0, 0], hole = 0) {
        const axis = unit(diff(b, a)),
            u = unit(cross(Math.abs(axis.reduce((n, x, i) => n + x * hint[i], 0)) > 0.997 ? [0, 0, 1] : hint, axis));
        const v = cross(axis, u);
        const point = ([x, y]) => sum(mul(u, x), mul(v, y));
        const ring = loop.map(point);
        const bottom = ring.map((d) => sum(a, d)),
            top = ring.map((d) => sum(b, d));
        if (!hole) {
            this.face(bottom.slice().reverse(), colour);
            this.face(top, colour);
        }
        for (let i = 0; i < loop.length; i++) {
            const j = (i + 1) % loop.length;
            this.face([bottom[i], bottom[j], top[j], top[i]], colour);
            if (!hole) continue;
            const x = mul(ring[i], hole),
                y = mul(ring[j], hole);
            const bi = sum(a, x),
                bj = sum(a, y),
                ti = sum(b, x),
                tj = sum(b, y);
            this.face([top[i], top[j], tj, ti], colour);
            this.face([bottom[j], bottom[i], bi, bj], colour);
            this.face([bi, ti, tj, bj], paint.recess);
        }
    }
    cylinder(a, b, r, colour = paint.edge, segments = 12, hole = 0) {
        const loop = [];
        for (let i = 0; i < segments; i++) {
            const t = (2 * pi * i) / segments;
            loop.push([Math.cos(t) * r, Math.sin(t) * r]);
        }
        this.section(a, b, loop, colour, Math.abs(unit(diff(b, a))[0]) > 0.94 ? up : [1, 0, 0], hole);
    }
    slab(c, w, d, h, colour = paint.cast, tilt = 0, bevel = 0.13) {
        const x = d / 2,
            y = w / 2,
            k = Math.min(w, d) * bevel;
        const axis = [-Math.sin(tilt), Math.cos(tilt), 0];
        const poly =
            !k || this.low
                ? [
                      [-x, -y],
                      [x, -y],
                      [x, y],
                      [-x, y]
                  ]
                : [
                      [-x + k, -y],
                      [x - k, -y],
                      [x, -y + k],
                      [x, y - k],
                      [x - k, y],
                      [-x + k, y],
                      [-x, y - k],
                      [-x, -y + k]
                  ];
        this.section(diff(c, mul(axis, h / 2)), sum(c, mul(axis, h / 2)), poly, colour);
    }
    // A pair of load paths join at both bushes and leave a rounded window between them.
    brace(a, b, d) {
        const axis = unit(diff(b, a));
        const u = unit(cross(Math.abs(axis[1]) < 0.9 ? up : [1, 0, 0], axis));
        const v = cross(axis, u);
        const length = Math.hypot(...diff(b, a));
        const profile = [
            [-1, -0.5],
            [-0.8, -1],
            [0.8, -1],
            [1, -0.5],
            [1, 0.5],
            [0.8, 1],
            [-0.8, 1],
            [-1, 0.5]
        ];
        for (const sign of [-1, 1]) {
            let prev;
            for (const t of [0, 0.07, 0.16, 0.28, 0.5, 0.72, 0.84, 0.93, 1]) {
                const f = Math.sin(pi * t);
                const k = Math.min(1, f * 1.6);
                const thickness = d * (0.32 - 0.187 * k);
                const center = sum(sum(a, mul(axis, length * t)), mul(v, sign * d * (0.21 + 0.144 * k)));
                const loop = profile.map(([x, y]) =>
                    sum(center, sum(mul(u, x * d * (0.48 - f * 0.166)), mul(v, y * thickness)))
                );
                if (prev) {
                    for (let i = 0; i < loop.length; i++) {
                        const j = (i + 1) % loop.length;
                        this.face(
                            [prev[i], prev[j], loop[j], loop[i]],
                            i === 3 || i === 7 ? paint.edge : paint.cast
                        );
                    }
                } else this.face(loop.slice().reverse(), paint.cast);
                prev = loop;
            }
            this.face(prev, paint.cast);
        }
    }
    beam(a, b, d, style) {
        const vec = diff(b, a);
        if (!this.low && style === 'brace' && Math.hypot(...vec) > 3.2 * d) {
            this.brace(a, b, d);
            return;
        }
        if (style === 'axle' || style === 'post') {
            this.cylinder(a, b, d * 0.5, paint.cast, this.low ? 6 : 12);
            if (!this.low)
                for (const t of [0.09, 0.91]) {
                    const f = sum(a, mul(vec, t)),
                        s = mul(unit(vec), Math.min(d * 0.24, Math.hypot(...vec) * 0.086));
                    this.cylinder(diff(f, s), sum(f, s), d * 0.633, paint.edge, 12);
                }
        } else {
            const r = d * 0.5;
            this.section(
                a,
                b,
                [
                    [-r, -r],
                    [r, -r],
                    [r, r],
                    [-r, r]
                ],
                paint.cast,
                Math.abs(unit(vec)[1]) < 0.9 ? up : [1, 0, 0]
            );
        }
    }
    fixture([kind, p, w, d, h, tilt = 0]) {
        if (kind === 'armour') return armour(this, p);
        if (kind === 'beam') {
            this.beam(p, w, d, h);
            return;
        }
        const axis = [-Math.sin(tilt), Math.cos(tilt), 0];
        const point = (f) => diff(p, mul(axis, h * f));
        if (kind === 'disc' || kind === 'ring') {
            const hole = kind === 'ring' ? 0.838 : 0,
                k = hole ? w * 0.505 : w * 0.5;
            this.cylinder(point(1), point(0), k, paint.cast, this.low ? 8 : 16, hole);
            if (!this.low) {
                this.cylinder(point(0.73), point(0.57), k * 1.044, paint.edge, 16, hole);
                this.cylinder(point(0.38), point(0.25), k * 1.026, paint.recess, 16, hole);
            }
            return;
        }
        this.slab(point(0.5), w, d, h, paint.cast, tilt);
        if (this.low) return;
        this.slab(point(0.22), w * 1.016, d * 1.018, h * 0.24, paint.edge, tilt);
        this.slab(point(0.032), w * 0.94, d * 0.944, h * 0.092, paint.rubber, tilt);
        if (Math.min(w, d) > h * 2.35)
            for (const s of [-1, 1]) {
                const c = point(0.605);
                c[2] += s * d * 0.502;
                this.slab(c, w * 0.436, d * 0.047, h * 0.198, paint.stripe, tilt);
            }
    }

    glb(name = 'Mounting hardware') {
        if (!this.indices.length) return null;
        // One interleaved buffer. The stride and accessors remain 4-byte aligned.
        const count = this.points.length / 9;
        const verts = new Uint8Array(count * 20),
            view3 = new DataView(verts.buffer);
        for (let i = 0; i < count; i++)
            for (let d = 0; d < 3; d++) {
                view3.setFloat32(i * 20 + d * 4, this.points[i * 9 + d], true);
                view3.setInt8(i * 20 + d + 12, Math.round(this.points[i * 9 + d + 3] * 127));
                verts[i * 20 + d + 16] = Math.round(this.points[i * 9 + d + 6] * 255);
            }
        const idx = count < 65535 ? new Uint16Array(this.indices) : new Uint32Array(this.indices);
        const length = (verts.byteLength + idx.byteLength + 3) & ~3;
        const doc = {
            asset: { version: '2.0', generator: 'W22NDC' },
            extensionsUsed: ['KHR_mesh_quantization'],
            extensionsRequired: ['KHR_mesh_quantization'],
            scene: 0,
            scenes: [{ nodes: [0] }],
            nodes: [{ name, mesh: 0 }],
            meshes: [
                { primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, indices: 3, material: 0 }] }
            ],
            materials: [
                { name: 'Machined steel', pbrMetallicRoughness: { metallicFactor: 0.76, roughnessFactor: 0.34 } }
            ],
            buffers: [{ byteLength: length }],
            bufferViews: [
                { buffer: 0, byteOffset: 0, byteLength: verts.byteLength, target: 34962, byteStride: 20 },
                { buffer: 0, byteOffset: verts.byteLength, byteLength: idx.byteLength, target: 34963 }
            ],
            accessors: [
                ...[0, 12, 16].map((o, i) => ({
                    bufferView: 0,
                    componentType: [5126, 5120, 5121][i],
                    count,
                    byteOffset: o,
                    type: 'VEC3',
                    ...(!i
                        ? { min: this.min.map(Math.fround), max: this.max.map(Math.fround) }
                        : { normalized: true })
                })),
                {
                    bufferView: 1,
                    componentType: idx.BYTES_PER_ELEMENT === 2 ? 5123 : 5125,
                    count: idx.length,
                    type: 'SCALAR',
                    byteOffset: 0
                }
            ]
        };
        const json = new TextEncoder().encode(JSON.stringify(doc)),
            n = (json.length + 3) & ~3;
        const out = new Uint8Array(28 + n + length),
            view = new DataView(out.buffer);
        const write = (o, v) => view.setUint32(o, v, true);
        write(0, 0x46546c67);
        write(4, 2);
        write(8, out.length);
        write(12, n);
        write(16, 0x4e4f534a);
        out.fill(32, 20, 20 + n);
        out.set(json, 20);
        write(20 + n, length);
        write(24 + n, 0x004e4942);
        out.set(new Uint8Array(verts.buffer), 28 + n);
        out.set(new Uint8Array(idx.buffer), 28 + n + verts.byteLength);
        return out.buffer;
    }
}

// A continuous armour kit with shaped fenders, end aprons and a removable crown.
// The intervals cut out of the crown are the clearances of actual installed parts.
function armour(mesh, { x, z, hw, belt, deck, gap, t, mass, cut, apertures }) {
    const low = mesh.low;
    const steel = [0.239, 0.228, 0.204],
        bronze = [0.312, 0.25, 0.192],
        dark = [0.052, 0.057, 0.063],
        smoked = [0.095, 0.112, 0.129];
    const edge = [0.443, 0.427, 0.406],
        white = paint.bolt;
    const light = mass < 0.77;
    const curve = (q, k) => Math.sign(q) * Math.abs(q) ** k;
    const profile = (u) => 0.76 + 0.145 * Math.cos(u * 1.94) - 0.044 * u;
    const arch = (u) => 0.28 + 0.57 * Math.cos(u * 1.64);
    const ht = (u, v) => deck + t * (arch(u) + 0.64 * (1 - v * v));
    const interrupted = (a, b, c, d, lo, hi) =>
        apertures.some(([xl, xr, zl, zr, l, r]) => b > xl && a < xr && d > zl && c < zr && hi > l && lo < r);
    const bridges = (a, b, colour) => {
        for (let i = 0; i < a.length; i++) {
            const j = (i + 1) % a.length;
            mesh.face([a[i], a[j], b[j], b[i]], colour);
        }
    };
    // Sweep an annular, flared casting over a curved patch. Faces follow the
    // surface normal so the open slots stay open at all viewing distances.
    function panel(fn, slot, colour, expo = 0.482, sweep = 0, steps = 16) {
        const n = low ? 8 : steps;
        function oval(w, h, drop, k = expo, shift = 0) {
            const loop = [];
            for (let i = 0; i < n; ++i) {
                const a = (i * pi * 2) / n,
                    b = curve(Math.cos(a), k),
                    c = -curve(Math.sin(a), k);
                const x = 0.5 + w * b;
                loop.push(fn(x, 0.5 + h * c * (1 + b * shift) + b * sweep, drop));
            }
            return loop;
        }
        const up = oval(low ? 0.483 : 0.443, low ? 0.478 : 0.437, 0.216);
        let back = oval(0.478, 0.478, -0.345);
        if (low) bridges(back, up, colour);
        else {
            const rim = oval(0.499, 0.497, -0.009);
            bridges(back, rim, dark);
            bridges(rim, up, edge);
        }
        if (!slot) {
            const c = fn(0.5, 0.5, 0.267),
                d = fn(0.5, 0.5, -0.344);
            for (let i = 0; i < n; i++) {
                const j = (i + 1) % n;
                mesh.face([c, up[i], up[j]], colour);
                mesh.face([d, back[j], back[i]], smoked);
            }
            return;
        }
        const lip = oval(0.37, slot + 0.045, 0.289, 0.73, 0.081);
        const hole = oval(0.339, slot, 0.048, 0.73, 0.081);
        const under = oval(0.339, slot, -0.345, 0.73, 0.081);
        if (low) bridges(up, hole, colour);
        else {
            bridges(up, lip, colour);
            bridges(lip, hole, edge);
        }
        bridges(hole, under, smoked);
        bridges(under, back, steel);
    }
    function rail(fn, r, colour = steel, n = 5) {
        let q = fn(0);
        const count = low ? 2 : n;
        for (let i = 1; i <= count; i++) {
            const next = fn(i / count);
            mesh.cylinder(q, next, t * r, colour, low ? 4 : 6);
            q = next;
        }
    }
    const slatRadius = light ? 0.173 : mass >= 2 ? 0.338 : 0.244;
    const width = Math.min(hw * 0.442, Math.max(1.55 * t, (z - hw) * 0.548));
    const crown = (a, b, k) => [a, ht(a / x, b / (profile(a / x) * hw)) + k * t, b];
    const bar = (a, b, r = 0.215) => mesh.cylinder(a, b, t * r, dark, low ? 4 : 6);
    const flanks = light ? 3 : 4;
    for (const dir of [-1, 1]) {
        // The waist follows the load-bearing spars. Leave the outer track face,
        // upper run and tread contact patch readable even on the heavy chassis.
        function wing(u, v, k = 0) {
            const end = Math.abs(u) ** 2.4;
            const y0 = belt + t * (0.372 + 0.411 * end);
            const high = ht(u, 1);
            const inner = hw * profile(u);
            const bulge = width * (1 - 0.746 * end);
            const outer = hw + bulge;
            const a = u * x;
            const z = inner + (outer - inner) * Math.sin(v * pi * 0.5);
            const h = high + (y0 - high) * (1 - Math.cos(v * pi * 0.5));
            return [a, h + t * k * Math.cos(v * 1.413), dir * (z + t * k * Math.sin(v * 1.413))];
        }
        for (let i = 0; i < flanks; i++) {
            const l = -1 + (i * 2) / flanks,
                r = l + 2 / flanks;
            if (
                interrupted(
                    l * x,
                    r * x,
                    Math.min(dir * hw * 0.55, dir * (hw + width)),
                    Math.max(dir * hw * 0.55, dir * (hw + width)),
                    belt,
                    deck + t * 0.92
                )
            )
                continue;
            const fn = (a, b, k) => wing(l + (r - l) * (dir > 0 ? a : 1 - a), b, k);
            panel(fn, 0.218, i % 2 ? steel : bronze, 0.54, 0, 20);
            if (low && light && i === 0) rail((u) => fn(u, 0.32, -0.105), 0.256, dark, 2);
            else bar(fn(0, 0.072, -0.114), fn(1, 0.072, -0.114), 0.306);
            if (!low) {
                rail((a) => fn(a, 0.827, -0.002), 0.124, dark, 5);
                rail((a) => fn(a, 0.133, -0.071), 0.163, edge, 5);
                for (const u of [0.078, 0.922])
                    mesh.cylinder(fn(u, 0.515, -0.112), fn(u, 0.515, 0.438), t * 0.243, white, 8);
            }
        }
        const radius = x + gap;
        const w = profile(dir) * hw;
        for (let j = 0; j < 3; j++) {
            const l = [-1, -0.38, 0.38][j],
                r = [-0.38, 0.38, 1][j];
            if (interrupted(dir * x - t * 2, dir * x + t * 2, l * w, r * w, belt * 0.25, deck + t)) continue;
            // Each end folds down to the lower frame without a single frontal disc.
            const cap = (u, v, k) => {
                const q = l + (r - l) * (dir > 0 ? u : 1 - u);
                const a = pi * 0.5 * v;
                const end =
                    dir * (x + (radius - x + t * (0.652 - 0.486 * q * q)) * Math.cos(a) + t * k * Math.cos(a));
                const y0 = belt * (0.394 + 0.217 * q * q);
                return [end, y0 + (ht(dir, q) - y0) * Math.sin(a) + t * k * Math.sin(a), w * q];
            };
            panel(cap, 0.225, j === 1 ? smoked : steel, 0.446, 0);
            for (const q of [l + (r - l) * 0.14, l + (r - l) * 0.86]) {
                const u = dir > 0 ? (q - l) / (r - l) : 1 - (q - l) / (r - l);
                bar(cap(u, 0.91, -0.06), crown(dir * (x - t * 0.66), w * q, -0.186), 0.281);
            }
            bar(cap(0, 0.574, -0.154), cap(1, 0.574, -0.154), 0.247);
            if (!low) {
                for (const h of [0.391, 0.542]) rail((u) => cap(u, h, 0.04), 0.116, h > 0.5 ? steel : smoked, 3);
                rail((u) => cap(u, 0.139, 0.111), 0.144, edge, 4);
                if (j !== 1) rail((u) => cap(0.192 + u * 0.616, 0.722, 0.218), 0.088, paint.stripe, 2);
                for (const v of [0.081, 0.862])
                    rail((u) => cap(u, v, -0.172), v > 0.5 ? 0.229 : 0.371, v > 0.5 ? steel : dark, 4);
            }
        }
        // Tapered runners tie the upper deck to the track-side spars.
        const ends = 6;
        for (let i = 0; i < ends; i++) {
            const a = (i * 2) / ends - 1,
                b = a + 2 / ends;
            if (!interrupted(a * x, b * x, dir * hw * 0.836 - t, dir * hw * 0.836 + t, belt, deck + t * 0.95))
                rail((q) => wing(a + (b - a) * q, 0.065, -0.246), 0.244, smoked, 3);
        }
    }
    // Clip the removable panels around hardware in hull coordinates before
    // bending them across the crown. Slats use the same attachment edges.
    function roof(x0, x1, z0, z1, from = 0) {
        if (x1 - x0 < t * 0.36 || z1 - z0 < t * 0.36) return;
        for (let i = from; i < cut.length; i++) {
            const [a, b, c, d] = cut[i];
            if (b <= x0 || a >= x1 || d <= z0 || c >= z1) continue;
            roof(x0, Math.min(a, x1), z0, z1, i + 1);
            roof(Math.max(x0, b), x1, z0, z1, i + 1);
            roof(Math.max(x0, a), Math.min(x1, b), z0, Math.min(z1, c), i + 1);
            roof(Math.max(x0, a), Math.min(x1, b), Math.max(z0, d), z1, i + 1);
            return;
        }
        const dx = x1 - x0,
            dz = z1 - z0;
        const point = (u, v, k) => {
            return crown(x0 + dx * u, z0 + dz * v, k);
        };
        for (const v of [0, 1]) bar(point(0, v, -0.189), point(1, v, -0.189), 0.209);
        for (const u of [0, 1]) bar(point(u, 0, -0.189), point(u, 1, -0.189), 0.209);
        if (low) {
            panel(point, 0.253, smoked);
            return;
        }
        if (dx > t * 1.7 && dz > t * 1.7) {
            const n = Math.max(2, Math.round(dx / (t * 1.456)));
            for (let j = 0; j < n; j++)
                rail((v) => point((j + 0.5) / n, v, 0.01), slatRadius, j % 4 ? steel : edge, 4);
            return;
        }
        panel(point, 0, steel, 0.475, 0, 12);
    }
    for (let i = 0; i < 4; i++) {
        const a = i * 0.5 - 1,
            b = a + 0.5;
        const width = hw * Math.min(profile(a), profile(b)) + t * 0.46;
        roof(x * a, x * b, -width, 0);
        roof(x * a, x * b, 0, width);
    }
}

export function fittings(plan, distant = false) {
    const geometry = new MechanicalMesh(distant);
    for (const p of plan) for (const spec of p.fix ?? []) geometry.fixture(spec);
    return geometry.glb();
}

// Keep the frame fittings alongside the hull during exploded views. Their
// vertices use hull-space metres; undo just the GLB's local orientation/scale.
export async function attachFittings(three, frame, plan, distant = false, cache = null) {
    // Only the field passes a cache. Its hulls are all native size, so the
    // canonical inventory and LOD fully identify the unpainted hardware.
    const key = cache && JSON.stringify([distant, plan.map((p) => p.key).sort()]);
    let pending = cache?.get(key);
    if (!pending) {
        const data = fittings(plan, distant);
        if (!data) return;
        pending = new three.GLTFLoader().parseAsync(data, '').then((result) => result.scene);
        if (cache) {
            if (cache.size >= 48) {
                const first = cache.keys().next().value;
                const old = cache.get(first);
                cache.delete(first);
                old.then(
                    (obj) =>
                        obj.traverse((o) => {
                            if (o.isMesh) {
                                o.geometry.dispose();
                                o.material.dispose();
                            }
                        }),
                    () => {}
                );
            }
            cache.set(key, pending);
            pending.catch(() => {
                if (cache.get(key) === pending) cache.delete(key);
            });
        }
    }
    const model = await pending,
        scene = cache ? model.clone(true) : model;
    frame.updateMatrix();
    scene.matrix.copy(frame.matrix).invert();
    scene.matrixAutoUpdate = false;
    scene.userData.fittings = true;
    frame.add(scene);
}
