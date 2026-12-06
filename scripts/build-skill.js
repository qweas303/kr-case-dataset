// Claude 스킬 패키지 만들기: npm run build:skill
// prompts/analyze.md(분석 절차) + issues/·cases/(지식 자료)를 묶어
// dist/kr-case-analyzer/ 와 dist/kr-case-analyzer.skill(zip)을 만들어요.
// 웹앱으로 옮길 때도 같은 prompts/analyze.md와 dist/knowledge.json을 쓰면 돼요.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const matter = require("gray-matter");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const NAME = "kr-case-analyzer";
const OUT = path.join(DIST, NAME);

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return e.name.endsWith(".md") && !e.name.startsWith("_") ? [p] : [];
  });
}

const fmtDate = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));
const section = (md, title) => {
  const m = md.split(new RegExp(`^## ${title}\\s*$`, "m"))[1];
  return m ? m.split(/^## /m)[0].trim() : "";
};

const cases = walk(path.join(ROOT, "cases")).map((f) => {
  const { data, content } = matter(fs.readFileSync(f, "utf8"));
  return {
    사건번호: String(data["사건번호"]),
    법원: data["법원"],
    선고일: fmtDate(data["선고일"]),
    사건명: data["사건명"],
    전원합의체: !!data["전원합의체"],
    관련조문: data["관련조문"] || [],
    키워드: data["키워드"] || [],
    판시사항: section(content, "판시사항"),
    판결요지: section(content, "판결요지"),
    정리: section(content, "한눈에 보기"),
  };
});
const caseMap = new Map(cases.map((c) => [c.사건번호, c]));

const issues = walk(path.join(ROOT, "issues")).map((f) => {
  const { data, content } = matter(fs.readFileSync(f, "utf8"));
  return {
    id: data.id,
    쟁점: data["쟁점"],
    분야: data["분야"],
    체계: data["체계"],
    근거조문: data["근거조문"] || [],
    요건: data["요건"] || [],
    효과: data["효과"] || [],
    신호: data["신호"] || [],
    판례: data["판례"] || [],
    관련쟁점: data["관련쟁점"] || [],
    법리: section(content, "법리"),
    체크포인트: section(content, "사안 적용 체크포인트"),
    헷갈리는개념: section(content, "헷갈리는 개념"),
  };
}).sort((a, b) => a.체계.localeCompare(b.체계, "ko") || a.id.localeCompare(b.id));

// knowledge.md: 사람이 읽기 좋은 형태(스킬이 읽음)
const bullet = (arr) => arr.map((x) => `- ${x}`).join("\n");
let md = `# 지식 자료\n\n쟁점 카드 ${issues.length}개, 판례 카드 ${cases.length}개. 이 파일은 빌드 스크립트가 자동으로 만들어요. 직접 고치지 말고 issues/·cases/를 고치세요.\n\n`;
md += `## 쟁점 목록\n\n| id | 쟁점 | 체계 | 근거조문 |\n|---|---|---|---|\n`;
md += issues.map((i) => `| ${i.id} | ${i.쟁점} | ${i.체계} | ${i.근거조문.join(", ")} |`).join("\n") + "\n\n";
md += `# 쟁점 카드\n\n`;
for (const i of issues) {
  md += `## [${i.id}] ${i.쟁점}\n\n`;
  md += `- **체계**: ${i.체계}\n- **근거조문**: ${i.근거조문.join(", ")}\n- **관련쟁점**: ${i.관련쟁점.join(", ") || "없음"}\n\n`;
  md += `**요건**\n${bullet(i.요건)}\n\n**효과**\n${bullet(i.효과)}\n\n**사실관계 신호**\n${bullet(i.신호)}\n\n`;
  md += `**법리**\n${i.법리}\n\n**사안 적용 체크포인트**\n${i.체크포인트}\n\n**헷갈리는 개념**\n${i.헷갈리는개념}\n\n`;
  md += `**대표판례**: ${i.판례.map((n) => `${n}${caseMap.has(n) ? "" : "(카드 없음)"}`).join(", ") || "없음"}\n\n---\n\n`;
}
md += `# 판례 카드\n\n`;
for (const c of cases) {
  md += `## ${c.법원} ${c.선고일} 선고 ${c.사건번호} 판결${c.전원합의체 ? " [전원합의체]" : ""}\n\n`;
  md += `- **사건명**: ${c.사건명}\n- **관련조문**: ${c.관련조문.join(", ")}\n- **키워드**: ${c.키워드.join(", ")}\n\n`;
  md += `### 판시사항\n${c.판시사항}\n\n### 판결요지\n${c.판결요지}\n\n### 정리\n${c.정리}\n\n---\n\n`;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "references"), { recursive: true });

const front = fs.readFileSync(path.join(ROOT, "skill", NAME, "frontmatter.yml"), "utf8").trim();
const body = fs.readFileSync(path.join(ROOT, "prompts", "analyze.md"), "utf8")
  .replace(/^# 사실관계 분석 절차\n+이 문서는[^\n]*\n+/, "# 사실관계 분석 (kr-case-analyzer)\n\n");
fs.writeFileSync(path.join(OUT, "SKILL.md"), `---\n${front}\n---\n\n${body}`);
fs.writeFileSync(path.join(OUT, "references", "knowledge.md"), md);
fs.writeFileSync(path.join(DIST, "knowledge.json"), JSON.stringify({ issues, cases }, null, 2));

const zipPath = path.join(DIST, `${NAME}.skill`);
fs.rmSync(zipPath, { force: true });
execFileSync("zip", ["-qr", zipPath, NAME], { cwd: DIST });

console.log(`✓ 쟁점 ${issues.length}개, 판례 ${cases.length}건으로 스킬을 만들었어요 → dist/${NAME}.skill`);
