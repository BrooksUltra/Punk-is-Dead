const f = foundry.data.fields;
const num = (initial = 0, o = {}) => new f.NumberField({ required: true, nullable: false, integer: true, initial, ...o });
const str = (initial = "") => new f.StringField({ required: true, blank: true, initial });
const bool = (initial = false) => new f.BooleanField({ initial });
const html = () => new f.HTMLField({ required: true, blank: true });
const model = schema => class extends foundry.abstract.TypeDataModel { static defineSchema() { return schema(); } };

export const ABILITIES = {
  nngh: "NNGH", deft: "DEFT", presence: "STAGE PRESENCE",
  yeet: "YEET", tough: "TOUGH", streetwise: "STREETWISE"
};

export const actorModels = {
  bandMember: model(() => ({
    abilities: new f.SchemaField(Object.fromEntries(Object.keys(ABILITIES).map(k => [k, num(0, { min: -3, max: 6 })]))),
    hp: new f.SchemaField({ value: num(1), max: num(1, { min: 1 }) }),
    creativity: num(0, { min: 0, max: 5 }),
    cash: num(0),
    band: str(),
    brainFog: num(0, { min: 0 }),
    biography: html()
  })),
  badGuy: model(() => ({
    hp: new f.SchemaField({ value: num(1), max: num(1, { min: 1 }) }),
    morale: num(0, { min: 0 }),
    armour: str(),
    attacks: new f.ArrayField(new f.SchemaField({ name: str(), damage: str("1d4"), note: str() })),
    description: html()
  }))
};

export const itemModels = {
  role: model(() => ({ description: html(), cash: str(), bonus: new f.ArrayField(str()), choose: num(0), condition: str(), gear: new f.ArrayField(str()), fuckeryDie: str(), specialityDie: str() })),
  fuckery: model(() => ({ description: html(), role: str(), category: str("quantum"),
    uses: new f.SchemaField({ value: num(0), max: num(0), per: str() }),
    test: new f.SchemaField({ ability: str(), dr: num(0) }) })),
  weapon: model(() => ({ description: html(), damage: str("1d4"), ranged: bool(), price: num(0), broken: bool(),
    ammo: new f.SchemaField({ tracked: bool(), value: num(0, { min: 0 }) }), fuel: num(0) })),
  armour: model(() => ({ description: html(), reduction: str(), price: num(0), deftPenalty: num(0), defenceAdjust: num(0), isShield: bool(), breakable: bool(), equipped: bool(true), broken: bool() })),
  gear: model(() => ({ description: html(), price: num(0), quantity: num(1, { min: 0 }), heals: str() }))
};
