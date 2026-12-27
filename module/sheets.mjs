import { ABILITIES } from "./data.mjs";
import * as R from "./rolls.mjs";
import * as B from "./band.mjs";
const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2, ItemSheetV2 } = foundry.applications.sheets;
const T = "systems/punk-is-dead/templates";
const enrich = html => foundry.applications.ux.TextEditor.implementation.enrichHTML(html ?? "");
const itemOf = (sheet, el) => sheet.actor.items.get(el.closest("[data-item-id]").dataset.itemId);

export class BandSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["pid", "pid-band"], position: { width: 760, height: 860 }, window: { resizable: true }, form: { submitOnChange: true },
    actions: {
      test(e, el) { return R.test(this.actor, el.dataset.ability); },
      attack(e, el) { return R.attack(this.actor, itemOf(this, el)); },
      async use(e, el) {
        const i = itemOf(this, el), s = i.system;
        if (s.uses.max && s.uses.value < 1) return ui.notifications.warn("No uses left.");
        if (s.test.ability) { const t = await R.test(this.actor, s.test.ability, { dr: s.test.dr, label: i.name }); if (!t) return; }
        if (s.uses.max) await i.update({ "system.uses.value": s.uses.value - 1 });
        if (i.name === "Quantum Crown") await this.actor.update({ "system.brainFog": this.actor.system.brainFog + 1 });
        await R.post(this.actor, i.name, await enrich(s.description));
      },
      async heal(e, el) {
        const i = itemOf(this, el);
        const r = await R.d(i.system.heals);
        await this.actor.update({ "system.hp.value": Math.min(this.actor.system.hp.max, this.actor.system.hp.value + r.total) });
        await i.update({ "system.quantity": Math.max(0, i.system.quantity - 1) });
        await R.post(this.actor, i.name, `<p>Healed ${r.total}.</p>`, [r]);
      },
      edit(e, el) { itemOf(this, el).sheet.render({ force: true }); },
      remove(e, el) { return itemOf(this, el).delete(); },
      toggle(e, el) { const i = itemOf(this, el); return i.update({ [`system.${el.dataset.field}`]: !i.system[el.dataset.field] }); },
      fixup() { return B.rest(this.actor, "1d4"); },
      sleep() { return B.rest(this.actor, "1d6"); },
      session() { return B.newSession(this.actor); },
      improve() { return B.improve(this.actor); },
      rollUp() { return B.rollUp(this.actor); },
      pool(e, el) { return R.gmAction("pool", { delta: Number(el.dataset.delta) }); },
      gig() { return B.gig(); },
      startPool() { return B.startPool(); }
    }
  };
  static PARTS = { main: { template: `${T}/band.hbs`, scrollable: [""] } };

  async _prepareContext(options) {
    const a = this.actor, of = t => a.items.filter(i => i.type === t).sort((x, y) => x.sort - y.sort);
    return {
      actor: a, system: a.system, editable: this.isEditable, isGM: game.user.isGM,
      abilities: Object.entries(ABILITIES).map(([key, label]) => ({ key, label, value: a.system.abilities[key] })),
      role: of("role")[0], fuckery: of("fuckery"), weapons: of("weapon"), armour: of("armour"), gear: of("gear"),
      pool: R.pool(), carried: R.carried(a), capacity: R.capacity(a), overloaded: R.carried(a) > R.capacity(a),
      biography: await enrich(a.system.biography)
    };
  }

  async _onDropItem(event, item) {
    if (item.type === "role" && item.parent?.uuid !== this.actor.uuid) {
      await this.actor.deleteEmbeddedDocuments("Item", this.actor.items.filter(i => i.type === "role").map(i => i.id));
      ui.notifications.info(`${item.name} added. Use "Roll up" for a full new character, or add its gear and fuckery by hand.`);
    }
    return super._onDropItem(event, item);
  }
}

export class BadGuySheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["pid", "pid-bad"], position: { width: 520, height: 600 }, window: { resizable: true }, form: { submitOnChange: true },
    actions: {
      attack(e, el) { return R.enemyAttack(this.actor, this.actor.system.attacks[Number(el.dataset.index)]); },
      morale() { return R.morale(this.actor); },
      addAttack() { return this.actor.update({ "system.attacks": [...this.actor.system.toObject().attacks, { name: "Attack", damage: "1d4", note: "" }] }); },
      removeAttack(e, el) { return this.actor.update({ "system.attacks": this.actor.system.toObject().attacks.filter((x, i) => i !== Number(el.dataset.index)) }); }
    }
  };
  static PARTS = { main: { template: `${T}/badguy.hbs`, scrollable: [""] } };
  async _prepareContext() {
    return { actor: this.actor, system: this.actor.system, description: await enrich(this.actor.system.description) };
  }
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    if (data.system?.attacks) data.system.attacks = Object.values(data.system.attacks);
    return data;
  }
}

export class PidItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = { classes: ["pid", "pid-item"], position: { width: 480, height: 520 }, window: { resizable: true }, form: { submitOnChange: true } };
  static PARTS = { main: { template: `${T}/item.hbs`, scrollable: [""] } };
  async _prepareContext() {
    const t = this.item.type;
    return { item: this.item, system: this.item.system, isWeapon: t === "weapon", isArmour: t === "armour", isGear: t === "gear", isFuckery: t === "fuckery", isRole: t === "role", description: await enrich(this.item.system.description) };
  }
}
