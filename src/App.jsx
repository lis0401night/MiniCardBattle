import { useEffect, useRef, useState } from 'react';

import GlobalModals from './components/GlobalModals.jsx';
import DamageOverlay from './components/common/DamageOverlay.jsx';
import DefenseMenuScreen from './pages/DefenseMenuScreen.jsx';
import DefenseRulesScreen from './pages/DefenseRulesScreen.jsx';
import EventMenuScreen from './pages/EventMenuScreen.jsx';
import GalleryMenuScreen from './pages/GalleryMenuScreen.jsx';
import HighDifficultyMenuScreen from './pages/HighDifficultyMenuScreen.jsx';
import HighDifficultyRulesScreen from './pages/HighDifficultyRulesScreen.jsx';
import HighDifficultyScreen from './pages/HighDifficultyScreen.jsx';
import HighDifficultyExchangeScreen from './pages/HighDifficultyExchangeScreen.jsx';
import HighDifficultyRankingScreen from './pages/HighDifficultyRankingScreen.jsx';
import ModeSelectScreen from './pages/ModeSelectScreen.jsx';
import OptionsScreen from './pages/OptionsScreen.jsx';
import RulesScreen from './pages/RulesScreen.jsx';
import CommonExchangeScreen from './pages/CommonExchangeScreen.jsx';
import SoloMenuScreen from './pages/SoloMenuScreen.jsx';
import TitleScreen from './pages/TitleScreen.jsx';
import TournamentBracketScreen from './pages/TournamentBracketScreen.jsx';
import TournamentExchangeScreen from './pages/TournamentExchangeScreen.jsx';
import FortuneMenuScreen from './pages/FortuneMenuScreen.jsx';
import FortuneScreen from './pages/FortuneScreen.jsx';
import FortuneHandicapScreen from './pages/FortuneHandicapScreen.jsx';
import FortuneExchangeScreen from './pages/FortuneExchangeScreen.jsx';
import FortuneAchievementScreen from './pages/FortuneAchievementScreen.jsx';
import FortuneRulesScreen from './pages/FortuneRulesScreen.jsx';
import FortuneRankingScreen from './pages/FortuneRankingScreen.jsx';
import TournamentMenuScreen from './pages/TournamentMenuScreen.jsx';
import TournamentResumeScreen from './pages/TournamentResumeScreen.jsx';
import TournamentRulesScreen from './pages/TournamentRulesScreen.jsx';
import TutorialSelectScreen from './pages/TutorialSelectScreen.jsx';

import CutinOverlay from './components/battle/CutinOverlay.jsx';
import MatchingScreen from './components/battle/MatchingScreen.jsx';
import RewardOverlay from './components/battle/RewardOverlay.jsx';
import SparkTimerLine from './components/battle/SparkTimerLine.jsx';
import VfxOverlay from './components/battle/VfxOverlay.jsx';
import {
  endPlayerTurn,
  executeSkillFromConfirm,
  returnToTitle,
} from './game/battle/index.js';
import AchievementsScreen from './pages/AchievementsScreen.jsx';
import BattleDungeonScreen from './pages/BattleDungeonScreen.jsx';
import BattlePassMenuScreen from './pages/BattlePassMenuScreen.jsx';
import BattlePassProgressScreen from './pages/BattlePassProgressScreen.jsx';
import BattleScreen from './pages/BattleScreen.jsx';
import CardListScreen from './pages/CardListScreen.jsx';
import ChallengeExchangeScreen from './pages/ChallengeExchangeScreen.jsx';
import ChallengeRankingScreen from './pages/ChallengeRankingScreen.jsx';
import ChallengeUnlockScreen from './pages/ChallengeUnlockScreen.jsx';
import CharacterSelectScreen from './pages/CharacterSelectScreen.jsx';
import ContinueScreen from './pages/ContinueScreen.jsx';
import DebugBattleScreen from './pages/DebugBattleScreen.jsx';
import DeckEditorScreen from './pages/DeckEditorScreen.jsx';
import DeckListScreen from './pages/DeckListScreen.jsx';
import DefenseBattleListScreen from './pages/DefenseBattleListScreen.jsx';
import DefenseBattleHistoryScreen from './pages/DefenseBattleHistoryScreen.jsx';
import DefenseExchangeScreen from './pages/DefenseExchangeScreen.jsx';
import DefenseRankingScreen from './pages/DefenseRankingScreen.jsx';
import DialogueScreen from './pages/DialogueScreen.jsx';
import DifficultySelectScreen from './pages/DifficultySelectScreen.jsx';
import DungeonMenuScreen from './pages/DungeonMenuScreen.jsx';
import DungeonRulesScreen from './pages/DungeonRulesScreen.jsx';
import EndingScreen from './pages/EndingScreen.jsx';
import GlossaryScreen from './pages/GlossaryScreen.jsx';
import OnlineLobbyScreen from './pages/OnlineLobbyScreen.jsx';
import OnlineMenuScreen from './pages/OnlineMenuScreen.jsx';
import OnlineQuickMatchScreen from './pages/OnlineQuickMatchScreen.jsx';
import OnlineQuickMatchingScreen from './pages/OnlineQuickMatchingScreen.jsx';
import OnlineQuickRankingScreen from './pages/OnlineQuickRankingScreen.jsx';
import OnlineQuickRulesScreen from './pages/OnlineQuickRulesScreen.jsx';
import OnlineQuickTimeSlotScreen from './pages/OnlineQuickTimeSlotScreen.jsx';
import OnlineRoomMatchScreen from './pages/OnlineRoomMatchScreen.jsx';
import OnlineRoomSearchScreen from './pages/OnlineRoomSearchScreen.jsx';
import OnlineRulesScreen from './pages/OnlineRulesScreen.jsx';
import StageSelectScreen from './pages/StageSelectScreen.jsx';
import StoryResumeScreen from './pages/StoryResumeScreen.jsx';
import TournamentRankingScreen from './pages/TournamentRankingScreen.jsx';
import { loadDeck, submitDefenseDeck } from './services/deck.js';
import {
  showEnemySkillConfirm,
  showSkillConfirm,
} from './services/uiBattle.js';
import {
  executeContinue,
  executeGameOver,
  showNextDialogue,
} from './services/uiDialogue.js';
import {
  scheduleSaveSync,
  setupAutoSaveSyncListeners,
} from './utils/apiUtils.js';
import { appendVersionQuery } from './utils/constants/config.js';
import {
  executeSwitchScreen,
  playSound,
  setSwitchScreenHook,
  switchScreen,
} from './utils/gameUtils.js';
import { SOUNDS } from './utils/sounds.js';
// TODO: レガシーコードからのReact完全移行後に、このwindowグローバルへの公開ブロックを段階的に縮小・撤廃する予定。
// レガシーUI用に関数をグローバルに公開
window.returnToTitle = returnToTitle;
window.showEnemySkillConfirm = showEnemySkillConfirm;
window.showSkillConfirm = showSkillConfirm;
window.endPlayerTurn = endPlayerTurn;
window.showNextDialogue = showNextDialogue;
window.executeContinue = executeContinue;
window.executeGameOver = executeGameOver;
window.executeSkillFromConfirm = executeSkillFromConfirm;
window.submitDefenseDeck = submitDefenseDeck;
window.playSound = playSound;
window.SOUNDS = SOUNDS;

const LoadingScreen = ({ loadingText }) => (
  <div
    id="screen-loading"
    className="screen active"
    style={{
      backgroundImage: `linear-gradient(rgba(15, 23, 42, 0.7), rgba(15, 23, 42, 0.9)), url('${appendVersionQuery('assets/backgrounds/background_select.webp')}')`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }}
  >
    <div className="loading-content">
      <div className="loading-spinner"></div>
      <span id="loading-text">{loadingText || 'LOADING...'}</span>
    </div>
  </div>
);

const SCREEN_COMPONENTS = {
  'screen-loading': LoadingScreen,
  'screen-title': TitleScreen,
  'screen-mode-select': ModeSelectScreen,
  'screen-common-exchange': CommonExchangeScreen,
  'screen-shop-menu': CommonExchangeScreen,
  'screen-solo-menu': SoloMenuScreen,
  'screen-rules': RulesScreen,
  'screen-tutorial-select': TutorialSelectScreen,
  'screen-options': OptionsScreen,
  'screen-gallery-menu': GalleryMenuScreen,
  'screen-event-menu': EventMenuScreen,
  'screen-fortune-menu': FortuneMenuScreen,
  'screen-fortune': FortuneScreen,
  'screen-fortune-handicap': FortuneHandicapScreen,
  'screen-fortune-exchange': FortuneExchangeScreen,
  'screen-fortune-achievement': FortuneAchievementScreen,
  'screen-fortune-rules': FortuneRulesScreen,
  'screen-fortune-ranking': FortuneRankingScreen,
  'screen-tournament-menu': TournamentMenuScreen,
  'screen-tournament-resume': TournamentResumeScreen,
  'screen-tournament-exchange': TournamentExchangeScreen,
  'screen-tournament-rules': TournamentRulesScreen,
  'screen-tournament-bracket': TournamentBracketScreen,
  'screen-defense-menu': DefenseMenuScreen,
  'screen-defense-rules': DefenseRulesScreen,
  'screen-high-difficulty-menu': HighDifficultyMenuScreen,
  'screen-high-difficulty': HighDifficultyScreen,
  'screen-high-difficulty-rules': HighDifficultyRulesScreen,
  'screen-high-difficulty-exchange': HighDifficultyExchangeScreen,
  'screen-high-difficulty-ranking': HighDifficultyRankingScreen,
  'screen-card-list': CardListScreen,
  'screen-achievements': AchievementsScreen,
  'screen-glossary': GlossaryScreen,
  'screen-exchange': DefenseExchangeScreen,
  'screen-challenge-exchange': ChallengeExchangeScreen,
  'screen-challenge-unlock': ChallengeUnlockScreen,
  'screen-defense-battle-list': DefenseBattleListScreen,
  'screen-defense-battle-history': DefenseBattleHistoryScreen,
  'screen-defense-ranking': DefenseRankingScreen,
  'screen-challenge-ranking': ChallengeRankingScreen,
  'screen-tournament-ranking': TournamentRankingScreen,
  'screen-dungeon-menu': DungeonMenuScreen,
  'screen-story-resume': StoryResumeScreen,
  'screen-dungeon-rules': DungeonRulesScreen,
  'screen-deck-list': DeckListScreen,
  'screen-deck-edit': DeckEditorScreen,
  'screen-select': {
    component: CharacterSelectScreen,
    initHook: () => {
      if (typeof window.initSelectScreenReact === 'function') {
        window.initSelectScreenReact();
      }
    },
  },
  'screen-difficulty': {
    component: DifficultySelectScreen,
    initHook: () => {
      if (typeof window.initDifficultySelectScreenReact === 'function') {
        window.initDifficultySelectScreenReact();
      }
    },
  },
  'screen-stage-select': {
    component: StageSelectScreen,
    initHook: () => {
      if (typeof window.initStageSelectScreenReact === 'function') {
        window.initStageSelectScreenReact();
      }
    },
  },
  'screen-dialogue': DialogueScreen,
  'screen-battle': BattleScreen,
  'screen-battle-dungeon': BattleDungeonScreen,
  'screen-online-menu': OnlineMenuScreen,
  'screen-online-quick-match': OnlineQuickMatchScreen,
  'screen-online-quick-matching': OnlineQuickMatchingScreen,
  'screen-online-quick-rules': OnlineQuickRulesScreen,
  'screen-online-quick-timeslot': OnlineQuickTimeSlotScreen,
  'screen-online-room-match': OnlineRoomMatchScreen,
  'screen-online-rules': OnlineRulesScreen,
  'screen-online-search': OnlineRoomSearchScreen,
  'screen-online-lobby': OnlineLobbyScreen,
  'screen-online-quick-ranking': OnlineQuickRankingScreen,
  'screen-battle-pass-menu': BattlePassMenuScreen,
  'screen-battle-pass-progress': BattlePassProgressScreen,
  'screen-continue': ContinueScreen,
  'screen-ending-illust': EndingScreen,
  'screen-debug-battle': DebugBattleScreen,
};

/** 対戦演出・Overlayコンポーネントが必要な画面IDのセット */
const BATTLE_RELATED_SCREENS = new Set([
  'screen-battle',
  'screen-battle-dungeon',
  'screen-debug-battle',
  'screen-dialogue',
  'screen-continue',
]);

export default function App() {
  const [currentScreen, setCurrentScreen] = useState('screen-title');
  const [loadingText, setLoadingText] = useState('LOADING...');

  const currentScreenRef = useRef(currentScreen);
  useEffect(() => {
    currentScreenRef.current = currentScreen;
  }, [currentScreen]);

  useEffect(() => {
    window.updateLoadingTextReact = (text) => {
      setLoadingText(text);
    };
    return () => {
      delete window.updateLoadingTextReact;
    };
  }, []);

  const [matchingState, setMatchingState] = useState({
    show: false,
    onComplete: null,
  });
  const [isSlowMotion, setIsSlowMotion] = useState(false);

  useEffect(() => {
    window.setSlowMotionReact = (val) => {
      setIsSlowMotion(val);
    };
    return () => {
      delete window.setSlowMotionReact;
    };
  }, []);

  useEffect(() => {
    // slow-motion の filter を body ではなく #app-container に適用する。
    // CSS仕様により filter を持つ要素は position: fixed の包含ブロックを形成するため、
    // body（max-width: 480px; margin: 0 auto で中央寄せ）に filter をかけると
    // DamageOverlay 等の position: fixed 要素の座標基準がずれてしまう。
    const container = document.getElementById('app-container');
    if (!container) return;
    if (isSlowMotion) {
      container.classList.add('slow-motion');
    } else {
      container.classList.remove('slow-motion');
    }
  }, [isSlowMotion]);

  useEffect(() => {
    window.showMatchingScreen = (onComplete, loadingPromise) => {
      setMatchingState({ show: true, onComplete, loadingPromise });
    };
    return () => {
      window.showMatchingScreen = undefined;
    };
  }, []);

  // レガシー部分のルーティング互換性（一部のみ残す）
  useEffect(() => {
    // 既存のグローバル関数をオーバーライドしてReactのStateと連携
    setSwitchScreenHook((screenId) => {
      setCurrentScreen(screenId);
      // Reactのレンダリングを待機してから遷移後処理を行うための遅延
      setTimeout(() => {
        executeSwitchScreen(screenId);
        // 【データ整合性・画面表示保護】画面切り替え時に対応するReact画面の初期化・再評価フックを自動で呼び出す
        const screenEntry = SCREEN_COMPONENTS[screenId];
        if (screenEntry?.initHook) {
          screenEntry.initHook();
        }
      }, 0);
    });
  }, []);

  // レガシー初期化イベントバインド
  useEffect(() => {
    // 既存のmain.jsのロジックを実行
    if (typeof loadDeck === 'function') loadDeck();
    if (typeof window.loadAchievements === 'function')
      window.loadAchievements();
  }, []);

  // バックグラウンド移行・離脱時の未同期セーブデータ自動送信リスナーを登録
  useEffect(() => {
    return setupAutoSaveSyncListeners();
  }, []);

  // タイトル画面以外の画面遷移時に、セーブデータ差分があればデバウンス付きでサーバーへ自動同期する
  useEffect(() => {
    if (currentScreen && currentScreen !== 'screen-title') {
      scheduleSaveSync();
    }
  }, [currentScreen]);

  const screenEntry = SCREEN_COMPONENTS[currentScreen];
  const ScreenComponent = screenEntry?.component || screenEntry;
  // 未登録の画面IDの場合はタイトル画面をフォールバック表示
  const FinalScreenComponent = ScreenComponent || TitleScreen;

  // 対戦画面、または対戦マッチング画面表示中のみ対戦用Overlay（VFX、カットイン、ダメージポップアップ等）をマウント
  // メニュー画面や選択画面では完全にアンマウントし、WebKitのDOM・テクスチャメモリを確実に解放する
  const isBattleActive =
    BATTLE_RELATED_SCREENS.has(currentScreen) || matchingState.show;

  return (
    <>
      <FinalScreenComponent
        switchScreen={switchScreen}
        loadingText={loadingText}
      />
      <GlobalModals />
      {isBattleActive && (
        <>
          <DamageOverlay />
          <RewardOverlay />
          <CutinOverlay />
          <VfxOverlay />
          <SparkTimerLine />
        </>
      )}
      <div id="fade-overlay" className="fade-overlay"></div>
      {matchingState.show && (
        <MatchingScreen
          loadingPromise={matchingState.loadingPromise}
          onComplete={() => {
            // 裏でバトル画面の初期化と遷移を開始
            if (matchingState.onComplete) matchingState.onComplete();
          }}
          onFadeOutComplete={() => {
            // フェードアウト演出が完了した後にアンマウント
            setMatchingState({
              show: false,
              onComplete: null,
              loadingPromise: null,
            });
          }}
        />
      )}
    </>
  );
}
