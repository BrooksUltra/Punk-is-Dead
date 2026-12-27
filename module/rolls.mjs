import { ABILITIES } from "./data.mjs";
const { DialogV2 } = foundry.applications.api;
const ID = "punk-is-dead";
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
export const d = async formula => new Roll(formula).evaluate();

export async function post(actor, title, body, rolls = [], flags = {}) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="pid-card"><h3>${esc(title)}</h3>${body}</div>`,
    rolls, sound: rolls.length ? CONFIG.sounds.dice : undefined,
    flags: { [ID]: flags }
  });
}
const button = (action, label, data = {}) =>
  `<button type="button" data-pid="${action}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(" ")}>${esc(label)}</button>`;

/* ---------- Armour and load ---------- */
const worn = actor => actor.items.filter(i => i.type === "armour" && i.system.equipped && !i.system.broken);
export function carried(actor) {
  return actor.items.filter(i => (i.type === "gear" && i.system.quantity > 0) || (i.type === "weapon" && i.name !== "Unarmed attack") || (i.type === "armour" && i.system.isShield)).length;
}
export const capacity = actor => actor.system.abilities.tough + 8;
export function drPenalty(actor, ability, defence = false) {
  const notes = []; let mod = 0;
  if (ability === "deft") for (const a of worn(actor)) {
    const n = a.system.deftPenalty + (defence ? a.system.defenceAdjust : 0);
    if (n) { mod += n; notes.push(`${a.name} +${n}`); }
  }
  if (["deft", "tough"].includes(ability) && carried(actor) > capacity(actor)) { mod += 2; notes.push("Overloaded +2"); }
  if (ability === "streetwise" && actor.system.brainFog) { mod += actor.system.brainFog; notes.push(`Brain fog +${actor.system.brainFog}`); }
  return { mod, notes };
}

/* ---------- Tests ---------- */
function testBody(t) {
  const ok = t.total >= t.dr;
  let body = `<p>${esc(t.label)}: d20 (${t.natural}) ${t.score >= 0 ? "+" : ""}${t.score}${t.spent ? ` +${t.spent} creativity` : ""} = <b>${t.total}</b> vs DR${t.dr}</p>`;
  if (t.notes.length) body += `<p class="pid-note">${esc(t.notes.join(", "))}</p>`;
  body += `<p class="pid-result ${ok ? "ok" : "no"}">${ok ? "SUCCESS" : "FAIL"}</p>`;
  if (t.kind === "attack") {
    if (t.natural === 20) body += "<p><b>Natural 20: double damage.</b></p>";
    if (t.natural === 1) body += "<p><b>Natural 1: the weapon breaks.</b></p>";
    if (ok) body += button("damage", "Roll damage", { formula: t.damage, double: t.natural === 20 ? 1 : 0 });
  }
  if (t.kind === "defence") {
    if (t.natural === 20) body += "<p><b>Natural 20: free reaction attack.</b></p>";
    if (!ok) {
      if (t.natural === 1) body += "<p><b>Natural 1: double damage and your shield breaks.</b></p>";
      body += button("take", "Take the hit", { formula: t.damage, double: t.natural === 1 ? 1 : 0, actor: t.actor });
    }
  }
  if (!ok) body += button("spend", "+1 my creativity", { pool: "own" }) + button("spend", "+1 band creativity", { pool: "band" });
  return body;
}

export async function test(actor, ability, { dr = 12, label, kind = "test", damage = "", ask = true } = {}) {
  const pen = drPenalty(actor, ability, kind === "defence");
  let extra = 0;
  if (ask) {
    const role = actor.items.find(i => i.type === "role");
    const cond = role?.system.condition;
    const res = await DialogV2.wait({
      window: { title: `${label ?? ABILITIES[ability]} test` },
      content: `<div class="form-group"><label>Difficulty (DR)</label><input type="number" name="dr" value="${dr}"></div>
        <div class="form-group"><label>Other DR change (+/-)</label><input type="number" name="extra" value="0"></div>
        ${cond ? `<div class="form-group"><label>DR-2: ${esc(cond)}</label><input type="checkbox" name="role"></div>` : ""}
        ${pen.notes.length ? `<p>Already applied: ${esc(pen.notes.join(", "))}</p>` : ""}`,
      buttons: [{ action: "roll", label: "Roll", default: true, callback: (e, b) => ({
        dr: b.form.elements.dr.valueAsNumber, extra: (b.form.elements.extra.valueAsNumber || 0) - (b.form.elements.role?.checked ? 2 : 0) }) }],
      rejectClose: false
    });
    if (!res) return null;
    dr = res.dr; extra = res.extra;
  }
  const roll = await d("1d20");
  const score = actor.system.abilities[ability];
  const t = { kind, damage, actor: actor.uuid, label: label ?? ABILITIES[ability], natural: roll.total, score, spent: 0,
    total: roll.total + score, dr: dr + pen.mod + extra, notes: pen.notes };
  await post(actor, `${actor.name}: ${kind === "test" ? "test" : kind}`, testBody(t), [roll], { test: t });
  return t;
}

export async function attack(actor, weapon) {
  const s = weapon.system;
  if (s.broken) return ui.notifications.warn(`${weapon.name} is broken.`);
  if (s.ammo.tracked && s.ammo.value < 1) return ui.notifications.warn("Out of ammo.");
  if (s.fuel) {
    const need = await DialogV2.confirm({ window: { title: "Petrol" }, content: `<p>Pay £${s.fuel} petrol (first swing of this combat)?</p>`, rejectClose: false });
    if (need) await actor.update({ "system.cash": actor.system.cash - s.fuel });
  }
  const t = await test(actor, s.ranged ? "yeet" : "nngh", { label: weapon.name, kind: "attack", damage: s.damage });
  if (!t) return;
  if (s.ammo.tracked) await weapon.update({ "system.ammo.value": s.ammo.value - 1 });
  if (t.natural === 1 && weapon.name !== "Unarmed attack") await weapon.update({ "system.broken": true });
}

/* ---------- Damage ---------- */
async function reductionFor(target, ignoreShield = false) {
  const parts = target.type === "badGuy" ? [target.system.armour] : worn(target).filter(a => !(ignoreShield && a.system.isShield)).map(a => a.system.reduction);
  const formula = parts.filter(Boolean).join(" + ");
  return formula ? d(formula) : null;
}

export async function applyDamage(actor, amount, { armour = true } = {}) {
  const rolls = [];
  let soak = 0;
  if (armour) { const r = await reductionFor(actor); if (r) { rolls.push(r); soak = r.total; } }
  const dealt = Math.max(0, amount - soak);
  const hp = actor.system.hp.value - dealt;
  await actor.update({ "system.hp.value": hp });
  await post(actor, `${actor.name} is hit`, `<p>${amount} damage, ${soak} soaked, <b>${dealt} taken</b>. HP ${hp}/${actor.system.hp.max}</p>`, rolls);
  if (!dealt) return;
  if (actor.type === "bandMember") {
    if (hp < 0) return die(actor);
    if (hp === 0) return broken(actor);
  } else if (hp <= 0) return die(actor);
  else if (actor.system.morale && hp <= actor.system.hp.max / 3)
    await ChatMessage.create({ whisper: ChatMessage.getWhisperRecipients("GM"), speaker: ChatMessage.getSpeaker({ actor }),
      content: `<div class="pid-card"><p>${esc(actor.name)} is down to a third of its HP.</p>${button("morale", "Test morale", { actor: actor.uuid })}</div>` });
}

async function die(actor) {
  await actor.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, { active: true, overlay: true });
  await post(actor, `${actor.name} is down`, actor.type === "bandMember" ? "<p><b>Below 0 HP. Dead.</b></p>" : "<p>Out of the fight. Check its special rules.</p>");
}

async function broken(actor) {
  const r = await d("1d4"); const rolls = [r]; let text;
  const wake = async () => { const a = await d("1d4"), b = await d("1d4"); rolls.push(a, b); return `Out for ${a.total} round(s), then wake with ${b.total} HP (set HP when they wake).`; };
  if (r.total === 1) text = await wake();
  else if (r.total === 2) { const s = await d("1d6"); rolls.push(s); text = `${s.total < 6 ? "A limb is broken or severed." : "An eye is lost."} ${await wake()}`; }
  else if (r.total === 3) { const h = await d("1d2"); rolls.push(h); text = `Haemorrhage: dead in ${h.total} hour(s) unless treated. All tests are DR16.`; }
  await post(actor, `${actor.name} is BROKEN`, text ? `<p>${text}</p>` : "<p><b>Dead.</b></p>", rolls);
  if (r.total === 4) await die(actor);
}

export async function morale(actor) {
  const r = await d("2d6"); const rolls = [r];
  let text = `2d6 = ${r.total} vs morale ${actor.system.morale}: holds.`;
  if (r.total > actor.system.morale) { const o = await d("1d6"); rolls.push(o); text = `2d6 = ${r.total} beats morale ${actor.system.morale}: <b>${o.total <= 3 ? "flees" : "surrenders"}</b>.`; }
  await ChatMessage.create({ rolls, whisper: ChatMessage.getWhisperRecipients("GM"), content: `<div class="pid-card"><h3>${esc(actor.name)} morale</h3><p>${text}</p></div>` });
}

export async function enemyAttack(actor, a) {
  const damaging = a.damage && a.damage !== "0";
  await post(actor, `${actor.name}: ${a.name}`, `${a.note ? `<p>${esc(a.note)}</p>` : ""}${damaging ? `<p>Damage ${esc(a.damage)}. Target: select your token and dodge.</p>${button("dodge", "Dodge (DEFT DR12)", { formula: a.damage })}` : ""}`);
}

/* ---------- Creativity pool and GM relay ---------- */
export const pool = () => game.settings.get(ID, "bandCreativity");
export async function gmAction(action, data) {
  if (game.user.isGM) return runGm(action, data);
  if (!game.users.activeGM) return ui.notifications.warn("A GM needs to be connected.");
  game.socket.emit(`system.${ID}`, { action, data });
}
export async function runGm(action, data) {
  if (action === "pool") return game.settings.set(ID, "bandCreativity", Math.clamp(pool() + data.delta, 0, 5));
  if (action === "damage") { const a = await fromUuid(data.uuid); if (a) return applyDamage(a, data.amount); }
}

/* ---------- Chat buttons ---------- */
const chosenActor = () => canvas.tokens?.controlled[0]?.actor ?? game.user.character;

export async function onChatButton(event, message) {
  const el = event.currentTarget, a = el.dataset.pid;
  if (a === "damage") {
    const roll = await d(el.dataset.formula);
    const total = roll.total * (el.dataset.double === "1" ? 2 : 1);
    return post(null, "Damage", `<p><b>${total}</b>${el.dataset.double === "1" ? " (doubled)" : ""}</p>${button("apply", "Apply to targets (armour rolled)", { amount: total })}`, [roll]);
  }
  if (a === "apply") {
    if (!game.user.targets.size) return ui.notifications.warn("Target a token first.");
    for (const t of game.user.targets) await gmAction("damage", { uuid: t.actor.uuid, amount: Number(el.dataset.amount) });
    return;
  }
  if (a === "dodge") {
    const actor = chosenActor();
    if (actor?.type !== "bandMember") return ui.notifications.warn("Select your band member's token.");
    return test(actor, "deft", { kind: "defence", damage: el.dataset.formula });
  }
  if (a === "take") {
    const actor = await fromUuid(el.dataset.actor);
    if (!actor?.isOwner) return;
    const roll = await d(el.dataset.formula);
    const shields = worn(actor).filter(i => i.system.isShield);
    if (el.dataset.double === "1") { for (const s of shields) await s.update({ "system.broken": true }); }
    else {
      const sacrifice = shields.find(s => s.system.breakable);
      if (sacrifice && await DialogV2.confirm({ window: { title: "Shield" }, content: `<p>Break ${esc(sacrifice.name)} to ignore this attack?</p>`, rejectClose: false }))
        return sacrifice.update({ "system.broken": true });
    }
    await post(actor, "Enemy damage", `<p>${roll.total}${el.dataset.double === "1" ? " x2" : ""}</p>`, [roll]);
    return applyDamage(actor, roll.total * (el.dataset.double === "1" ? 2 : 1));
  }
  if (a === "morale" && game.user.isGM) return morale(await fromUuid(el.dataset.actor));
  if (a === "spend") {
    const t = foundry.utils.deepClone(message.getFlag(ID, "test"));
    const actor = t && await fromUuid(t.actor);
    if (!actor?.isOwner || !message.canUserModify(game.user, "update")) return ui.notifications.warn("Only the roller or GM can spend on this.");
    if (el.dataset.pool === "own") {
      if (actor.system.creativity < 1) return ui.notifications.warn("No creativity points left.");
      await actor.update({ "system.creativity": actor.system.creativity - 1 });
    } else {
      if (pool() < 1) return ui.notifications.warn("The band pool is empty.");
      await gmAction("pool", { delta: -1 });
    }
    t.spent++; t.total++;
    return message.update({ content: `<div class="pid-card"><h3>${esc(actor.name)}: ${esc(t.kind)}</h3>${testBody(t)}</div>`, [`flags.${ID}.test`]: t });
  }
}
