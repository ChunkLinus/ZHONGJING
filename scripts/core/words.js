import { Random } from 'sphere-runtime'
import '../libs/hangul.js'
import { Pinyin } from '../libs/pinyin.js'
import { specialCharacterFallback } from '../data/specialCharacterFallback.js'
import { hiraganaRomajiConversion } from '../data/hiraganaRomajiConversion.js'
import { bannedWords } from '../data/bannedWords.js'
import { NC } from '../libs/numbertochinese.js'
import { generateDoublePinyin } from '../data/doublePinyin.js'
import { ZhuyinWordConverter, ZhuyinCharConverter, ZhuyinToQwerty } from '../data/zhuyin.js'

(function() {

	// Collection of alphabet characters.
	global.alphabets = Array.from("abcdefghijklmnopqrstuvwxyz")
	// --- 【通用模组引擎：外部词库加载与解析器】 ---

	global.parseClozeDictionary = function(rawArray) {
		let parsedDict = [];
		if (!Array.isArray(rawArray)) return parsedDict;

		// 中英文常见标点符号正则（用于净化作答词，保证拼音输入纯粹合法）
		const punctuationRegex = /[\s\u3000、，。！？；：“”‘’（）《》〈〉【】,\.\!\?\;\:\"\'\(\)\[\]\-]/g;

		rawArray.forEach(text => {
			if (typeof text !== 'string') return;

			// 提取所有被 {} 包裹的考点及其在原句中的字符物理区间
			let regex = /\{([^}]+)\}/g;
			let match;
			let matches = [];

			while ((match = regex.exec(text)) !== null) {
				matches.push({
					rawText: match[1],
					startIndex: match.index,
					endIndex: match.index + match[0].length
				});
			}

			if (matches.length === 0) return;

			// 对每个考点独立生成一道填空题
			matches.forEach((targetMatch, targetIndex) => {
				// 净化作答词：剔除标点符号，防止拼音库因顿号/逗号报错或无法消除
				let cleanAnswer = targetMatch.rawText.replace(punctuationRegex, "");
				if (!/^[\u3400-\u9fff]+$/.test(cleanAnswer)) return;
				if (!cleanAnswer || cleanAnswer.length === 0) return;

				// 构建题目字符串：使用切片流式拼接，彻底消除 string.replace 重复词覆盖 Bug
				let questionParts = [];
				let lastIndex = 0;

				matches.forEach((m, idx) => {
					// 拼接当前考点之前的原文
					questionParts.push(text.slice(lastIndex, m.startIndex));
					if (idx === targetIndex) {
						// 当前考点挖空
						questionParts.push("[____]");
					} else {
						// 其余考点还原为正常原文（剥离大括号）
						questionParts.push(m.rawText);
					}
					lastIndex = m.endIndex;
				});
				// 拼接末尾原文
				questionParts.push(text.slice(lastIndex));

				let questionStr = questionParts.join("");
				parsedDict.push({ answer: cleanAnswer, question: questionStr, original: text });
			});
		});

		return parsedDict;
	};
	// --- 【ZHONGJING：内置与用户题库双目录扫描引擎】 ---
	global.BUNDLED_MODS_DIR = "@/mods/";
	global.USER_MODS_DIR = "~/mods/";
	global.availableModules = []; 
	global.moduleDatabase = {};  

	global.MOD_DISPLAY_NAMES = {
		"shl_taiyang_1": "太阳病·上篇",
		"shl_taiyang_2": "太阳病·中篇",
		"shl_taiyang_3": "太阳病·下篇",
		"shl_yangming":  "阳明病篇",
		"shl_shaoyang":  "少阳病篇",
		"shl_taiyin":    "太阴病篇",
		"shl_shaoyin":   "少阴病篇",
		"shl_jueyin":    "厥阴病篇",
		"shl_huoluan":   "霍乱与差后篇"
	};

	global.ensureUserModsDirectory = function() {
		if (typeof isOozaru !== "undefined" && isOozaru) return false;
		if (typeof FS === "undefined" || typeof FS.directoryExists !== "function") return false;
		if (!FS.directoryExists(global.USER_MODS_DIR)) {
			try {
				FS.createDirectory(global.USER_MODS_DIR);
			} catch (error) {
				console.log(`无法创建用户题库目录 ${global.USER_MODS_DIR}: ${error}`);
				return false;
			}
		}
		return true;
	};

	global.loadExternalDictionary = async function() {
        // Build a fresh snapshot across bundled @/mods/ and writable ~/mods/ (user files override same ID).
        const modules = {}
        const availableMap = new Map()
        const directories = [global.BUNDLED_MODS_DIR]
        if (global.ensureUserModsDirectory()) directories.push(global.USER_MODS_DIR)

        for (const directory of directories) {
            try {
                const folder = await DirectoryStream.fromURL(directory)
                // Do not explicitly dispose exhausted streams in this neoSphere build.
                while (true) {
                    const file = folder.next()
                    if (file.done) break
                    if (file.value.extension.toLowerCase() !== ".json") continue
                    try {
                        const raw = JSON.parse(await File.load(file.value.fullPath))
                        const dictionary = parseClozeDictionary(raw)
                        if (!dictionary.length) throw new Error("没有有效的 {考点}")
                        const id = file.value.fileName.replace(/\.json$/i, "")
                        modules[id] = dictionary
                        availableMap.set(id, { lang: id, text: MOD_DISPLAY_NAMES[id] || id })
                    } catch (error) {
                        console.log(`跳过题库 ${file.value.fileName}: ${error}`)
                    }
                }
            } catch (error) {
                console.log(`无法读取题库目录 ${directory}: ${error}`)
            }
        }
        global.moduleDatabase = modules
        global.availableModules = Array.from(availableMap.values())

		// 内置默认章节排序，其余自定义文件按名称排序
		const orderKeys = Object.keys(global.MOD_DISPLAY_NAMES);
		global.availableModules.sort((a, b) => {
			let idxA = orderKeys.indexOf(a.lang);
			let idxB = orderKeys.indexOf(b.lang);
			if (idxA !== -1 && idxB !== -1) return idxA - idxB;
			if (idxA !== -1) return -1;
			if (idxB !== -1) return 1;
			return a.lang.localeCompare(b.lang);
		});

		// 绝对防御机制（防崩兜底）
		if (global.availableModules.length === 0) {
			let defaultDict = ["未检测到外部 JSON，{请检查} mods 文件夹。", "当前运行于{内存兜底模式}。"];
			global.moduleDatabase["fallback_sys"] = global.parseClozeDictionary(defaultDict);
			global.availableModules.push({ lang: "fallback_sys", text: "系统兜底模板"})
		}
	};
	// ---------------------------------------------

	// Weight for each button.
	global.buttonWeightGame = [
		100, // direction_up
		100, // direction_down
		100, // direction_left
		100, // direction_right
		100, // button_top
		100, // button_bottom
		100, // button_left
		100, // button_right
		25, // stick_down_left. Too annoying.
		0, // stick_down_right. Too annoying.
		100, // shoulder_button_left
		100, // shoulder_button_right
		100, // shoulder_trigger_left
		100, // shoulder_trigger_right
	]

	global.buttonWeightMenu = [
		100, // direction_up
		100, // direction_down
		100, // direction_left
		100, // direction_right
		0, // button_top. Blocked from generation because it has other uses.
		100, // button_bottom
		100, // button_left
		100, // button_right
		0, // stick_down_left. Too annoying.
		0, // stick_down_right. Too annoying.
		50, // shoulder_button_left
		50, // shoulder_button_right
		50, // shoulder_trigger_left
		50, // shoulder_trigger_right
	]

	// Korean character conversion.
	global.koreanToQwerty = {
		"ㅁ": "a",
		"ㅠ": "b",
		"ㅊ": "c",
		"ㅇ": "d",
		"ㄷ": "e",
		"ㄹ": "f",
		"ㅎ": "g",
		"ㅗ": "h",
		"ㅑ": "i",
		"ㅓ": "j",
		"ㅏ": "k",
		"ㅣ": "l",
		"ㅡ": "m",
		"ㅜ": "n",
		"ㅐ": "o",
		"ㅔ": "p",
		"ㅂ": "q",
		"ㄱ": "r",
		"ㄴ": "s",
		"ㅅ": "t",
		"ㅕ": "u",
		"ㅍ": "v",
		"ㅈ": "w",
		"ㅌ": "x",
		"ㅛ": "y",
		"ㅋ": "z",
		"ㅃ": "Q",
		"ㅉ": "W",
		"ㄸ": "E",
		"ㄲ": "R",
		"ㅆ": "T",
		"ㅒ": "O",
		"ㅖ": "P"
	}
	global.qwertyToKorean = {
		"a": "ㅁ",
		"b": "ㅠ",
		"c": "ㅊ",
		"d": "ㅇ",
		"e": "ㄷ",
		"f": "ㄹ",
		"g": "ㅎ",
		"h": "ㅗ",
		"i": "ㅑ",
		"j": "ㅓ",
		"k": "ㅏ",
		"l": "ㅣ",
		"m": "ㅡ",
		"n": "ㅜ",
		"o": "ㅐ",
		"p": "ㅔ",
		"q": "ㅂ",
		"r": "ㄱ",
		"s": "ㄴ",
		"t": "ㅅ",
		"u": "ㅕ",
		"v": "ㅍ",
		"w": "ㅈ",
		"x": "ㅌ",
		"y": "ㅛ",
		"z": "ㅋ"
	}
	global.chinesePunctuation = {
		"，": ",",
		"！": "!",
		"？": "?",
		"；": ";",
		"：": ":",
		"（": "(",
		"）": ")",
		"［": "[",
		"］": "]",
		"【": "[",
		"】": "]",
		"。": ".",
		"「": '"',
		"」": '"',
		"﹁": '"',
		"﹂": '"',
		"“": '"',
		"”": '"',
		"、": ',',
		"·": '·',
		"《": '"',
		"》": '"',
		"〈": '"',
		"〉": '"'
	}
	global.simplifiedChineseOverride = {
		"谁": [["shui", "shei"]],
		"般若": [["bo"], ["re"]],
		"古朴": [["gu"], ["pu"]],
		"露骨": [["lu"], ["gu"]],
		"似的": [["si"], ["de"]],
		"淡薄": [["dan"], ["bo"]],
		"都会": [["du"], ["hui"]],
		"古乐": [["gu"], ["yue"]],
		"稽查": [["ji"], ["cha"]],
		"那些": [["na"], ["xie"]],
		"普查": [["pu"], ["cha"]],
		"弹拨": [["tan"], ["bo"]],
		"弹劾": [["tan"], ["he"]],
		"弹力": [["tan"], ["li"]],
		"褪色": [["tui"], ["se"]],
		"寻思": [["xun"], ["si"]],
		"隐没": [["yin"], ["mo"]],
		"犹疑": [["you"], ["yi"]],
		"查看": [["cha"], ["kan"]],
		"彻查": [["che"], ["cha"]],
		"纯朴": [["chun"], ["pu"]],
		"大王": [["da"], ["wang"]],
		"调拨": [["diao"], ["bo"]],
		"反弹": [["fan"], ["tan"]],
		"简朴": [["jian"], ["pu"]],
		"基调": [["ji"], ["diao"]],
		"勘查": [["kan"], ["cha"]],
		"禽畜": [["qin"], ["chu"]],
		"弹琴": [["tan"], ["qin"]],
		"弹奏": [["tan"], ["zou"]],
		"巡查": [["xun"], ["cha"]],
		"展露": [["zhan"], ["lu"]],
		"这些": [["zhe"], ["xie"]],
		"着笔": [["zhuo"], ["bi"]],
		"着陆": [["zhuo"], ["lu"]],
		"暴晒": [["bao"], ["shai"]],
		"抽查": [["chou"], ["cha"]],
		"动弹": [["dong"], ["tan"]],
		"民调": [["min"], ["diao"]],
		"审查": [["shen"], ["cha"]],
		"司长": [["si"], ["zhang"]],
		"随行": [["sui"], ["xing"]],
		"推行": [["tui"], ["xing"]],
		"未曾": [["wei"], ["ceng"]],
		"下调": [["xia"], ["tiao"]],
		"胸脯": [["xiong"], ["pu"]],
		"游行": [["you"], ["xing"]],
		"乐手": [["yue"], ["shou"]],
		"侦查": [["zheng"], ["cha"]],
		"追查": [["zhui"], ["cha"]],
		"着实": [["zhuo"], ["shi"]],
		"着眼": [["zhuo"], ["yan"]],
		"回头率": [["hui"], ["tou"], ["lv"]],
		"混血儿": [["hun"], ["xue"], ["er"]],
		"情调": [["qing"], ["diao"]],
		"署长": [["shu"], ["zhang"]],
		"同行": [["tong"], ["xing"]],
		"着手": [["zhuo"], ["shou"]],
		"萝卜": [["luo"], ["bo"]],

		// --- 【古籍与专有名词多音异读白名单】 ---
		"恶寒": [["wu", "e"], ["han"]],
		"恶风": [["wu", "e"], ["feng"]],
		"必恶寒": [["bi"], ["wu", "e"], ["han"]],
		"但恶寒": [["dan"], ["wu", "e"], ["han"]],
		"背恶寒": [["bei"], ["wu", "e"], ["han"]],
		"发热恶寒": [["fa"], ["re"], ["wu", "e"], ["han"]],
		"无热恶寒": [["wu"], ["re"], ["wu", "e"], ["han"]],
		"脉数": [["mai"], ["shuo", "shu"]],
		"数急": [["shuo", "shu"], ["ji"]],
		"脉数急": [["mai"], ["shuo", "shu"], ["ji"]],
		"脉数急者": [["mai"], ["shuo", "shu"], ["ji"], ["zhe"]],
		"强几几": [["jiang", "qiang"], ["jin", "zhi", "ji"], ["jin", "zhi", "ji"]],
		"项背强几几": [["xiang"], ["bei"], ["jiang", "qiang"], ["jin", "zhi", "ji"], ["jin", "zhi", "ji"]],
		"病差": [["bing"], ["chai", "cha"]],
		"瘛疭": [["chi"], ["zong"]],
		"时瘛疭": [["shi"], ["chi"], ["zong"]],
		"怫郁": [["fu"], ["yu"]],
		"啬啬": [["se"], ["se"]],
		"啬啬恶寒": [["se"], ["se"], ["wu", "e"], ["han"]],
		"淅淅": [["xi"], ["xi"]],
		"淅淅恶风": [["xi"], ["xi"], ["wu", "e"], ["feng"]],
		"翕翕": [["xi"], ["xi"]],
		"翕翕发热": [["xi"], ["xi"], ["fa"], ["re"]],
		"直视失溲": [["zhi"], ["shi"], ["shi"], ["sou"]],
		"失溲": [["shi"], ["sou"]],
		"心下痞": [["xin"], ["xia"], ["pi"]],
		"痞": [["pi"]],
		"干呕": [["gan"], ["ou"]],
		"鼻鸣干呕": [["bi"], ["ming"], ["gan"], ["ou"]],
		"鼻鸣干呕者": [["bi"], ["ming"], ["gan"], ["ou"], ["zhe"]],
		"一逆尚引日": [["yi"], ["ni"], ["shang"], ["yin"], ["ri"]],
		"引日": [["yin"], ["ri"]],
		"促命期": [["cu"], ["ming"], ["qi", "ji"]],
		"再逆促命期": [["zai"], ["ni"], ["cu"], ["ming"], ["qi", "ji"]],
		"行其经尽": [["xing"], ["qi"], ["jing"], ["jin"]],
		"少阳": [["shao"], ["yang"]],
		"少阴": [["shao"], ["yin"]],
		"厥阴": [["jue"], ["yin"]],
		"太阳": [["tai"], ["yang"]],
		"阳明": [["yang"], ["ming"]],
		"太阴": [["tai"], ["yin"]],
		"撮空": [["cuo"], ["kong"]],
		"惊痫": [["jing"], ["xian"]],
		"微发黄色": [["wei"], ["fa"], ["huang"], ["se"]],
		"剧则如惊痫": [["ju"], ["ze"], ["ru"], ["jing"], ["xian"]]
	}

	// 中医特异字音单字兜底映射（当长词未被词组覆盖时，单字自动双拼读容错）
	global.tcmCharHeteronyms = {
		"恶": ["wu", "e"],
		"数": ["shuo", "shu"],
		"强": ["jiang", "qiang"],
		"几": ["jin", "zhi", "ji"],
		"差": ["chai", "cha"],
		"瘛": ["chi"],
		"疭": ["zong"],
		"怫": ["fu"],
		"郁": ["yu"],
		"啬": ["se"],
		"淅": ["xi"],
		"翕": ["xi"],
		"痞": ["pi"],
		"溲": ["sou"],
		"解": ["jie", "xie"],
		"干": ["gan"],
		"行": ["xing", "hang"],
		"少": ["shao"],
		"术": ["zhu", "shu"],
		"裈": ["kun"],
		"饮": ["yin"],
		"脉": ["mai", "mo"],
		"衄": ["nv", "nu"],
		"咽": ["yan", "ye"],
		"哕": ["yue", "hui"],
		"晡": ["bu"],
		"谵": ["zhan"],
		"眩": ["xuan"],
		"厥": ["jue"],
		"薤": ["xie"],
		"芒": ["mang"],
		"朴": ["po", "pu"],
		"芍": ["shao", "que"],
		"炮": ["pao"],
		"滑": ["hua"],
		"溏": ["tang"],
		"溺": ["niao", "ni"],
		"躁": ["zao"]
	};

	// ISO Language code converter.
	global.ISOLanguageCode = function(code)
	{
		switch(code.toLowerCase())
		{
			case "zh-tw":
			case "zh-hk":
			case "zh-mo":
				return "tchinese"
		}

		if (code.indexOf("-") > -1)
			switch(code.split("-")[0])
			{
				case "pt": return "brazilian"
				case "fr": return "french"
				case "de": return "german"
				case "it": return "italian"
				case "id": return "indonesian"
				case "ja": return "japanese"
				case "pl": return "polish"
				case "es": return "spanish"
				case "tr": return "turkish"
				case "fi": return "finnish"
				case "ko": return "koreana"
				case "ca": return "catalan"
				case "zh": return "schinese"
				case "uk": return "ukrainian"
				case "ru": return "russian"
			}

		return "english"
	}

	// Simplified Chinese to Pinyin converter init.
	global.pinyin = new Pinyin()

	// Keep record of words & quicktime sequences in use.
	global.wordsInUse = []
	global.wordsInUseMenu = []
	global.cyphersInUse = []

	// Quicktime Character Generator.
	global.genQuicktimeChar = function(weights)
	{
		let randomNumber = Random.discrete(0, weights.reduce((t, c) => t + c, 0))
		for (let i = 0; i < weights.length; i++)
		{
			randomNumber -= weights[i]
			if (randomNumber <= 0) return i
		}
		return 0
	}

	// Convert level number (if applicable)
	global.levelNumberText = function()
	{
		return convertIfChinese(currentLevel, true)
	}

	// Convert trial number (if applicable)
	global.convertIfChinese = function(number, ordinal = false)
	{
		switch(currentUILanguage)
		{
			case "schinese":
			case "tchinese":
			case "tchinese-cangjie":
				return ordinal ? NC.toWordsOrdinal(number) : NC.toWords(number)
			
			default:
				return number
		}
	}

	// Shuffle a string (for Cypher)
	global.shuffle = function(a) {
		let j, x, i
		a = Array.from(a)
		for (i = a.length - 1; i > 0; i--) {
			j = Math.floor(Math.random() * (i + 1))
			x = a[i]
			a[i] = a[j]
			a[j] = x
		}
		return a.join('')
	}

	// Create surface and print hiragana/chinese on it.
	global.createWordSurface = function(word, font)
	{
		let surface = new Surface(font.widthOf(word), font.height);
		font.drawText(surface, 0, 0, word, Color.White);
		return surface;
	};

	// Helper function to get a word assigned.
	global.addWord = function(object, menu = false, length = false, forceWord = null)
	{
		// Use the right collection.
		let currentWords = menu ? wordsInUseMenu : wordsInUse
		
		// Remove object if it already exists.
		removeWord(object, menu)

		// Determine length based on time elapsed.
		if (!length)
		{
			let rand = Random.uniform(0.5, 0.5)
			let timeElapsedScaled = timeElapsed * (omenLevel < -1 ? 1.5 : 1) * missionTier
			if (timeElapsedScaled > 600000 && rand < 0.00000002 * timeElapsedScaled)
				length = 9
			else if (timeElapsedScaled > 420000 && rand < 0.0000001 * timeElapsedScaled)
				length = 8
			else if (timeElapsedScaled > 300000 && rand < 0.0000002 * timeElapsedScaled + 0.005)
				length = 7
			else if (timeElapsedScaled > 180000 && rand < 0.0000004 * timeElapsedScaled + 0.017)
				length = 6
			else if (rand < 0.0000008 * timeElapsedScaled + 0.1)
				length = 5
			else
				length = 4
		}

		// If Omen 2.
		if (omenLevel >= 2) length++

		const objType = object && typeof object.getType === "function" ? object.getType() : null
		const useCloze = !menu && !forceWord && (
			objType === null ||
			(typeof type !== "undefined" && (objType === type.enemy || objType === type.recticle))
		)

		// Get word.
		// 限制去重采样尝试上限，避免小题库死循环
		const maxAttempts = 30; 
		if (forceWord)
		{
			object.word = String(forceWord);
			object.clozeQuestion = null;
			object.clozeOriginal = null;
			object.secondaryText = null;
		}
		else
		{
			let attempts = 0
			
			let currentModuleId = currentGameLanguage || "shl_taiyang_1";
			let dict = global.moduleDatabase[currentModuleId];

			if (!dict || dict.length === 0) {
				let firstKey = Object.keys(global.moduleDatabase).find(k => global.moduleDatabase[k] && global.moduleDatabase[k].length > 0);
				dict = firstKey ? global.moduleDatabase[firstKey] : null;
			}
			if (!dict || dict.length === 0) {
				dict = [{ answer: "测试", question: "请检查题库[____]。", original: "请检查题库{测试}。" }];
			}

			let samplePool = dict;
			if (!useCloze) {
				const shortPool = dict.filter(entry => entry.answer && entry.answer.length <= 3);
				if (shortPool.length > 0) samplePool = shortPool;
			}

			do {
				let sample = Random.sample(samplePool)
				object.word = sample.answer
				if (useCloze) {
					object.clozeQuestion = sample.question
					object.clozeOriginal = sample.original || ("{" + sample.answer + "}")
				} else {
					object.clozeQuestion = null
					object.clozeOriginal = null
				}
			}
			while (
				// 【防堵塞机制】：只有当物理题库里的词汇量 > 20 时，才执行严格的去重检测。
				// 如果是测试用的小题库，直接放行，允许屏幕上出现重复的怪物或背景词。
				samplePool.length > 20 &&
				anyPartialMatches(object.word.toLowerCase(), currentWords)
				&& (attempts++ < maxAttempts)
			)

			object.secondaryText = null
		}
		// Create word surfaces for rendering partially matched East Asian characters.
		// 挖空句子直接走文本绘制管线，仅非挖空短词分配 Surface
		if (isEastAsianPrimaryDisplay && !object.clozeQuestion && typeof Surface !== "undefined")
			object.wordSurface = createWordSurface(object.word, menu ? titleEastAsian : regularEastAsianLarge)
		else
			object.wordSurface = null

		// Get variants.
		object.wordVariants = generateVariants(object.word)

		// Get Quicktime sequence.
		let quicktime = null
		let attempts = 0
		let buttonWeight = menu ? buttonWeightMenu : buttonWeightGame
		do {
			quicktime = []
			for (let i = 0; i < Math.floor(length / 2); i++)
				quicktime.push(genQuicktimeChar(buttonWeight))
		}
		while (anyPartialMatches(quicktime, currentWords) && (attempts++ < maxAttempts))
		object.quicktime = quicktime

		// Append object to wordsInUse.
		currentWords.push([object.word, object.quicktime, object])

		// If not in menu, also generate cypher string.
		if (!menu && missionMode && missionTier == 2)
		{
			object.cypherString = getCypherString(Random.chance(.5) ? 4 : 5, currentWords)
			object.cypherStringVariants = generateVariants(object.cypherString)
			object.cypherQuicktimeString = getCypherQuicktime(5, currentWords)
			cyphersInUse.push([object.cypherString, object.cypherQuicktimeString, object])
		}
		else object.cypherString = null
	}

	// Generate possible word variants.
	global.generateVariants = function(word)
	{
		if (typeof word !== "string" || word.length === 0)
			return [{ word: "", increments: [] }]

		if (/^[a-z]+$/i.test(word))
		{
			const normalized = word.toLowerCase()
			return [{
				word: normalized,
				increments: Array(normalized.length).fill(1)
			}]
		}

		if (isGameKorean)
			return generateKoreanVariants(word)
		
		else if (isGameJapanese)
			return generateRomajiVariants(word)

		else if (isGameTraditionalChinese)
			return generateTChineseVariants(word)

		else if (isGameSimplifiedChinese)
			return generateSChineseVariants(word)

		else
		{
			let variants = [
				{
					word: word,
					increments: Array(word.length).fill(1)
				}
			]
			for (let k = 0; k < word.length; k++)
			{
				let char = word[k]
				if (char in specialCharacterFallback)
				{
					let currentVariantCount = variants.length
					for (let i = 0; i < currentVariantCount; i++)
						for (let j = 0; j < specialCharacterFallback[char].length; j++)
						{
							let variantString = specialCharacterFallback[char][j]
							let increments = [...variants[i].increments]
							increments.splice(k, 1, variantString.length)
							variants.push({
								word: variants[i].word.replace(char, variantString),
								increments: increments
							})
						}
				}
			}
			return variants
		}
	}

	// Regex filter for non-latin characters.
	global.onlyLatinCharacters = new RegExp("^[a-z\-\,\.\"\?\(\) ]*$")

	// Find the position in the increments array for a given character index in the word.
	global.findIncrementPosition = function(increments, charIndex)
	{
		let total = 0
		for (let i = 0; i < increments.length; i++)
		{
			total += increments[i]
			if (total > charIndex)
				return i
		}
		return increments.length - 1
	}

	// Generate Romaji variants from Hiragana.
	global.generateRomajiVariants = function(hiragana)
	{
		let variants = [
			{
				word: hiragana,
				increments: Array(hiragana.length).fill(1)
			}
		]
		for (let m = 3; m > 0; m--)
			for (let k = 0; k <= hiragana.length - m; k++)
			{
				let char = hiragana.substring(k, k + m)
				if (char in hiraganaRomajiConversion)
				{
					let currentVariantCount = variants.length
					for (let i = 0; i < currentVariantCount; i++)
					{
						let charIndex = variants[i].word.indexOf(char)
						if (charIndex === -1)
							continue
						else
							for (let j = 0; j < hiraganaRomajiConversion[char].length; j++)
							{
								let variantString = hiraganaRomajiConversion[char][j]
								let increments = [...variants[i].increments]
								let actualPosition = findIncrementPosition(increments, charIndex)
								let args = [actualPosition, m, variantString.length].concat(Array(m - 1).fill(0))
								Array.prototype.splice.apply(increments, args)
								variants.push({
									word: variants[i].word.replace(char, variantString),
									increments: increments
								})
							}
					}
				}
			}
		return variants.filter(variant => onlyLatinCharacters.test(variant.word))
	}

	// Special async version for Japanese Poet, because it can take a long time.
	global.generateRomajiVariantsAsync = async function(hiragana)
	{
		let variants = [
			{
				word: hiragana,
				increments: Array(hiragana.length).fill(1)
			}
		]
		let generateRomajiVariants = async function(variants, hiragana)
		{
			let timeStart = Date.now()
			for (let m = 3; m > 0; m--)
				for (let k = 0; k <= hiragana.length - m; k++)
				{
					let char = hiragana.substring(k, k + m)
					if (char in hiraganaRomajiConversion)
					{
						let currentVariantCount = variants.length
						for (let i = 0; i < currentVariantCount; i++)
						{
							let charIndex = variants[i].word.indexOf(char)
							if (charIndex === -1)
								continue
							else
								for (let j = 0; j < hiraganaRomajiConversion[char].length; j++)
								{
									// If taking too long, continue next frame.
									if (Date.now() - timeStart > 1)
									{
										await Sphere.sleep(1)
										timeStart = Date.now()
									}

									let variantString = hiraganaRomajiConversion[char][j]
									let increments = [...variants[i].increments]
									let actualPosition = findIncrementPosition(increments, charIndex)
									let args = [actualPosition, m, variantString.length].concat(Array(m - 1).fill(0))
									Array.prototype.splice.apply(increments, args)
									variants.push({
										word: variants[i].word.replace(char, variantString),
										increments: increments
									})
								}
						}
					}

				}
			return variants
		}
		let result = await generateRomajiVariants(variants, hiragana)
		return result.filter(variant => onlyLatinCharacters.test(variant.word))
	}

	// Generate Korean variants.
	global.generateKoreanVariants = function(korean)
	{
		return [
			Array.from(korean).reduce (
				(result, char) => {
					let hangul = Hangul.disassemble(char)
					let hangulKeys = Array.from(hangul).reduce((keys, glyph) => { return keys += glyph in koreanToQwerty ? koreanToQwerty[glyph] : glyph }, "")
					result.word += hangulKeys
					result.increments.push(hangulKeys.length)
					return result
				},
				{ word: "", increments: [] }
			)
		]
	}

	global.generateTChineseVariants = function(chinese)
	{
		const zy = chinese in ZhuyinWordConverter ?
			ZhuyinWordConverter[chinese] :
			chinese.split("").reduce((t, c) => t.concat([ZhuyinCharConverter[c]]), [])
		return [{
			word: zy.join("").split("").map(char => ZhuyinToQwerty[char]).join(""),
			increments: zy.map(word => word.length)
		}]
	}

	// 笛卡尔积组合，生成所有合法拼音排列（拼音双判与异读容错）
	global.generateCartesianVariants = function(pinyinMatrix) {
		let results = [{ word: "", increments: [] }];
		for (let i = 0; i < pinyinMatrix.length; i++) {
			let charPinyins = Array.isArray(pinyinMatrix[i]) ? pinyinMatrix[i] : [pinyinMatrix[i]];
			let uniquePinyins = [];
			for (let p of charPinyins) {
				if (typeof p === 'string' && p.length > 0 && !uniquePinyins.includes(p)) {
					uniquePinyins.push(p);
				}
			}
			if (uniquePinyins.length === 0) continue;

			let nextResults = [];
			for (let current of results) {
				for (let py of uniquePinyins) {
					nextResults.push({
						word: current.word + py,
						increments: [...current.increments, py.length]
					});
				}
			}
			// 限制变体上限防爆（最多 16 种组合变体）
			results = nextResults.length > 16 ? nextResults.slice(0, 16) : nextResults;
		}
		return results;
	};

	function expandPinyinTolerances(variants)
	{
		return variants.reduce((result, variant) => {
			let differentTypings = [variant];

			// Allow all "v"s to be typed with "u".
			while (differentTypings[differentTypings.length - 1].word.includes("v"))
			{
				let current = differentTypings[differentTypings.length - 1];
				differentTypings.push({ word: current.word.replace("v", "u"), increments: current.increments });
			}
			
			// Allow "u"s in certain combinations to be typed with "v".
			["ju", "qu", "xu", "yu"].forEach(exception => {
				while (differentTypings[differentTypings.length - 1].word.includes(exception))
				{
					let current = differentTypings[differentTypings.length - 1];
					differentTypings.push({ word: current.word.replace(exception, exception.replace("u", "v")), increments: current.increments });
				}
			});
			return result.concat(differentTypings);
		}, []);
	}

	global.formatDisplayedPinyin = function(variantString, variants)
	{
		if (!variantString) return ""
		const variantObj = Array.isArray(variants)
			? (variants.find(variant => variant.word == variantString) || variants[0])
			: null
		if (!variantObj || !Array.isArray(variantObj.increments))
			return variantString
		let displayedPinyin = variantString
		let characterCount = 0
		for (let i = 0; i < variantObj.increments.length - 1; i++)
		{
			let v = variantObj.increments[i]
			characterCount += v
			displayedPinyin = displayedPinyin.slice(0, characterCount + i) + " " + displayedPinyin.slice(characterCount + i)
		}
		return displayedPinyin
	}

	global.buildClozePoetParagraph = function(moduleId)
	{
		let dict = global.moduleDatabase && global.moduleDatabase[moduleId];
		if (!dict || dict.length === 0) {
			let firstKey = global.moduleDatabase ? Object.keys(global.moduleDatabase).find(k => global.moduleDatabase[k] && global.moduleDatabase[k].length > 0) : null;
			dict = firstKey ? global.moduleDatabase[firstKey] : null;
		}
		if (!dict || dict.length === 0) return null;

		const seen = new Set();
		const sentences = [];
		for (const entry of dict) {
			const clean = String(entry.original || entry.answer || "").replace(/[{}]/g, "");
			if (clean && !seen.has(clean)) {
				seen.add(clean);
				sentences.push(clean);
			}
		}
		if (sentences.length === 0) return null;

		const picked = [];
		const pool = [...sentences];
		let hanziCount = 0;
		while (pool.length > 0 && hanziCount < 28) {
			const idx = Random.discrete(0, pool.length - 1);
			const sentence = pool.splice(idx, 1)[0];
			const count = (sentence.match(/[\u3400-\u9fff]/g) || []).length;
			if (picked.length > 0 && hanziCount + count > 55) break;
			picked.push(sentence);
			hanziCount += count;
		}

		const combined = picked.join("");
		const tokens = [];
		for (const ch of combined) {
			if (/[\u3400-\u9fff]/.test(ch)) {
				tokens.push({ hanzi: ch, origPunct: "", asciiPunct: "" });
			} else if (tokens.length > 0 && !/\s/.test(ch)) {
				tokens[tokens.length - 1].origPunct += ch;
				if (ch in chinesePunctuation && chinesePunctuation[ch] !== "·") {
					tokens[tokens.length - 1].asciiPunct += chinesePunctuation[ch];
				}
			}
		}
		if (tokens.length === 0) return null;

		const cleanChars = tokens.map(t => t.hanzi).join("");
		const rawPinyin = pinyin.pinyin(cleanChars, {
			style: pinyin.STYLE_NORMAL,
			segment: "segmentit",
			heteronym: false
		});

		const paragraph = [];
		const variants = [];
		for (let i = 0; i < tokens.length; i++) {
			const token = tokens[i];
			const isLast = i === tokens.length - 1;
			const trailingSpace = isLast ? "" : " ";
			paragraph.push(token.hanzi + token.origPunct + trailingSpace);

			const basePinyins = (rawPinyin[i] && Array.isArray(rawPinyin[i])) ? rawPinyin[i] : [];
			let candidates = [];
			if (token.hanzi in tcmCharHeteronyms) {
				candidates = [...tcmCharHeteronyms[token.hanzi]];
				basePinyins.forEach(p => { if (!candidates.includes(p)) candidates.push(p); });
			} else {
				candidates = [...basePinyins];
			}
			const validPinyins = [...new Set(candidates.filter(p => typeof p === "string" && /^[a-z]+$/.test(p)))];
			if (validPinyins.length === 0) return null;

			const suffix = token.asciiPunct + trailingSpace;
			const suffixIncrements = Array(suffix.length).fill(1);
			const tokenVariants = validPinyins.map(py => ({
				word: py + suffix,
				increments: [py.length, ...suffixIncrements]
			}));
			variants.push(expandPinyinTolerances(tokenVariants));
		}

		return { paragraph, variants };
	}

	global.generateSChineseVariants = function(chinese)
	{
		// 1. 获取拼音矩阵（每个字对应包含 1 个或多个合法拼音的数组）
		let pinyinMatrix = [];

		if (chinese in simplifiedChineseOverride) {
			pinyinMatrix = simplifiedChineseOverride[chinese];
		} else {
			let rawPinyin = pinyin.pinyin (
				chinese,
				{
					style: pinyin.STYLE_NORMAL,
					segment: "segmentit",
					heteronym: false
				}
			);

			for (let i = 0; i < chinese.length; i++) {
				let char = chinese[i];
				let basePinyins = (rawPinyin[i] && Array.isArray(rawPinyin[i])) ? [...rawPinyin[i]] : [""];
				if (char in tcmCharHeteronyms) {
					let combined = [...tcmCharHeteronyms[char]];
					basePinyins.forEach(p => {
						if (!combined.includes(p)) combined.push(p);
					});
					pinyinMatrix.push(combined);
				} else {
					pinyinMatrix.push(basePinyins);
				}
			}
		}

		// 2. 笛卡尔积组合，生成所有合法的全拼变体（拼音双判容错）
		let variants = generateCartesianVariants(pinyinMatrix);

		// 3. 容错转换：'v' 与 'u' 互换，'ju'/'qu'/'xu'/'yu' 兼容
		variants = expandPinyinTolerances(variants);

		// 4. 双拼兼容（如果玩家开启了双拼）
		return allowDoublePinyin != null ? 
			[ ...variants, ...generateDoublePinyin(pinyinMatrix, chinese.length == 1) ] :
			variants;
	}

	global.getCypherString = function(length, currentWords, checkForPartialMatch = true)
	{
		let cypherString
		let attempts = 0
		const pool = getWordsOfLength(length)
		do {
			const randomWord = Random.sample(pool)
			const baseWord = Array.isArray(randomWord) ? randomWord[0] : randomWord
			cypherString = shuffle(String(baseWord).replace(/[^a-z]/gi, "").toLowerCase())
		}
		while (
			checkForPartialMatch ?
			(
				(
					anyPartialMatches(cypherString, cyphersInUse) ||
					anyPartialMatches(cypherString, currentWords) ||
					bannedWords.includes(cypherString)
				)
				&& (attempts++ < 1000)
			)
			: false
		)
		return cypherString
	}

	global.getCypherQuicktime = function(length, currentWords, checkForPartialMatch = true)
	{
		const quicktime = [0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13]
		let cypherQuicktime
		let attempts = 0
		do {
			cypherQuicktime = []
			for (let i = 0; i < length; i++)
				cypherQuicktime.push(quicktime[Random.discrete(0, quicktime.length - 1)])
		}
		while (
			checkForPartialMatch ? 
			(
				(anyPartialMatches(cypherQuicktime, cyphersInUse) ||
					anyPartialMatches(cypherQuicktime, currentWords))
				&& (attempts++ < 1000)
			)
			: false
		)
		return cypherQuicktime
	}

	global.anyPartialMatches = function(needle, haystack)
	{
		for (let i = 0; i < needle.length; i++)
		{
			let partial = needle.slice(0, i + 1)
			if (typeof needle === 'string')
			{
				if (haystack.some(v => v[0] === partial))
					return true
			}
			else
			{
				if (haystack.some(v => v[1].equals(partial)))
					return true
			}
		}
		return false
	}

	// Clear Menu words.
	global.clearMenuWords = function()
	{
		for (let i = wordsInUseMenu.length - 1; i >= 0; i--)
			removeWord(wordsInUseMenu[i][2], true)
	}

	// Helper function to remove object from words in use list.
	global.removeWord = function(object, menu = false)
	{
		// Remove word.
		let currentWords = menu ? wordsInUseMenu : wordsInUse
		let currentIndex = currentWords.findIndex(arr => arr[2] == object)
		if (currentIndex >= 0)
		{
			currentWords[currentIndex] = currentWords[currentWords.length - 1]
			currentWords.pop()
		}
		object.word = null

		// Remove Ciphered string.
		if (object.cypherString)
		{
			currentIndex = cyphersInUse.findIndex(arr => arr[2] == object)
			if (currentIndex >= 0)
			{
				cyphersInUse[currentIndex] = cyphersInUse[cyphersInUse.length - 1]
				cyphersInUse.pop()
			}
		}
		object.cypherString = null

		// Clear Korean glyph surface.
		if (object.wordSurface) object.wordSurface = null
	}

	global.getQuickTimeString = function(quicktime)
	{
		let result = ""
		for (const glyph of quicktime)
			result += getXboxGlyph(glyph)
		return result
	}

	global.getXboxGlyph = function(glyph)
	{
		switch(glyph)
		{
			case direction_up: return ''
			case direction_down: return ''
			case direction_left: return ''
			case direction_right: return ''
			case button_top: return ''
			case button_bottom: return ''
			case button_left: return ''
			case button_right: return ''
			case stick_down_left: return ''
			case stick_down_right: return ''
			case shoulder_button_left: return ''
			case shoulder_button_right: return ''
			case shoulder_trigger_left: return ''
			case shoulder_trigger_right: return ''
		}
	}

	global.countMatchAllVariants = function(variants, array2, returnHighestPercMatch = true)
	{
		return variants.reduce (
			(t, c) => {

				// See if there is a match for this variant.
				let m = countMatch(c.word, array2)

				// If complete match, return.
				if (m == c.word.length)
					return { match: c.increments.length, matchActual: c.word.length, word: c.word }

				// Otherwise, if any matches, check match adjusted for multi-char variants.
				if (m > 0)
				{
					let actual = m
					let total = c.word.length
					for (let i = c.increments.length - 1; i >= 0; i--)
					{
						total -= c.increments[i]
						if (total <= m)
						{
							let charGroupSize = 1
							for (let k = i + 1; k < c.increments.length; k++)
								if (c.increments[k] == 0)
									charGroupSize++
							let percentageOfCharGroupMatched = (m - total) / c.increments[i]
							let actualCharInGroupMatched = percentageOfCharGroupMatched * charGroupSize
							m = i + actualCharInGroupMatched
							break
						}
					}

					// Compare with current and return longest match.
					let highestPercMatch = returnHighestPercMatch ? m >= t.match : true
					return actual > t.matchActual && highestPercMatch ? { match: m, matchActual: actual, word: c.word } : t
				}

				// Else keep current.
				else return t
			},
			{ match: 0, matchActual: 0, word: null }
		)
	}

	global.countMatch = function(array1, array2)
	{
		let result = 0
		for (let currentLength = array1.length; currentLength > 0; currentLength--)
			if (isMatch(array1, array2, currentLength))
			{
				result = currentLength
				break
			}
		return result
	}

	global.isMatch = function(array1, array2, length)
	{
		for (let currentChar = 0; currentChar < length; currentChar++)
			 if (array1[currentChar] != array2[array2.length - length + currentChar])
				 return false
		 return true
	}
})()

function getWordsOfLength(length)
{
	// Verify length.
	if (length < 4) {
		length = 4
	}
	else if (length > 9) {
		length = 9
	}
	let wordlist = (typeof wordlists !== "undefined" && (wordlists[currentGameLanguage] || wordlists.english)) || { "4": ["abcd"], "5": ["abcde"] }
	while (length >= 4)
	{
		let wordsOfLength = wordlist[length.toString()]
		if (wordsOfLength && wordsOfLength.length > 0)
			return wordsOfLength
		length--
	}
}
