import categories from "../data/categories.json" with { type: "json" };
import formal from "../data/questions.json" with { type: "json" };
export { categories };
export type Question = {
  id: string;
  categoryId: string;
  question: string;
  options: Record<string, string>;
  answer: string;
  explanation: string;
  difficulty?: string;
};
// 演示题独立于正式题库；每条依次为题干、四选项、正确选项下标、解析。
const seeds: Record<string, [string, string[], number, string][]> = {
  astronomy: [
    [
      "太阳系中体积最大的行星是？",
      ["地球", "木星", "土星", "海王星"],
      1,
      "木星是太阳系中体积和质量最大的行星。",
    ],
    [
      "月球本身会发出可见光吗？",
      [
        "会，来自核聚变",
        "会，来自火山",
        "不会，主要反射太阳光",
        "只有满月时会",
      ],
      2,
      "月光主要是月面反射的太阳光。",
    ],
    [
      "光年是什么单位？",
      ["时间", "亮度", "质量", "距离"],
      3,
      "光年是光在真空中一年经过的距离。",
    ],
    [
      "地球自转主要造成什么现象？",
      ["四季变化", "昼夜交替", "月相变化", "日食"],
      1,
      "地球自转使不同区域交替朝向太阳，形成昼夜。",
    ],
    [
      "太阳的主要能量来源是？",
      ["化学燃烧", "核聚变", "核裂变", "引力反射"],
      1,
      "太阳核心的氢核聚变为氦，释放能量。",
    ],
  ],
  computer: [
    [
      "二进制的 1010 对应十进制的多少？",
      ["8", "9", "10", "12"],
      2,
      "1×8 + 0×4 + 1×2 + 0×1 = 10。",
    ],
    [
      "HTTP 状态码 404 通常表示？",
      ["请求成功", "资源未找到", "服务器重启", "密码正确"],
      1,
      "404 Not Found 表示服务器未找到请求的资源。",
    ],
    [
      "以下哪个主要用于网页样式？",
      ["SQL", "HTML", "CSS", "Python"],
      2,
      "CSS 用来描述网页的外观和布局。",
    ],
    [
      "CPU 的中文名称是？",
      ["中央处理器", "图形处理器", "随机存储器", "固态硬盘"],
      0,
      "CPU 即中央处理器，负责执行程序指令。",
    ],
    [
      "以下哪一种是先进先出的数据结构？",
      ["栈", "队列", "树", "集合"],
      1,
      "队列通常遵循 FIFO，即先进先出。",
    ],
  ],
  history: [
    [
      "秦朝统一六国是在公元前哪一年？",
      ["221 年", "202 年", "256 年", "1046 年"],
      0,
      "公元前 221 年，秦统一六国。",
    ],
    [
      "《史记》的作者是？",
      ["司马光", "班固", "司马迁", "陈寿"],
      2,
      "司马迁著《史记》，是纪传体通史。",
    ],
    [
      "文艺复兴通常被认为首先兴起于？",
      ["英国", "意大利", "德国", "俄罗斯"],
      1,
      "文艺复兴首先在意大利城市兴起。",
    ],
    [
      "中国古代科举制度在隋代开始形成，哪一朝代废除？",
      ["唐", "宋", "明", "清"],
      3,
      "清政府于 1905 年废除科举制度。",
    ],
    [
      "第一届现代奥林匹克运动会举办于哪座城市？",
      ["巴黎", "伦敦", "雅典", "罗马"],
      2,
      "1896 年，第一届现代奥运会在雅典举行。",
    ],
  ],
  english: [
    [
      "“child”的复数是？",
      ["childs", "children", "childes", "childrens"],
      1,
      "child 的不规则复数形式是 children。",
    ],
    [
      "“Break a leg!”通常用来表达？",
      ["祝你好运", "让你休息", "感到愤怒", "真的摔伤"],
      0,
      "这是祝演出顺利、祝好运的习惯表达。",
    ],
    [
      "哪一个词表示“图书馆”？",
      ["laboratory", "library", "literary", "laundry"],
      1,
      "library 是图书馆，laboratory 是实验室。",
    ],
    [
      "“She ___ to school every day.” 应填？",
      ["go", "going", "goes", "gone"],
      2,
      "一般现在时第三人称单数，动词用 goes。",
    ],
    [
      "“generous”最接近哪个意思？",
      ["吝啬的", "慷慨的", "疲倦的", "安静的"],
      1,
      "generous 表示慷慨的、大方的。",
    ],
  ],
  math: [
    [
      "一个三角形的内角和是多少度（欧氏平面）？",
      ["90°", "180°", "270°", "360°"],
      1,
      "欧氏平面三角形的内角和为 180°。",
    ],
    [
      "以下哪个是质数？",
      ["1", "9", "15", "17"],
      3,
      "17 只有 1 和它本身两个正因数。",
    ],
    ["2 的 5 次方是多少？", ["10", "16", "25", "32"], 3, "2×2×2×2×2 = 32。"],
    [
      "抛一枚均匀硬币两次，两次都是正面的概率是？",
      ["1/2", "1/3", "1/4", "3/4"],
      2,
      "两次独立，每次正面概率 1/2，相乘为 1/4。",
    ],
    [
      "圆的面积公式是？",
      ["2πr", "πr²", "πd", "r²/2"],
      1,
      "半径为 r 的圆面积为 πr²。",
    ],
  ],
  biology: [
    [
      "人类成熟红细胞通常没有哪种结构？",
      ["细胞膜", "细胞质", "血红蛋白", "细胞核"],
      3,
      "人类成熟红细胞失去细胞核，利于携氧。",
    ],
    [
      "植物光合作用主要发生在？",
      ["线粒体", "叶绿体", "细胞壁", "液泡"],
      1,
      "叶绿体是植物光合作用的主要场所。",
    ],
    [
      "DNA 双螺旋中，A 通常与哪个碱基配对？",
      ["A", "C", "G", "T"],
      3,
      "DNA 中 A 与 T 配对，C 与 G 配对。",
    ],
    [
      "以下哪种动物属于哺乳动物？",
      ["鲨鱼", "企鹅", "海豚", "鳄鱼"],
      2,
      "海豚用肺呼吸、胎生并哺乳，属于哺乳动物。",
    ],
    [
      "人体最大的器官是？",
      ["肝脏", "心脏", "皮肤", "肺"],
      2,
      "按覆盖面积和总体质量，皮肤是人体最大的器官。",
    ],
  ],
};
export const demoQuestions: Question[] = Object.entries(seeds).flatMap(
  ([categoryId, rows]) =>
    rows.map(([question, options, index, explanation], i) => ({
      id: `demo-${categoryId}-${i + 1}`,
      categoryId,
      question,
      options: Object.fromEntries(options.map((o, j) => ["ABCD"[j], o])),
      answer: "ABCD"[index],
      explanation,
      difficulty: "easy",
    })),
);
export function validateBank(bank: Question[]) {
  const ids = new Set<string>();
  for (const q of bank) {
    if (
      !q.id ||
      ids.has(q.id) ||
      !categories.some((c) => c.id === q.categoryId) ||
      !q.question?.trim() ||
      !q.explanation?.trim() ||
      Object.keys(q.options ?? {})
        .sort()
        .join("") !== "ABCD" ||
      !Object.values(q.options).every(
        (o) => typeof o === "string" && o.trim(),
      ) ||
      !"ABCD".split("").includes(q.answer)
    )
      throw new Error(`题库格式错误：${q.id}`);
    ids.add(q.id);
  }
}
export const formalQuestions = formal as Question[];
validateBank(formalQuestions);
validateBank(demoQuestions);
