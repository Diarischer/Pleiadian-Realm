// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

contract AmgdDuelEscrow is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum DuelStatus {
        None,
        Open,
        Active,
        Settled,
        Draw,
        Cancelled
    }

    struct Duel {
        address playerA;
        address playerB;        // address(0) для открытого матча или заданный оппонент
        uint256 stake;          // ставка каждого игрока в wei ($AMGD)
        uint256 joinDeadline;   // дедлайн входа playerB для Open-дуэли
        uint256 settleDeadline; // дедлайн расчёта активной дуэли
        DuelStatus status;
        address winner;
    }

    IERC20 public immutable amgdToken;
    address public feeRecipient;
    address public settler;

    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant MIN_WINNER_BPS = 8_000; // минимум 80% победителю
    uint256 public winnerBps = 9_000;               // 90% победителю, 10% комиссия/сжигание

    uint256 public minStake = 1e18;                 // настраиваемый минимум ставки
    uint256 public joinWindow = 1 hours;            // время на вход второго игрока
    uint256 public settleWindow = 2 hours;          // время на фиксацию результата после старта

    uint256 public lockedInDuels;                 // сумма $AMGD, занятая в открытых/активных дуэлях
    uint256 public nextDuelId = 1;
    mapping(uint256 => Duel) public duels;

    event DuelCreated(
        uint256 indexed duelId,
        address indexed playerA,
        address indexed invitedPlayerB,
        uint256 stake,
        uint256 joinDeadline
    );
    event DuelJoined(
        uint256 indexed duelId,
        address indexed playerB,
        uint256 totalPot,
        uint256 settleDeadline
    );
    event DuelSettled(
        uint256 indexed duelId,
        address indexed winner,
        uint256 winnerAmount,
        uint256 feeAmount
    );
    event DuelDrawResolved(uint256 indexed duelId, uint256 refundPerPlayer);
    event DuelCancelled(
        uint256 indexed duelId,
        address indexed playerA,
        uint256 refundedAmount
    );
    event SettlerUpdated(address indexed newSettler);
    event FeeRecipientUpdated(address indexed newFeeRecipient);
    event WinnerBpsUpdated(uint256 newWinnerBps);
    event ConfigUpdated(uint256 minStake, uint256 joinWindow, uint256 settleWindow);
    event EmergencyTokensRescued(
        address indexed token,
        address indexed to,
        uint256 amount
    );

    error ZeroAddress();
    error InvalidStake();
    error InvalidBps();
    error InvalidWindow();
    error InvalidDuelStatus();
    error NotSettlerOrOwner();
    error NotAuthorizedJoiner();
    error SamePlayer();
    error NotPlayerA();
    error NotParticipant();
    error InvalidWinner();
    error DeadlineNotReached();
    error DeadlineExpired();
    error InsufficientRescuableBalance();

    constructor(
        address _amgdToken,
        address _feeRecipient,
        address _settler,
        address _initialOwner
    ) Ownable(_initialOwner) {
        if (
            _amgdToken == address(0) ||
            _feeRecipient == address(0) ||
            _settler == address(0) ||
            _initialOwner == address(0)
        ) {
            revert ZeroAddress();
        }
        amgdToken = IERC20(_amgdToken);
        feeRecipient = _feeRecipient;
        settler = _settler;
    }

    modifier onlySettlerOrOwner() {
        if (msg.sender != settler && msg.sender != owner()) {
            revert NotSettlerOrOwner();
        }
        _;
    }

    // --- Удобные функции чтения для фронтенда и аналитики ---

    function getDuel(uint256 _duelId) external view returns (Duel memory) {
        return duels[_duelId];
    }

    function previewPayout(uint256 _stake)
        external
        view
        returns (uint256 totalPot, uint256 winnerAmount, uint256 feeAmount)
    {
        totalPot = _stake * 2;
        winnerAmount = (totalPot * winnerBps) / BPS_DENOMINATOR;
        feeAmount = totalPot - winnerAmount;
    }

    // --- Администрирование и параметры ---

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function setSettler(address _newSettler) external onlyOwner {
        if (_newSettler == address(0)) revert ZeroAddress();
        settler = _newSettler;
        emit SettlerUpdated(_newSettler);
    }

    function setFeeRecipient(address _newFeeRecipient) external onlyOwner {
        if (_newFeeRecipient == address(0)) revert ZeroAddress();
        feeRecipient = _newFeeRecipient;
        emit FeeRecipientUpdated(_newFeeRecipient);
    }

    function setWinnerBps(uint256 _newWinnerBps) external onlyOwner {
        if (_newWinnerBps < MIN_WINNER_BPS || _newWinnerBps > BPS_DENOMINATOR) {
            revert InvalidBps();
        }
        winnerBps = _newWinnerBps;
        emit WinnerBpsUpdated(_newWinnerBps);
    }

    function setConfig(
        uint256 _minStake,
        uint256 _joinWindow,
        uint256 _settleWindow
    ) external onlyOwner {
        if (_minStake == 0) revert InvalidStake();
        if (_joinWindow < 5 minutes || _settleWindow < 5 minutes) revert InvalidWindow();
        minStake = _minStake;
        joinWindow = _joinWindow;
        settleWindow = _settleWindow;
        emit ConfigUpdated(_minStake, _joinWindow, _settleWindow);
    }

    // --- Жизненный цикл дуэли ---

    function createDuel(
        uint256 _stake,
        address _invitedPlayerB
    ) external whenNotPaused nonReentrant returns (uint256 duelId) {
        if (_stake < minStake) revert InvalidStake();
        if (_invitedPlayerB == msg.sender) revert SamePlayer();

        duelId = nextDuelId++;
        uint256 deadline = block.timestamp + joinWindow;

        duels[duelId] = Duel({
            playerA: msg.sender,
            playerB: _invitedPlayerB,
            stake: _stake,
            joinDeadline: deadline,
            settleDeadline: 0,
            status: DuelStatus.Open,
            winner: address(0)
        });

        lockedInDuels += _stake;
        amgdToken.safeTransferFrom(msg.sender, address(this), _stake);

        emit DuelCreated(duelId, msg.sender, _invitedPlayerB, _stake, deadline);
    }

    function joinDuel(uint256 _duelId) external whenNotPaused nonReentrant {
        Duel storage d = duels[_duelId];
        if (d.status != DuelStatus.Open) revert InvalidDuelStatus();
        if (block.timestamp > d.joinDeadline) revert DeadlineExpired();
        if (msg.sender == d.playerA) revert SamePlayer();
        if (d.playerB != address(0) && msg.sender != d.playerB) {
            revert NotAuthorizedJoiner();
        }

        d.playerB = msg.sender;
        d.status = DuelStatus.Active;
        d.settleDeadline = block.timestamp + settleWindow;

        lockedInDuels += d.stake;
        amgdToken.safeTransferFrom(msg.sender, address(this), d.stake);

        emit DuelJoined(_duelId, msg.sender, d.stake * 2, d.settleDeadline);
    }

    function cancelOpenDuel(uint256 _duelId) external nonReentrant {
        Duel storage d = duels[_duelId];
        if (d.status != DuelStatus.Open) revert InvalidDuelStatus();
        if (msg.sender != d.playerA) revert NotPlayerA();

        uint256 refund = d.stake;
        d.status = DuelStatus.Cancelled;
        lockedInDuels -= refund;

        amgdToken.safeTransfer(d.playerA, refund);
        emit DuelCancelled(_duelId, d.playerA, refund);
    }

    function claimExpiredOpenDuel(uint256 _duelId) external nonReentrant {
        Duel storage d = duels[_duelId];
        if (d.status != DuelStatus.Open) revert InvalidDuelStatus();
        if (block.timestamp <= d.joinDeadline) revert DeadlineNotReached();

        uint256 refund = d.stake;
        d.status = DuelStatus.Cancelled;
        lockedInDuels -= refund;

        amgdToken.safeTransfer(d.playerA, refund);
        emit DuelCancelled(_duelId, d.playerA, refund);
    }

    function settleDuel(
        uint256 _duelId,
        address _winner
    ) external nonReentrant onlySettlerOrOwner {
        Duel storage d = duels[_duelId];
        if (d.status != DuelStatus.Active) revert InvalidDuelStatus();
        if (_winner != d.playerA && _winner != d.playerB) revert InvalidWinner();

        uint256 totalPot = d.stake * 2;
        uint256 winnerAmount = (totalPot * winnerBps) / BPS_DENOMINATOR;
        uint256 feeAmount = totalPot - winnerAmount;

        d.status = DuelStatus.Settled;
        d.winner = _winner;
        lockedInDuels -= totalPot;

        amgdToken.safeTransfer(_winner, winnerAmount);
        if (feeAmount > 0) {
            amgdToken.safeTransfer(feeRecipient, feeAmount);
        }

        emit DuelSettled(_duelId, _winner, winnerAmount, feeAmount);
    }

    function resolveDraw(uint256 _duelId) external nonReentrant onlySettlerOrOwner {
        Duel storage d = duels[_duelId];
        if (d.status != DuelStatus.Active) revert InvalidDuelStatus();

        uint256 stake = d.stake;
        uint256 totalPot = stake * 2;

        d.status = DuelStatus.Draw;
        lockedInDuels -= totalPot;

        amgdToken.safeTransfer(d.playerA, stake);
        amgdToken.safeTransfer(d.playerB, stake);

        emit DuelDrawResolved(_duelId, stake);
    }

    // Если активная дуэль зависла после settleDeadline — возвращаем ставки обоим игрокам
    function refundStaleActiveDuel(uint256 _duelId) external nonReentrant {
        Duel storage d = duels[_duelId];
        if (d.status != DuelStatus.Active) revert InvalidDuelStatus();
        if (block.timestamp <= d.settleDeadline) revert DeadlineNotReached();
        if (
            msg.sender != d.playerA &&
            msg.sender != d.playerB &&
            msg.sender != owner()
        ) {
            revert NotParticipant();
        }

        uint256 stake = d.stake;
        uint256 totalPot = stake * 2;

        d.status = DuelStatus.Draw;
        lockedInDuels -= totalPot;

        amgdToken.safeTransfer(d.playerA, stake);
        amgdToken.safeTransfer(d.playerB, stake);

        emit DuelDrawResolved(_duelId, stake);
    }

    // Спасение сторонних токенов или излишков $AMGD сверх заблокированных в дуэлях
    function rescueTokens(
        address _token,
        address _to,
        uint256 _amount
    ) external onlyOwner nonReentrant {
        if (_token == address(0) || _to == address(0)) revert ZeroAddress();

        if (_token == address(amgdToken)) {
            uint256 balance = amgdToken.balanceOf(address(this));
            uint256 available = balance > lockedInDuels ? balance - lockedInDuels : 0;
            if (_amount > available) revert InsufficientRescuableBalance();
        }

        IERC20(_token).safeTransfer(_to, _amount);
        emit EmergencyTokensRescued(_token, _to, _amount);
    }
}