import { actorModels, itemModels } from "./module/data.mjs";
import { BandSheet, BadGuySheet, PidItemSheet } from "./module/sheets.mjs";
import { onChatButton, runGm } from "./module/rolls.mjs";
import { gig } from "./module/band.mjs";
const ID = "punk-is-dead";

/** Side initiative: one d6, 4-6 the band goes first, 1-3 the enemies do. */
class PidCombat extends Combat {
  async rollInitiative() {
    const roll = await new Roll("1d6").evaluate();
    const bandFirst = roll.total >= 4;
    await this.updateEmbeddedDocuments("Combatant", this.combatants.map(c => ({ _id: c.id, initiative: (c.actor?.type === "bandMember") === bandFirst ? 2 : 1 })));
    await roll.toMessage({ flavor: bandFirst ? "The band goes first" : "Enemies go first" });
    return this;
  }
}

Hooks.once("init", () => {
  Object.assign(CONFIG.Actor.dataModels, actorModels);
  Object.assign(CONFIG.Item.dataModels, itemModels);
  CONFIG.Combat.documentClass = PidCombat;
  CONFIG.Actor.trackableAttributes = { bandMember: { bar: ["hp"], value: ["creativity"] }, badGuy: { bar: ["hp"], value: ["morale"] } };
  const reg = foundry.applications.apps.DocumentSheetConfig;
  reg.registerSheet(Actor, ID, BandSheet, { types: ["bandMember"], makeDefault: true });
  reg.registerSheet(Actor, ID, BadGuySheet, { types: ["badGuy"], makeDefault: true });
  reg.registerSheet(Item, ID, PidItemSheet, { makeDefault: true });
  game.settings.register(ID, "bandCreativity", { scope: "world", config: false, type: Number, default: 0,
    onChange: () => { for (const app of foundry.applications.instances.values()) if (app instanceof BandSheet) app.render(); } });
  game.punkIsDead = { gig };
});

Hooks.once("ready", () => {
  game.socket.on(`system.${ID}`, ({ action, data }) => { if (game.user === game.users.activeGM) runGm(action, data); });
});

Hooks.on("preCreateActor", (actor, data) => {
  if (actor.type === "bandMember" && !data.prototypeToken) actor.updateSource({ "prototypeToken.actorLink": true, "prototypeToken.disposition": 1 });
});

Hooks.on("renderChatMessageHTML", (message, html) => {
  for (const b of html.querySelectorAll("button[data-pid]")) b.addEventListener("click", e => onChatButton(e, message));
});

Hooks.once("diceSoNiceReady", dice3d => {
  dice3d.addColorset({ name: ID, description: "Punk is Dead", category: "Punk is Dead", foreground: "#ffe600", background: "#111111", outline: "#ff2e88", edge: "#ff2e88", material: "plastic" }, "default");
});
