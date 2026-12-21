import { decodeCbor, encodeCbor } from "./speedlink-codec.js";

const CBOR = "w22ndc.v3.cbor";
const TEXT = "w22ndc.v3.text";
const PHASES = { 1: "RUNNING", 2: "SUCCEEDED", 3: "FAILED" };
const ERRORS = {
    1: "Токен WaveSpeedlink отклонён", 2: "Дрон вне зоны связи",
    3: "Модуль WaveSpeedlink недоступен", 4: "Дрон уже управляется или выполняет приказ",
    5: "Требуется режим управления", 9: "Превышен лимит WaveSpeedlink", 10: "Миссия завершена",
    12: "В этот же тик союзник отдал несовместимый приказ"
};
const DIRECTIONS = {
    KeyW: [0, -100, 0], ArrowUp: [0, -100, 0], KeyA: [-100, 0, 0], ArrowLeft: [-100, 0, 0],
    KeyS: [0, 100, 0], ArrowDown: [0, 100, 0], KeyD: [100, 0, 0], ArrowRight: [100, 0, 0],
    KeyQ: [0, 0, -100], KeyE: [0, 0, 100]
};
const ZERO = [0, 0, 0];
const limit = value => Math.round(Math.max(-100, Math.min(100, value)));
const clientId = Array.from(crypto.getRandomValues(new Uint32Array(2))).map(part => part.toString(16)).join("-");
let requestId = 0;

function point(x, y, z) {
    return { x: x / 100, y: y / 100, z: z / 100 };
}

export class Speedlink {
    constructor(connection, unit, control, automatic, handlers) {
        const address = new URL("/api/v2/speedlink", connection.server);
        address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
        this.unitId = unit;
        this.socket = new WebSocket(address, [CBOR, TEXT]);
        this.socket.binaryType = "arraybuffer";
        this.groups = new Map();
        this.buttons = new Map();
        this.sequence = 0;
        this.automatic = automatic;
        this.control = control;
        this.handlers = handlers;
        this.socket.addEventListener("open", () => this.send([1, ++requestId, connection.token, clientId, connection.id]));
        this.socket.addEventListener("message", event => {
            try {
                this.receive(typeof event.data === "string" ? JSON.parse(event.data) : decodeCbor(event.data), unit);
            } catch {
                handlers.error("Не удалось прочитать пакет WaveSpeedlink");
                this.close();
            }
        });
        this.socket.addEventListener("error", () => handlers.error("Не удалось открыть WaveSpeedlink"));
        this.closed = new Promise(resolve => {
            this.socket.addEventListener("close", () => {
                clearInterval(this.interval);
                resolve();
                handlers.closed();
            });
        });
    }

    send(packet) {
        if (this.socket.readyState !== WebSocket.OPEN) return;
        if (this.socket.bufferedAmount > 8192) {
            this.handlers.error("Канал WaveSpeedlink перегружен");
            this.close(false);
            return;
        }
        this.socket.send(this.socket.protocol === CBOR ? encodeCbor(packet)
            : packet[0] === 16 ? packet.join(" ") : JSON.stringify(packet));
    }

    receive(packet, unit) {
        switch (packet[0]) {
            case 2:
                this.tickHz = packet[3];
                this.send([3, ++requestId, unit, this.control ? 1 : 0, 199, 20]);
                return;
            case 4:
                this.stream = packet[2];
                this.linked = true;
                this.handlers.ready();
                if (this.control) this.interval = setInterval(() => this.move(), 50);
                return;
            case 64: {
                if (packet[1] !== this.stream) return;
                this.revision = packet[2];
                this.syncing = false;
                this.groups = new Map(packet[5].map(([group, rows]) => [group, new Map(rows.map(row => [row[0], row]))]));
                this.snapshot(packet[3]);
                return;
            }
            case 65: {
                if (packet[1] !== this.stream || this.syncing) return;
                if (packet[2] !== this.revision) {
                    this.syncing = true;
                    this.send([66, ++requestId, this.stream]);
                    return;
                }
                for (const [group, rows, removed] of packet[6]) {
                    const values = this.groups.get(group) ?? new Map();
                    removed.forEach(id => values.delete(id));
                    rows.forEach(row => values.set(row[0], row));
                    this.groups.set(group, values);
                }
                this.revision = packet[3];
                this.snapshot(packet[4]);
                return;
            }
            case 96:
                if (packet[2] === 1) {
                    this.linked = false;
                    this.buttons.clear();
                    this.target = null;
                    this.handlers.frame({ pursuer: null, visibleTarget: null, visibleWalls: [] });
                } else if (packet[2] === 2) {
                    this.linked = true;
                    this.handlers.ready();
                } else if (packet[2] === 4) {
                    this.handlers.phase(PHASES[packet[4][0]]);
                    this.close(false);
                }
                return;
            case 127:
                this.handlers.error(ERRORS[packet[2]] ?? "Сервер отклонил сообщение WaveSpeedlink");
                if (!this.stream) this.close(false);
                return;
        }
    }

    snapshot(tick) {
        const self = this.groups.get(1)?.values().next().value;
        const contact = this.groups.get(2)?.values().next().value;
        const objective = this.groups.get(64)?.get(0);
        const pose = this.groups.get(128)?.get(self?.[0]);
        const weapon = pose ? {weaponHeadingRadians:pose[1]/1e6,weaponElevationRadians:pose[2]/1e6,
            lastShotTick:pose[3]<0?null:pose[3]} : undefined;
        const pursuer = self ? point(...self.slice(1)) : null;
        const target = contact ? { ...point(...contact.slice(2, 5)),
            widthMeters:contact[5] == null ? null : contact[5] / 100,
            depthMeters:contact[6] == null ? null : contact[6] / 100,
            heightMeters:contact[7] == null ? null : contact[7] / 100,
            radiusMeters:contact[8] == null ? null : contact[8] / 100 } : null;
        if (target && this.target && tick > this.lastTick) {
            const elapsed = (tick - this.lastTick) / this.tickHz;
            this.targetVelocity = { x: (target.x - this.target.x) / elapsed, y: (target.y - this.target.y) / elapsed };
        } else if (!target || !this.target) {
            this.targetVelocity = null;
        }
        this.pursuer = pursuer;
        this.target = target;
        this.lastTick = tick;
        const walls = [...(this.groups.get(4)?.values() ?? [])].map(([, x, y, width, depth, height]) =>
            ({ ...point(x, y, 0), width: width / 100, height: depth / 100, heightMeters: height / 100 }));
        this.handlers.frame({ tick, pursuer, weapon, altitudeMeters: pursuer?.z, visibleTarget: target && { position: target },
            visibleWalls: walls, captureTicks: objective?.[2], requiredTicks: objective?.[3] });
    }

    steerAutomatically() {
        if (!this.pursuer || !this.target) return ZERO;
        const x = this.target.x - this.pursuer.x;
        const y = this.target.y - this.pursuer.y;
        const distance = Math.hypot(x, y);
        const lead = Math.min(.25, distance / 24);
        const aimX = x + (this.targetVelocity?.x ?? 0) * lead;
        const aimY = y + (this.targetVelocity?.y ?? 0) * lead;
        const length = Math.hypot(aimX, aimY);
        return [limit(100 * aimX / Math.max(1, length)), limit(100 * aimY / Math.max(1, length)),
            limit((this.target.z - this.pursuer.z) * 55)];
    }

    move() {
        if (!this.control || !this.stream || !this.linked || this.closing || globalThis.document?.hidden) return;
        const [x, y, climb] = this.automatic ? this.steerAutomatically()
            : [...this.buttons.values()].reduce((sum, item) => sum.map((value, i) => value + item[i]), ZERO);
        this.send([16, this.stream, ++this.sequence, limit(x), limit(y), limit(climb)]);
    }

    steer(key, direction) {
        if (!this.control || this.automatic) return;
        if (direction) this.buttons.set(key, direction);
        else this.buttons.delete(key);
        this.move();
    }

    release() {
        this.buttons.clear();
        if (this.stream && this.control && this.linked && !this.closing) {
            this.send([16, this.stream, ++this.sequence, ...ZERO]);
        }
    }

    close(stop = true) {
        if (this.closing) return this.closed;
        if (stop && this.stream && this.control && this.linked && this.socket.bufferedAmount <= 8192) {
            this.send([16, this.stream, ++this.sequence, ...ZERO]);
        }
        this.closing = true;
        clearInterval(this.interval);
        this.socket.close();
        return this.closed;
    }
}

export function bindSteering(panel, current) {
    for (const button of panel.querySelectorAll("[data-vector]")) {
        const direction = button.dataset.vector.split(" ").map(Number);
        button.addEventListener("pointerdown", event => {
            if (!current()) return;
            event.preventDefault();
            button.setPointerCapture(event.pointerId);
            current().steer(event.pointerId, direction);
        });
        for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
            button.addEventListener(name, event => current()?.steer(event.pointerId, null));
        }
    }
    window.addEventListener("keydown", event => {
        const control = current();
        if (!control?.stream || !control.control || control.automatic
            || event.target.matches?.("input, select, textarea, [contenteditable]") || !(event.code in DIRECTIONS)) return;
        event.preventDefault();
        if (!event.repeat) control.steer(event.code, DIRECTIONS[event.code]);
    });
    window.addEventListener("keyup", event => {
        if (event.code in DIRECTIONS) current()?.steer(event.code, null);
    });
    window.addEventListener("blur", () => current()?.release());
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) current()?.release();
    });
}

const ORDER_CODES={GO:1,TURN:2,FACE_PILE:3,INSPECT:7,TAKE:8,PUT_CARGO:9,PUT_GROUND:10,HITCH:11,DETACH:12,UNLOAD:13,FIRE:15,REPAIR:16,REARM:17,DROP_CARGO:18,DISASSEMBLE:19,
    LOAD_ID:20,LOAD_RAW:21,HANDOFF:22,PASS_RAW:23,PATCH:24,SWAP_CPU:25,FLARE:26,SERVICE:27,
    TOUCH:28,RELEASE:29,SALVO:30,PULSE:31,UNLOAD_RAW:32,EXTEND:33,INSTALL_RECYCLER:34,
    RECYCLE:35,FABRICATE:36,ASSEMBLE:37,CANCEL_WORKSHOP:38,REFIT:39,BOARD_SWAP:40,DETACH_TRAIN:41};

export function orderFrame(id,unit,order) {
    if(!order)return [33,id,unit];
    if(order.type==="SCAN")return [67,id,unit];
    const {type,target,pileId,headingRadians,targetUnitId,partIds,metal,electronics,points}=order;
    if(type==="REARM"&&targetUnitId!=null&&(!targetUnitId.trim()||partIds?.length!==1||!partIds[0]?.trim()))
        throw Error("Укажите получателя и один магазин снабженца");
    const args=target?[target.x,target.y,target.z].filter(v=>v!=null).map(v=>Math.round(v*100)):
        headingRadians!=null?[Math.round(headingRadians*1000)]:pileId!=null?[pileId,...(partIds??[])]:
        type==="LOAD_RAW"?[metal,electronics]:type==="PASS_RAW"?[targetUnitId,metal,electronics]:
        type==="REFIT"?[targetUnitId,order.targetPartId??null,partIds?.[0]??null]:
        type==="PATCH"?[targetUnitId,...(order.targetPartId?[points??null,partIds?.[0]??null,order.targetPartId]:
            partIds?.length?[points??null,...partIds]:points==null?[]:[points])]:type==="CANCEL_WORKSHOP"?[order.orderId]:
        targetUnitId?[targetUnitId,...(partIds??[])]:partIds??[];
    if(!ORDER_CODES[type])throw Error("Неизвестный приказ");
    return [32,id,unit,ORDER_CODES[type],args];
}

// Share the authenticated side feed. Retry only an explicit pacing rejection,
// never an ambiguous timeout (a second TAKE could pick up another part).
export class WaveOrders {
    pending=new Map();
    sequence=2;
    ready=false;
    constructor(socket) {
        this.socket=socket;
        socket.addEventListener("close",()=>{
            this.ready=false;
            for(const job of this.pending.values())job.fail(Error("Связь прервана. Проверьте очередь."));
            this.pending.clear();
        });
    }
    receive([op,id,value,detail]) {
        if(op===2)this.ready=true;
        const job=this.pending.get(id);
        if(!job || ![34,68,127].includes(op))return false;
        this.pending.delete(id);
        if(op===127){
            const error=Error(ERRORS[value]??(value===6?"Недопустимый приказ":"Не удалось передать приказ"));
            if(value===11)error.retryAfterMs=detail;
            job.fail(error);
        } else job.done(op===68?{tick:value,objects:detail}:{orderId:value});
        return true;
    }
    async send(unit,order,signal) {
        const id=++this.sequence;
        const data=JSON.stringify(orderFrame(id,unit,order));
        for(;;){
            signal.throwIfAborted();
            if(!this.ready || this.socket.readyState!==1)throw Error("Связь прервана");
            try {
                return await new Promise((resolve,reject)=>{
                    const timer=setTimeout(()=>{this.pending.delete(id);reject(Error("Нет ответа. Проверьте очередь."));},5000);
                    this.pending.set(id,{done:r=>{clearTimeout(timer);resolve(r);},fail:e=>{clearTimeout(timer);reject(e);}});
                    this.socket.send(data);
                });
            }catch(error){
                if(!Number.isFinite(error.retryAfterMs))throw error;
                await new Promise(resolve=>setTimeout(resolve,Math.max(1,error.retryAfterMs)+5));
            }
        }
    }
}
