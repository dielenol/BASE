import { LIMBUS_SINS, type LimbusCatalog, type LimbusSkill } from "../types";

/** Reject incomplete imports before replacing the shipped snapshot. */
export function validateLimbusCatalog(catalog: LimbusCatalog): void {
  const expect = (condition: unknown, message: string) => { if (!condition) throw new Error(`Limbus catalog: ${message}`); };
  const groups = [catalog.identities, catalog.egos, catalog.gifts, catalog.themePacks, catalog.choiceEvents];
  const minimums = [190, 116, 464, 121, 165];
  groups.forEach((entries, i) => {
    expect(entries.length >= minimums[i], `incomplete entity group ${i}: ${entries.length}`);
    expect(new Set(entries.map(e => e.id)).size === entries.length, `duplicate IDs in group ${i}`);
    entries.forEach(entry => expect(/^\d+$/.test(entry.id) && entry.name.trim(), `invalid ID/name ${entry.id}`));
  });
  const checkSkill = (skill: LimbusSkill, stage = 4) => {
    expect(skill.id && skill.name, `missing skill identity ${skill.id} at ${stage}`);
    expect([skill.basePower, skill.coinPower, skill.coins].every(Number.isFinite), `invalid power ${skill.id}`);
    expect(skill.coins >= 0 && Number.isInteger(skill.coins), `invalid coin count ${skill.id}`);
    expect(!skill.sin || LIMBUS_SINS.includes(skill.sin), `invalid sin ${skill.id}`);
    expect(skill.uptie === stage, `unlabeled skill stage ${skill.id}`);
  };
  [...catalog.identities, ...catalog.egos, ...catalog.gifts].forEach(entry => expect(/^\/images\/limbus\/[a-z]+\/\d+\.webp$/.test(entry.image), `missing local image ${entry.id}`));
  [...catalog.identities, ...catalog.egos].forEach(entry => {
    expect(Number.isInteger(entry.sinnerId) && entry.sinnerId >= 1 && entry.sinnerId <= 12, `invalid sinner ${entry.id}`);
    expect(Boolean(entry.releaseDate) && entry.releaseDate! <= catalog.metadata.updatedAt.slice(0, 10), `unreleased ${entry.id}`);
  });
  catalog.identities.forEach(identity => {
    expect(identity.rarity >= 1 && identity.rarity <= 3 && identity.skills.length >= 3, `incomplete identity ${identity.id}`);
    identity.skills.forEach(skill => checkSkill(skill));
    expect(identity.stages?.length === (identity.maxUptie ?? 4), `incomplete stages ${identity.id}`);
    identity.stages?.forEach((stage, index) => {
      expect(stage.stage === index + 1 && stage.skills.length > 0 && stage.speed.length === 2 && stage.speed.every(Number.isFinite), `invalid identity stage ${identity.id}/${stage.stage}`);
      stage.skills.forEach(skill => checkSkill(skill, stage.stage));
    });
  });
  catalog.egos.forEach(ego => {
    expect(ego.stages?.length === (ego.maxThreadspin ?? 4), `incomplete stages ${ego.id}`);
    ego.stages?.forEach((stage, index) => {
      expect(stage.stage === index + 1 && stage.awakeningSkills.length > 0, `invalid EGO stage ${ego.id}/${stage.stage}`);
      [...stage.awakeningSkills, ...stage.corrosionSkills].forEach(skill => checkSkill(skill, stage.stage));
      expect(Number.isFinite(stage.sanityCost) && Object.values(stage.resourceCost).every(cost => Number.isInteger(cost) && cost! >= 0), `invalid stage cost ${ego.id}/${stage.stage}`);
    });
    checkSkill(ego.awakening);
    if (ego.corrosion) checkSkill(ego.corrosion);
    expect(Object.entries(ego.resourceCost).every(([sin, n]) => LIMBUS_SINS.includes(sin as (typeof LIMBUS_SINS)[number]) && Number.isInteger(n) && n! >= 0), `invalid resource cost ${ego.id}`);
  });
  const giftIds = new Set(catalog.gifts.map(g => g.id));
  const packIds = new Set(catalog.themePacks.map(p => p.id));
  catalog.gifts.forEach(gift => {
    expect((gift.tier >= 1 && gift.tier <= 5) || (gift.tier === 0 && gift.tierLabel === "EX"), `invalid gift tier ${gift.id}`);
    expect(gift.description.trim(), `missing gift effect ${gift.id}`);
    gift.themePackIds.forEach(id => expect(packIds.has(id), `unknown pack ${id} for gift ${gift.id}`));
    gift.recipes.forEach(recipe => recipe.forEach(ingredient => {
      const ids = typeof ingredient === "string" ? [ingredient] : ingredient.options;
      ids.forEach(id => expect(giftIds.has(id), `unknown recipe ingredient ${id}`));
      if (typeof ingredient !== "string") expect(ingredient.count > 0 && ingredient.count <= ids.length, `invalid recipe choice ${gift.id}`);
    }));
  });
  catalog.themePacks.forEach(pack => pack.giftIds.forEach(id => expect(giftIds.has(id), `unknown pack gift ${id}`)));
  catalog.choiceEvents.forEach(event => expect(event.description.trim() && event.choices.length > 0 && event.choices.every(choice => choice.label.trim() && choice.result.trim()), `incomplete event ${event.id}`));
  const xp = catalog.growth.xp;
  expect(xp[0]?.level === 1 && xp[0]?.cumulative === 0 && xp.at(-1)?.level === catalog.growth.levelCap, "incomplete growth table");
  xp.slice(1).forEach((entry, i) => expect(entry.level === xp[i].level + 1 && entry.cumulative === xp[i].cumulative + entry.required, `inconsistent XP at ${entry.level}`));
  expect(catalog.metadata.sources.length >= 3 && catalog.metadata.sources.every(s => /^[a-f0-9]{40}$/.test(s.revision ?? "")), "unpinned source");
}
