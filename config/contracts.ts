export const BASE_MAINNET_CHAIN_ID = 8453;

export const ZERO_ADDRESS =
  '0x0000000000000000000000000000000000000000' as `0x${string}`;

export const CONTRACTS = {
  AMGD_TOKEN: '0x27deB8da903B7018462786410B27Bb57CDf091fa' as `0x${string}`,
  DUEL_ESCROW: '0xadE1783aE62Fb6179E5826cf41eBD64125E1200F' as `0x${string}`,
} as const;

export const ERC20_ABI = [
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    name: 'allowance',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    name: 'decimals',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint8' }],
  },
] as const;

export const DUEL_ESCROW_ABI = [
  {
    inputs: [
      { internalType: 'uint256', name: '_stake', type: 'uint256' },
      { internalType: 'address', name: '_invitedPlayerB', type: 'address' },
    ],
    name: 'createDuel',
    outputs: [{ internalType: 'uint256', name: 'duelId', type: 'uint256' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint256', name: '_duelId', type: 'uint256' }],
    name: 'joinDuel',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint256', name: '_duelId', type: 'uint256' }],
    name: 'cancelOpenDuel',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint256', name: '_duelId', type: 'uint256' }],
    name: 'duels',
    outputs: [
      { internalType: 'address', name: 'playerA', type: 'address' },
      { internalType: 'address', name: 'playerB', type: 'address' },
      { internalType: 'uint256', name: 'stake', type: 'uint256' },
      { internalType: 'uint256', name: 'joinDeadline', type: 'uint256' },
      { internalType: 'uint256', name: 'settleDeadline', type: 'uint256' },
      { internalType: 'enum AmgdDuelEscrow.DuelStatus', name: 'status', type: 'uint8' },
      { internalType: 'address', name: 'winner', type: 'address' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'nextDuelId',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;