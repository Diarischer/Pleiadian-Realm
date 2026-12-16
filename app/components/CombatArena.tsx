'use client';

import React, { useEffect, useState } from 'react';
import { sdk } from '@farcaster/miniapp-sdk';
import './CombatArena.css';
import DuelModal from './DuelModal';
import {
  ARENA_BACKGROUND,
  ALL_COMBATANTS,
  Combatant,
  ENEMIES,
  HEROES,
} from '../data/roster';
import {
  ConnectWallet,
  Wallet,
  WalletDropdown,
  WalletDropdownDisconnect,
  WalletDropdownLink,
} from '@coinbase/onchainkit/wallet';
import {
  Address,
  Avatar,
  EthBalance,
  Identity,
  Name,
} from '@coinbase/onchainkit/identity';

interface UnitStatus {
  shield: number;
  empowerTurns: number;
  armorBreakTurns: number;
  stunTurns: number;
  weakenTurns: number;
  kineticStacks: number;
}

interface TurnSummary {
  turnNumber: number;
  heroName: string;
  enemyName: string;
  playerActionText: string;
  enemyActionText: string;
  outcomeText: string;
}

interface BattleState {
  hpMap: Record<string, number>;
  statusMap: Record<string, UnitStatus>;
  energy: number;
  maxEnergy: number;
  turn: number;
  lastSummary: TurnSummary;
  history: TurnSummary[];
}

function emptyStatus(): UnitStatus {
  return {
    shield: 0,
    empowerTurns: 0,
    armorBreakTurns: 0,
    stunTurns: 0,
    weakenTurns: 0,
    kineticStacks: 0,
  };
}

function buildInitialStatusMap(): Record<string, UnitStatus> {
  const map: Record<string, UnitStatus> = {};
  for (const unit of ALL_COMBATANTS) {
    map[unit.id] = emptyStatus();
  }
  return map;
}

function buildInitialHpMap(): Record<string, number> {
  const map: Record<string, number> = {};
  for (const unit of ALL_COMBATANTS) {
    map[unit.id] = unit.maxHp;
  }
  return map;
}

function calcDamage(
  rawAtk: number,
  rawDef: number,
  options?: {
    multiplier?: number;
    ignoreDefRatio?: number;
    damageReduction?: number;
  }
): number {
  const multiplier = options?.multiplier ?? 1;
  const ignoreDef = options?.ignoreDefRatio ?? 0;
  const reduction = options?.damageReduction ?? 0;

  const effectiveDef = Math.max(0, rawDef * (1 - ignoreDef));
  const mitigation = 100 / (100 + effectiveDef * 0.45);
  const raw = rawAtk * mitigation * multiplier * (1 - reduction);
  return Math.max(20, Math.round(raw));
}

function applyDamageWithShield(
  targetId: string,
  incomingDamage: number,
  hpMap: Record<string, number>,
  statusMap: Record<string, UnitStatus>
): {
  nextHp: number;
  absorbed: number;
  hpLost: number;
  nextStatus: UnitStatus;
} {
  const currentHp = hpMap[targetId] ?? 0;
  const st = { ...(statusMap[targetId] ?? emptyStatus()) };

  const absorbed = Math.min(st.shield, incomingDamage);
  st.shield -= absorbed;
  const hpLost = Math.max(0, incomingDamage - absorbed);
  const nextHp = Math.max(0, currentHp - hpLost);

  if (targetId === 'void-brawler' && incomingDamage > 0 && nextHp > 0) {
    st.kineticStacks = Math.min(4, st.kineticStacks + 1);
  }

  return { nextHp, absorbed, hpLost, nextStatus: st };
}

function tickStatuses(
  statusMap: Record<string, UnitStatus>
): Record<string, UnitStatus> {
  const next: Record<string, UnitStatus> = {};
  for (const [id, st] of Object.entries(statusMap)) {
    next[id] = {
      ...st,
      empowerTurns: Math.max(0, st.empowerTurns - 1),
      armorBreakTurns: Math.max(0, st.armorBreakTurns - 1),
      stunTurns: Math.max(0, st.stunTurns - 1),
      weakenTurns: Math.max(0, st.weakenTurns - 1),
    };
  }
  return next;
}

function createInitialSummary(): TurnSummary {
  return {
    turnNumber: 0,
    heroName: HEROES[0].name,
    enemyName: ENEMIES[0].name,
    playerActionText: 'Ready to strike. Pick your hero, target & tactical ability.',
    enemyActionText: 'Orion forces awaiting engagement.',
    outcomeText: 'Battle in progress',
  };
}

function UnitCard({
  unit,
  currentHp,
  status,
  isSelected,
  isTarget,
  inSquad,
  onSelect,
  onToggleSquad,
}: {
  unit: Combatant;
  currentHp: number;
  status: UnitStatus;
  isSelected: boolean;
  isTarget?: boolean;
  inSquad?: boolean;
  onSelect: () => void;
  onToggleSquad?: () => void;
}) {
  const isHero = unit.faction === 'pleiadian';
  const isKnockedOut = currentHp <= 0;
  const hpPercent = Math.max(
    0,
    Math.min(100, Math.round((currentHp / unit.maxHp) * 100))
  );

  const selectedClass = isSelected
    ? isHero
      ? 'unit-card-selected-hero'
      : 'unit-card-selected-enemy'
    : '';

  return (
    <div
      onClick={onSelect}
      className={`unit-card ${selectedClass}`}
      style={{
        opacity: isKnockedOut ? 0.45 : 1,
        outline: isTarget ? '2px dashed #fb7185' : 'none',
      }}
    >
      <img src={unit.image} alt={unit.name} className="unit-card-img" />

      <div className="unit-card-top">
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
          <span className={isHero ? 'unit-tag-hero' : 'unit-tag-enemy'}>
            {isHero ? 'Pleiadian' : 'Orion'}
          </span>
          <span className="unit-energy">EN {unit.energyCost}</span>
        </div>

        {isHero && onToggleSquad && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSquad();
            }}
            className={`unit-squad-btn ${
              inSquad ? 'unit-squad-btn-active' : 'unit-squad-btn-idle'
            }`}
          >
            {inSquad ? 'In Squad' : '+ Add'}
          </button>
        )}
      </div>

      <div className="unit-card-body">
        <p className="unit-name">{unit.name}</p>
        <p className="unit-class">{unit.unitClass}</p>

        {(status.shield > 0 ||
          status.empowerTurns > 0 ||
          status.armorBreakTurns > 0 ||
          status.stunTurns > 0 ||
          status.weakenTurns > 0 ||
          status.kineticStacks > 0) && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '4px',
              marginBottom: '6px',
            }}
          >
            {status.shield > 0 && (
              <span
                style={{
                  fontSize: '10px',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  background: 'rgba(14, 165, 233, 0.25)',
                  border: '1px solid rgba(56, 189, 248, 0.6)',
                  color: '#bae6fd',
                  fontWeight: 700,
                }}
              >
                SHIELD {status.shield}
              </span>
            )}
            {status.empowerTurns > 0 && (
              <span
                style={{
                  fontSize: '10px',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  background: 'rgba(245, 158, 11, 0.25)',
                  border: '1px solid rgba(251, 191, 36, 0.6)',
                  color: '#fde68a',
                  fontWeight: 700,
                }}
              >
                +25% ATK ({status.empowerTurns}t)
              </span>
            )}
            {status.armorBreakTurns > 0 && (
              <span
                style={{
                  fontSize: '10px',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  background: 'rgba(244, 63, 94, 0.25)',
                  border: '1px solid rgba(251, 113, 133, 0.6)',
                  color: '#fecdd3',
                  fontWeight: 700,
                }}
              >
                -40% DEF ({status.armorBreakTurns}t)
              </span>
            )}
            {status.stunTurns > 0 && (
              <span
                style={{
                  fontSize: '10px',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  background: 'rgba(168, 85, 247, 0.3)',
                  border: '1px solid rgba(192, 132, 252, 0.7)',
                  color: '#f3e8ff',
                  fontWeight: 700,
                }}
              >
                STUNNED
              </span>
            )}
            {status.weakenTurns > 0 && (
              <span
                style={{
                  fontSize: '10px',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  background: 'rgba(16, 185, 129, 0.22)',
                  border: '1px solid rgba(52, 211, 153, 0.55)',
                  color: '#a7f3d0',
                  fontWeight: 700,
                }}
              >
                WEAKENED ({status.weakenTurns}t)
              </span>
            )}
            {status.kineticStacks > 0 && (
              <span
                style={{
                  fontSize: '10px',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  background: 'rgba(139, 92, 246, 0.28)',
                  border: '1px solid rgba(167, 139, 250, 0.65)',
                  color: '#ddd6fe',
                  fontWeight: 700,
                }}
              >
                KINETIC x{status.kineticStacks}
              </span>
            )}
          </div>
        )}

        <div className="hp-bar-track">
          <div
            className={isHero ? 'hp-bar-fill-hero' : 'hp-bar-fill-enemy'}
            style={{ width: `${hpPercent}%` }}
          />
        </div>

        <div className="unit-stats-3">
          <div className="unit-stat-box">
            <strong style={{ color: '#fda4af' }}>HP</strong> {currentHp}
          </div>
          <div className="unit-stat-box">
            <strong style={{ color: '#fcd34d' }}>ATK</strong> {unit.atk}
          </div>
          <div className="unit-stat-box">
            <strong style={{ color: '#7dd3fc' }}>DEF</strong> {unit.def}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CombatArena() {const [isDuelOpen, setIsDuelOpen] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string>(HEROES[0].id);
  const [targetEnemyId, setTargetEnemyId] = useState<string>(ENEMIES[0].id);
  const [squadIds, setSquadIds] = useState<string[]>([
    'prime-sovereign',
    'galactic-guardian',
    'reality-weaver',
  ]);

  const [battle, setBattle] = useState<BattleState>(() => ({
    hpMap: buildInitialHpMap(),
    statusMap: buildInitialStatusMap(),
    energy: 5,
    maxEnergy: 10,
    turn: 1,
    lastSummary: createInitialSummary(),
    history: [],
  }));

 useEffect(() => {
    let active = true;
    const initMiniApp = async () => {
      try {
        await sdk.actions.ready();
      } catch {
        if (active) {
          // Running outside Mini App host
        }
      }
    };
    void initMiniApp();
    return () => {
      active = false;
    };
  }, []); const selectedUnit: Combatant =
    ALL_COMBATANTS.find((u) => u.id === selectedId) ?? HEROES[0];

  const activeSquad = HEROES.filter((h) => squadIds.includes(h.id));
  const aliveSquad = activeSquad.filter((h) => (battle.hpMap[h.id] ?? 0) > 0);
  const aliveEnemies = ENEMIES.filter((e) => (battle.hpMap[e.id] ?? 0) > 0);

  const currentTargetEnemy: Combatant =
    aliveEnemies.find((e) => e.id === targetEnemyId) ??
    aliveEnemies[0] ??
    ENEMIES[0];

  const activeHeroForAction =
    selectedUnit.faction === 'pleiadian' &&
    (battle.hpMap[selectedUnit.id] ?? 0) > 0
      ? selectedUnit
      : aliveSquad[0];

  const handleCardClick = (unit: Combatant) => {
    setSelectedId(unit.id);
    if (unit.faction === 'orion' && (battle.hpMap[unit.id] ?? 0) > 0) {
      setTargetEnemyId(unit.id);
    }
  };

  const handleToggleSquad = (heroId: string) => {
    setSquadIds((prev) => {
      if (prev.includes(heroId)) {
        return prev.length > 1 ? prev.filter((id) => id !== heroId) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), heroId];
      }
      return [...prev, heroId];
    });
  };

  const resetBattle = () => {
    setBattle({
      hpMap: buildInitialHpMap(),
      statusMap: buildInitialStatusMap(),
      energy: 5,
      maxEnergy: 10,
      turn: 1,
      lastSummary: createInitialSummary(),
      history: [],
    });
  };

  const handlePlayerAction = (useAbility: boolean) => {
    if (
      !activeHeroForAction ||
      aliveEnemies.length === 0 ||
      aliveSquad.length === 0
    ) {
      return;
    }

    const actor = activeHeroForAction;
    const target = currentTargetEnemy;

    if (useAbility && battle.energy < actor.energyCost) {
      setBattle((prev) => ({
        ...prev,
        lastSummary: {
          turnNumber: prev.turn,
          heroName: actor.name,
          enemyName: target.name,
          playerActionText: `Not enough energy for ${actor.activeAbility.name} (needs ${actor.energyCost} EN).`,
          enemyActionText: 'No counterattack (action did not execute).',
          outcomeText: 'Low Energy',
        },
      }));
      return;
    }

    const nextHpMap: Record<string, number> = { ...battle.hpMap };
    let nextStatusMap: Record<string, UnitStatus> = {};
    for (const [k, v] of Object.entries(battle.statusMap)) {
      nextStatusMap[k] = { ...v };
    }

    const actorStatus = nextStatusMap[actor.id] ?? emptyStatus();
    const targetStatus = nextStatusMap[target.id] ?? emptyStatus();

    let atkBonus = 1;
    if (actorStatus.empowerTurns > 0) atkBonus += 0.25;
    if (actorStatus.weakenTurns > 0) atkBonus -= 0.25;
    if (actor.id === 'void-brawler' && actorStatus.kineticStacks > 0) {
      atkBonus += actorStatus.kineticStacks * 0.12;
    }

    const targetDefMod =
      targetStatus.armorBreakTurns > 0 ? target.def * 0.6 : target.def;
    const enemyPassiveReduction =
      target.id === 'matrix-enforcer' ? 0.2 : 0;

    let bonusEnergyFromSkill = 0;
    let playerActionText = '';

    if (!useAbility) {
      const dmg = calcDamage(actor.atk * atkBonus, targetDefMod, {
        multiplier: 1,
        damageReduction: enemyPassiveReduction,
      });
      const res = applyDamageWithShield(target.id, dmg, nextHpMap, nextStatusMap);
      nextHpMap[target.id] = res.nextHp;
      nextStatusMap[target.id] = res.nextStatus;

      playerActionText = `${actor.name} strikes ${target.name} for ${dmg} DMG${
        res.nextHp === 0 ? ' [KO]' : ''
      }.`;
    } else {
      const effect = actor.activeAbility.effect;

      switch (effect) {
        case 'sovereign_light': {
          const dmg = calcDamage(actor.atk * atkBonus, targetDefMod, {
            multiplier: 1.25,
            damageReduction: enemyPassiveReduction,
          });
          const res = applyDamageWithShield(
            target.id,
            dmg,
            nextHpMap,
            nextStatusMap
          );
          nextHpMap[target.id] = res.nextHp;
          nextStatusMap[target.id] = res.nextStatus;

          for (const ally of aliveSquad) {
            const heal = Math.round(actor.atk * 0.45);
            nextHpMap[ally.id] = Math.min(
              ally.maxHp,
              (nextHpMap[ally.id] ?? 0) + heal
            );
            nextStatusMap[ally.id] = {
              ...(nextStatusMap[ally.id] ?? emptyStatus()),
              empowerTurns: 2,
            };
          }

          playerActionText = `${actor.name} casts Stream of Pure Light -> ${dmg} DMG to ${target.name}, heals squad & grants +25% ATK (2t)${
            res.nextHp === 0 ? ' [KO]' : ''
          }.`;
          break;
        }

        case 'team_shield': {
          const dmg = calcDamage(actor.atk * atkBonus, targetDefMod, {
            multiplier: 0.9,
            damageReduction: enemyPassiveReduction,
          });
          const res = applyDamageWithShield(
            target.id,
            dmg,
            nextHpMap,
            nextStatusMap
          );
          nextHpMap[target.id] = res.nextHp;
          nextStatusMap[target.id] = res.nextStatus;

          for (const ally of aliveSquad) {
            const st = nextStatusMap[ally.id] ?? emptyStatus();
            nextStatusMap[ally.id] = {
              ...st,
              shield: st.shield + 260,
            };
          }

          playerActionText = `${actor.name} activates Nebula Barrier (+260 Shield to all allies) & deals ${dmg} DMG to ${target.name}.`;
          break;
        }

        case 'gravity_punch': {
          const kineticMult = 1.45 + actorStatus.kineticStacks * 0.2;
          const dmg = calcDamage(actor.atk * atkBonus, targetDefMod, {
            multiplier: kineticMult,
            ignoreDefRatio: 0.45,
            damageReduction: enemyPassiveReduction,
          });
          const res = applyDamageWithShield(
            target.id,
            dmg,
            nextHpMap,
            nextStatusMap
          );
          nextHpMap[target.id] = res.nextHp;
          nextStatusMap[target.id] = res.nextStatus;
          nextStatusMap[actor.id] = {
            ...actorStatus,
            kineticStacks: 0,
          };

          playerActionText = `${actor.name} lands Gravity Punch (armor-piercing) -> ${dmg} DMG to ${target.name}${
            res.nextHp === 0 ? ' [KO]' : ''
          }.`;
          break;
        }

        case 'reality_shift': {
          const dmg = calcDamage(actor.atk * atkBonus, targetDefMod, {
            multiplier: 1.2,
            damageReduction: enemyPassiveReduction,
          });
          const res = applyDamageWithShield(
            target.id,
            dmg,
            nextHpMap,
            nextStatusMap
          );
          nextHpMap[target.id] = res.nextHp;
          nextStatusMap[target.id] = {
            ...res.nextStatus,
            stunTurns: res.nextHp > 0 ? 1 : 0,
          };

          playerActionText = `${actor.name} weaves Reality Shift -> ${dmg} DMG & STUNS ${target.name} for 1 turn${
            res.nextHp === 0 ? ' [KO]' : ''
          }.`;
          break;
        }

        case 'stellar_barrier': {
          const wounded = [...aliveSquad].sort(
            (a, b) => (nextHpMap[a.id] ?? 0) - (nextHpMap[b.id] ?? 0)
          )[0];
          if (wounded) {
            const st = nextStatusMap[wounded.id] ?? emptyStatus();
            nextStatusMap[wounded.id] = {
              ...st,
              shield: st.shield + 320,
            };
          }

          const dmg = calcDamage(actor.atk * atkBonus, targetDefMod, {
            multiplier: 1.2,
            damageReduction: enemyPassiveReduction,
          });
          const res = applyDamageWithShield(
            target.id,
            dmg,
            nextHpMap,
            nextStatusMap
          );
          nextHpMap[target.id] = res.nextHp;
          nextStatusMap[target.id] = res.nextStatus;

          playerActionText = `${actor.name} casts Stellar Barrier (+320 Shield on ${
            wounded?.name ?? actor.name
          }) & deals ${dmg} DMG to ${target.name}.`;
          break;
        }

        case 'temporal_rewind': {
          const wounded = [...aliveSquad].sort(
            (a, b) => (nextHpMap[a.id] ?? 0) - (nextHpMap[b.id] ?? 0)
          )[0];
          const heal = Math.round(actor.atk * 1.4);
          if (wounded) {
            nextHpMap[wounded.id] = Math.min(
              wounded.maxHp,
              (nextHpMap[wounded.id] ?? 0) + heal
            );
          }
          for (const ally of aliveSquad) {
            nextStatusMap[ally.id] = {
              ...(nextStatusMap[ally.id] ?? emptyStatus()),
              weakenTurns: 0,
              armorBreakTurns: 0,
            };
          }
          bonusEnergyFromSkill = 1;

          playerActionText = `${actor.name} activates Temporal Rewind -> restores +${heal} HP to ${
            wounded?.name ?? actor.name
          }, cleanses debuffs & grants +1 EN.`;
          break;
        }

        case 'holographic_grid': {
          const dmg = calcDamage(actor.atk * atkBonus, targetDefMod, {
            multiplier: 1.2,
            damageReduction: enemyPassiveReduction,
          });
          const res = applyDamageWithShield(
            target.id,
            dmg,
            nextHpMap,
            nextStatusMap
          );
          nextHpMap[target.id] = res.nextHp;
          nextStatusMap[target.id] = {
            ...res.nextStatus,
            armorBreakTurns: res.nextHp > 0 ? 2 : 0,
          };

          playerActionText = `${actor.name} deploys Holographic Grid -> ${dmg} DMG & inflicts Armor Break (-40% DEF, 2t) on ${target.name}${
            res.nextHp === 0 ? ' [KO]' : ''
          }.`;
          break;
        }

        default: {
          const dmg = calcDamage(actor.atk * atkBonus, targetDefMod, {
            multiplier: 1.4,
            damageReduction: enemyPassiveReduction,
          });
          const res = applyDamageWithShield(
            target.id,
            dmg,
            nextHpMap,
            nextStatusMap
          );
          nextHpMap[target.id] = res.nextHp;
          nextStatusMap[target.id] = res.nextStatus;
          playerActionText = `${actor.name} uses ${actor.activeAbility.name} -> ${dmg} DMG to ${target.name}.`;
        }
      }
    }

    const survivingEnemies = ENEMIES.filter(
      (e) => (nextHpMap[e.id] ?? 0) > 0
    );
    const survivingHeroes = activeSquad.filter(
      (h) => (nextHpMap[h.id] ?? 0) > 0
    );

    let enemyActionText = 'All Orion targets defeated!';
    let outcomeText = 'Pleiadian Victory';
    let counterActorName = target.name;

    if (survivingEnemies.length > 0 && survivingHeroes.length > 0) {
      const counterAttacker =
        survivingEnemies[battle.turn % survivingEnemies.length];
      counterActorName = counterAttacker.name;
      const attackerStatus = nextStatusMap[counterAttacker.id] ?? emptyStatus();

      if (attackerStatus.stunTurns > 0) {
        enemyActionText = `${counterAttacker.name} is STUNNED by Reality Shift and skips its counterattack!`;
      } else {
        const useEnemySkill = battle.turn % 2 === 0;

        if (
          useEnemySkill &&
          (counterAttacker.activeAbility.effect === 'matrix_pulse' ||
            counterAttacker.activeAbility.effect === 'aether_storm')
        ) {
          const aoeDetails: string[] = [];
          for (const hero of survivingHeroes) {
            const hStatus = nextStatusMap[hero.id] ?? emptyStatus();
            const isWeakened =
              hStatus.weakenTurns > 0 || hStatus.armorBreakTurns > 0;
            const voidSenseBonus =
              counterAttacker.id === 'cyber-inquisitor' && isWeakened
                ? 1.2
                : 1;

            const rawAoe = calcDamage(
              counterAttacker.atk * voidSenseBonus,
              hero.def,
              { multiplier: 0.72 }
            );
            const res = applyDamageWithShield(
              hero.id,
              rawAoe,
              nextHpMap,
              nextStatusMap
            );
            nextHpMap[hero.id] = res.nextHp;
            nextStatusMap[hero.id] = res.nextStatus;
            aoeDetails.push(
              `${hero.name} -${res.hpLost} HP${
                res.absorbed > 0 ? ` (${res.absorbed} blocked)` : ''
              }`
            );
          }

          enemyActionText = `${counterAttacker.name} unleashes ${
            counterAttacker.activeAbility.name
          } (AoE): ${aoeDetails.join(', ')}.`;
        } else {
          const guardianTarget = survivingHeroes.find(
            (h) =>
              h.id === 'galactic-guardian' &&
              (nextStatusMap[h.id]?.shield ?? 0) > 0
          );
          const counterDefender =
            guardianTarget ??
            survivingHeroes[Math.floor(Math.random() * survivingHeroes.length)];

          const dmgToHero = calcDamage(
            counterAttacker.atk,
            counterDefender.def,
            { multiplier: 1 }
          );
          const res = applyDamageWithShield(
            counterDefender.id,
            dmgToHero,
            nextHpMap,
            nextStatusMap
          );
          nextHpMap[counterDefender.id] = res.nextHp;
          nextStatusMap[counterDefender.id] = res.nextStatus;

          if (
            useEnemySkill &&
            counterAttacker.activeAbility.effect === 'orion_shroud' &&
            res.nextHp > 0
          ) {
            nextStatusMap[counterDefender.id] = {
              ...nextStatusMap[counterDefender.id],
              weakenTurns: 1,
            };
            enemyActionText = `${counterAttacker.name} uses Aetheric Shroud on ${counterDefender.name} (-${res.hpLost} HP, ${res.absorbed} shielded) & weakens ATK for 1t.`;
          } else {
            enemyActionText = `${counterAttacker.name} counters ${
              counterDefender.name
            } for ${dmgToHero} DMG (${res.hpLost} HP lost${
              res.absorbed > 0 ? `, ${res.absorbed} shielded` : ''
            })${res.nextHp === 0 ? ' [KO]' : ''}.`;
          }
        }
      }

      const heroesLeftAfterCounter = activeSquad.filter(
        (h) => (nextHpMap[h.id] ?? 0) > 0
      );
      outcomeText =
        heroesLeftAfterCounter.length === 0
          ? 'Orion Victory'
          : `Turn ${battle.turn} Complete`;
    }

    nextStatusMap = tickStatuses(nextStatusMap);

    const hasEnergySynergy = survivingHeroes.some(
      (h) => h.id === 'reality-weaver' || h.id === 'star-guardian'
    );
    const energyRegen = (hasEnergySynergy ? 3 : 2) + bonusEnergyFromSkill;

    const energyAfterCost = useAbility
      ? battle.energy - actor.energyCost
      : battle.energy;
    const nextEnergy = Math.min(
      battle.maxEnergy,
      Math.max(0, energyAfterCost) + energyRegen
    );

    const summary: TurnSummary = {
      turnNumber: battle.turn,
      heroName: actor.name,
      enemyName: `${target.name} / ${counterActorName}`,
      playerActionText,
      enemyActionText,
      outcomeText,
    };

    setBattle((prev) => ({
      hpMap: nextHpMap,
      statusMap: nextStatusMap,
      energy: nextEnergy,
      maxEnergy: prev.maxEnergy,
      turn: prev.turn + 1,
      lastSummary: summary,
      history: [summary, ...prev.history].slice(0, 6),
    }));
  };

  return (
    <div
      className="arena-root"
      style={{ backgroundImage: `url("${ARENA_BACKGROUND}")` }}
    >
      <div className="arena-overlay">
        <div className="arena-container">
          <header className="arena-header">
            <div>
              <p className="arena-subtitle">
                Pleiadian Realm - Base Tactical Prototype
              </p>
              <h1 className="arena-title">Nebula Combat Arena</h1>
            </div>

            <div className="arena-badges">
              <span className="arena-badge-cyan">Turn {battle.turn}</span>
              <span className="arena-badge-purple">
                Energy: {battle.energy} / {battle.maxEnergy}
              </span>
             <button
  type="button"
  onClick={resetBattle}
  className="unit-squad-btn unit-squad-btn-idle"
  style={{ padding: '7px 14px', fontSize: '12px' }}
>
  Reset Battle
</button>
<button
  type="button"
  onClick={() => setIsDuelOpen(true)}
  className="unit-squad-btn unit-squad-btn-active"
  style={{ padding: '7px 14px', fontSize: '12px' }}
>
  Open Duel
</button>
             

              <Wallet>
                <ConnectWallet>
                  <Avatar className="h-6 w-6" />
                  <Name />
                </ConnectWallet>
                <WalletDropdown>
                  <Identity className="px-4 pt-3 pb-2" hasCopyAddressOnClick>
                    <Avatar />
                    <Name />
                    <Address />
                    <EthBalance />
                  </Identity>
                  <WalletDropdownLink
                    icon="wallet"
                    href="https://keys.coinbase.com"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Wallet
                  </WalletDropdownLink>
                  <WalletDropdownDisconnect />
                </WalletDropdown>
              </Wallet>
            </div>
          </header>

          <div className="arena-main-grid">
            <section className="arena-panel">
              <div>
                <div className="arena-section-head">
                  <h2 className="arena-section-title-rose">
                    Orion Forces · Target: {currentTargetEnemy.name}
                  </h2>
                  <span className="arena-hint">
                    Click an enemy card to set target
                  </span>
                </div>
                <div className="arena-grid-3">
                  {ENEMIES.map((enemy) => (
                    <UnitCard
                      key={enemy.id}
                      unit={enemy}
                      currentHp={battle.hpMap[enemy.id] ?? enemy.maxHp}
                      status={battle.statusMap[enemy.id] ?? emptyStatus()}
                      isSelected={selectedId === enemy.id}
                      isTarget={
                        currentTargetEnemy.id === enemy.id &&
                        (battle.hpMap[enemy.id] ?? 0) > 0
                      }
                      onSelect={() => handleCardClick(enemy)}
                    />
                  ))}
                </div>
              </div>

              <div className="arena-divider" />

              <div>
                <div className="arena-section-head">
                  <h2 className="arena-section-title-cyan">
                    Active Pleiadian Squad ({aliveSquad.length}/{activeSquad.length} Alive)
                  </h2>
                  <span className="arena-hint">
                    Click a hero to act or inspect
                  </span>
                </div>
                <div className="arena-grid-3">
                  {activeSquad.map((hero) => (
                    <UnitCard
                      key={hero.id}
                      unit={hero}
                      currentHp={battle.hpMap[hero.id] ?? hero.maxHp}
                      status={battle.statusMap[hero.id] ?? emptyStatus()}
                      isSelected={selectedId === hero.id}
                      inSquad
                      onSelect={() => handleCardClick(hero)}
                      onToggleSquad={() => handleToggleSquad(hero.id)}
                    />
                  ))}
                </div>

                {activeHeroForAction &&
                  aliveEnemies.length > 0 &&
                  aliveSquad.length > 0 && (
                    <div
                      style={{
                        marginTop: '16px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '10px',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: 'rgba(15, 23, 42, 0.88)',
                        padding: '12px 14px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255,255,255,0.16)',
                      }}
                    >
                      <div style={{ fontSize: '12px' }}>
                        <strong>{activeHeroForAction.name}</strong> targets{' '}
                        <span style={{ color: '#fda4af', fontWeight: 600 }}>
                          {currentTargetEnemy.name}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => handlePlayerAction(false)}
                          className="unit-squad-btn unit-squad-btn-active"
                          style={{ padding: '8px 14px', fontSize: '12px' }}
                        >
                          Basic Attack
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePlayerAction(true)}
                          className="unit-squad-btn unit-squad-btn-idle"
                          style={{
                            padding: '8px 14px',
                            fontSize: '12px',
                            border: '1px solid rgba(251,191,36,0.55)',
                            color: '#fcd34d',
                          }}
                        >
                          {activeHeroForAction.activeAbility.name} (
                          {activeHeroForAction.energyCost} EN)
                        </button>
                      </div>
                    </div>
                  )}

                {battle.history.length > 0 && (
                  <div
                    style={{
                      marginTop: '14px',
                      background: 'rgba(2, 6, 23, 0.82)',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '12px',
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '10px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em',
                        color: '#94a3b8',
                        fontWeight: 700,
                      }}
                    >
                      Turn History (Chronological per Turn)
                    </div>
                    {battle.history.map((item) => (
                      <div
                        key={item.turnNumber}
                        style={{
                          fontSize: '12px',
                          borderLeft: '2px solid rgba(34,211,238,0.5)',
                          paddingLeft: '10px',
                        }}
                      >
                        <div style={{ fontWeight: 700, color: '#67e8f9' }}>
                          Turn {item.turnNumber} · {item.outcomeText}
                        </div>
                        <div style={{ color: '#e2e8f0' }}>
                          1. {item.playerActionText}
                        </div>
                        <div style={{ color: '#fda4af' }}>
                          2. {item.enemyActionText}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <aside className="arena-panel">
              <div className="event-score-box">
                <div className="event-score-header">
                  <h3 className="event-score-title">
                    Battle Event &amp; Score
                  </h3>
                  <span className="unit-energy">
                    {battle.lastSummary.outcomeText}
                  </span>
                </div>

                <div className="scoreboard-grid">
                  <div className="score-pill-hero">
                    <div style={{ fontSize: '10px', color: '#a5f3fc' }}>
                      PLEIADIANS ALIVE
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 700 }}>
                      {aliveSquad.length} / {activeSquad.length}
                    </div>
                  </div>
                  <div className="score-pill-enemy">
                    <div style={{ fontSize: '10px', color: '#fecdd3' }}>
                      ORION ALIVE
                    </div>
                    <div style={{ fontSize: '16px', fontWeight: 700 }}>
                      {aliveEnemies.length} / {ENEMIES.length}
                    </div>
                  </div>
                </div>

                <div className="matchup-line">
                  {battle.lastSummary.turnNumber > 0
                    ? `Turn ${battle.lastSummary.turnNumber}: ${battle.lastSummary.heroName} ↔ ${battle.lastSummary.enemyName}`
                    : `Matchup: ${activeHeroForAction?.name ?? HEROES[0].name} vs ${currentTargetEnemy.name}`}
                </div>

                <div className="event-detail-list">
                  <div>
                    <strong style={{ color: '#67e8f9' }}>You:</strong>{' '}
                    {battle.lastSummary.playerActionText}
                  </div>
                  <div>
                    <strong style={{ color: '#fda4af' }}>Enemy:</strong>{' '}
                    {battle.lastSummary.enemyActionText}
                  </div>
                </div>
              </div>

              <div className="arena-divider" />

              <div className="inspector-top">
                <div>
                  <span
                    className={
                      selectedUnit.faction === 'pleiadian'
                        ? 'unit-tag-hero'
                        : 'unit-tag-enemy'
                    }
                  >
                    {selectedUnit.factionLabel}
                  </span>
                  <h3 className="inspector-name">{selectedUnit.name}</h3>
                  <p className="inspector-class">{selectedUnit.unitClass}</p>
                </div>

                <div className="inspector-energy-box">
                  <div style={{ fontSize: '10px', color: '#fde68a' }}>
                    ENERGY
                  </div>
                  <div
                    style={{
                      fontSize: '16px',
                      fontWeight: 700,
                      color: '#fcd34d',
                    }}
                  >
                    {selectedUnit.energyCost}
                  </div>
                </div>
              </div>

              <img
                src={selectedUnit.image}
                alt={selectedUnit.name}
                className="inspector-portrait"
              />

              <div className="unit-stats-3">
                <div className="unit-stat-box" style={{ padding: '8px 4px' }}>
                  <div style={{ fontSize: '11px', color: '#fda4af' }}>HP</div>
                  <div style={{ fontSize: '14px', fontWeight: 700 }}>
                    {battle.hpMap[selectedUnit.id] ?? selectedUnit.hp} /{' '}
                    {selectedUnit.maxHp}
                  </div>
                </div>
                <div className="unit-stat-box" style={{ padding: '8px 4px' }}>
                  <div style={{ fontSize: '11px', color: '#fcd34d' }}>ATK</div>
                  <div style={{ fontSize: '14px', fontWeight: 700 }}>
                    {selectedUnit.atk}
                  </div>
                </div>
                <div className="unit-stat-box" style={{ padding: '8px 4px' }}>
                  <div style={{ fontSize: '11px', color: '#7dd3fc' }}>DEF</div>
                  <div style={{ fontSize: '14px', fontWeight: 700 }}>
                    {selectedUnit.def}
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div className="ability-active-box">
                  <div className="ability-title-cyan">
                    Active - {selectedUnit.activeAbility.name}
                  </div>
                  <p className="ability-desc">
                    {selectedUnit.activeAbility.description}
                  </p>
                </div>

                <div className="ability-passive-box">
                  <div className="ability-title-purple">
                    Passive - {selectedUnit.passiveAbility.name}
                  </div>
                  <p className="ability-desc">
                    {selectedUnit.passiveAbility.description}
                  </p>
                </div>
              </div>

              {selectedUnit.lore && (
                <p className="inspector-lore">{selectedUnit.lore}</p>
              )}

              {selectedUnit.tags && selectedUnit.tags.length > 0 && (
                <div className="inspector-tags">
                  {selectedUnit.tags.map((tag) => (
                    <span key={tag} className="inspector-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </aside>
          </div>

          <section className="arena-panel">
            <div className="arena-section-head">
              <h2 className="arena-section-title-white">
                Full Pleiadian Roster (7 Heroes)
              </h2>
              <span className="arena-hint">
                Click &quot;+ Add&quot; to build your 3-hero squad
              </span>
            </div>
            <div className="arena-grid-7">
              {HEROES.map((hero) => (
                <UnitCard
                  key={hero.id}
                  unit={hero}
                  currentHp={battle.hpMap[hero.id] ?? hero.maxHp}
                  status={battle.statusMap[hero.id] ?? emptyStatus()}
                  isSelected={selectedId === hero.id}
                  inSquad={squadIds.includes(hero.id)}
                  onSelect={() => handleCardClick(hero)}
                  onToggleSquad={() => handleToggleSquad(hero.id)}
                />
              ))}
            </div>
          </section>
        </div>
      </div>
<DuelModal
        isOpen={isDuelOpen}
        hero={HEROES.find((h) => h.id === selectedId) ?? HEROES[0]}
        enemy={{
  id: 'orion-duel-rival',
  name: 'Orion Cyber-Inquisitor',
  faction: 'orion',
  factionLabel: 'Orion',
  unitClass: 'Aether High Priest',
  hp: 920,
  maxHp: 920,
  atk: 265,
  def: 165,
  energyCost: 3,
  image: '/assets/enemies/cyber-inquisitor.webp.webp',
  activeAbility: {
    name: 'Aether Storm',
    description: 'Unleashes a disruptive cosmic surge against the rival.',
    effect: 'orion_shroud',
  },
  passiveAbility: {
    name: 'Void Resilience',
    description: 'Hardens outer carapace against incoming strikes.',
  },
}}
        onClose={() => setIsDuelOpen(false)}
      />
    </div>
  );
}
      