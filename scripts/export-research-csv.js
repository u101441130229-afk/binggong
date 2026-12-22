// 兵工铸魂·智绘易学AI思政教学应用软件 V1.0
// 匿名研究数据导出脚本：仅导出勾选“同意匿名数据用于研究”的 V2 测评逐题匿名数据（不含姓名、学号、账户 UUID）。
// 用法：npm run export:research [-- --out report/匿名研究数据.csv]

import fs from "node:fs";
import path from "node:path";
import { buildAnonymousResearchCsv, getAssessmentVersion } from "../src/api/analytics.js";
import { ROOT_DIR } from "./_env.js";
import { createAdminClient, fetchAllRows } from "./_supabase.js";

function parseOutPath(argv) {
  const idx = argv.indexOf("--out");
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(ROOT_DIR, argv[idx + 1]);
  }
  return path.join(ROOT_DIR, "report", "匿名研究数据.csv");
}

async function main() {
  const outPath = parseOutPath(process.argv.slice(2));
  const admin = createAdminClient();
  // 仅读取 assessment_results 表，不关联查询 profiles 姓名或学号，从源头杜绝身份信息混入。
  const assessments = await fetchAllRows(function () {
    return admin
      .from("assessment_results")
      .select("id,scores,profile_type,created_at")
      .order("created_at", { ascending: true });
  });

  const v2Total = assessments.filter(function (row) {
    return getAssessmentVersion(row) === 2;
  }).length;
  const consentedCount = assessments.filter(function (row) {
    return getAssessmentVersion(row) === 2 && row?.scores?.consentResearch === true;
  }).length;

  const csv = buildAnonymousResearchCsv(assessments);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, csv, "utf8");

  console.info(`匿名研究 CSV 已生成：${path.relative(ROOT_DIR, outPath)}`);
  console.info(`V2 测评记录共 ${v2Total} 条，其中同意用于研究 ${consentedCount} 条（不含姓名、学号）。`);
}

main().catch(function (error) {
  console.error(`导出匿名研究数据失败：${error.message}`);
  process.exitCode = 1;
});
