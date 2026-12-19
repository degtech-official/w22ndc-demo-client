// Dormant transport for a future image source. It ships with the development
// tools only. No present game mode opens a stream or advertises this endpoint.
export class ImageStream {
    constructor({connection, request, path, onFrame, onClose}) {
        Object.assign(this, {connection, request, path, onFrame, onClose});
        this.retryViewerAt = 0;
    }

    async watch() {
        this.watchLive = true;
        const connection = this.connection;
        if (this.viewerRequest || Date.now() < this.retryViewerAt) return;
        try {
            if (!connection.observe && !this.viewerToken) {
                if (!connection.observationCode) return;
                const {server, scenario, controller} = connection;
                this.viewerRequest = this.request("/join-code", {server, scenario, controller}, "POST",
                    {roomCode:connection.observationCode, requestId:crypto.randomUUID()});
                const viewer = await this.viewerRequest;
                if (viewer.role !== "OBSERVER" || viewer.gameId !== connection.id || !viewer.token) throw Error();
                this.viewerToken = viewer.token;
            }
            if (this.watchLive && !this.socket)
                this.start(connection.observe ? connection.token : this.viewerToken, true);
        } catch {
            this.retryViewerAt = Date.now()+5000;
            if (this.watchLive) this.onClose?.("unavailable");
        } finally {
            this.viewerRequest = null;
        }
    }

    start(token=this.connection.token, passive=false) {
        if (this.socket) return;
        const current = this.connection;
        const address = new URL(this.path, current.server);
        if (!["http:","https:"].includes(address.protocol) || address.origin !== new URL(current.server).origin)
            throw Error("Unexpected stream origin");
        address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
        const socket = new WebSocket(address);
        this.socket = socket;
        this.lastFrameTick = -1;
        socket.binaryType = "arraybuffer";
        socket.addEventListener("open", () => {
            if (this.socket === socket) socket.send(JSON.stringify([current.id, token]));
        });
        socket.addEventListener("message", event => {
            if (this.socket !== socket || !(event.data instanceof ArrayBuffer) || event.data.byteLength <= 10) return;
            const header = new DataView(event.data);
            if (header.getUint16(8) !== 0xffd8) return;
            const tick = header.getUint32(0)*0x100000000 + header.getUint32(4);
            if (!Number.isSafeInteger(tick) || tick <= this.lastFrameTick) return;
            this.lastFrameTick = tick;
            this.onFrame(tick, new Blob([event.data.slice(8)], {type:"image/jpeg"}));
        });
        socket.addEventListener("close", event => {
            if (this.socket !== socket) return;
            this.socket = null;
            if (passive) this.retryViewerAt = Date.now()+1500;
            this.onClose?.(event.code);
        });
    }

    stop() {
        this.watchLive = false;
        const socket = this.socket;
        this.socket = null;
        if (socket) socket.close();
    }

    static setImage(image, blob) {
        const previous = image.getAttribute("src");
        if (blob) image.src = URL.createObjectURL(blob);
        else image.removeAttribute("src");
        if (previous) URL.revokeObjectURL(previous);
    }
}
