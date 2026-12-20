// SFL Console — Cueva (capítulo Cave Dwellers, 2026-11-02 → 2027-02-01): nuevo interior con máquinas Myco Bin
// que generan parches de 5×5 con Mushrooms, Beetles y Mud, el Goblin Cave Merchant con ofertas rotativas por tier,
// y las skills del árbol Cave. Mientras la Community API no exponga `farm.cave` al dashboard, la página se queda en
// guía: recetas, composición del parche, cultivos para Mud, rareza de beetles y XP de comida. Scripts clásicos que
// comparten el ámbito global en el orden de index.html.
"use strict";

// Pintar el parche 5×5 con la composición de la receta elegida. No conocemos el seed del jugador (lo rola el servidor),
// así que mostramos la distribución esperada en números, no la que le toca a nadie en concreto.
function cavePatchModel(recipe) {
  const C = G.cave;
  if (!C || !C.recipes?.[recipe]) return null;
  const comp = C.recipes[recipe].composition;
  const total = C.patchWidth * C.patchWidth;
  const mud = C.recipes[recipe].mudYieldMultiplier;
  return { comp, total, mud, pctMushroom: comp.Mushroom / total, pctBeetle: comp.Beetle / total, pctMud: comp.Mud / total };
}

// Qué cuesta un batch de cada receta en FLOWER (los Mud dependen del cultivo elegido, así que devolvemos lo más
// barato y lo más caro con precio conocido para que el jugador vea el rango).
function caveCostOf(recipe) {
  const C = G.cave;
  if (!C || !C.recipes?.[recipe]) return null;
  if (recipe !== "Mud") return costFlw(C.recipes[recipe].ingredients);
  const rows = Object.entries(C.mudCrops).map(([crop, amount]) => ({ crop, amount, c: costFlw({ [crop]: amount }) }));
  const priced = rows.filter((r) => r.c.ok).sort((a, b) => a.c.v - b.c.v);
  return { rows, cheapest: priced[0] || null, dearest: priced.at(-1) || null };
}

// KPIs arriba: duración, parche, qué consume al cavar/drillar, y si tienes Sand Shovels/Sand Drills para arrancar
function wCaveKpis() {
  const C = G.cave;
  if (!C) return Empty("hammer", "Sin datos de la cueva", "Regenera los datos del juego (npm run gamedata).");
  const farm = gFarm();
  const shovels = farm ? haveOf("Sand Shovel") : null;
  const drills = farm ? haveOf("Sand Drill") : null;
  const digs = shovels != null ? Math.floor(shovels / C.shovelPerDig) : null;
  const drillsLeft = drills != null ? Math.floor(drills / C.drillPerDig) : null;
  return `<div class="kstrip">
    ${Kcell("Parche", `${C.patchWidth}×${C.patchWidth}`, `${C.patchWidth * C.patchWidth} casillas por lote`)}
    ${Kcell("Dura", `${fmt(C.batchHours, 0)}h`, `tu primer lote: ${fmt(C.firstBatchMinutes, 0)} min (Mushroom)`)}
    ${Kcell("Sand Shovel", shovels != null ? fmt(shovels, 0) : "—", digs != null ? `te llegan para ${fmt(digs, 0)} casillas (1 por casilla)` : "1 por casilla", digs === 0 ? "red" : "")}
    ${Kcell("Sand Drill", drills != null ? fmt(drills, 0) : "—", drillsLeft != null ? `${fmt(drillsLeft, 0)} cuadrados 2×2 (1 drill = 4 casillas)` : "1 por cuadrado 2×2 (4 casillas)", drillsLeft === 0 ? "red" : "")}
    ${Kcell("Magic Mushroom", `${fmt(C.magicMushroomChance * 100, 0)}%`, "cada Mushroom destapada tiene esta probabilidad de ser Magic en vez de Wild")}
  </div>`;
}

// Pinta el parche 5×5 con la composición distribuida (Mushroom, Beetle, Mud). El servidor rola la posición real
// al cavar, así que la rejilla es una muestra con los recuentos correctos — como el tablero de Excavación.
function cavePatchGrid(m) {
  const C = G.cave, w = C.patchWidth;
  const tiles = [
    ...Array(m.comp.Mushroom).fill({ k: "Mushroom", icon: "Wild Mushroom", tone: "hi" }),
    ...Array(m.comp.Beetle).fill({ k: "Beetle", icon: "Green Beetle", tone: "sure" }),
    ...Array(m.comp.Mud).fill({ k: "Mud", icon: "Mud", tone: "mid" }),
  ];
  while (tiles.length < m.total) tiles.push({ k: "", tone: "none" });
  const cell = (t) => `<div class="dg-c ${t.tone}" style="--a:0.55">${t.icon ? Gi(t.icon, 18) : ""}</div>`;
  return `<div class="cv-patch" style="--w:${w}">${tiles.slice(0, m.total).map(cell).join("")}</div>`;
}

// Las tres recetas del Myco Bin: lo que piden, la composición del parche (con muestra visual 5×5 y % por tipo),
// y lo que te deja cada casilla. La receta Mud duplica el amount por casilla (mudYieldMultiplier = 2).
function wCaveRecipes() {
  const C = G.cave;
  if (!C) return "";
  const mushV = gPrice("Wild Mushroom"), magV = gPrice("Magic Mushroom"), mudV = gPrice("Mud");
  const mushroomEV = mushV != null && magV != null ? mushV * (1 - C.magicMushroomChance) + magV * C.magicMushroomChance : null;
  let beetleEV = 0, bpOk = true;
  for (const b of C.beetles) {
    const p = gPrice(b), w = (C.beetleWeights[b] || 0) / 100;
    if (p == null) { bpOk = false; break; }
    beetleEV += p * w;
  }
  if (!bpOk) beetleEV = null;
  const list = Object.keys(C.recipes).map((recipe) => {
    const m = cavePatchModel(recipe), c = caveCostOf(recipe);
    const perMud = mudV != null ? mudV * m.mud : null;
    const cheapest = recipe === "Mud" ? c.cheapest : null;
    const expected = mushroomEV != null && beetleEV != null && perMud != null
      ? m.comp.Mushroom * mushroomEV + m.comp.Beetle * beetleEV + m.comp.Mud * perMud
      : null;
    const cost = recipe === "Mud" ? cheapest?.c : c;
    const net = expected != null && cost ? expected - cost.v : null;
    const canR = recipe === "Mud"
      ? (cheapest ? canMake({ [cheapest.crop]: cheapest.amount }) : 0)
      : canMake(C.recipes[recipe].ingredients);
    return { recipe, m, c, cheapest, expected, cost, net, can: canR };
  }).sort(canFirst);
  const pctRow = (m) => `<div class="cv-pct">
      <span class="hi"><i></i>Hongos ${fmt(m.pctMushroom * 100, 0)}% <small>(${m.comp.Mushroom})</small></span>
      <span class="sure"><i></i>Escarabajos ${fmt(m.pctBeetle * 100, 0)}% <small>(${m.comp.Beetle})</small></span>
      <span class="mid"><i></i>Barro ${fmt(m.pctMud * 100, 0)}% <small>(${m.comp.Mud})${m.mud > 1 ? ` ×${m.mud}` : ""}</small></span>
    </div>`;
  return `<div class="cb-cards">${list.map((r) => ItemCard({
    icon: r.recipe === "Mushroom" ? "Wild Mushroom" : r.recipe === "Beetle" ? "Green Beetle" : "Mud",
    name: `Receta ${r.recipe === "Mushroom" ? "Hongos" : r.recipe === "Beetle" ? "Escarabajos" : "Barro"}`,
    can: r.can,
    sub: `Parche de ${r.m.total} casillas (${C.patchWidth}×${C.patchWidth})`,
    body: `${cavePatchGrid(r.m)}${pctRow(r.m)}
      <div class="cv-ing">${r.recipe === "Mud"
        ? `<div class="ctx">Pide UN cultivo (más barato: ${r.cheapest ? `${Gi(r.cheapest.crop, 14)} ${esc(r.cheapest.crop)} ×${fmt(r.cheapest.amount, 0)}` : "—"})</div>`
        : IngList(C.recipes[r.recipe].ingredients)}</div>`,
    stats: [
      ["Coste", r.cost ? costCell(r.cost) : "—"],
      ["Esperado", r.expected == null ? "—" : fmt(r.expected, 2)],
      ["Neto", r.net == null ? "—" : signed(r.net, 2), r.net == null ? "" : tone(r.net)],
      ["Dura", `${fmt(C.batchHours, 0)}h`],
    ],
  })).join("")}</div>
  <div class="mod-f"><span>Posiciones del parche: muestra; el servidor las rola al cavar. Esperado = Hongo (90% Wild / 10% Magic) + Escarabajo (rareza media) + Barro × precio. Sin skills de la cueva ni Mud ×2 añadido por skills.</span><span>caveRecipes.ts · cavePatch.ts</span></div>`;
}

// Tabla de cultivos para la receta Mud: cuánto pide cada uno (equivalente a 10 Carrots), coste en FLOWER y qué tienes
function wCaveMud() {
  const C = G.cave;
  if (!C) return "";
  const rows = Object.entries(C.mudCrops).map(([crop, amount]) => {
    const c = costFlw({ [crop]: amount }), have = gFarm() ? haveOf(crop) : null;
    return { crop, amount, c, have, canN: have != null ? Math.floor(have / amount) : null };
  }).sort((a, b) => (a.c.v || Infinity) - (b.c.v || Infinity));
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>
    <th>Cultivo</th><th class="r">Pide</th><th class="r">Tienes</th><th class="r">Lotes posibles</th><th class="r">Coste FLW</th>
    </tr></thead><tbody>${rows.map((r) => `<tr>
      <td class="w">${Gi(r.crop, 18)} ${esc(r.crop)}</td>
      <td class="r mono">${fmt(r.amount, 0)}</td>
      <td class="r mono">${r.have == null ? "—" : fmt(r.have, r.have % 1 ? 1 : 0)}</td>
      <td class="r mono ${r.canN ? "up" : ""}">${r.canN == null ? "—" : fmt(r.canN, 0)}</td>
      <td class="r mono">${costCell(r.c)}</td></tr>`).join("")}</tbody></table></div>
    <div class="mod-f"><span>Mud vale el doble por casilla (×2); con el cultivo más barato ya rentabilizas el lote si el Mud tiene precio.</span><span>caveRecipes.ts → CAVE_MUD_CROPS</span></div>`;
}

// Beetles: cuatro tipos con pesos 40/30/20/10 (comunes primero) y XP de alimentación directa a animales
function wCaveBeetles() {
  const C = G.cave;
  if (!C) return "";
  const rows = C.beetles.map((name) => ({
    name,
    weight: C.beetleWeights[name] || 0,
    xp: C.beetleFeedXp[name] || 0,
    price: gPrice(name),
    have: gFarm() ? haveOf(name) : null,
  }));
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>
    <th>Beetle</th><th class="r">Rareza</th><th class="r">XP al animal</th><th class="r">Floor</th><th class="r">Tienes</th>
    </tr></thead><tbody>${rows.map((r) => `<tr>
      <td class="w">${Gi(r.name, 18)} ${esc(r.name)}</td>
      <td class="r mono">${fmt(r.weight, 0)}%</td>
      <td class="r mono">${fmt(r.xp, 0)}</td>
      <td class="r mono">${r.price == null ? "—" : fmt(r.price, 3)}</td>
      <td class="r mono">${r.have == null ? "—" : fmt(r.have, 0)}</td></tr>`).join("")}</tbody></table></div>
    <div class="mod-f"><span>Cualquier beetle vale como comida para cualquier animal. Chonky Feed no se aplica a beetles; un cerdo con Mud sí recibe el bonus.</span><span>beetles.ts</span></div>`;
}

// Skills del árbol Cave: 11 skills. Se pintan con la misma tabla ligera que las de la guía de skills.
function wCaveSkills() {
  if (!G.skills) return "";
  const list = Object.entries(G.skills).filter(([_, s]) => s.tree === "Cave")
    .map(([name, s]) => ({ name, tier: s.tier || 1, desc: s.shortDescription || (typeof buffLine === "function" ? buffLine(name) : "") || "" }))
    .sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
  if (!list.length) return Empty("bolt", "Sin skills Cave", "Regenera los datos del juego.");
  const farm = gFarm();
  const own = farm ? (ownedBoosts(farm).levels || {}) : {};
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Skill</th><th class="r">Tier</th><th>Qué hace</th><th class="r">Nivel</th></tr></thead><tbody>
    ${list.map((s) => `<tr>
      <td class="w">${Gi(s.name, 18)} ${esc(s.name)}</td>
      <td class="r mono">${s.tier}</td>
      <td>${esc(s.desc)}</td>
      <td class="r mono">${own[s.name] ? `<span class="up">${own[s.name]}</span>` : "—"}</td></tr>`).join("")}
    </tbody></table></div>
    <div class="mod-f"><span>Las skills de la cueva solo se desbloquean con el capítulo Cave Dwellers activo.</span><span>bumpkinSkills.ts (tree: "Cave")</span></div>`;
}

// ── Estado vivo: Myco Bins con cuenta atrás, parche con celdas cavadas y % por tipo ──
// Para las celdas sin cavar: p(tipo) = undug[tipo] / totalUndug (sin resolver las pistas del juego,
// que son como Buscaminas sobre vecinos ortogonales; aún así orienta igual que el tablero de Excavación).
function cavePatchState(batch) {
  const C = G.cave;
  const comp = C.recipes[batch.recipe]?.composition;
  if (!comp) return null;
  const w = C.patchWidth, total = w * w;
  const dug = batch.dug || {};
  const dugByType = { Mushroom: 0, Beetle: 0, Mud: 0 };
  const dugMap = {};
  for (const [k, rec] of Object.entries(dug)) {
    if (!rec?.tile) continue;
    dugMap[k] = rec;
    if (dugByType[rec.tile.type] != null) dugByType[rec.tile.type] += 1;
  }
  const undug = {
    Mushroom: Math.max(0, comp.Mushroom - dugByType.Mushroom),
    Beetle: Math.max(0, comp.Beetle - dugByType.Beetle),
    Mud: Math.max(0, comp.Mud - dugByType.Mud),
  };
  const undugTotal = undug.Mushroom + undug.Beetle + undug.Mud;
  const dugN = dugByType.Mushroom + dugByType.Beetle + dugByType.Mud;
  return { comp, w, total, dugByType, dugMap, undug, undugTotal, dugN };
}

function cavePatchGridLive(batch) {
  const st = cavePatchState(batch);
  if (!st) return "";
  const pct = (n) => st.undugTotal ? Math.round((n / st.undugTotal) * 100) : 0;
  const pM = pct(st.undug.Mushroom), pB = pct(st.undug.Beetle), pU = pct(st.undug.Mud);
  const cell = (x, y) => {
    const key = `${x},${y}`, rec = st.dugMap[key];
    if (rec) {
      const t = rec.tile;
      const icon = t.type === "Mushroom" ? (t.mushroom || "Wild Mushroom") : t.type === "Beetle" ? (t.beetle || "Green Beetle") : "Mud";
      const tone = t.type === "Mushroom" ? "hi" : t.type === "Beetle" ? "sure" : "mid";
      const clueTxt = rec.clue != null ? `<span class="cv-clue">${rec.clue}</span>` : "";
      return `<div class="dg-c dug ${tone}" style="--a:0.65" data-tip="${esc(`${key} · cavada|${t.type}${t.mushroom ? ` (${t.mushroom})` : t.beetle ? ` (${t.beetle})` : t.amount ? ` ×${t.amount}` : ""}${rec.clue != null ? ` · pista ${rec.clue}` : ""}|`)}">${Gi(icon, 18)}${clueTxt}</div>`;
    }
    const top = Math.max(pM, pB, pU), tone = top === pM ? "hi" : top === pB ? "sure" : top === pU ? "mid" : "none";
    return `<div class="dg-c ${tone}" style="--a:0.35" data-tip="${esc(`${key} · sin cavar|H ${pM}% · E ${pB}% · B ${pU}%|`)}"><span>${top}%</span></div>`;
  };
  const rows = [];
  for (let y = 0; y < st.w; y++) {
    for (let x = 0; x < st.w; x++) rows.push(cell(x, y));
  }
  return `<div class="cv-patch" style="--w:${st.w}">${rows.join("")}</div>`;
}

function wCaveState() {
  const C = G.cave, farm = gFarm();
  if (!C) return Empty("hammer", "Sin datos de la cueva", "Regenera los datos del juego (npm run gamedata).");
  const cave = farm?.cave;
  if (!cave?.tier) return Empty("hammer", "Cueva sin construir", "Esta granja todavía no ha construido La Cueva (capítulo Cave Dwellers).");
  const now = Date.now();
  const tiers = [];
  for (let i = 1; i <= cave.tier; i++) {
    const m = cave.machines?.[i] || cave.machines?.[String(i)] || {};
    tiers.push({ i, batch: m.batch || null });
  }
  const card = (t) => {
    if (!t.batch) {
      return `<div class="cv-bin empty">
        <div class="cv-bin-head"><b>Myco Bin ${t.i}</b><span class="tag">libre</span></div>
        <div class="ctx">Prepara un lote en el juego.</div>
      </div>`;
    }
    const b = t.batch, ready = b.readyAt <= now;
    const dur = Math.max(1, b.readyAt - b.startedAt);
    const pct = ready ? 100 : Math.min(100, Math.round((100 * (now - b.startedAt)) / dur));
    const st = cavePatchState(b) || { dugN: 0, total: 25, dugByType: { Mushroom: 0, Beetle: 0, Mud: 0 }, comp: C.recipes[b.recipe]?.composition || {} };
    const label = ready ? (st.dugN >= st.total ? `<span class="tag green">cavado</span>` : `<span class="tag green">listo</span>`) : `<span class="tag sun">${Cd(b.readyAt)}</span>`;
    const nameEs = b.recipe === "Mushroom" ? "Hongos" : b.recipe === "Beetle" ? "Escarabajos" : "Barro";
    const prog = `<div class="cv-prog"><i style="width:${pct}%"></i></div>`;
    const dugLine = `<div class="ctx">Cavadas ${st.dugN}/${st.total} · H ${st.dugByType.Mushroom}/${st.comp.Mushroom || 0} · E ${st.dugByType.Beetle}/${st.comp.Beetle || 0} · B ${st.dugByType.Mud}/${st.comp.Mud || 0}</div>`;
    return `<div class="cv-bin">
      <div class="cv-bin-head">
        <b>Myco Bin ${t.i}</b>
        <span class="ctx">${Gi(b.recipe === "Mushroom" ? "Wild Mushroom" : b.recipe === "Beetle" ? "Green Beetle" : "Mud", 16)} ${esc(nameEs)}</span>
        ${label}
      </div>
      ${prog}
      ${cavePatchGridLive(b)}
      ${dugLine}
    </div>`;
  };
  return `<div class="cv-bins">${tiers.map(card).join("")}</div>
    <div class="mod-f"><span>Celda sin cavar: % del tipo más probable entre los que quedan (Buscaminas: las pistas ortogonales del juego no se resuelven aquí).</span><span>farm.cave · cavePatch.ts</span></div>`;
}

// ── Goblin Cave Merchant: ofertas rotativas de la visita actual, con compras y límites ──
function wCaveMerchant() {
  const farm = gFarm();
  const cave = farm?.cave;
  if (!cave) return Empty("hammer", "Sin datos del mercader", "");
  const visit = cave.merchantVisit;
  if (!visit?.offers?.length) {
    const next = visit?.nextOpensAt;
    return next ? `<div class="ctx">El mercader vuelve en ${Cd(next)}.</div>` : Empty("hammer", "Mercader cerrado", "");
  }
  const bought = cave.merchant?.purchases?.[visit.index] || {};
  const now = Date.now();
  const closing = visit.closesAt > now ? Cd(visit.closesAt) : "cerrado";
  const list = visit.offers.slice().sort((a, b) => a.slot - b.slot).map((o) => {
    const n = toNum(bought[o.slot] || bought[String(o.slot)]) || 0;
    const left = Math.max(0, (o.limit || 0) - n);
    const canN = canMake({ [o.cost.item]: o.cost.amount });
    const can = canN != null ? Math.min(left, canN) : left;
    return { ...o, bought: n, left, can };
  });
  return `<div class="cv-merch-head"><span class="ctx">Visita #${visit.index} · cierra en ${closing}${visit.generous ? ` · <span class="up">generoso</span>` : ""}</span></div>
    <div class="cb-cards">${list.map((o) => ItemCard({
      icon: o.reward.item,
      name: `${o.curiosity ? "❓ " : ""}${o.reward.item} ×${fmt(o.reward.amount, 0)}`,
      can: o.can,
      sub: `${Gi(o.cost.item, 14)} ${fmt(o.cost.amount, 0)} ${esc(o.cost.item)}`,
      body: `<div class="ctx">Compras ${o.bought}/${o.limit}${o.left === 0 ? " · agotado" : o.can > 0 ? ` · puedes ${o.can}` : ""}</div>`,
      stats: [
        ["Pide", `${fmt(o.cost.amount, 0)} ${esc(o.cost.item)}`],
        ["Da", `${fmt(o.reward.amount, 0)} ${esc(o.reward.item)}`],
        ["Quedan", `${o.left}/${o.limit}`, o.left === 0 ? "faint" : ""],
      ],
    })).join("")}</div>
    <div class="mod-f"><span>Las compras se cuentan por visita. "Curioso" = oferta rara del día.</span><span>farm.cave.merchant · merchantVisit</span></div>`;
}

PAGES.cave = function cave() {
  $("#page").innerHTML = `
    <div class="plate">${Mod({ id: "cv-k", span: 12, flush: true })}</div>
    <div class="plate">${Mod({ id: "cv-st", span: 12, title: "Tus Myco Bins", icon: "hammer", flush: true })}</div>
    <div class="plate">${Mod({ id: "cv-mrc", span: 12, title: "Goblin Cave Merchant", icon: "chest", flush: true })}</div>
    <div class="plate">${Mod({ id: "cv-rec", span: 12, title: "Recetas del Myco Bin", icon: "hammer", flush: true })}</div>
    <div class="plate">
      ${Mod({ id: "cv-mud", span: 7, title: "Cultivos para la receta Mud", icon: "sprout", flush: true })}
      ${Mod({ id: "cv-beet", span: 5, title: "Escarabajos", icon: "chicken", flush: true })}
    </div>
    <div class="plate">${Mod({ id: "cv-sk", span: 12, title: "Skills Cave", icon: "bolt", flush: true })}</div>`;
  mount("cv-k", { deps: ["farm"], render: wCaveKpis, loading: "block" });
  mount("cv-st", { deps: ["farm"], render: wCaveState, loading: "rows" });
  mount("cv-mrc", { deps: ["farm"], render: wCaveMerchant, loading: "rows" });
  mount("cv-rec", { deps: ["farm"], soft: ["activity"], render: wCaveRecipes, loading: "rows" });
  mount("cv-mud", { deps: ["farm"], soft: ["activity"], render: wCaveMud, loading: "rows" });
  mount("cv-beet", { deps: ["farm"], soft: ["activity"], render: wCaveBeetles, loading: "rows" });
  mount("cv-sk", { deps: ["farm"], render: wCaveSkills, loading: "rows" });
};
PAGE_META.cave = { title: "Cueva", sub: () => "La Cueva del capítulo Cave Dwellers: recetas del Myco Bin, parche de 5×5, cultivos para Mud, escarabajos y skills" };
