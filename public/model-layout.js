// Display poses from the approved studio models. The forward axis on the field
// is +X. Match sockets by inventory, never by order in a sensor packet.
export const worldNames = {
    center:"Главный центр",workshop:"Цех сборки",
    "workshop-2":"Цех · 2 линии","workshop-3":"Цех · 3 линии",
    "workshop-4":"Цех · 4 линии","workshop-5":"Цех · 5 линий",
    carrier:"Сервисный дрон",
    pad:"Посадочная площадка",
    target:"Учебная мишень",trailer:"Прицеп",barrier:"Дорожный барьер",
    wall:"Подпорная стена",outcrop:"Скальная гряда",hill:"Склон",
    "pile-1":"Куча рам","pile-2":"Куча приводов","pile-3":"Куча электроники"
};

export function obstacleKind(width,depth,height) {
    if (height>0 && height<=2) return "barrier";
    if (height>=8 && Math.max(width,depth)<Math.min(width,depth)*1.6) return "outcrop";
    return "wall";
}

export {planMounts as modelMounts} from "./mount-plan.js";

export const starter=["hull-m","motor-heavy","motor-heavy","left-medium","right-medium",
    "cell","cpu","wave","manipulator","manipulator"];
