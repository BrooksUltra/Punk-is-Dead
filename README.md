# Punk is Dead, Foundry VTT v14 (private home game)

Unofficial. Keep this repository **private**. Punk is Dead is (c) Tim Roberts / Critical Kit; you need the rulebook.

## Install
1. Unzip so you have `<userData>/Data/systems/punk-is-dead/system.json`.
2. Restart Foundry, then create a world with the system "Punk is Dead".
3. Enable Dice So Nice in the world if you want 3D dice.

## Rebuild compendiums (only if you edit `src/`)
    npm i @foundryvtt/foundryvtt-cli
    node build.mjs
Run with Foundry stopped.

## Play
- Band member: create the actor, press **Roll up**.
- Click an ability, weapon or Quantum Fuckery name to use it.
- Bad guys: press **Use** on an attack; the targeted player selects their token and presses **Dodge**.
- Players apply damage by targeting a token first. A GM must be connected.
