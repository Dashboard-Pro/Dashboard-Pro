// Comprueba las dos fechas de acceso y las pestañas que no se abren al entrar en Tiendas.
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
module.exports = function checkGameRules(G, ok) {
  const t = Date.UTC(2026, 11, 17);
  const farm = { inventory: {}, pets: { common: { a: { name: "Barkley", experience: 0,
    requests: { food: ["Popcorn", "Truffle Cake"] } } } } };
  const ctx = vm.createContext({
    G, writeLS() {}, S: {}, PAGES: {}, PAGE_META: {}, ACTIONS: {}, CAL_ES: {}, store: { farm: { data: { farm } } },
    document: { addEventListener() {} }, readLS: (_, v) => v, now: () => t, todayUTC: () => "2026-12-17",
    fmt: String, esc: String, Gi: String, toNum: x => Number(x) || 0, toTs: Number,
    has: k => k === "farm", haveOf: n => farm.inventory[n] || 0, wornSet: () => new Set(),
    tempWindows: () => [], DAY_MS: 86400000,
  });
  for (const name of ["09-skills-misiones", "11-social", "23-guias", "24-guias-juego"]) {
    const file = path.join(__dirname, "../public/js", name + ".js");
    vm.runInContext(fs.readFileSync(file, "utf8"), ctx, { filename: file });
  }
  ok(ctx.petModel()[0].foods[0].xp === 20 && ctx.petRules(farm, t + 86400000).foodXp.Popcorn === 30, "mascotas antes y después del cambio");
  farm.inventory["Beta Pass"] = 1;
  const meals = ctx.petModel()[0].foods;
  ok(meals.length === 1 && meals[0].xp === 30 && meals[0].energy === 30, "acceso anticipado y comida por nivel");
  const nft = ctx.petMealRules({ level: 200, nft: true, aura: "Rare Aura", bib: "Collar" }, {});
  ok(nft.per.hard === 2 && nft.xpOf(30, "easy") === 50 && nft.energyOf(30) === 90, "mascota NFT de nivel 200");
  const { weatherIntervals, weatherReady, nodeClock, cookingQueue, tempWindows } = require("../public/js/28-cantidades");
  const hour = 3600000, task = { baseDurationMs: hour };
  const combined = { boostHistory: {
    "Time Warp Totem": [{ from: t, to: t + hour }],
    "Super Totem": [{ from: t, to: t + hour }],
    "Power hour": [{ from: t, to: t + 2 * hour }],
  }, buffs: { "Power hour": { startedAt: t, durationMS: hour } } };
  const clock = nodeClock(combined, t);
  ok(clock("crops", t, task) === t + hour / 4 && clock("trees", t, task) === t + hour / 2 &&
    clock("flowers", t, task) === t + hour, "los tótems se unen y Power hour solo acelera las parcelas");
  ok(clock("crops", t, { baseDurationMs: 5 * hour }) === t + 2 * hour, "al expirar los boosts se conserva el trabajo y se descarta la copia antigua");
  const shower = { weather: { forecast: [{ name: "sunshower", startAt: t, endAt: t + hour }] },
    boostHistory: { "Shade Cloth": [{ from: t, to: t + hour }] }, buffs: combined.buffs };
  ok(nodeClock(shower, t)("crops", t, task) === t + 1125000, "lluvia de sol con Shade Cloth y Power hour a 3,2×");
  const mix = { name: "Turbofruit Mix", fertilisedAt: t + hour / 2 };
  ok(nodeClock({}, t + hour / 2)("fruits", t, task, mix) === t + hour * 0.9, "abono aplicado a mitad de ciclo");
  const shrine = { home: { collectibles: { "Bantam Shrine": [{ createdAt: t - 168 * hour, extendedMs: hour, removedAt: t + 1000 }] } } };
  ok(tempWindows(shrine)[0].to === t + 1000 && nodeClock(shrine, t)("Chicken", t, task) === t + hour - 350,
    "la retirada limita la extensión del santuario");
  const queue = cookingQueue(combined, "Deli", { oil: 1, oilSettledAt: t, crafting: [
    { ...task, startedAt: t, oilRate: 24, oilBoost: 0.5 }, { ...task, oilRate: 24, oilBoost: 0.5 },
  ] }, t);
  ok(queue[0].readyAt === t + hour / 4 && queue[1].readyAt === t + 3 * hour / 4, "el aceite se consume una vez y la siguiente receta hereda el fin de la anterior");
  const event = { name: "bountifulHarvest", startAt: t, endAt: t + 5000 };
  const island = { weather: { forecast: [event] } };
  ok(weatherIntervals(island, t)[0].harvest === 0.4, "cosecha abundante antes de los eventos diarios");
  event.name = "tornado";
  ok(weatherIntervals(island, t)[0].threat === "tornado" && weatherReady(t, t + 5000, weatherIntervals(island, t)) === t + 5000, "el tornado no ralentiza las parcelas");
  ctx.S.gsTab = "weather";
  const shop = ctx.wGuideShops();
  ok(shop.includes("Thaw Stone") && shop.includes("×8") && shop.includes("Amber Beetle"), "tienda del clima con alternativas");
  ctx.S.gsTab = "holiday";
  ok(ctx.wGuideShops().includes(G.holidayTiers.extra.requirement + " compras distintas"), "requisito de la última recompensa de Navidad");
  farm.weather = { forecast: [{ name: "flood", startAt: t - 100, endAt: t + 100 }],
    overlays: [{ name: "doubleDelivery", startAt: t, endAt: t + 100 }] };
  ok(ctx.calendarEvents().length === 2 && vm.runInContext("isDoubleToday()", ctx), "clima y entrega doble simultáneos");
};
