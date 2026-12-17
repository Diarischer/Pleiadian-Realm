'use client';

import React, { useEffect, useRef, useState } from 'react';
import { parseUnits } from 'viem';
import { Attribution } from 'ox/erc8021';
import {
  useAccount,
  useChainId,
  useReadContract,
  useSwitchChain,
  useWaitForTransactionReceipt,
  useWriteContract,
} from 'wagmi';
import './DuelModal.css';
import { Combatant } from '../data/roster';
import { duelSound } from './duelSound';
import {
  BASE_MAINNET_CHAIN_ID,
  CONTRACTS,
  DUEL_ESCROW_ABI,
  ERC20_ABI,
  ZERO_ADDRESS,
} from '../../config/contracts';

const BUILDER_CODE =
  process.env.NEXT_PUBLIC_BUILDER_CODE ?? 'bc_bbuar1y1';

const BUILDER_DATA_SUFFIX = Attribution.toDataSuffix({
  codes: [BUILDER_CODE],
});

interface DuelModalProps {
  isOpen: boolean;
  hero: Combatant;
  enemy: Combatant;
  onClose: () => void;
}

interface FighterRuntime {
  hp: number;
  maxHp: number;
  shield: number;
  empowerTurns: number;
  armorBreakTurns: number;
  stunTurns: number;
  weakenTurns: number;
  score: number;
}

type AnimKind = 'none' | 'lunge-right' | 'lunge-left' | 'hit-shake' | 'flash-buff';

function createFighterState(unit: Combatant): FighterRuntime {
  return {
    hp: unit.maxHp,
    maxHp: unit.maxHp,
    shield: 0,
    empowerTurns: 0,
    armorBreakTurns: 0,
    stunTurns: 0,
    weakenTurns: 0,
    score: 0,
  };
}

function computeDuelDamage(
  rawAtk: number,
  rawDef: number,
  mult: number,
  ignoreDefRatio = 0
): number {
  const effectiveDef = Math.max(0, rawDef * (1 - ignoreDefRatio));
  const mitigation = 100 / (100 + effectiveDef * 0.45);
  return Math.max(25, Math.round(rawAtk * mitigation * mult));
}

export default function DuelModal({
  isOpen,
  hero,
  enemy,
  onClose,
}: DuelModalProps) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChainAsync, isPending: isSwitchingChain } = useSwitchChain();
  const { writeContractAsync, isPending: isWriting } = useWriteContract();

  const [txHash, setTxHash] = useState<`0x${string}` | undefined>(undefined);
  const [txStatusMsg, setTxStatusMsg] = useState<string>('');
  const [joinDuelIdInput, setJoinDuelIdInput] = useState<string>('');
  const [createdDuelId, setCreatedDuelId] = useState<string | null>(null);

  const { isLoading: isConfirmingTx, isSuccess: isTxConfirmed } =
    useWaitForTransactionReceipt({
      hash: txHash,
      chainId: BASE_MAINNET_CHAIN_ID,
    });

  const { data: tokenDecimalsData } = useReadContract({
    address: CONTRACTS.AMGD_TOKEN,
    abi: ERC20_ABI,
    functionName: 'decimals',
    chainId: BASE_MAINNET_CHAIN_ID,
    query: { enabled: isOpen },
  });

  const { data: nextDuelIdData, refetch: refetchNextDuelId } = useReadContract({
    address: CONTRACTS.DUEL_ESCROW,
    abi: DUEL_ESCROW_ABI,
    functionName: 'nextDuelId',
    chainId: BASE_MAINNET_CHAIN_ID,
    query: { enabled: isOpen },
  });

  const { data: allowanceData, refetch: refetchAllowance } = useReadContract({
    address: CONTRACTS.AMGD_TOKEN,
    abi: ERC20_ABI,
    functionName: 'allowance',
    args: address ? [address, CONTRACTS.DUEL_ESCROW] : undefined,
    chainId: BASE_MAINNET_CHAIN_ID,
    query: { enabled: Boolean(isOpen && address) },
  });

  const tokenDecimals = Number(tokenDecimalsData ?? 18);

  const [stakeAmgd, setStakeAmgd] = useState<number>(100);
  const [energy, setEnergy] = useState<number>(5);
  const maxEnergy = 10;
  const [round, setRound] = useState<number>(1);
  const [pState, setPState] = useState<FighterRuntime>(() =>
    createFighterState(hero)
  );
  const [eState, setEState] = useState<FighterRuntime>(() =>
    createFighterState(enemy)
  );

  const [heroAnim, setHeroAnim] = useState<AnimKind>('none');
  const [enemyAnim, setEnemyAnim] = useState<AnimKind>('none');
  const [strikeFlash, setStrikeFlash] = useState<'none' | 'hero' | 'enemy'>('none');
  const [isAnimating, setIsAnimating] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(duelSound.muted);
  const [heroPopup, setHeroPopup] = useState<{ id: number; text: string } | null>(
    null
  );
  const [enemyPopup, setEnemyPopup] = useState<{ id: number; text: string } | null>(
    null
  );

  const [heroLastAction, setHeroLastAction] = useState<string>(
    'Awaiting first command.'
  );
  const [enemyLastAction, setEnemyLastAction] = useState<string>(
    'Orion opponent locked in.'
  );
  const [duelStatusText, setDuelStatusText] = useState<string>(
    'Duel Active'
  );

  const timersRef = useRef<number[]>([]);

  const clearScheduledTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const schedule = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const resetDuel = (nextHero: Combatant = hero, nextEnemy: Combatant = enemy) => {
    clearScheduledTimers();
    setIsAnimating(false);
    setStrikeFlash('none');
    setEnergy(5);
    setRound(1);
    setPState(createFighterState(nextHero));
    setEState(createFighterState(nextEnemy));
    setHeroAnim('none');
    setEnemyAnim('none');
    setHeroPopup(null);
    setEnemyPopup(null);
    setHeroLastAction('Awaiting first command.');
    setEnemyLastAction('Orion opponent locked in.');
    setDuelStatusText('Duel Active');
  };

  useEffect(() => {
    if (isOpen) {
      resetDuel(hero, enemy);
    }
    return () => clearScheduledTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, hero.id, enemy.id]);

  useEffect(() => {
    if (isTxConfirmed) {
      setTxStatusMsg('Transaction confirmed on Base Mainnet.');
      refetchAllowance();
      refetchNextDuelId();
    }
  }, [isTxConfirmed, refetchAllowance, refetchNextDuelId]);

  if (!isOpen) return null;

  const toggleMute = () => {
    const next = !muted;
    duelSound.muted = next;
    setMuted(next);
  };

  const ensureBaseMainnet = async () => {
    if (chainId !== BASE_MAINNET_CHAIN_ID) {
      setTxStatusMsg('Switching network to Base Mainnet...');
      await switchChainAsync({ chainId: BASE_MAINNET_CHAIN_ID });
    }
  };

  const validStake = Math.max(0, Number.isFinite(stakeAmgd) ? stakeAmgd : 0);
  const stakeWei =
    validStake > 0 ? parseUnits(String(validStake), tokenDecimals) : BigInt(0);
  const hasEnoughAllowance =
    typeof allowanceData === 'bigint' && stakeWei > BigInt(0)
      ? allowanceData >= stakeWei
      : false;

  const handleApproveStake = async () => {
    try {
      if (!isConnected || !address) {
        setTxStatusMsg('Connect wallet first.');
        return;
      }
      if (stakeWei <= BigInt(0)) {
        setTxStatusMsg('Enter a stake greater than 0 $AMGD.');
        return;
      }
      await ensureBaseMainnet();
      setTxStatusMsg('Confirming $AMGD approve in wallet...');
      const hash = await writeContractAsync({
        address: CONTRACTS.AMGD_TOKEN,
        abi: ERC20_ABI,
        functionName: 'approve',
        args: [CONTRACTS.DUEL_ESCROW, stakeWei],
        chainId: BASE_MAINNET_CHAIN_ID,
        dataSuffix: BUILDER_DATA_SUFFIX,
      });
      setTxHash(hash);
      setTxStatusMsg('Approve sent. Waiting for confirmation...');
    } catch (err) {
      setTxStatusMsg(
        err instanceof Error ? err.message : 'Approve transaction failed.'
      );
    }
  };

  const handleCreateOnchainDuel = async () => {
    try {
      if (!isConnected || !address) {
        setTxStatusMsg('Connect wallet first.');
        return;
      }
      if (stakeWei <= BigInt(0)) {
        setTxStatusMsg('Enter a stake greater than 0 $AMGD.');
        return;
      }
      await ensureBaseMainnet();
      const predictedId =
        typeof nextDuelIdData === 'bigint' ? nextDuelIdData.toString() : null;

      setTxStatusMsg('Creating duel in AmgdDuelEscrow...');
      const hash = await writeContractAsync({
        address: CONTRACTS.DUEL_ESCROW,
        abi: DUEL_ESCROW_ABI,
        functionName: 'createDuel',
        args: [stakeWei, ZERO_ADDRESS],
        chainId: BASE_MAINNET_CHAIN_ID,
        dataSuffix: BUILDER_DATA_SUFFIX,
      });
      setTxHash(hash);
      if (predictedId) {
        setCreatedDuelId(predictedId);
      }
      setTxStatusMsg(
        predictedId
          ? `Create duel sent (Duel #${predictedId}). Waiting for confirmation...`
          : 'Create duel sent. Waiting for confirmation...'
      );
    } catch (err) {
      setTxStatusMsg(
        err instanceof Error ? err.message : 'Failed to create duel.'
      );
    }
  };

  const handleJoinOnchainDuel = async () => {
    try {
      if (!isConnected || !address) {
        setTxStatusMsg('Connect wallet first.');
        return;
      }
      const trimmed = joinDuelIdInput.trim();
      if (!/^\d+$/.test(trimmed)) {
        setTxStatusMsg('Enter a valid numeric Duel ID to join.');
        return;
      }
      await ensureBaseMainnet();
      setTxStatusMsg(`Joining Duel #${trimmed}...`);
      const hash = await writeContractAsync({
        address: CONTRACTS.DUEL_ESCROW,
        abi: DUEL_ESCROW_ABI,
        functionName: 'joinDuel',
        args: [BigInt(trimmed)],
        chainId: BASE_MAINNET_CHAIN_ID,
        dataSuffix: BUILDER_DATA_SUFFIX,
      });
      setTxHash(hash);
      setTxStatusMsg(`Join Duel #${trimmed} sent. Waiting for confirmation...`);
    } catch (err) {
      setTxStatusMsg(
        err instanceof Error ? err.message : 'Failed to join duel.'
      );
    }
  };

  const triggerAnim = (
    target: 'hero' | 'enemy',
    kind: AnimKind,
    popupText?: string
  ) => {
    if (target === 'hero') {
      setHeroAnim('none');
      requestAnimationFrame(() => setHeroAnim(kind));
      schedule(() => setHeroAnim('none'), 800);
      if (popupText) {
        setHeroPopup({ id: Date.now() + Math.random(), text: popupText });
      }
    } else {
      setEnemyAnim('none');
      requestAnimationFrame(() => setEnemyAnim(kind));
      schedule(() => setEnemyAnim('none'), 800);
      if (popupText) {
        setEnemyPopup({ id: Date.now() + Math.random(), text: popupText });
      }
    }
  };

  const triggerFlash = (side: 'hero' | 'enemy') => {
    setStrikeFlash('none');
    requestAnimationFrame(() => setStrikeFlash(side));
    schedule(() => setStrikeFlash('none'), 500);
  };

  const isPleiadianWinner = eState.hp <= 0 && pState.hp > 0;
  const isOrionWinner = pState.hp <= 0 && eState.hp > 0;
  const isFinished = isPleiadianWinner || isOrionWinner;

  const totalPot = validStake * 2;
  const winnerPayout = Math.round(totalPot * 0.9);
  const burnOrTreasury = Math.max(0, totalPot - winnerPayout);
  const isTxBusy = isWriting || isConfirmingTx || isSwitchingChain;

  const handleDuelTurn = (useSkill: boolean) => {
    if (isFinished || isAnimating) return;

    if (useSkill && energy < hero.energyCost) {
      setHeroLastAction(
        `Not enough energy for ${hero.activeAbility.name} (${hero.energyCost} EN required).`
      );
      return;
    }

    setIsAnimating(true);

    let nextP: FighterRuntime = { ...pState };
    let nextE: FighterRuntime = { ...eState };
    let nextEnergy = useSkill ? energy - hero.energyCost : energy;
    const heroFirst = Math.random() < 0.5;

    const executeHeroMove = () => {
      const pAtkMult =
        (nextP.empowerTurns > 0 ? 1.25 : 1) *
        (nextP.weakenTurns > 0 ? 0.75 : 1);
      const eDefEffective =
        nextE.armorBreakTurns > 0 ? enemy.def * 0.6 : enemy.def;

      let heroMsg = '';
      triggerFlash('hero');

      if (!useSkill) {
        duelSound.playBasicStrike(false);
        const dmg = computeDuelDamage(
          hero.atk * pAtkMult,
          eDefEffective,
          1.05
        );
        const absorbed = Math.min(nextE.shield, dmg);
        nextE.shield -= absorbed;
        const hpLoss = Math.max(0, dmg - absorbed);
        nextE.hp = Math.max(0, nextE.hp - hpLoss);
        nextP.score += dmg;

        if (hpLoss > 0) duelSound.playHitImpact();
        triggerAnim('hero', 'lunge-right');
        triggerAnim('enemy', 'hit-shake', `-${hpLoss} HP`);
        heroMsg = `Basic strike hits ${enemy.name} for ${dmg} DMG (${hpLoss} HP lost${
          absorbed > 0 ? `, ${absorbed} shielded` : ''
        }).`;
      } else {
        const eff = hero.activeAbility.effect;
        duelSound.playSkillCast(
          eff === 'team_shield' ||
            eff === 'stellar_barrier' ||
            eff === 'temporal_rewind'
        );

        if (eff === 'team_shield' || eff === 'stellar_barrier') {
          nextP.shield += 280;
          const dmg = computeDuelDamage(
            hero.atk * pAtkMult,
            eDefEffective,
            1.0
          );
          const absorbed = Math.min(nextE.shield, dmg);
          nextE.shield -= absorbed;
          const hpLoss = Math.max(0, dmg - absorbed);
          nextE.hp = Math.max(0, nextE.hp - hpLoss);
          nextP.score += dmg + 120;

          if (hpLoss > 0) duelSound.playHitImpact();
          triggerAnim('hero', 'flash-buff', '+280 SHIELD');
          triggerAnim('enemy', 'hit-shake', `-${hpLoss} HP`);
          heroMsg = `${hero.activeAbility.name} grants +280 Shield & deals ${dmg} DMG.`;
        } else if (eff === 'reality_shift') {
          const dmg = computeDuelDamage(
            hero.atk * pAtkMult,
            eDefEffective,
            1.22
          );
          const absorbed = Math.min(nextE.shield, dmg);
          nextE.shield -= absorbed;
          const hpLoss = Math.max(0, dmg - absorbed);
          nextE.hp = Math.max(0, nextE.hp - hpLoss);
          if (nextE.hp > 0) nextE.stunTurns = 1;
          nextP.score += dmg + 140;

          if (hpLoss > 0) duelSound.playHitImpact();
          triggerAnim('hero', 'lunge-right', 'STUN');
          triggerAnim('enemy', 'hit-shake', `-${hpLoss} HP · STUNNED`);
          heroMsg = `${hero.activeAbility.name} deals ${dmg} DMG & inflicts STUN.`;
        } else if (eff === 'holographic_grid') {
          const dmg = computeDuelDamage(
            hero.atk * pAtkMult,
            eDefEffective,
            1.2
          );
          const absorbed = Math.min(nextE.shield, dmg);
          nextE.shield -= absorbed;
          const hpLoss = Math.max(0, dmg - absorbed);
          nextE.hp = Math.max(0, nextE.hp - hpLoss);
          if (nextE.hp > 0) nextE.armorBreakTurns = 2;
          nextP.score += dmg + 130;

          if (hpLoss > 0) duelSound.playHitImpact();
          triggerAnim('hero', 'lunge-right');
          triggerAnim('enemy', 'hit-shake', `-${hpLoss} HP · -40% DEF`);
          heroMsg = `${hero.activeAbility.name} deals ${dmg} DMG & breaks armor (-40% DEF, 2r).`;
        } else if (eff === 'temporal_rewind') {
          const heal = Math.round(hero.atk * 1.35);
          nextP.hp = Math.min(nextP.maxHp, nextP.hp + heal);
          nextP.weakenTurns = 0;
          nextP.armorBreakTurns = 0;
          nextEnergy = Math.min(maxEnergy, nextEnergy + 1);
          nextP.score += heal + 110;

          triggerAnim('hero', 'flash-buff', `+${heal} HP · +1 EN`);
          heroMsg = `${hero.activeAbility.name} restores +${heal} HP, cleanses & adds +1 EN.`;
        } else {
          const ignoreDef = eff === 'gravity_punch' ? 0.45 : 0;
          const mult = eff === 'gravity_punch' ? 1.45 : 1.3;
          const dmg = computeDuelDamage(
            hero.atk * pAtkMult,
            eDefEffective,
            mult,
            ignoreDef
          );
          if (eff === 'sovereign_light') {
            nextP.hp = Math.min(
              nextP.maxHp,
              nextP.hp + Math.round(hero.atk * 0.4)
            );
            nextP.empowerTurns = 2;
          }
          const absorbed = Math.min(nextE.shield, dmg);
          nextE.shield -= absorbed;
          const hpLoss = Math.max(0, dmg - absorbed);
          nextE.hp = Math.max(0, nextE.hp - hpLoss);
          nextP.score += dmg + 120;

          if (hpLoss > 0) duelSound.playHitImpact();
          triggerAnim('hero', 'lunge-right', '+ATK');
          triggerAnim('enemy', 'hit-shake', `-${hpLoss} HP`);
          heroMsg = `${hero.activeAbility.name} hits ${enemy.name} for ${dmg} DMG.`;
        }
      }

      setHeroLastAction(heroMsg);

      if (nextE.hp <= 0) {
        setDuelStatusText('Pleiadian Victory');
        setEnemyLastAction(`${enemy.name} is defeated!`);
        duelSound.playOutcome(true);
      }
    };

    const executeEnemyMove = () => {
      if (nextE.hp <= 0) return;

      let enemyMsg = '';
      if (nextE.stunTurns > 0) {
        enemyMsg = `${enemy.name} is STUNNED and loses its turn!`;
        triggerAnim('enemy', 'hit-shake', 'STUNNED');
      } else {
        const eAtkMult =
          (nextE.empowerTurns > 0 ? 1.25 : 1) *
          (nextE.weakenTurns > 0 ? 0.75 : 1);
        const pDefEffective =
          nextP.armorBreakTurns > 0 ? hero.def * 0.6 : hero.def;
        const useEnemySpecial = round % 2 === 0;
        const dmg = computeDuelDamage(
          enemy.atk * eAtkMult,
          pDefEffective,
          useEnemySpecial ? 1.22 : 1.0
        );

        const absorbed = Math.min(nextP.shield, dmg);
        nextP.shield -= absorbed;
        const hpLoss = Math.max(0, dmg - absorbed);
        nextP.hp = Math.max(0, nextP.hp - hpLoss);
        nextE.score += dmg;

        if (useEnemySpecial && enemy.activeAbility.effect === 'orion_shroud') {
          nextP.weakenTurns = 1;
        }

        duelSound.playBasicStrike(true);
        if (hpLoss > 0) duelSound.playHitImpact();

        triggerFlash('enemy');
        triggerAnim('enemy', 'lunge-left');
        triggerAnim(
          'hero',
          'hit-shake',
          hpLoss > 0 ? `-${hpLoss} HP` : `BLOCKED (${absorbed})`
        );

        enemyMsg = `${
          useEnemySpecial ? enemy.activeAbility.name : 'Orion Strike'
        } deals ${dmg} DMG (${hpLoss} HP lost${
          absorbed > 0 ? `, ${absorbed} shielded` : ''
        }).`;

        if (nextP.hp <= 0) {
          setDuelStatusText('Orion Victory');
          duelSound.playOutcome(false);
        }
      }

      setEnemyLastAction(enemyMsg);
    };

    if (heroFirst) {
      executeHeroMove();
    } else {
      executeEnemyMove();
    }

    setPState({ ...nextP });
    setEState({ ...nextE });

    schedule(() => {
      if (nextP.hp > 0 && nextE.hp > 0) {
        if (heroFirst) {
          executeEnemyMove();
        } else {
          executeHeroMove();
        }
      }

      if (nextP.hp > 0 && nextE.hp > 0) {
        setDuelStatusText(`Round ${round} Complete`);
      }

      nextP = {
        ...nextP,
        empowerTurns: Math.max(0, nextP.empowerTurns - 1),
        armorBreakTurns: Math.max(0, nextP.armorBreakTurns - 1),
        weakenTurns: Math.max(0, nextP.weakenTurns - 1),
      };
      nextE = {
        ...nextE,
        empowerTurns: Math.max(0, nextE.empowerTurns - 1),
        armorBreakTurns: Math.max(0, nextE.armorBreakTurns - 1),
        stunTurns: Math.max(0, nextE.stunTurns - 1),
        weakenTurns: Math.max(0, nextE.weakenTurns - 1),
      };

      nextEnergy = Math.min(maxEnergy, nextEnergy + 2);

      setPState(nextP);
      setEState(nextE);
      setEnergy(nextEnergy);
      setRound((r) => r + 1);
      setIsAnimating(false);
    }, 480);
  };
  const pHpPct = Math.max(
    0,
    Math.min(100, Math.round((pState.hp / pState.maxHp) * 100))
  );
  const eHpPct = Math.max(
    0,
    Math.min(100, Math.round((eState.hp / eState.maxHp) * 100))
  );

  return (
    <div className="duel-backdrop" onClick={onClose}>
      <div className="duel-modal" onClick={(e) => e.stopPropagation()}>
        {strikeFlash !== 'none' && (
          <div
            key={strikeFlash + round + heroLastAction.length}
            className={`duel-strike-flash ${
              strikeFlash === 'hero'
                ? 'duel-strike-flash-hero'
                : 'duel-strike-flash-enemy'
            }`}
          />
        )}

        {isPleiadianWinner && (
          <div className="duel-outcome-overlay duel-outcome-pleiadian">
            <div className="duel-banner-badge duel-banner-pleiadian">
              Pleiadian Victory · Radiant Light Ascension
            </div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#fef9c3' }}>
              {hero.name} prevails · Winner payout: {winnerPayout} $AMGD
            </div>
          </div>
        )}

        {isOrionWinner && (
          <div className="duel-outcome-overlay duel-outcome-orion">
            <div className="duel-banner-badge duel-banner-orion">
              Orion Victory · Toxic Emerald Shroud
            </div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#dcfce7' }}>
              {enemy.name} dominates · Pot settled: {winnerPayout} $AMGD
            </div>
          </div>
        )}

        <header className="duel-header">
          <div>
            <div style={{ fontSize: '11px', color: '#67e8f9', fontWeight: 700 }}>
              AMGD SKILL DUEL · BASE MAINNET ({BASE_MAINNET_CHAIN_ID})
            </div>
            <h2 className="duel-title">
              Round {round} · {duelStatusText}
            </h2>
          </div>

          <div className="duel-controls-row">
            <span className="arena-badge-purple">
              EN: {energy} / {maxEnergy}
            </span>

            <label className="duel-stake-pill">
              <span>Stake ($AMGD):</span>
              <input
                type="number"
                min={0}
                step={10}
                value={stakeAmgd}
                onChange={(e) => setStakeAmgd(Number(e.target.value))}
                className="duel-stake-input"
              />
            </label>

            <button
              type="button"
              onClick={toggleMute}
              className="unit-squad-btn unit-squad-btn-idle"
              style={{ padding: '7px 12px', fontSize: '12px' }}
            >
              {muted ? 'SFX: Off' : 'SFX: On'}
            </button>

            <button
              type="button"
              onClick={() => resetDuel(hero, enemy)}
              className="unit-squad-btn unit-squad-btn-idle"
              style={{ padding: '7px 12px', fontSize: '12px' }}
            >
              Rematch
            </button>

            <button
              type="button"
              onClick={onClose}
              className="unit-squad-btn unit-squad-btn-active"
              style={{ padding: '7px 12px', fontSize: '12px' }}
            >
              Close
            </button>
          </div>
        </header>

        {/* ONCHAIN ESCROW BAR (BASE MAINNET) */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '10px 12px',
            marginBottom: '12px',
            borderRadius: '10px',
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(103, 232, 249, 0.25)',
            fontSize: '12px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            <div>
              <strong>Escrow:</strong>{' '}
              <span style={{ color: '#67e8f9' }}>
                {CONTRACTS.DUEL_ESCROW.slice(0, 8)}...
                {CONTRACTS.DUEL_ESCROW.slice(-6)}
              </span>
              {createdDuelId && (
                <span style={{ marginLeft: '8px', color: '#fcd34d' }}>
                  · Created Duel #{createdDuelId}
                </span>
              )}
            </div>
            <div style={{ color: '#cbd5e1' }}>
              {!isConnected
                ? 'Wallet disconnected'
                : chainId !== BASE_MAINNET_CHAIN_ID
                ? `Wrong network (Chain ${chainId}) — Base Mainnet required`
                : `Connected ${address?.slice(0, 6)}...${address?.slice(-4)} · Allowance ${
                    hasEnoughAllowance ? 'OK' : 'Needed'
                  }`}
              {txStatusMsg ? ` · ${txStatusMsg}` : ''}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            {isConnected && chainId !== BASE_MAINNET_CHAIN_ID && (
              <button
                type="button"
                disabled={isTxBusy}
                onClick={ensureBaseMainnet}
                className="unit-squad-btn unit-squad-btn-active"
                style={{ padding: '6px 11px', fontSize: '11px' }}
              >
                Switch to Base Mainnet
              </button>
            )}

            <button
              type="button"
              disabled={isTxBusy || validStake <= 0 || hasEnoughAllowance}
              onClick={handleApproveStake}
              className="unit-squad-btn unit-squad-btn-idle"
              style={{ padding: '6px 11px', fontSize: '11px' }}
            >
              {hasEnoughAllowance ? 'Approved' : '1. Approve $AMGD'}
            </button>

            <button
              type="button"
              disabled={isTxBusy || validStake <= 0 || !hasEnoughAllowance}
              onClick={handleCreateOnchainDuel}
              className="unit-squad-btn unit-squad-btn-active"
              style={{ padding: '6px 11px', fontSize: '11px' }}
            >
              2. Create Duel
            </button>

            <input
              type="text"
              placeholder="Duel ID"
              value={joinDuelIdInput}
              onChange={(e) => setJoinDuelIdInput(e.target.value)}
              style={{
                width: '72px',
                padding: '6px 8px',
                borderRadius: '8px',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                background: 'rgba(2, 6, 23, 0.9)',
                color: '#f8fafc',
                fontSize: '11px',
              }}
            />

            <button
              type="button"
              disabled={isTxBusy || !joinDuelIdInput.trim()}
              onClick={handleJoinOnchainDuel}
              className="unit-squad-btn unit-squad-btn-idle"
              style={{ padding: '6px 11px', fontSize: '11px' }}
            >
              Join Duel
            </button>
          </div>
        </div>

        <div className="duel-grid-2">
          {/* LEFT: PLEIADIAN HERO */}
          <div className="duel-side-column">
            <div
              className={`duel-fighter-stage duel-fighter-hero-border ${
                heroAnim === 'lunge-right'
                  ? 'anim-lunge-right'
                  : heroAnim === 'hit-shake'
                  ? 'anim-hit-shake'
                  : heroAnim === 'flash-buff'
                  ? 'anim-flash-buff'
                  : ''
              }`}
            >
              {heroPopup && (
                <div key={heroPopup.id} className="duel-floating-pop">
                  {heroPopup.text}
                </div>
              )}

              <div className="duel-fighter-card">
                <img
                  src={hero.image}
                  alt={hero.name}
                  className="duel-fighter-img"
                />
                <div style={{ padding: '10px 12px' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '6px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '15px' }}>
                        {hero.name}
                      </div>
                      <div style={{ fontSize: '11px', color: '#67e8f9' }}>
                        {hero.unitClass} · Cost {hero.energyCost} EN
                      </div>
                    </div>
                    <span className="unit-tag-hero">Pleiadian</span>
                  </div>

                  <div className="hp-bar-track">
                    <div
                      className="hp-bar-fill-hero"
                      style={{ width: `${pHpPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="duel-table-box">
              <div className="duel-table-title" style={{ color: '#67e8f9' }}>
                Pleiadian Combat &amp; Stake Ledger
              </div>
              <table className="duel-kv-table">
                <tbody>
                  <tr>
                    <td className="duel-kv-label">HP / Shield</td>
                    <td className="duel-kv-val">
                      {pState.hp} / {pState.maxHp} · Shield {pState.shield}
                    </td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">ATK / DEF</td>
                    <td className="duel-kv-val">
                      {hero.atk} / {hero.def}
                    </td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">Active Skill</td>
                    <td className="duel-kv-val">
                      <strong>{hero.activeAbility.name}</strong> —{' '}
                      {hero.activeAbility.description}
                    </td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">Passive</td>
                    <td className="duel-kv-val">
                      <strong>{hero.passiveAbility.name}</strong> —{' '}
                      {hero.passiveAbility.description}
                    </td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">Last Move</td>
                    <td className="duel-kv-val">{heroLastAction}</td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">Duel Score / Stake</td>
                    <td className="duel-kv-val">
                      {pState.score} pts · {validStake} $AMGD
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* RIGHT: ORION OPPONENT */}
          <div className="duel-side-column">
            <div
              className={`duel-fighter-stage duel-fighter-enemy-border ${
                enemyAnim === 'lunge-left'
                  ? 'anim-lunge-left'
                  : enemyAnim === 'hit-shake'
                  ? 'anim-hit-shake'
                  : enemyAnim === 'flash-buff'
                  ? 'anim-flash-buff'
                  : ''
              }`}
            >
              {enemyPopup && (
                <div key={enemyPopup.id} className="duel-floating-pop">
                  {enemyPopup.text}
                </div>
              )}

              <div className="duel-fighter-card">
                <img
                  src={enemy.image}
                  alt={enemy.name}
                  className="duel-fighter-img"
                />
                <div style={{ padding: '10px 12px' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '6px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, fontSize: '15px' }}>
                        {enemy.name}
                      </div>
                      <div style={{ fontSize: '11px', color: '#fda4af' }}>
                        {enemy.unitClass}
                      </div>
                    </div>
                    <span className="unit-tag-enemy">Orion</span>
                  </div>

                  <div className="hp-bar-track">
                    <div
                      className="hp-bar-fill-enemy"
                      style={{ width: `${eHpPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="duel-table-box">
              <div className="duel-table-title" style={{ color: '#fda4af' }}>
                Orion Combat &amp; Pot Ledger
              </div>
              <table className="duel-kv-table">
                <tbody>
                  <tr>
                    <td className="duel-kv-label">HP / Shield</td>
                    <td className="duel-kv-val">
                      {eState.hp} / {eState.maxHp} · Shield {eState.shield}
                    </td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">ATK / DEF</td>
                    <td className="duel-kv-val">
                      {enemy.atk} / {enemy.def}
                    </td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">Active Skill</td>
                    <td className="duel-kv-val">
                      <strong>{enemy.activeAbility.name}</strong> —{' '}
                      {enemy.activeAbility.description}
                    </td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">Passive</td>
                    <td className="duel-kv-val">
                      <strong>{enemy.passiveAbility.name}</strong> —{' '}
                      {enemy.passiveAbility.description}
                    </td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">Last Move</td>
                    <td className="duel-kv-val">{enemyLastAction}</td>
                  </tr>
                  <tr>
                    <td className="duel-kv-label">Duel Score / Pot</td>
                    <td className="duel-kv-val">
                      {eState.score} pts · Pot {totalPot} $AMGD (Win:{' '}
                      {winnerPayout}, Fee/Burn: {burnOrTreasury})
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="duel-action-bar">
          <div style={{ fontSize: '12px', color: '#cbd5e1' }}>
            {isFinished
              ? isPleiadianWinner
                ? `Victory! ${hero.name} claims ${winnerPayout} $AMGD.`
                : `Defeat! ${enemy.name} takes the round.`
              : `Select your move for ${hero.name} against ${enemy.name}.`}
          </div>

          {!isFinished && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={isAnimating}
                onClick={() => handleDuelTurn(false)}
                className="unit-squad-btn unit-squad-btn-active"
                style={{ padding: '8px 14px', fontSize: '12px' }}
              >
                Basic Attack
              </button>
              <button
                type="button"
                disabled={isAnimating}
                onClick={() => handleDuelTurn(true)}
                className="unit-squad-btn unit-squad-btn-idle"
                style={{
                  padding: '8px 14px',
                  fontSize: '12px',
                  border: '1px solid rgba(251,191,36,0.6)',
                  color: '#fcd34d',
                }}
              >
                {hero.activeAbility.name} ({hero.energyCost} EN)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}