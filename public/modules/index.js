// 모듈 목록: 파일 하나로 된 끼워 넣는 기능. 새 모듈은 이 폴더에 파일을 만들고 아래 목록에 한 줄 더하면 된다.
// 모듈 모양 (모두 선택, id·title·runtime 은 필수):
//   { id, icon, title, desc, keywords: [...], default: false,   // keywords 의 낱말 모양은 public/skills.js recommendSkills 위 주석 (글자열 또는 { all, none, near })
//     runtime: '앱에 붙는 코드' 또는 (options) => '코드',   // window.__ideApp 에 기능을 붙이는 즉시 실행 함수
//     css: '앱에 붙는 CSS',
//     needsFiles: true,                                      // app.files (파일 고르기·표 읽기)가 먼저 있어야 하면
//     provides: { events: [...], states: [...] },           // 연결 분석이 "보내는 곳 없음" 으로 보지 않게
//     guide: '영역을 만드는 AI 에게 줄 사용법 한 단락',
//     options: (raw) => ({ 저장해도 되는 옵션만 골라 돌려줌 }) }
import bluetooth from './bluetooth.js';
import aiChat from './ai-chat.js';
import labGraph from './lab-graph.js';
import cameraPulse from './camera-pulse.js';
import phoneMotion from './phone-motion.js';
import micSound from './mic-sound.js';
import lightMeter from './light-meter.js';
import classBoard from './class-board.js';
import studyCards from './study-cards.js';
import mathLab from './math-lab.js';
import speechPractice from './speech-practice.js';
import textWork from './text-work.js';
import socialMap from './social-map.js';
import musicBox from './music-box.js';
import artStudio from './art-studio.js';
import codeLab from './code-lab.js';
// sensor-kit.js 는 모듈이 아니라 위 센서 모듈 셋이, study-kit.js 는 과목 모듈들이 함께 쓰는 바탕 코드

export const MODULES = [bluetooth, aiChat, labGraph, cameraPulse, phoneMotion, micSound, lightMeter, classBoard, studyCards, mathLab, speechPractice, textWork, socialMap, musicBox, artStudio, codeLab];
