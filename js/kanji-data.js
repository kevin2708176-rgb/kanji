// 学年メタデータ・問題データ統合・全漢字辞書の構築
window.KanjiBank = (function () {
  const GRADES = [
    { id: 1, short: "小1", label: "小学1年生", furigana: "しょうがく 1ねんせい", color: "#ff7043", badge: "1文字" },
    { id: 2, short: "小2", label: "小学2年生", furigana: "しょうがく 2ねんせい", color: "#ffa726", badge: "1文字" },
    { id: 3, short: "小3", label: "小学3年生", furigana: "しょうがく 3ねんせい", color: "#66bb6a", badge: "1文字" },
    { id: 4, short: "小4", label: "小学4年生", furigana: "しょうがく 4ねんせい", color: "#26a69a", badge: "1〜2文字" },
    { id: 5, short: "小5", label: "小学5年生", furigana: "しょうがく 5ねんせい", color: "#42a5f5", badge: "1〜2文字" },
    { id: 6, short: "小6", label: "小学6年生", furigana: "しょうがく 6ねんせい", color: "#5c6bc0", badge: "1〜2文字" },
    { id: 7, short: "中1", label: "中学1年生", furigana: "ちゅうがく 1ねんせい", color: "#7e57c2", badge: "1〜2文字" },
    { id: 8, short: "中2", label: "中学2年生", furigana: "ちゅうがく 2ねんせい", color: "#ab47bc", badge: "1〜2文字" },
    { id: 9, short: "中3", label: "中学3年生", furigana: "ちゅうがく 3ねんせい", color: "#ec407a", badge: "1〜2文字" }
  ];

  // 認識辞書の幅を広げるための補助常用漢字
  const EXTRA_KANJI =
    "亜哀愛悪圧扱安案暗以衣位囲医依委威為胃移偉意違維慰遺緯域育一壱逸芋引印因咽姻員院飲陰隠韻" +
    "右宇羽雨運雲永泳英映栄営詠影鋭衛易疫益液駅悦越謁閲円延沿炎宴援園煙猿遠鉛塩演縁汚王凹央" +
    "応往押欧殴桜翁奥横岡屋億憶虞乙卸音恩温穏下化火加可仮何花佳価果河科架夏家荷華菓貨渦過嫁" +
    "暇禍靴寡歌箇稼課蚊我画芽賀雅餓介回灰会快戒改怪拐悔海界皆械絵開階塊楷解潰壊懐貝外害街慨" +
    "該概垣各角拡革格核殻郭覚較隔閣確獲嚇穫学岳楽額掛潟括活喝渇割滑褐轄且株刈干刊甘汗缶完肝" +
    "官冠巻看陥乾勘患貫寒喚堪換敢棺款間閑勧寛幹感漢慣管関歓監緩憾還館環簡観艦鑑丸含岸岩眼頑" +
    "顔願企危机気岐希忌汽奇祈季紀軌既記起飢鬼帰基寄規喜幾揮期棋貴棄旗器輝機騎技宜偽欺義疑儀" +
    "戯擬犠菊吉喫詰却客脚逆虐九久及弓丘旧休吸朽臼求究泣急級糾宮救球給窮牛去巨居拒拠挙虚許距" +
    "魚漁凶共叫狂京享供協況峡挟狭恐恭胸脅強教郷境橋矯鏡競響驚仰暁業凝曲局極玉斤均近金菌勤琴" +
    "筋禁緊謹襟吟銀区句苦駆具愚空偶遇隅串屈掘繰君訓勲薫軍郡群兄刑形系径茎係型契計恵啓掲渓経" +
    "蛍敬景軽傾携継慶憩警鶏芸迎鯨劇撃激欠穴血決結傑潔月犬件見券肩建研県健兼剣軒圏堅検嫌献絹" +
    "遣権憲賢謙繭顕験懸元幻玄言弦限原現減源厳己戸古呼固孤弧故枯個庫湖雇誇鼓顧五互午呉後娯悟" +
    "碁語誤護口工公孔功巧広甲交光向后好江考行坑孝抗攻更効幸拘肯侯厚恒洪皇紅荒郊香候校耕航貢" +
    "降高康控黄慌港硬絞項溝鉱構綱酵稿興衡鋼講購乞号合拷剛豪克告谷刻国黒穀酷獄骨込今困昆恨根" +
    "婚混痕紺魂墾懇左佐沙査砂唆差詐鎖座才再災妻砕宰栽彩採済祭斎細菜最裁債催歳載際在材剤財罪" +
    "崎作削昨策索酢搾錯咲冊札刷殺察撮擦雑皿三山参桟蚕惨産傘散算酸賛残暫士子支止氏仕史司四市" +
    "矢旨死糸至伺志私使刺始姉枝祉肢姿思指施師紙脂視紫詞歯嗣試詩資飼誌雌賜諮示字寺次耳自似児" +
    "事侍治持時滋慈辞磁餌璽鹿式識軸七叱失室疾執湿漆質実芝写社車舎者射捨赦斜煮遮謝邪蛇尺借酌" +
    "釈爵若弱寂手主守朱取狩首殊珠酒種趣寿受授需儒樹収囚州舟秀周宗拾秋臭修終習週就衆集愁酬醜" +
    "蹴襲十充住柔重従渋銃獣縦叔祝宿淑粛縮塾熟出述術俊春瞬旬巡盾准殉純循順準潤遵処初所書庶暑" +
    "署緒諸女如助序叙徐除小升少召匠床抄肖尚招承昇松沼昭宵将消症祥称笑唱商渉章紹訟勝掌晶焼焦" +
    "硝粧詔証象傷奨照詳彰障衝賞償礁鐘上丈冗条状乗城浄剰常情場畳蒸縄壌嬢錠譲醸色食植殖飾触嘱" +
    "織職辱心申伸臣身辛侵信津神唇娠振浸真針深紳進森診寝慎新審震薪親人刃仁尽迅甚陣尋図水吹垂" +
    "炊帥粋衰推酔遂睡穂錘随髄枢崇数据杉澄寸世瀬是井正生西声制姓征性青斉政星牲省凄逝清盛婿晴" +
    "勢聖誠精製誓静請整税夕斥石赤昔析席隻惜責跡積績籍切折拙窃接設雪摂節説舌絶千川占先宣専泉" +
    "浅洗染扇栓旋船戦践銭銑潜線遷選薦繊鮮全前善然禅漸繕塑措粗組疎訴塑礎双壮早争走奏相荘草送" +
    "倉捜挿桑掃曹巣窓創喪葬装僧想層総遭槽操燥霜騒藻造像増憎蔵贈臓即束足促則息捉速側測俗族属" +
    "賊続卒率存村孫尊損他多打妥堕惰太対体耐待怠胎退帯泰袋貸隊滞態大代台第題滝宅択沢卓拓託濁" +
    "諾但達脱奪棚谷丹単炭胆探淡短嘆端綻誕鍛団男段断弾暖談壇値知地池痴稚置遅竹畜逐蓄築秩窒茶" +
    "着嫡中仲虫沖宙忠抽注昼柱衷鋳駐著貯丁弔庁兆町長挑帳張彫眺釣頂鳥朝脹超腸跳徴澄聴懲直勅捗" +
    "沈珍朕陳賃鎮追墜通痛坪釣低呈廷弟定底抵邸亭貞帝訂庭逓停偵堤提程艇締泥的笛摘滴適敵迭哲鉄" +
    "徹撤天典店点展添転田伝殿電斗吐徒途都渡塗賭土奴努度怒刀冬灯当投豆東到逃倒凍唐島桃討透党" +
    "悼盗陶塔搭棟湯痘登答等筒統稲踏糖頭謄藤闘騰同洞胴動堂童道働銅導峠匿特得督徳篤毒独読凸突" +
    "届屯豚頓貪鈍曇丼内縄南軟難二尼弐肉日入乳尿任妊忍認寧熱年念捻粘燃悩納能脳農濃把波派破覇" +
    "馬婆拝杯背肺俳配排敗廃輩売倍梅培陪媒買賠白伯拍泊迫舶博薄麦漠縛爆箱畑肌八鉢発髪伐抜罰閥" +
    "反半犯帆伴判坂板版班畔般販斑搬煩頒範繁藩晩番蛮盤比皮妃否批彼披肥非卑飛疲秘被悲扉費碑罷" +
    "避尾美備微鼻匹必泌筆姫百氷表俵票評漂標苗秒病描猫品浜貧賓頻敏瓶不夫父付布扶府怖附負赴浮" +
    "婦符富普腐敷膚賦譜侮武部舞封風伏服副幅復福腹複覆払沸仏物粉紛雰噴墳憤奮分文聞丙平兵併並" +
    "柄陛閉塀幣弊蔽米壁癖別片辺返変偏遍編弁便勉歩保捕補舗母募墓慕暮簿方包芳邦奉宝抱放法泡胞" +
    "俸倣峰砲崩訪報豊飽褒縫亡乏忙坊妨忘防房脂肪某冒剖紡望傍帽棒貿暴膨謀北木朴牧僕墨撲没堀本" +
    "奔翻凡盆麻摩磨魔毎妹枚昧埋幕膜枕又末抹万満慢漫未味魅岬密脈妙民眠矛務無夢霧娘名命明迷盟" +
    "銘鳴滅免面綿麺茂模毛妄盲耗猛網目黙紋門問もん夜野厄役約訳薬躍柳愉油癒諭輸唯優勇友有幽悠" +
    "郵猶裕遊雄誘憂融与予余誉預幼用羊妖洋要容庸揚揺葉陽溶腰様踊窯養擁謡曜抑浴欲翌翼羅裸来雷" +
    "頼絡落酪辣乱卵覧濫藍欄吏利里理痢裏履離陸立律略柳流留竜粒隆硫旅虜慮了両良料涼猟陵量僚領" +
    "寮療糧力緑林厘倫輪隣臨涙累塁類令礼冷励戻例鈴零霊隷齢麗暦歴列劣烈裂恋連廉練錬炉路露老労" +
    "郎朗浪廊楼漏六録麓論和話賄惑枠湾腕";

  const byGrade = {};
  const strokeMap = {};
  const kanjiSet = new Set();
  const gradeKanjiSets = {};

  function init() {
    const elem = window.KANJI_DATA_ELEM || {};
    const jh = window.KANJI_DATA_JH || {};

    for (let g = 1; g <= 9; g++) {
      const raw = elem[g] || jh[g] || [];
      gradeKanjiSets[g] = new Set();
      byGrade[g] = raw.map((item, idx) => {
        const [sentence, reading, answer, strokes, hint] = item;
        const chars = Array.from(answer);
        chars.forEach((ch, i) => {
          kanjiSet.add(ch);
          gradeKanjiSets[g].add(ch);
          if (strokes && strokes[i]) {
            strokeMap[ch] = strokes[i];
          }
        });
        return {
          id: `g${g}_${idx}`,
          grade: g,
          sentence,
          reading,
          answer,
          chars,
          strokes: strokes || chars.map(() => 6),
          hint: hint || ""
        };
      });
    }

    // 補助常用漢字も辞書に追加（重複はSetが除去）
    for (const ch of Array.from(EXTRA_KANJI)) {
      if (/[\u4e00-\u9faf]/.test(ch)) {
        kanjiSet.add(ch);
      }
    }
  }

  init();

  function getGrades() {
    return GRADES;
  }

  function getGradeInfo(gradeId) {
    return GRADES.find((g) => g.id === gradeId) || GRADES[0];
  }

  function getQuestions(gradeId) {
    if (gradeId === "all") {
      let all = [];
      for (let g = 1; g <= 9; g++) all = all.concat(byGrade[g]);
      return all;
    }
    return (byGrade[gradeId] || []).slice();
  }

  function getAllKanji() {
    return Array.from(kanjiSet);
  }

  function getGradeKanjiSet(gradeId) {
    if (gradeId === "all") return kanjiSet;
    return gradeKanjiSets[gradeId] || kanjiSet;
  }

  function getStrokeCount(ch) {
    return strokeMap[ch] || null;
  }

  function getTotalQuestionCount() {
    let total = 0;
    for (let g = 1; g <= 9; g++) total += (byGrade[g] || []).length;
    return total;
  }

  return {
    getGrades,
    getGradeInfo,
    getQuestions,
    getAllKanji,
    getGradeKanjiSet,
    getStrokeCount,
    getTotalQuestionCount
  };
})();
