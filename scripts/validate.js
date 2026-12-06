// 판례 파일 형식 검사: node scripts/validate.js
// PR이 올라오면 GitHub Actions가 자동으로 실행해요.
const fs = require("fs");
const path = require("path");
const matter = require("gray-matter");

const CASES_DIR = path.join(__dirname, "..", "cases");
const REQUIRED = ["사건번호", "법원", "선고일", "사건명", "분야", "관련조문", "키워드"];
const FIELDS = ["민법", "형법", "헌법", "민사소송법", "형사소송법", "상법", "행정법"];
const REQUIRED_SECTIONS = ["## 판시사항", "## 판결요지", "## 한눈에 보기"];

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return e.name.endsWith(".md") && !e.name.startsWith("_") ? [p] : [];
  });
}

let errors = 0;
const seen = new Map();
const files = walk(CASES_DIR);

for (const file of files) {
  const rel = path.relative(process.cwd(), file);
  const fail = (msg) => { console.error(`✗ ${rel}: ${msg}`); errors++; };

  let doc;
  try {
    doc = matter(fs.readFileSync(file, "utf8"));
  } catch (e) {
    fail(`머리말(YAML)을 읽을 수 없어요 — ${e.message}`);
    continue;
  }
  const d = doc.data;

  for (const k of REQUIRED) if (d[k] === undefined || d[k] === "") fail(`필수 항목 '${k}'이(가) 비어 있어요`);

  const no = String(d["사건번호"] ?? "");
  if (no && !/^\d{2,4}[가-힣]{1,4}\d+$/.test(no)) fail(`사건번호 형식이 이상해요: ${no}`);
  if (no && path.basename(file, ".md") !== no) fail(`파일 이름이 사건번호와 달라요 (${no}.md 이어야 해요)`);
  if (no && seen.has(no)) fail(`이미 있는 판례예요: ${seen.get(no)}`);
  if (no) seen.set(no, rel);

  const date = d["선고일"] instanceof Date ? d["선고일"].toISOString().slice(0, 10) : String(d["선고일"] ?? "");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(`선고일은 YYYY-MM-DD 형식이어야 해요: ${date}`);

  if (d["분야"] && !FIELDS.includes(d["분야"])) fail(`분야는 ${FIELDS.join("/")} 중 하나여야 해요`);
  for (const k of ["관련조문", "키워드"]) if (d[k] !== undefined && !Array.isArray(d[k])) fail(`'${k}'은(는) 목록(- 항목) 형식이어야 해요`);
  for (const law of d["관련조문"] || []) if (!/제\d+조/.test(law)) fail(`관련조문 형식이 이상해요: ${law} (예: 민법 제750조)`);

  for (const s of REQUIRED_SECTIONS) if (!doc.content.includes(s)) fail(`'${s}' 섹션이 없어요`);

  const ox = doc.content.split("## OX")[1];
  if (ox) {
    for (const line of ox.split("\n").filter((l) => l.trim().startsWith("- "))) {
      if (!/^- \[(O|X)\] .+ — .+/.test(line.trim())) fail(`OX 형식이 이상해요: "${line.trim()}" (예: - [O] 지문 — 해설)`);
    }
  }
}

// ── 쟁점 카드 검사 ─────────────────────────────────
const ISSUES_DIR = path.join(__dirname, "..", "issues");
const ISSUE_REQUIRED = ["id", "쟁점", "분야", "체계", "근거조문", "요건", "효과", "신호"];
const issueFiles = fs.existsSync(ISSUES_DIR) ? walk(ISSUES_DIR) : [];
const issueIds = new Map();
const issueDocs = [];

for (const file of issueFiles) {
  const rel = path.relative(process.cwd(), file);
  const fail = (msg) => { console.error(`✗ ${rel}: ${msg}`); errors++; };
  let d;
  try {
    d = matter(fs.readFileSync(file, "utf8")).data;
  } catch (e) {
    fail(`머리말(YAML)을 읽을 수 없어요 — ${e.message}`);
    continue;
  }
  for (const k of ISSUE_REQUIRED) if (d[k] === undefined || d[k] === "" || (Array.isArray(d[k]) && !d[k].length)) fail(`필수 항목 '${k}'이(가) 비어 있어요`);
  if (d.id && !/^[a-z0-9-]+$/.test(d.id)) fail(`id는 영문 소문자·숫자·하이픈만 써요: ${d.id}`);
  if (d.id && path.basename(file, ".md") !== d.id) fail(`파일 이름이 id와 달라요 (${d.id}.md 이어야 해요)`);
  if (d.id && issueIds.has(d.id)) fail(`이미 있는 쟁점 id예요: ${issueIds.get(d.id)}`);
  if (d.id) issueIds.set(d.id, rel);
  if (d["분야"] && !FIELDS.includes(d["분야"])) fail(`분야는 ${FIELDS.join("/")} 중 하나여야 해요`);
  for (const k of ["근거조문", "요건", "효과", "신호", "판례", "관련쟁점"]) if (d[k] !== undefined && !Array.isArray(d[k])) fail(`'${k}'은(는) 목록(- 항목) 형식이어야 해요`);
  for (const law of d["근거조문"] || []) if (!/제\d+조/.test(law)) fail(`근거조문 형식이 이상해요: ${law} (예: 민법 제750조)`);
  for (const n of d["판례"] || []) if (!seen.has(String(n))) fail(`판례 ${n}의 카드가 cases/에 없어요. 판례 카드를 먼저 추가해 주세요`);
  issueDocs.push({ rel, d });
}
for (const { rel, d } of issueDocs) {
  for (const id of d["관련쟁점"] || []) if (!issueIds.has(id)) { console.error(`✗ ${rel}: 관련쟁점 '${id}'이(가) 없어요`); errors++; }
}

if (errors) {
  console.error(`\n${files.length}개 파일 중 문제 ${errors}건`);
  process.exit(1);
}
console.log(`✓ 판례 ${files.length}건, 쟁점 ${issueFiles.length}개 모두 통과`);
