// cuse — キャラ・部屋・機能の定義（テスト版：ミカのみ）
const CUSE_VERSION = '0.1.0';

const CHARS = {
  mika: {
    name: 'ミカ',
    en: 'MIKA',
    room: 'ミカの部屋',
    accent: '#a98bff',
    accent2: '#f19ac8',
    avatar: { idle: 'avatar_mika_idle.webp', work: 'avatar_mika_work.webp' },
    // メモロビ（2種類）。zone＝キャラをタップしたとみなす範囲（画面に対する割合 [左, 上, 右, 下]）
    lobbies: [
      { src: 'lobby_mika_1.mp4', poster: 'lobby_mika_1.jpg', label: 'BEACH', zone: [0.04, 0.30, 0.62, 0.86] },
      { src: 'lobby_mika_2.mp4', poster: 'lobby_mika_2.jpg', label: 'NIGHT', zone: [0.40, 0.34, 1.00, 0.78] },
    ],
    lines: {
      hello: ['おかえり、先生☆ 今日はどうだった？', 'あ、先生！ 待ってたんだよ〜', 'えへへ、来てくれたんだ☆'],
      morning: ['おはよ、先生☆ 今日もがんばろ！', 'ふぁ……おはよう、先生'],
      night: ['先生、そろそろ寝なきゃだめだよ？', '夜更かしさんだね、先生。……私もだけど☆'],
      tap: ['なになに、先生？', 'えへへ、くすぐったいよ〜', 'ねえねえ、もっとかまって？', '先生、ちゃんとご飯食べた？', 'むー、じっと見すぎ！'],
      reply: ['うんうん、聞いてるよ先生☆', 'そっかそっか〜。先生はえらいね', 'えー、ほんと？ もっと聞かせて！', 'ふふ、先生ってば☆'],
      askTodo: ['それ、やることに入れとく？', 'メモしとこっか？'],
      askEvent: ['予定に入れとこっか？ 忘れちゃだめだよ☆'],
      saved: ['入れといたよ☆', 'オッケー、ちゃんと覚えとくね！'],
      todoDone: ['やったね先生☆ えらいえらい！', 'お疲れさま！ ご褒美ほしいな〜なんて☆'],
    },
  },
};

// 部屋のボトムシートに置ける機能（どの部屋でも全部使える）
const WIDGETS = {
  quick:  { en: 'QUICK',  ja: 'ひとこと記録' },
  todo:   { en: 'TODO',   ja: 'やること' },
  events: { en: 'EVENTS', ja: '予定' },
};
const DEFAULT_PINS = ['quick', 'todo', 'events'];
