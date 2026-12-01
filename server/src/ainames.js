// AI nicknames (v67): a nickname for any aid, in the language of the AI's region, with no pattern a player could spot (no running numbers, no fixed prefix).
// Pure and deterministic: the same aid always gives the same name. Every name goes through names.js (cleanName, nameProblem, width <= 16) and a list of well-known
// people and brands (NOTABLE) that no AI may carry. An AI name is never written to players and does not take a real player's name (real players may have the same one).
import { cleanName, nameProblem, nameWidth, NAME_MAX } from './names.js';

// ---- a small seeded random stream ----
const sm = x => { x = (x + 0x9e3779b9) | 0; x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); return (x ^ (x >>> 16)) >>> 0; };
export const hash = (...a) => { let h = 0x2545f491; for (const v of a) h = sm(h ^ sm((typeof v === 'string' ? strHash(v) : v | 0) + 0x7f4a7c15)); return h >>> 0; };
const strHash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h | 0; };
export const rngOf = (...a) => { let s = hash(...a) || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick = (r, a) => a[Math.floor(r() * a.length)];
const chance = (r, p) => r() < p;
const wpick = (r, list) => { let t = 0; for (const [, w] of list) t += w; let x = r() * t; for (const [v, w] of list) { x -= w; if (x < 0) return v; } return list[list.length - 1][0]; };
const sp = s => s.split(/\s+/).filter(Boolean);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// ---- who may not be an AI name (flattened: letters and digits only, lower case, full-width folded) ----
const flat = s => String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const NOTABLE = sp(`trump biden obama putin zelensky elonmusk elon musk zuckerberg billgates stevejobs bezos messi ronaldo neymar mbappe lebron kobebryant michaeljordan
  beyonce rihanna drake eminem kanyewest taylorswift arianagrande justinbieber bieber selenagomez billieeilish edsheeran brunomars theweeknd harrystyles onedirection beatles
  rollingstones michaeljackson elvispresley madonna ladygaga coldplay imaginedragons bts blackpink newjeans straykids jungkook jimin yoasobi kenshiyonezu utada babymetal
  hatsunemiku vocaloid pokemon pikachu mario luigi nintendo playstation xbox microsoft iphone google amazon facebook instagram tiktok youtube twitter netflix disney marvel
  ironman spiderman batman superman hellokitty doraemon naruto pewdiepie mrbeast minecraft fortnite roblox genshin valorant nike adidas gucci prada chanel louisvuitton hermes
  rolex toyota tesla bmw mercedes ferrari lamborghini porsche mcdonald starbucks kfc cocacola pepsi redbull samsung huawei xiaomi lego ikea uniqlo muji paypal mastercard binance
  bitcoin nvidia openai chatgpt anthropic pingponglight nocticat`).concat(sp(`習近平 蔡英文 賴清德 馬英九 柯文哲 韓國瑜 陳水扁 蔣介石 毛澤東 金正恩 川普 特朗普 拜登 普丁 周杰倫
  蔡依林 林俊傑 五月天 張惠妹 鄧紫棋 陳奕迅 張學友 劉德華 周潤發 周星馳 成龍 李小龍 王力宏 蕭敬騰 田馥甄 孫燕姿 告五人 蘇打綠 防彈少年團 宇多田 米津玄師 初音ミク 初音 ミク
  ドラえもん ポケモン ピカチュウ マリオ 任天堂 ソニー トヨタ ユニクロ アイユ 아이유 방탄 블랙핑크 뉴진스 삼성 카카오 네이버 유재석 손흥민 페이커 호날두 메시`)).map(flat).filter(Boolean);
export const notable = name => { const f = flat(name); return NOTABLE.some(w => f.includes(w)); };

// ---- shared pieces ----
const EN_M = sp(`Liam Noah Oliver Elijah James William Henry Lucas Theo Jack Leo Mason Ethan Logan Jacob Owen Caleb Nathan Ryan Aiden Carter Wyatt Isaac Dylan Gavin Hudson Miles Eli Finn Jasper Felix
  Hugo Archie Freddie Oscar Alfie Charlie Harry George Arthur Reuben Callum Connor Rhys Euan Fraser Ben Sam Max Dan Tom Joe Alex Chris Matt Josh Luke Adam Kai Zane Cole Reid Blake Troy Dean`);
const EN_F = sp(`Emma Olivia Ava Sophia Mia Amelia Harper Evelyn Abigail Ella Scarlett Grace Chloe Lily Zoe Nora Hazel Violet Aurora Stella Ivy Willow Piper Ruby Maya Alice Poppy Isla Freya Imogen
  Millie Daisy Elsie Matilda Phoebe Kate Jess Ellie Beth Holly Tess Faye Nina Cleo Dani Becca Lexi Molly Kayla Jenna Brooke Paige`);
const ES = sp(`Mateo Santiago Sebastian Diego Alejandro Carlos Javier Andres Pablo Nico Rodri Manu Dani Lucia Valentina Camila Sofia Isabella Daniela Paula Marta Elena Carmen Irene Lola Rocio Ximena
  Fer Pepe Paco Chema Joaquin Emilio Ivan Adrian Raul Alba Noelia Cristina Marisol Beatriz Gael Thiago Bruno Iker Lorenzo`);
const PT = sp(`Joao Pedro Gabriel Matheus Rafael Thiago Bruno Felipe Gustavo Guilherme Enzo Davi Heitor Bernardo Ana Beatriz Julia Larissa Camila Leticia Mariana Fernanda Luana Bianca Isadora Thaina
  Vitoria Duda Nanda Lele Kaka Caio Vini Tiago Rodrigo Leandro Lais Amanda Bruna Jessica Rayane Giovana`);
const FR = sp(`Louis Gabriel Jules Raphael Theo Nathan Maxime Antoine Clement Baptiste Camille Manon Chloe Lea Ines Jade Louise Juliette Margaux Pauline Eloise Quentin Romain Alexis Valentin Mathis
  Elodie Oceane Lucie Marine Anais Axel Yanis Noe Tiphaine Coralie`);
const DE = sp(`Lukas Jonas Leon Elias Paul Tim Jan Niklas Moritz Lennart Hannah Lena Emilia Lea Sophie Marie Anna Johanna Lotte Greta Frieda Henrik Matthias Sven Torben Jannik Fiete Bjorn Katja Svenja
  Merle Nele Jule Ole Linus Anton Emil Mika`);
const ID = sp(`Budi Agus Dimas Rizky Fajar Bayu Eko Adit Reza Aldi Rafi Farhan Naufal Ilham Putra Dewi Putri Sari Ayu Rina Nadia Salsa Citra Wulan Intan Dinda Nabila Fitri Rani Tiara Aisyah Bagas
  Gilang Dika Wahyu Yoga Rendi Kevin Maulana Nanda Ika Lia Tika Mega Vina`);
const FIL = sp(`Juan Miguel Jose Angelo Jericho Kyle Carlo Paolo Migs Jomar Renz Jhon Marco Ian Maria Angel Jasmine Kim Nicole Bea Pia Trisha Kiara Alyssa Gab Rica Mika Jelly Pau Mark Joshua Rey
  Lance Jay Aiza Ate Kuya Tonton Bong Dodong Nene Ging`);
const MS = sp(`Aiman Hakim Irfan Danish Amir Haziq Syafiq Zikri Farid Hafiz Nurul Aina Aisyah Balqis Sofea Nabilah Hana Dania Izzah Syifa Wani Alya Aqilah Imran Harith Adli Daniel Faris Iman
  Sarah Nadia Alia Husna Zara Khairul Azim Lutfi`);
const ADJ = sp(`Silent Lucky Cosmic Neon Crimson Golden Frosty Wild Swift Sleepy Brave Mellow Rusty Hazy Dizzy Cozy Fuzzy Jolly Lunar Solar Misty Salty Sunny Stormy Velvet Quiet Electric Pixel
  Turbo Atomic Mystic Rapid Shadow Midnight Gentle Crispy Bouncy Chill Spicy Sweet Bitter Silver Amber Coral Ivory Indigo Scarlet Jade Dusty Elder Polar Rogue Lazy Clever Witty Plain
  Humble Daring Snappy Nimble Fierce Mighty Tiny Giant Hollow Wired Grumpy Salted Toasted Burnt Minty Peachy Lemony Cloudy Foggy Rainy Snowy Windy Starry Glitchy Retro Analog Digital
  Funky Groovy Jazzy Lofi Static Vivid Faded Dreamy Nocturnal Feral Odd Rare Prime Alpha Omega Zero Ultra Mega Micro Nano`);
const NOUN = sp(`Fox Panda Comet Otter Falcon Mango Waffle Pickle Tofu Biscuit Noodle Pigeon Walrus Badger Raven Sparrow Wolf Tiger Dragon Phoenix Whale Gecko Koala Llama Moth Cricket Beetle Orbit Echo
  Pulse Beat Tempo Melody Rhythm Chord Riff Drum Piano Violin Cello Synth Vinyl Cassette Jukebox Lantern Compass Anchor Harbor Meadow Canyon Glacier Ember Cinder Thunder Breeze Drizzle
  Frost Dune Reef Lagoon Nebula Quasar Meteor Galaxy Planet Rocket Robot Wizard Ninja Pirate Knight Samurai Ranger Pilot Sailor Baker Barista Gardener Toast Muffin Donut Pretzel Cookie
  Pancake Nacho Taco Ramen Sushi Mochi Boba Latte Mocha Cocoa Pepper Ginger Basil Olive Peach Cherry Plum Maple Cedar Birch Pebble Marble Button Pixel Glitch Cursor Packet Kernel Widget
  Gizmo Sprocket Cog Dial Switch Fuse Spark Flare Blaze Gust Tide Crest Ridge Summit Valley`);
const TAIL = sp(`beats plays taps rhythm tempo notes gamer music rolls vibes drums keys bounce flow combo streak perfect offbeat solo encore remix`);
const deco = (r, s) => chance(r, .035) ? pick(r, ['★' + s, s + '♪', s + '☆', '♪' + s, s + '✧', '✦' + s, s + '♡', s + '~']) : s;

function digits(r) {
  const k = r();
  if (k < .22) return String(1980 + Math.floor(r() * 32));                 // a birth year
  if (k < .38) return String(Math.floor(r() * 100)).padStart(2, '0');       // yy
  if (k < .52) return String(1 + Math.floor(r() * 12)).padStart(2, '0') + String(1 + Math.floor(r() * 28)).padStart(2, '0');   // mmdd
  if (k < .66) return pick(r, ['7', '77', '777', '13', '99', '88', '666', '21', '007', '24', '3', '8', '5', '11', '1', '2']);
  if (k < .82) return String(Math.floor(r() * 1000));
  return String(Math.floor(r() * 10000));
}
const lower = s => s.toLowerCase();

// ---- Latin-script handles ----
function latin(r, first, opts = {}) {
  const st = wpick(r, [['plain', 11], ['firstnum', 17], ['init', 7], ['camel', 17], ['snake', 8], ['noun', 8], ['xx', 1], ['tail', 8], ['word', 5], ['dot', 5], ['num', 3], ['lowfirst', 8], ['low2', 6]]);
  const f = pick(r, first), a = pick(r, ADJ), n = pick(r, NOUN), L = String.fromCharCode(65 + Math.floor(r() * 26));
  switch (st) {
    case 'plain': return chance(r, .5) ? f : f + ' ' + L + '.';
    case 'firstnum': return (chance(r, .5) ? f : lower(f)) + digits(r);
    case 'init': return lower(f) + (chance(r, .5) ? '_' : '.') + lower(L);
    case 'camel': return a + n + (chance(r, .4) ? digits(r) : '');
    case 'snake': return lower(a) + '_' + lower(n) + (chance(r, .3) ? digits(r) : '');
    case 'noun': return n + digits(r);
    case 'xx': { const c = a + n; return 'xX' + c + 'Xx'; }
    case 'tail': return lower(f) + '_' + pick(r, TAIL);
    case 'word': return f + cap(pick(r, TAIL));
    case 'dot': return lower(f) + '.' + lower(chance(r, .5) ? pick(r, NOUN) : pick(r, first));
    case 'num': return chance(r, .5) ? digits(r) + lower(n) : String(Math.floor(r() * 90) + 10) + cap(lower(a));
    case 'lowfirst': return lower(f) + lower(n);
    default: return lower(a) + n + (chance(r, .3) ? '_' : '') + (opts.suffix || '');
  }
}

// ---- Chinese (Taiwan / Hong Kong) ----
const ZH_SUR = sp(`陳 林 黃 張 李 王 吳 劉 蔡 楊 許 鄭 謝 郭 洪 曾 邱 廖 賴 徐 周 葉 蘇 莊 呂 江 何 蕭 羅 高 潘 簡 朱 鍾 彭 游 詹 胡 施 沈 余 盧 梁 趙 顏 柯 翁 魏 孫 戴 范 方 宋 鄧 杜 傅 侯 曹 薛 丁 卓 馬 阮 董 唐 溫 藍 蔣 石 古 紀 姚 連 馮 歐 程 湯 田 康 姜 白 汪 鄒 尤 巫 黎 涂 龔 嚴 韓 袁 金 童 陸 夏 柳 邵`);
const ZH_GIV = sp(`家 宇 柏 承 宥 子 軒 俊 佳 怡 雅 婷 欣 慧 宗 翰 冠 廷 彥 品 辰 昊 哲 睿 浩 瑋 凱 峻 晏 安 庭 禹 澤 恩 筠 妤 潔 琪 萱 涵 瑜 蓁 玟 芷 婕 昕 妍 伶 蓉 薇 珮 妮 璇 毓 君 貞 儀 如 玲 珍 佩 淑 美 麗 菁 靜 文 明 志 偉 傑 豪 勇 強 國 建 正 中 良 銘 皓 柔 語 允 心 詠 若 靖 韻 勛 敬 育 啟 紹 維 翊 恆 昱 祐 騰 緯 彤 楷 昀`);
const ZH_NICK1 = sp(`熊 貓 虎 豬 魚 米 花 草 星 月 雲 糖 球 豆 哲 凱 宇 雯 婷 芸 瑜 偉 傑 咪 球球 圓 滿 柚 橘 梨 桃 鹿 兔 貝 蝦 蛋 麵 包 餅 糕`);
const ZH_LEX = sp(`月光 星野 奶茶 珍奶 芋泥 波霸 布丁 柴犬 貓咪 海鹽 雲朵 晚風 夏夜 微醺 日常 浮光 流星 拿鐵 可可 麻糬 地瓜 鳳梨 蘋果 檸檬 薄荷 抹茶 櫻桃 草莓 蜜桃 葡萄 西瓜 芒果 肉圓 滷肉 蛋餅 豆漿 燒餅 牛排 鬆餅 吐司 起司 小熊 企鵝 河馬 水母 海豚 鯨魚 狐狸 浣熊 刺蝟 松鼠 柯基 黑糖 青蛙 蝸牛 蝴蝶 夜貓 晨光 微風 煙火 海邊 山頂 夕陽 冬日 春天 午後 睡不醒 不想上班 下班 週五 厭世 躺平 佛系 社恐 小確幸 路人 無名 某人 旅人 星空 銀河 彗星 極光 潮汐 琥珀 珊瑚 翡翠 雪夜 落葉 清晨 黃昏 鈴蘭 向日葵 薰衣草 仙人掌 多肉 紅茶 烏龍 青茶 冬瓜茶 愛玉 仙草 湯圓 紅豆 綠豆 花生 芝麻 奶蓋 手搖 鹹酥雞 大腸包小腸 滷味 臭豆腐 蚵仔煎 刈包 粉圓 脆梅 話梅 桂花`);
const ZH_TAIL = sp(`仔 妹 哥 姐 君 醬 桑 寶 喵 汪 球 糖 子 兒`);
const HK_SUR = sp(`陳 李 黃 張 梁 劉 林 吳 何 郭 羅 鄭 蘇 鄧 馮 曾 蔡 麥 周 葉 楊 許 莫 譚 蕭 文 彭`);
const HK_EN = sp(`Eason Jason Kelvin Ivan Vincent Kenny Andy Terry Ray Jacky Sam Ben Ken Marco Joyce Cherry Sandy Venus Yuki Fiona Candy Mandy Cindy Tiffany Wing Ho Chun Hin Kit Man Lok Hei Sze`);
const HK_LEX = sp(`菠蘿包 蛋撻 雞蛋仔 腸粉 燒賣 魚蛋 咖喱 叉燒 蘿蔔糕 西多士 港式 奶茶 鴛鴦 絲襪 茶餐廳 太平山 維港 獅子山 天星 電車 叮叮 小巴 的士 夜繽紛 食乜 飲咗未 放工 返工 冇煩惱 好嘢 正啦 勁 靚 嘩 抵死`);
function zhTW(r, hk) {
  const st = wpick(r, hk ? [['name', 13], ['nick', 12], ['lex', 18], ['lexn', 8], ['en', 20], ['enzh', 14], ['low', 10], ['tail', 6]] : [['name', 24], ['nick', 12], ['lex', 18], ['lexn', 8], ['en', 10], ['enzh', 9], ['low', 8], ['tail', 8], ['de', 5]]);
  const sur = pick(r, hk ? HK_SUR : ZH_SUR), g1 = pick(r, ZH_GIV), g2 = pick(r, ZH_GIV);
  const lex = hk ? HK_LEX.concat(ZH_LEX.slice(0, 40)) : ZH_LEX;
  switch (st) {
    case 'name': return sur + g1 + (chance(r, .8) ? g2 : '');
    case 'nick': return (chance(r, .55) ? '小' : '阿') + (chance(r, .6) ? pick(r, ZH_NICK1) : g1);
    case 'lex': return pick(r, lex) + (chance(r, .4) ? pick(r, lex) : '');
    case 'lexn': return pick(r, lex) + digits(r);
    case 'en': { const f = pick(r, hk ? HK_EN : EN_M.concat(EN_F)); return (chance(r, .5) ? f : lower(f)) + digits(r); }
    case 'enzh': { const f = pick(r, hk ? HK_EN : EN_M.concat(EN_F)); return chance(r, .5) ? f + sur : sur + f; }
    case 'low': return lower(pick(r, hk ? HK_EN : EN_M.concat(EN_F))) + (chance(r, .5) ? '_' : '') + digits(r);
    case 'tail': return (chance(r, .5) ? g1 : pick(r, ZH_NICK1)) + pick(r, ZH_TAIL);
    default: return pick(r, lex) + '的' + pick(r, ['日常', '小屋', '遊戲', '節奏', '練習']);
  }
}

// ---- Japanese ----
const JA_SUR = sp(`佐藤 鈴木 高橋 田中 伊藤 渡辺 山本 中村 小林 加藤 吉田 山田 佐々木 山口 松本 井上 木村 林 斎藤 清水 山崎 森 池田 橋本 阿部 石川 山下 中島 石井 小川 前田 岡田 長谷川 藤田 後藤 近藤 村上 遠藤 青木 坂本 福田 太田 西村 藤井 金子 岡本 藤原 三浦 中野 原田 松田 竹内 小野 田村 中山 和田 石田 森田 柴田 酒井 工藤 横山 宮崎 宮本 内田 高木 安藤 島田 谷口 大野 高田 丸山 今井 河野 村田 武田 上田 杉山 増田 平野 大塚 千葉 久保 松井 小島 岩崎 野口 松尾 野村 新井`);
const JA_GIV = sp(`陽翔 蓮 湊 大和 悠真 樹 颯 結衣 陽菜 凛 葵 美咲 莉子 紬 咲良 優奈 花 愛 優 健太 翔太 拓海 直樹 裕子 彩 瞳 蒼 悠 海斗 蒼汰 大輝 陸 暖 朝陽 結菜 芽依 莉奈 美月 心春 澪 栞 彩花 真央 奏 光 和真`);
const JA_KANA = sp(`さくら ひなた ゆうと はると そうた めい みお りん あおい ここな ゆい はるか みく ななみ かな ことり ひまり あかり つばさ なぎさ しずく ほのか れん そら ゆず もも みかん
  いちか ののか みさき りょう けんた たくみ なおき しょう だいき ゆきな あやの まなか ちひろ かずき りく はやと ゆうま あすか みゆ まひろ ひかり てん ぽん ぴよ`);
const JA_KATA = sp(`ソラ ミント レオ ココア モカ ルナ アキラ ユウ ナナ リコ ハル ケン タロウ ミキ アヤ サクラ ヒナ ユキ リン カイ レン トモ ショウ ダイ ナオ マコ メイ モモ ノア ラン リオ`);
const JA_WORD = sp(`ねこ いぬ うさぎ たぬき きつね くま ぱんだ ひよこ そらまめ もちもち ふわふわ ぽんぽん すいか みかん いちご ぶどう めろん 抹茶 ほうじ茶 あんこ 団子 おにぎり ラーメン カレー たこ焼き 夜空 星空 月明かり 夕焼け 木漏れ日 銀河 流れ星 音色 旋律 ピアノ ドラム リズム メロディ ハーモニー ぷりん みるく ソーダ こたつ ひだまり 放課後 休日 夜更かし 昼寝 散歩 珈琲 紅茶 ミルクティー チョコ マカロン パンケーキ`);
const JA_SUF = sp(`ちゃん くん さん ぴ 丸 っち たん りん まる`);
function ja(r) {
  const st = wpick(r, [['name', 18], ['kana', 18], ['kata', 12], ['word', 20], ['wordn', 8], ['kanan', 8], ['romaji', 12], ['suf', 10], ['wordw', 6]]);
  switch (st) {
    case 'name': return pick(r, JA_SUR) + pick(r, JA_GIV);
    case 'kana': return pick(r, JA_KANA) + (chance(r, .3) ? pick(r, JA_SUF) : '');
    case 'kata': return pick(r, JA_KATA) + (chance(r, .3) ? digits(r) : '');
    case 'word': return pick(r, JA_WORD) + (chance(r, .35) ? pick(r, JA_WORD) : '');
    case 'wordn': return pick(r, JA_WORD) + digits(r);
    case 'kanan': return pick(r, JA_KANA) + digits(r);
    case 'romaji': { const a = pick(r, JA_ROMA); return (chance(r, .5) ? lower(a) : a) + (chance(r, .5) ? '_' : '') + (chance(r, .7) ? digits(r) : pick(r, JA_ROMA2)); }
    case 'suf': return pick(r, JA_KATA.concat(JA_KANA)) + pick(r, JA_SUF);
    default: return pick(r, JA_WORD) + 'の' + pick(r, ['ひとり', 'ゆめ', 'ひみつ', 'にっき', 'ばんめ']);
  }
}
const JA_ROMA = sp(`Yuki Haru Sora Ren Rin Mio Aoi Kaito Riku Hina Mei Kou Taku Ryo Kenta Shun Nana Miku Saki Momo Yuu Aki Kai Toma Itsuki Noa Sena Yuma Emi Rui Mizuki Kanata Natsu Fuyu`);
const JA_ROMA2 = sp(`ct kk tt mn ss sk`);

// ---- Korean ----
const KO_SUR = sp(`김 이 박 최 정 강 조 윤 장 임 한 오 서 신 권 황 안 송 류 전 홍 고 문 양 손 배 백 허 유 남 심 노 하 곽 성 차 주 우 구 나 민 진 지 엄 채 원 천 방 공 현 함 변 염 여 추 도 소 석 선 설 마 길 연 위 표 명 기 반 라 왕 금 옥 육 인 맹 제 모 탁 국 어 은 편 용`);
const KO_GIV = sp(`민준 서준 도윤 예준 시우 하준 주원 지호 지후 준우 서연 서윤 지우 하윤 하은 지민 채원 수아 지아 다은 예은 소율 유나 시윤 은서 도현 건우 현우 우진 선우 연우 지훈 승현 민재 재원 유진 수빈 예린 가은 나연 다인 보라 세영 하린 아린 지수 은비 태윤 시현 도영 이안`);
const KO_WORD = sp(`달빛 별빛 바다 구름 노을 햇살 민트초코 딸기우유 초코파이 붕어빵 호떡 떡볶이 김치 고구마 감자 곰돌이 토끼 고양이 강아지 햄찌 펭귄 수달 여우 늑대 호랑이 사자 알파카 밤하늘 새벽 소나기 봄바람 겨울 눈사람 달콤 말랑 몽글 포근 반짝 마카롱 쿠키 푸딩 라떼 아메리카노 복숭아 귤 수박 포도 은하수 유성 피아노 드럼 리듬 멜로디 퇴근 월요일 주말 낮잠 산책 도토리 다람쥐 솜사탕`);
const KO_ROMA = sp(`min jiwoo hana sua yuna jun woo dobi mimi bori choco kong dubu nabi byul dal`);
function ko(r) {
  const st = wpick(r, [['name', 24], ['word', 30], ['wordn', 14], ['nameN', 8], ['roma', 14], ['lat', 10]]);
  switch (st) {
    case 'name': return pick(r, KO_SUR) + pick(r, KO_GIV);
    case 'word': return pick(r, KO_WORD) + (chance(r, .3) ? pick(r, KO_WORD) : '');
    case 'wordn': return pick(r, KO_WORD) + digits(r);
    case 'nameN': return pick(r, KO_GIV) + digits(r);
    case 'roma': return pick(r, KO_ROMA) + (chance(r, .5) ? '_' : '') + (chance(r, .6) ? digits(r) : pick(r, KO_ROMA));
    default: return latin(r, EN_M.concat(EN_F));
  }
}

// ---- Thai ----
const TH_NICK = sp(`ฟ้า เมย์ ต้น มิ้นท์ ปอ บีม ไอซ์ กาย นุ่น แบงค์ ก้อง เอ็ม ตุ๊กตา น้ำ ฝน ปลา แป้ง เบล เฟิร์น ข้าว ออม ใบเตย หมูกรอบ ส้มโอ ข้าวปั้น พลอย โอ๊ต ภูมิ ปั้น นนท์ บอส เจ มายด์ ฟิล์ม มะปราง น้ำตาล แพร ปุ๊กกี้ ข้าวหอม โบว์ แจน ปัน ตูน`);
const TH_LAT = sp(`Mint Fah Ploy Pond Boss Beam Ice Nut Fern Bow Film May Nam Pang Ohm Mild Pream Focus Tonn Gun Aom Jane Prae Ploy Namtan Khao`);
function th(r) {
  const st = wpick(r, [['nick', 38], ['nickn', 14], ['lat', 24], ['latn', 14], ['gen', 10]]);
  switch (st) {
    case 'nick': return pick(r, TH_NICK) + (chance(r, .3) ? pick(r, TH_NICK) : '');
    case 'nickn': return pick(r, TH_NICK) + digits(r);
    case 'lat': return pick(r, TH_LAT) + (chance(r, .4) ? pick(r, ['za', 'tH', 'xx', 'zz', '_th']) : '');
    case 'latn': return lower(pick(r, TH_LAT)) + digits(r);
    default: return latin(r, EN_M.concat(EN_F));
  }
}

const REGION_GEN = {
  'zh-TW': r => zhTW(r, false), 'zh-HK': r => zhTW(r, true), ja, ko, th,
  'en-US': r => latin(r, EN_M.concat(EN_F)), 'en-GB': r => latin(r, EN_M.concat(EN_F)),
  es: r => latin(r, ES), 'pt-BR': r => latin(r, PT), fr: r => latin(r, FR), de: r => latin(r, DE), id: r => latin(r, ID), fil: r => latin(r, FIL), ms: r => latin(r, MS),
};
const FALLBACK = ['Mika', 'Sora', 'Nico', 'Luna', 'Kai', 'Yuki', 'Lumi', 'Remy', 'Nova', 'Echo'];

// the name of an AI: always the same for the same aid and region; passes cleanName / nameProblem and is never a notable person or brand
export function aiNameFor(aid, region) {
  const gen = REGION_GEN[region] || REGION_GEN['en-US'];
  for (let t = 0; t < 14; t++) {
    const r = rngOf(aid, 0x4e41, t);
    let raw = deco(r, gen(r));
    if (nameWidth(raw) > NAME_MAX) continue;
    const cl = cleanName(raw, NAME_MAX);
    if (!cl || cl !== raw || nameWidth(cl) > NAME_MAX || nameProblem(cl) || notable(cl)) continue;
    return cl;
  }
  const r = rngOf(aid, 0x4e42);
  return pick(r, FALLBACK) + String(10 + Math.floor(r() * 90));
}
export const NAME_REGIONS = Object.keys(REGION_GEN);
