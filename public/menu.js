import {enableChassis} from "./chassis.js";
import {teamColor} from "./drone-models.js";

const $=id=>document.getElementById(id);
const form=$("connection"), fields=form.elements;
const scenarios={
    recon:["Выберите дрон с локатором. Найдите кучу и передайте результаты сканирования по WaveSpeedlink.","Обнаружьте и обследуйте кучу деталей."],
    assembly:["Просканируйте кучу. Доставьте детали, включая WaveSpeedlink, и выберите цех у центра.","Доставьте комплект на базу и соберите дрон."],
    "training-range":["Полевые испытания на учебном полигоне.","Соберите боевой дрон и уничтожьте мишень."],
    "wave-speedlink":["Освойте ручное управление по уже знакомому каналу WaveSpeedlink.","Догоните ускользающий дрон."],
    "part-condition":["Состояние деталей влияет на работу дрона.","Просканируйте кучи и соберите дрон из деталей с состоянием от 75%."],
    recovery:["Обнаружьте пропавший дрон локатором. Выберите дрон с запчастями и нажмите ПКМ по находке.","Восстановите дрон и верните его к базе."],
    ffa:["Каждый сам за себя. Стройте дронов, развивайте мастерскую и защищайте базу.","Останьтесь последним игроком с уцелевшим главным центром."],
    "artifact-hunt":["Две команды, один артефакт и пять минут на его поиск.","Доставьте артефакт сборщиком на свою базу."]
};
const label=id=>[...fields.mission.options].find(o=>o.value===id)?.textContent ?? id;
const count=id=>id==="ffa"?"2–4":id==="artifact-hunt"?"2":"1";
const publicServer=fields.server.defaultValue;
const make=(tag,value,cls)=>{
    const node=document.createElement(tag);
    if(tag==="button") node.type="button";
    if(value!=null) node.textContent=value;
    if(cls) node.className=cls;
    return node;
};
function icon(id){
    return document.createRange()
        .createContextualFragment('<svg class="glyph" aria-hidden="true"><use href="#ic-'+id+'"/></svg>');
}
const selected=(node,on)=>node.setAttribute("aria-pressed",String(on));

function contours(){
    const canvas=$("contours");
    const w=canvas.width=1600,h=canvas.height=1000;
    const ctx=canvas.getContext("2d");
    // Deform a set of concentric survey lines once, without a background render loop.
    for(const [cx,cy,rotation] of [[1380,530,-.7],[-60,895,.7]]){
        ctx.save();
        ctx.translate(cx,cy);ctx.rotate(rotation);
        for(let i=0;i<68;i++){
            const r=32+i*15;
            ctx.beginPath();
            for(let n=0;n<=460;n++){
                const a=n*Math.PI/230,rad=r*(1+.105*Math.cos(3*a+r*.003)+.061*Math.cos(5*a+.5)+.027*Math.cos(9*a+r*.005));
                const x=rad*1.36*Math.cos(a),y=rad*.71*Math.sin(a);
                ctx.lineTo(x+32*Math.sin(y/114),y+30*Math.sin(x/138));
            }
            ctx.closePath();
            ctx.lineWidth=i%5===0?1.65:1;
            ctx.strokeStyle="rgba(94,175,255,"+((i%5===0?.46:.23)*Math.min(1,(68-i)/30))+")";
            ctx.stroke();
        }
        ctx.restore();
    }
    ctx.fillStyle="#86cfff";
    for(let y=52;y<h;y+=116) for(let x=65;x<w;x+=116){
        ctx.fillRect(x-3,y,7,1);ctx.fillRect(x,y-3,1,7);
    }
}
function terrain(canvas,map,markers=false){
    if (!map) { canvas.parentElement.hidden=true; return; }
    canvas.parentElement.hidden=false;
    const c=canvas.getContext("2d"), s=640/map.width;
    canvas.width=640;canvas.height=Math.round(map.height*s);
    const h=canvas.height;
    const g=c.createRadialGradient(320,h/2,0,320,h/2,400);
    g.addColorStop(0,"#154677");g.addColorStop(1,"#061533");
    c.fillStyle=g;c.fillRect(0,0,640,h);
    c.strokeStyle="#6bc7ff33";c.lineWidth=1;
    for(let i=0;i<640;i+=32){
        c.beginPath();c.moveTo(i,0);c.lineTo(i,h);c.moveTo(0,i);c.lineTo(640,i);c.stroke();
    }
    for(const wall of map.walls){
        const x=(wall.x-wall.width/2)*s,y=(wall.y-wall.height/2)*s,w=wall.width*s,b=wall.height*s;
        c.fillStyle="#07183c";c.fillRect(x+4,y+6,w,b);
        c.fillStyle="#4672ab";c.fillRect(x,y,w,b);c.strokeStyle="#8ecbff";c.strokeRect(x,y,w,b);
    }
    for(const {team,position} of map.bases){
        const x=position.x*s,y=position.y*s;
        c.strokeStyle="#5cdfff55";c.lineWidth=2;
        for(const r of [32,55]){
            c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke();
        }
        if(markers) continue;
        c.fillStyle=teamColor(team);c.fillRect(x-13,y-13,26,26);
        c.strokeStyle="white";c.strokeRect(x-13,y-13,26,26);
    }
}
export function createMenu({session,request,join,changeTeam,teamNames,serverOrigin,probe,refreshSlots,message,isAndroid}){
    contours();
    const create=$("create-game"),choose=$("choose"),enter=$("enter-key"),settings=$("lobby-settings");
    const directory=$("room-options"), connect=$("connect"), refresh=$("find-rooms");
    const endpoint=()=>session()?.server??fields.server.value;
    const guest=()=>({server:endpoint(),scenario:"ffa",controller:new AbortController()});
    let listRequest, rooms=[], pick=null, maps, draft, inviteType, codeGeneration=0;
    function dismiss(){
        for(const dialog of document.querySelectorAll("dialog.sheet[open]")) dialog.close();
    }
    for(const dialog of document.querySelectorAll("dialog.sheet")){
        dialog.addEventListener("click",e=>{
            if(e.target.closest("[data-cancel]") || e.target===dialog) dialog.close();
        });
        dialog.addEventListener("close",()=>{dialog.querySelector(".warning")?.remove();if(dialog===enter||dialog===create)$("connection-status").dataset.tone="";});
    }
    function notice(msg){
        const dialog=[...document.querySelectorAll("dialog.sheet[open]")].at(-1);
        if(!dialog) return;
        const warning=dialog.querySelector(".warning")??make("p","","warning");
        warning.textContent=msg;
        dialog.querySelector("footer")?.before(warning);
    }
    const address=$("server-draft");
    const draftOrigin=()=>{
        const raw=address.value.trim()||publicServer;
        return serverOrigin(raw.includes("://")?raw:"https://"+raw);
    };
    function showAddressState(){
        const online=$("net").dataset.live;
        const known=draftOrigin()===endpoint() && online!=null;
        $("server-check").hidden=!known;
        $("server-check").dataset.online=online;
        $("server-check").textContent=online==="true"?"✓":"!";
        $("server-check").title=online==="true"?"Подключено":"Сервер недоступен";
    }
    address.addEventListener("input",showAddressState);
    $("settings").onclick=()=>{
        $("server-draft").value=endpoint();
        $("server-draft").disabled=!!session();
        $("name-draft").value=fields.playerName.value;
        $("settings-hint").textContent=session()?"Новое имя применится при следующем входе." + (address.readOnly ? "" : " Сервер можно сменить в лобби."):"";
        showAddressState();
        settings.showModal();
    };
    $("settings-form").onsubmit=e=>{
        e.preventDefault();
        const url=draftOrigin();
        if(!url) return notice(isAndroid?"Нужен адрес HTTPS без пути.":"Укажите адрес сервера без пути и параметров.");
        const name=$("name-draft").value.trim();
        if(/[\p{Cc}\p{Cf}]/u.test(name)) return notice("Уберите служебные символы из имени.");
        fields.playerName.value=name;
        fields.playerName.dispatchEvent(new Event("change"));
        if(!session()){
            if(fields.server.value!==url){
                pick=null;maps=null;rooms=[];directory.replaceChildren();connect.disabled=true;
                delete $("net").dataset.live;
                $("net-text").textContent="Подключение…";
                $("host").textContent=new URL(url).host;
                $("health").textContent=$("ping").textContent="";
            }
            fields.server.value=url;
            fields.server.dispatchEvent(new Event("change"));
            void load();
        }
        settings.close();
    };
    const networkBox=$("net").parentElement;
    function closeNetwork(){
        $("net").setAttribute("aria-expanded","false");
        networkBox.classList.add("dismissed");
    }
    networkBox.onpointerleave=()=>networkBox.classList.remove("dismissed");
    $("net").onclick=()=>{
        const open=$("net").getAttribute("aria-expanded")!=="true";
        if(!open)return closeNetwork();
        $("net").setAttribute("aria-expanded","true");
        void probe();
    };
    document.addEventListener("click",e=>{if(!e.target.closest(".network")) $("net").setAttribute("aria-expanded","false");});
    document.addEventListener("keydown",e=>{if(e.key==="Escape" && networkBox.matches(":hover, :focus-within")) closeNetwork();});
    function network(ok,ms){
        $("net").dataset.live=String(ok);
        if(settings.open)showAddressState();
        $("net-text").textContent=ok?"Подключено":"Нет связи";
        $("host").textContent=new URL(endpoint()).host;
        $("health").textContent=ok?"Подключено":"Сервер недоступен";
        $("ping").textContent="Пинг  "+(ok?Math.round(ms)+" мс":"—");
    }
    $("open-join").onclick=()=>{
        fields.roomCode.value=""; enter.showModal(); fields.roomCode.focus();
    };
    $("open-create").onclick=()=>{
        fields.roomName.value=fields.playerName.value?"Комната "+fields.playerName.value:"Новая комната";
        mode();create.showModal();fields.roomName.select();
    };
    let preferOpen=fields.listed.checked;
    function mode(){
        const id=fields.mission.value,pvp=count(id)!=="1";
        $("scenario-label").textContent=pvp?"Сценарий PvP":"Миссия кампании";
        $("select-scenario").firstChild.textContent=label(id)+(pvp?"  ·  "+count(id)+" игрока":"");
        fields.listed.disabled=!pvp;
        const visible=!fields.listed.disabled && preferOpen;
        fields.listed.checked=visible;
        fields.listed.closest("label").dataset.open=String(visible);
        $("room-hint").textContent=!pvp?"Кампания доступна по приглашению.":id!=="ffa"?"Две стороны · один артефакт":"";
        fields.listed.setAttribute("aria-checked",String(visible));
        fields.listed.closest("label").title=!pvp?"Кампания доступна только по приглашению":"";
    }
    fields.listed.onchange=()=>{preferOpen=fields.listed.checked;mode();};
    function preview(id){
        draft=id;
        for(const b of $("scenarios").children) selected(b,b.dataset.id===id);
        $("brief-title").textContent=label(id);
        [$("synopsis").textContent,$("objective").textContent]=scenarios[id];
        terrain($("brief").querySelector("canvas"),maps?.[id]);
    }
    $("select-scenario").onclick=async()=>{
        const target=fields.mission.value;
        const ids=count(target)==="1"?Object.keys(scenarios).slice(0,7):["ffa","artifact-hunt"];
        $("scenarios").replaceChildren(...ids.map(id=>{
            const b=make("button");b.dataset.id=id;
            b.append(make("span",count(id)),make("span",label(id)),icon("check"));
            b.onclick=()=>preview(id);return b;
        }));
        preview(target);choose.showModal();
        $("scenarios").querySelector('[aria-pressed=true]').focus();
        const connection=guest();
        try {
            const data=maps??await request("/public-maps",connection);
            if(connection.server===endpoint()){maps=data;preview(draft);}
        } catch {if(choose.open) notice("Не удалось загрузить мини-карту с сервера.");}
    };
    $("accept-scenario").onclick=()=>{
        fields.mission.value=draft;fields.mission.dispatchEvent(new Event("change"));
        choose.close();
    };
    const traceSelection=enableChassis();
    function selectRoom(id){
        pick=id;
        for(const row of directory.children) selected(row,row.dataset.id===pick);
        connect.disabled=!pick;
    }
    function row(room){
        const node=make("button",null,"room-grid");
        node.dataset.id=room.id;
        const name=make("span",room.title,"listing-name");
        const mode=make("span",room.mode==="campaign"?"Кампания":"PvP","mode");
        node.append(make("span",room.players+"/"+room.capacity,"occupancy"),name,mode,make("span",label(room.mission)),make("span",room.owner??"—","owner"));
        node.onclick=()=>{
            if (pick!==room.id) traceSelection();
            selectRoom(room.id);
        };
        node.ondblclick=()=>connect.click();
        return node;
    }
    connect.onclick=()=>{
        const item=rooms.find(r=>r.id===pick);
        if(item) void join(item.id,item.mission);
    };
    async function load(){
        if(session()) return;
        listRequest?.controller.abort();
        const connection=listRequest=guest();
        refresh.disabled=true;
        try {
            const data=await request("/public-rooms",connection);
            if(listRequest!==connection || session())return;
            if(JSON.stringify(rooms)!==JSON.stringify(data.rooms)){
                rooms=data.rooms;directory.replaceChildren(...rooms.map(row));
            }
            selectRoom(rooms.some(r=>r.id===pick)?pick:rooms[0]?.id??null);
            $("total").textContent=rooms.length;
            $("vacant").hidden=!!rooms.length;
            $("room-feedback").textContent="Открытых комнат пока нет";
            $("empty-hint").textContent="Создайте игру или войдите по ключу";
        } catch {
            if(listRequest!==connection || session())return;
            rooms=[];directory.replaceChildren();selectRoom(null);
            $("total").textContent="—";$("vacant").hidden=false;
            $("room-feedback").textContent="Сервер недоступен";
            $("empty-hint").textContent="Проверьте адрес в настройках";
        } finally {if(listRequest===connection) refresh.disabled=false;}
    }
    refresh.onclick=()=>{void load();void probe();};
    setInterval(()=>{if(!document.hidden && !session() && !refresh.disabled) void load();},6000);
    setInterval(()=>{if(!document.hidden) void probe();},20000);


    const picker=$("invite-picker"), key=$("invite-key"), qr=$("room-qr").querySelector("canvas");
    const me=c=>c.roster?.find(p=>p.self);
    const host=c=>me(c)?.leader && me(c).side===c.roomOwner;
    const canChoose=c=>!!me(c) && c.scenario && count(c.scenario)!=="1";
    const roles={
        observationCode:{path:"watch",label:"Просмотр",help:"Карта и данные локаторов вашей стороны без права отдавать приказы."},
        controlCode:{path:"play",label:"Командующий",help:"Союзник сможет управлять всеми дронами и цехом наравне с вами."},
        roomCode:{path:"room",label:"Вход в комнату",help:"Игрок займёт свободное место в комнате."}
    };
    const roomOpen=c=>!c.observe && count(c.scenario)!=="1" && c.latest?.phase==="WAITING"
        && !!c.roomCode && c.slots?.some(slot=>!slot.occupied);
    const permission=$("invite-control");
    function openInvitation(room){
        const c=session();
        if(!c || (room && !roomOpen(c)))return;
        picker.dataset.target=room?"room":"side";
        permission.checked=false;
        permission.disabled=room || c.observe || !c.controlCode;
        $("allow-control").hidden=permission.disabled;
        $("invite-title").textContent=room?"Вход в комнату":"Ваша сторона";
        void invitation(false);
    }
    async function invitation(agent){
        const current=session(),room=picker.dataset.target==="room";
        const kind=room?"roomCode":permission.checked?"controlCode":"observationCode";
        const code=current?.[kind];
        if(!code || (room && !roomOpen(current)) || (!room && current.observe && permission.checked))return;
        const stamp=++codeGeneration,role=roles[kind];
        const link=new URL(current.server).origin===publicServer
            ? publicServer+(agent?"/mcp/"+role.path+"/":"/join/#")+code : "";
        inviteType=kind;key.textContent=code;
        picker.dataset.agent=String(agent);
        selected($("invite-player"),!agent);
        selected($("invite-agent"),agent);
        $("invite-help").textContent=role.help;
        $("copied").textContent=link?(agent?"Правила игры и подключение через MCP":"Откроется вход в игровой клиент"):"QR содержит ключ для этого сервера";
        $("link-action").textContent=link?(agent?"Скопировать ссылку для ИИ":"Скопировать ссылку"):(agent?"Скопировать для MCP":"Скопировать приглашение");
        $("invite-url").textContent=link?link.slice(8):"Свой сервер · адрес и ключ";
        const text=agent?"Подключись к игре W22NDC через MCP. Роль «"+role.label+"». Сервер "+current.server+
            ". Вызови join_room "+JSON.stringify({roomCode:code})+", затем get_game и list_slots с полученным gameId. Руководство https://w22ndc.sknt.ru/mcp/agent.md"
            :"W22NDC · "+role.label+". Сервер "+current.server+". Ключ "+code;
        $("mcp-copy").onclick=()=>copy(link || text,link?"Ссылка скопирована":"Приглашение скопировано");
        const mcp=$("mcp-connection");
        mcp.hidden=kind!=="controlCode" || current.observe;
        mcp.querySelector(".action-link").hidden=!agent;
        mcp.open=false;
        $("handoff-details").hidden=count(current.scenario)!=="1" || !current.roomCode;
        $("handoff-details").open=false;
        $("mcp-copy-status").textContent="";
        if(!picker.open)picker.showModal();
        if(!room)$("reveal-key").setAttribute("aria-expanded","true");
        qr.hidden=true;
        $("copy-qr").disabled=true;
        try{
            const {toCanvas}=await import("./room-qr.js");
            if(stamp!==codeGeneration)return;
            await toCanvas(qr,link || code,{width:320,margin:4,errorCorrectionLevel:"M"});
            if(stamp===codeGeneration){qr.removeAttribute("style");qr.hidden=false;$("copy-qr").disabled=false;}
        }catch{if(stamp===codeGeneration)notice("QR-код недоступен. Используйте ключ.");}
    }
    function notify(text){if(picker.open)$("copied").textContent=text;else message(text);}
    async function copy(value,success="Ключ скопирован"){
        if (!value)return;
        const stamp=codeGeneration;
        try{await navigator.clipboard.writeText(value);}
        catch{
            if(stamp!==codeGeneration)return;
            const box=make("textarea");box.value=value;
            (picker.open?picker:document.body).append(box);box.select();
            const ok=document.execCommand("copy");box.remove();
            if(!ok)return notify(picker.open?value:"Выделите ключ и скопируйте вручную.");
        }
        if(stamp===codeGeneration)notify(success);
    }
    picker.onclose=()=>{
        codeGeneration++;
        key.textContent=$("invite-url").textContent=$("copied").textContent="";
        $("mcp-copy").onclick=null;
        $("reveal-key").setAttribute("aria-expanded","false");
    };
    $("show-key").onclick=$("key-purpose").onclick=()=>openInvitation(true);
    $("reveal-key").onclick=()=>openInvitation(false);
    $("invite-player").onclick=()=>invitation(false);
    $("invite-agent").onclick=()=>invitation(true);
    permission.onchange=()=>invitation(picker.dataset.agent==="true");
    $("copy-key").onclick=()=>copy($("public-key").textContent);
    $("copy-room-code").onclick=()=>copy(key.textContent);
    $("copy-qr").onclick=async()=>{
        const stamp=codeGeneration;
        try{
            const blob=await new Promise(resolve=>qr.toBlob(resolve));
            if(stamp!==codeGeneration)return;
            if(isAndroid && globalThis.W22ndcAndroid.copyQr){
                if(!globalThis.W22ndcAndroid.copyQr(qr.toDataURL().split(",")[1]))throw new Error();
                return notify("QR-код скопирован");
            }
            await navigator.clipboard.write([new ClipboardItem({"image/png":blob})]);notify("QR-код скопирован");
        }catch{notice("Копирование изображения недоступно. Скопируйте ключ.");}
    };
    function setup(action){
        const c=session();
        if(!c || c.leaving || c.changingTeam)return;
        // A position change may clear readiness. Always apply the next click in order.
        const pending=(c.setupQueue??Promise.resolve()).then(()=>applySetup(c,action));
        c.setupQueue=pending;
        if("ready" in action){
            c.savingReady=true;
            $("ready").disabled=true;
        }
        $("ffa-start").disabled=true;
        return pending.finally(()=>{
            if(c.setupQueue===pending)c.setupQueue=null;
            if(session()!==c)return;
            if("ready" in action)c.savingReady=false;
            if(c.latest?.phase==="WAITING")stage(c);
        });
    }
    async function applySetup(c,action){
        if(session()!==c || c.leaving || c.latest?.phase!=="WAITING")return;
        try{
            await request("/room-setup",c,"POST",action);
            if(session()!==c)return;
            message("");await refreshSlots(c,true);
            return true;
        }catch(error){
            if(session()!==c)return;
            const msg=error.status===409?"Комната изменилась. Проверьте доступные места.":error.message;
            if($("rename-dialog").open)notice(msg);else message(msg);
        }
    }
    $("rename").onclick=()=>{
        $("rename-input").value=session().lobby.title;
        $("rename-dialog").showModal();$("rename-input").select();
    };
    $("rename-form").onsubmit=async e=>{
        e.preventDefault();const roomName=$("rename-input").value.trim();
        if(!roomName)return notice("Укажите название комнаты.");
        if(await setup({roomName}))$("rename-dialog").close();
    };
    $("ready").onclick=()=>setup({ready:!me(session())?.ready});
    $("random-position").onclick=()=>setup({position:0});
    function colors(){
        const options=session().slots.filter(slot=>!slot.occupied);
        $("swatches").replaceChildren(...options.map(({id})=>{
            const b=make("button",teamNames[id]);
            const dot=make("i",null,"team-dot");dot.style.backgroundColor=teamColor(id);
            b.prepend(dot);b.onclick=()=>{
                $("colors").close();
                void changeTeam(id);
            };return b;
        }));
        if(options.length)$("colors").showModal();
    }
    function roster(c){
        const rows=$("crew-rows"),slots=c.slots??[],people=c.roster??[];
        const waiting=c.latest?.phase==="WAITING";
        const party=c.crew?.commanders;
        const sig=JSON.stringify([slots,people,c.roomOwner,waiting,c.observe,party]);
        if(rows.dataset.signature===sig)return;
        rows.dataset.signature=sig;
        if($("colors").open)$("colors").close();
        $("crew-count").textContent=slots.filter(s=>s.occupied).length+" / "+slots.length;
        rows.replaceChildren(...slots.map((slot,i)=>{
            const row=make("tr"),n=make("th"),cell=make("td"),state=make("td"),actions=make("td");
            const pilots=people.filter(p=>p.side===slot.id),own=pilots.some(p=>p.self);
            const movable=own && waiting && slots.some(s=>!s.occupied);
            n.textContent=i+1;
            const dot=make(movable?"button":"i",null,"team-dot");
            dot.style.backgroundColor=teamColor(slot.id==="PLAYER"?"BLUE":slot.id);
            if(movable){
                dot.title="Сменить цвет";dot.setAttribute("aria-label",dot.title);dot.onclick=()=>colors();
            }
            n.append(dot);
            for(const [index,p] of pilots.entries()){
                const item=make("span",p.name);
                if(waiting && p.side===c.roomOwner && (p.leader??p===pilots[0])){
                    const crown=make("b");crown.title="Владелец";crown.append(icon("crown"));item.append(crown);
                }
                if(p.self)item.append(make("small","Вы"));
                if(pilots.length>1 && waiting && c.lobby)item.append(make("small",p.ready?"Готов":"Не готов"));
                if(!waiting && slot.id===c.latest?.competitive?.team){
                    const ally=party?.[index];
                    if(ally?.reconnectSeconds)item.append(make("small","Связь · "+ally.reconnectSeconds+" с","away"));
                    else if(ally?.agrees)item.append(make("small","За сдачу"));
                    else if(ally?.online && pilots.length>1)item.append(make("small","В сети"));
                }
                cell.append(item);
            }
            if(!pilots.length){cell.textContent=slot.occupied?"Игрок":"Свободно";row.className="empty-seat";}
            if(c.lobby && waiting && pilots.length===1){
                const ready=pilots.every(p=>p.ready);
                state.textContent=ready?"Готов":"Не готов";state.className=ready?"confirmed":"";
            }
            if(!waiting&&pilots.length) state.textContent=c.latest?.phase==="RUNNING"?"В игре":"Финиш";
            if(own || (c.observe && slot.id===(c.latest?.competitive?.team??"PLAYER"))){
                const b=make("button","","access");b.title="Подключение";b.setAttribute("aria-label",b.title);
                b.append(icon("link"),make("span","Подключение"));
                b.onclick=()=>$("reveal-key").click();actions.append(b);
            }
            row.append(n,cell,state,actions);return row;
        }));
        $("reveal-key").hidden=!!rows.querySelector(".access");
    }
    function map(c){
        const preview=c.latest?.phase==="WAITING" && c.roomPreview, figure=$("room-preview");
        figure.hidden=!preview;
        if(!preview)return;
        const mine=me(c),positions=c.lobby?.positions??{}, canPick=!!c.lobby && canChoose(c);
        const sig=JSON.stringify([preview,positions,mine,c.slots]);
        if(figure.dataset.signature===sig)return;
        figure.dataset.signature=sig;
        terrain(figure.querySelector("canvas"),preview,!!c.lobby && count(c.scenario)!=="1");
        $("position-row").hidden=!canPick;
        const choice=positions[mine?.side];
        $("random-position").hidden=!choice;
        $("position").textContent=choice?"Старт · "+choice:"Нажмите точку или оставьте случайный старт";
        $("spawns").replaceChildren();
        if(!c.lobby || count(c.scenario)==="1")return;
        preview.bases.forEach(({position},i)=>{
            const own=choice===i+1, team=Object.keys(positions).find(t=>positions[t]===i+1);
            const taken=!!team&& !own;
            const spot=make("button",team?c.slots.findIndex(s=>s.id===team)+1:"","spot");
            spot.title=(taken?"Занято":own?"Снять выбор":"Позиция")+" · "+(i+1);
            spot.setAttribute("aria-label",spot.title);
            spot.disabled=!canPick||taken;selected(spot,own);
            spot.style.left=(100*position.x/preview.width)+"%";
            spot.style.top=(100*position.y/preview.height)+"%";
            if(team)spot.style.backgroundColor=teamColor(team);
            spot.onclick=()=>setup({position:own?0:i+1});
            $("spawns").append(spot);
        });
    }
    function stage(c){
        const waiting=c.latest?.phase==="WAITING",mine=me(c),lobby=c.lobby;

        $("room-title").textContent=lobby?.title??label(c.scenario);
        $("rename").hidden=!waiting||!lobby||!host(c);
        $("public-key").textContent=roomOpen(c)?c.roomCode:"";
        $("public-key").parentElement.hidden=!roomOpen(c);
        $("reveal-key").disabled=!c.observationCode;
        if(picker.open && (key.textContent!==c[inviteType] || (inviteType==="roomCode" && !roomOpen(c))))picker.close();
        roster(c);map(c);
        $("disconnect").disabled=!!c.changingTeam || !!c.leaving;
        for(const button of $("crew-rows").querySelectorAll("button"))button.disabled=!!c.changingTeam;
        $("rename").disabled=$("show-key").disabled=$("key-purpose").disabled=$("copy-key").disabled=!!c.changingTeam;
        $("ready").hidden=!waiting||!lobby||!mine;
        $("ready").disabled=!!c.savingReady || !!c.changingTeam;
        selected($("ready"),!!mine?.ready);
        $("ready").querySelector("span").textContent=mine?.ready?"Отменить готовность":"Готов";
        if(!waiting || !lobby)return;
        $("resign-match").hidden=true;
        $("ffa-lobby").hidden=false;
        const enough=count(c.scenario)==="1"||c.slots.filter(s=>s.occupied).length>=2;
        const allReady=c.roster.every(p=>p.ready);
        $("ffa-start").hidden=!host(c);
        $("ffa-start").disabled=!enough||!allReady||!!c.sending||!!c.setupQueue||!!c.changingTeam;
        $("ffa-lobby-status").textContent=!enough?"Ожидаем игрока":!allReady?"Готовы "+c.roster.filter(p=>p.ready).length+" из "+c.roster.length:host(c)?"Все готовы":"Ожидаем запуска владельцем";
    }
    return {mode,load,dismiss,notice,network,stage,host};
}

