import { ABILITIES } from "./data.mjs";
import { d, post, pool } from "./rolls.mjs";
const { DialogV2 } = foundry.applications.api;
const ID = "punk-is-dead";
const docs = name => game.packs.get(`${ID}.${name}`).getDocuments();
const score = n => n <= 4 ? -3 : n <= 6 ? -2 : n <= 8 ? -1 : n <= 12 ? 0 : n <= 14 ? 1 : n <= 16 ? 2 : 3;
const START = [null, "Audio cable", "Wind-up torch", "Lock picks", "Steel comb", "A handful of pills", "Pet mouse", "Hammer and nails", "Wind-up radio", "Makeshift shield", "Aftershave or perfume", "Cigarettes and a lighter", "Bear trap", "Chalk or pens", "Face mask", "Tent", "Flare gun and flares", "Pet dog", "Boombox", "Deck of playing cards"];
const WEAPONS = ["Knuckle duster", "Steak tenderiser", "Catapult", "Crutch", "Pocket knife", "The truncheon thing", "Eight-ball in a sock", "Shovel", "Crossbow", "Chainsaw"];
const THREADS = ["T-shirt and jeans", "Denim", "Padded leather and studs", "Kevlar, kneepads, DMs and gloves"];

export async function rollUp(actor) {
  const roles = await docs("roles");
  const res = await DialogV2.wait({
    window: { title: "Roll up a band member" },
    content: `<p>This replaces this character's items, abilities, HP and cash.</p>
      <div class="form-group"><label>Role</label><select name="role"><option value="">Random</option>${roles.map(r => `<option value="${r.id}">${r.name}</option>`).join("")}</select></div>
      <p>DJ only: pick two abilities to boost.</p>
      ${[1, 2].map(n => `<select name="a${n}">${Object.entries(ABILITIES).map(([k, v], i) => `<option value="${k}" ${i === n - 1 ? "selected" : ""}>${v}</option>`).join("")}</select>`).join(" ")}`,
    buttons: [{ action: "go", label: "Roll it", default: true, callback: (e, b) => ({ role: b.form.elements.role.value, a1: b.form.elements.a1.value, a2: b.form.elements.a2.value }) }],
    rejectClose: false
  });
  if (!res) return;
  const rolls = [];
  const r = async f => { const x = await d(f); rolls.push(x); return x.total; };
  const role = roles.find(x => x.id === res.role) ?? roles[(await r(`1d${roles.length}`)) - 1];
  const boosted = role.system.choose ? [res.a1, res.a2] : role.system.bonus;
  const abilities = {};
  for (const k of Object.keys(ABILITIES)) abilities[k] = score(await r(boosted.includes(k) ? "3d6+2" : "3d6"));

  const [weapons, armour, gear, fuck] = await Promise.all(["weapons", "armour", "gear", "quantum-fuckery"].map(docs));
  const items = [role.toObject()];
  const add = (list, name, qty) => { const i = list.find(x => x.name === name); if (!i) return; const o = i.toObject(); if (qty) o.system.quantity = qty; items.push(o); };
  add(weapons, WEAPONS[(await r("1d10")) - 1]);
  add(weapons, "Unarmed attack");
  add(armour, THREADS[(await r("1d4")) - 1]);
  for (const g of role.system.gear) add(g.includes("shield") ? armour : gear, g);
  for (let n = 0; n < 2; n++) add(gear, START[(await r("1d20")) - 1]);
  add(gear, "Water bottle");
  add(gear, "Day of food", await r("1d4"));
  for (const [die, cat] of [[role.system.specialityDie, "speciality"], [role.system.fuckeryDie, "quantum"]]) {
    if (!die) continue;
    const list = fuck.filter(x => x.system.role === role.name && x.system.category === cat);
    const order = (await game.packs.get(`${ID}.tables`).getDocuments()).find(t => t.name === `${role.name}: ${cat === "quantum" ? "Quantum Fuckery" : "Speciality"}`);
    const n = await r(die);
    const entry = order?.results.find(x => n >= x.range[0] && n <= x.range[1]);
    add(list, entry?.description);
  }
  const hp = Math.max(1, abilities.tough + await r("1d8"));
  const cash = await r(role.system.cash);
  const creativity = await r("1d4");
  const trauma = ((await game.packs.get(`${ID}.tables`).getDocuments()).find(t => t.name === "Teenage trauma"));
  const n = await r("1d20");
  const bio = trauma?.results.find(x => n >= x.range[0] && n <= x.range[1])?.description ?? "";

  await actor.deleteEmbeddedDocuments("Item", actor.items.map(i => i.id));
  await actor.createEmbeddedDocuments("Item", items);
  await actor.update({ "system.abilities": abilities, "system.hp": { value: hp, max: hp }, "system.cash": cash, "system.creativity": creativity, "system.brainFog": 0, "system.biography": `<p><b>Teenage trauma:</b> ${bio}</p>` });
  await post(actor, `${actor.name} joins the band`, `<p>${role.name}, ${hp} HP, £${cash}. ${items.length - 1} things acquired.</p>`, rolls);
}

export async function rest(actor, die) {
  const r = await d(die);
  const hp = Math.min(actor.system.hp.max, actor.system.hp.value + r.total);
  const update = { "system.hp.value": hp };
  if (die === "1d6") {
    update["system.brainFog"] = 0;
    for (const i of actor.items.filter(i => i.type === "fuckery" && i.system.uses.per === "day")) await i.update({ "system.uses.value": i.system.uses.max });
  }
  await actor.update(update);
  await post(actor, die === "1d6" ? "A good night's sleep" : "Fix up", `<p>Healed ${r.total}. HP ${hp}/${actor.system.hp.max}</p>`, [r]);
}

export async function newSession(actor) {
  for (const i of actor.items.filter(i => i.type === "fuckery" && i.system.uses.per === "session")) await i.update({ "system.uses.value": i.system.uses.max });
  ui.notifications.info("Per-session uses restored.");
}

export async function improve(actor) {
  if (!await DialogV2.confirm({ window: { title: "Getting better" }, content: `<p>Improve ${foundry.utils.escapeHTML(actor.name)} now?</p>`, rejectClose: false })) return;
  const rolls = [], lines = [], update = {};
  const hr = await d("6d10"); rolls.push(hr);
  if (hr.total >= actor.system.hp.max) { update["system.hp.max"] = actor.system.hp.max + 6; update["system.hp.value"] = actor.system.hp.value + 6; lines.push(`Max HP +6 (rolled ${hr.total})`); }
  else lines.push(`HP unchanged (rolled ${hr.total})`);
  for (const [k, label] of Object.entries(ABILITIES)) {
    const cur = actor.system.abilities[k];
    const x = await d("1d6"); rolls.push(x);
    const up = cur <= 1 ? x.total !== 1 : x.total >= cur;
    const next = Math.clamp(cur + (up ? 1 : -1), -3, 6);
    update[`system.abilities.${k}`] = next;
    lines.push(`${label} ${cur} → ${next} (d6: ${x.total})`);
  }
  await actor.update(update);
  await post(actor, `${actor.name} got better (or worse)`, `<p>${lines.join("<br>")}</p>`, rolls);
}

export async function gig() {
  if (!game.user.isGM) return;
  const band = game.actors.filter(a => a.type === "bandMember" && a.hasPlayerOwner);
  if (!band.length) return ui.notifications.warn("No player-owned band members.");
  const rolls = [];
  for (const a of band) rolls.push(await d("1d20"));
  const best = Math.max(...rolls.map(r => r.total));
  const presence = Math.max(...band.map(a => a.system.abilities.presence));
  const total = best + presence;
  let text, each = 0, shared = 0;
  if (total <= 7) { text = "Shit-show. Band points lost, nobody gets paid."; await game.settings.set(ID, "bandCreativity", 0); }
  else if (total <= 11) text = "A fight breaks out. Nobody gets paid.";
  else if (total <= 14) { text = "Good gig. Paid as promised."; each = 1; const r = await d("1d4"); rolls.push(r); shared = r.total; }
  else { text = "Epic gig. Paid as promised, plus d20 £ each."; each = 2; const r = await d("1d2+3"); rolls.push(r); shared = r.total; }
  for (const a of band) {
    const u = {};
    if (each) u["system.creativity"] = Math.min(5, a.system.creativity + each);
    if (total >= 15) { const r = await d("1d20"); rolls.push(r); u["system.cash"] = a.system.cash + r.total; }
    if (!foundry.utils.isEmpty(u)) await a.update(u);
  }
  if (shared) await game.settings.set(ID, "bandCreativity", Math.min(5, pool() + shared));
  await post(null, "How was the gig?", `<p>Best d20 ${best} + ${presence} = <b>${total}</b></p><p>${text}</p><p class="pid-note">Add the agreed fee to cash yourself.</p>`, rolls);
}

export async function startPool() {
  const r = await d("1d2+3");
  await game.settings.set(ID, "bandCreativity", r.total);
  await post(null, "Band creativity pool", `<p>${r.total}</p>`, [r]);
}
