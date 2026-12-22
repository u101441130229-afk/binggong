import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ATTENTION_EXPECTED_VALUE,
  DIMS,
  TYPES,
  attentionQ,
  optLabels,
  optValues,
  qs,
  spQ1,
  spQ2,
  toLevel,
  toLevelV1,
  toLevelV2,
} from "../src/constants.js";
import {
  buildAnonymousResearchCsv,
  buildProfileFromAssessment,
  buildStudentRecords,
  computeDimensionAverages,
  computeProfileV2,
  getAssessmentVersion,
} from "../src/api/analytics.js";

test("V2 survey has 24 items (3 per dimension), 5-point scale, 1 attention item, and intact guide items", () => {
  assert.equal(qs.length, 24);
  for (const dim of DIMS) {
    const dimItems = qs.filter((q) => q.dim === dim);
    assert.equal(dimItems.length, 3, `Expected 3 items for ${dim}`);
  }
  assert.deepEqual(optLabels, ["完全不符合", "不太符合", "一般", "比较符合", "完全符合"]);
  assert.deepEqual(optValues, [1, 2, 3, 4, 5]);
  assert.equal(attentionQ.text, "本题请选择'不太符合'");
  assert.equal(optLabels[ATTENTION_EXPECTED_VALUE - 1], "不太符合");
  assert.equal(spQ1.text, "坦白说，你觉得自己现在对兵工/国防这块是什么状态？");
  assert.equal(spQ2.labels[1], "希望老师或辅导员能专门聊聊");
});

test("V2 dimension thresholds (<3 L, 3..<4 M, >=4 H) and V1 compatibility work accurately", () => {
  assert.equal(toLevelV2(2.67), "L");
  assert.equal(toLevelV2(3), "M");
  assert.equal(toLevelV2(3.67), "M");
  assert.equal(toLevelV2(4), "H");
  assert.equal(toLevelV2(5), "H");
  assert.equal(toLevel(4, 1), "L");
  assert.equal(toLevel(6, 1), "M");
  assert.equal(toLevel(7, 1), "H");
  assert.equal(toLevelV1(7), "H");
});

test("All 8 profile types remain reachable and reasonable under V2 1-5 thresholds", () => {
  const scoreForLevel = { L: 2, M: 3, H: 5 };
  for (const type of Object.values(TYPES)) {
    if (!type.pattern) continue;
    const answers = { attention_check: 2, guide_gate_q1: 1 };
    type.pattern.split("").forEach((lvlChar, dimIdx) => {
      const dim = DIMS[dimIdx];
      const val = scoreForLevel[lvlChar];
      qs.filter((q) => q.dim === dim).forEach((q) => {
        answers[q.id] = val;
      });
    });
    const result = computeProfileV2(answers);
    assert.equal(result.final.code, type.code, `Expected ${type.code} to match its own pattern under V2`);
    assert.equal(result.attentionPass, true);
  }
  // GUIDE via spQ1 = 3
  const guideAnswers = { attention_check: 4, guide_gate_q1: 3, guide_gate_q2: 2 };
  qs.forEach((q) => {
    guideAnswers[q.id] = 4;
  });
  const guideRes = computeProfileV2(guideAnswers);
  assert.equal(guideRes.final.code, "GUIDE");
  assert.equal(guideRes.attentionPass, false);
  assert.deepEqual(guideRes.guide, { q1: 3, q2: 2 });
});

test("V1 and V2 assessment scores are parsed and aggregated separately without cross-contamination", () => {
  const profiles = [
    { id: "u1", login_id: "202601", name: "甲", class_code: "1班", major: "专业A" },
    { id: "u2", login_id: "202602", name: "乙", class_code: "1班", major: "专业A" },
  ];
  const assessments = [
    {
      id: "a_v1",
      user_id: "u1",
      profile_type: "SOLID",
      created_at: "2026-11-10T00:00:00Z",
      scores: { raw: { PA: 8, MP: 7, VS: 6, CC: 6, CT: 5, SC: 7, CD: 8, IR: 6 } },
    },
    {
      id: "a_v2",
      user_id: "u2",
      profile_type: "VALUE",
      created_at: "2026-12-22T00:00:00Z",
      scores: { version: 2, raw: { PA: 3.33, MP: 3.67, VS: 4, CC: 3, CT: 4.67, SC: 3.67, CD: 2.67, IR: 3.33 } },
    },
  ];
  assert.equal(getAssessmentVersion(assessments[0]), 1);
  assert.equal(getAssessmentVersion(assessments[1]), 2);

  const p1 = buildProfileFromAssessment(assessments[0]);
  const p2 = buildProfileFromAssessment(assessments[1]);
  assert.equal(p1.version, 1);
  assert.equal(p1.maxDimScore, 8);
  assert.equal(p1.lvls.PA, "H");
  assert.equal(p2.version, 2);
  assert.equal(p2.maxDimScore, 5);
  assert.equal(p2.lvls.CD, "L");
  assert.equal(p2.lvls.CT, "H");

  const v2Records = buildStudentRecords(profiles, assessments, [], { version: 2 });
  const v1Records = buildStudentRecords(profiles, assessments, [], { version: 1 });
  assert.equal(v2Records.filter((r) => r.profile).length, 1);
  assert.equal(v1Records.filter((r) => r.profile).length, 1);

  const v2Avg = computeDimensionAverages(v2Records, { version: 2 });
  const v1Avg = computeDimensionAverages(v1Records, { version: 1 });
  assert.equal(v2Avg.find((d) => d.dim === "PA").avg, 3.33);
  assert.equal(v1Avg.find((d) => d.dim === "PA").avg, 8);
});

test("buildAnonymousResearchCsv exports only consented V2 rows and strips all PII", () => {
  const secretName = "真实姓名张三";
  const secretSno = "2026998877";
  const secretUuid = "99999999-aaaa-4bbb-8ccc-111122223333";
  const answers = Object.fromEntries([...qs.map((q, idx) => [q.id, (idx % 5) + 1]), ["attention_check", 2]]);
  const rows = [
    // V1 row -> excluded even if consentResearch were true
    {
      id: "r1",
      user_id: secretUuid,
      name: secretName,
      login_id: secretSno,
      profile_type: "SOLID",
      created_at: "2026-11-01T00:00:00Z",
      scores: { raw: { PA: 8 }, consentResearch: true },
    },
    // V2 without consent -> excluded
    {
      id: "r2",
      user_id: secretUuid,
      name: secretName,
      login_id: secretSno,
      profile_type: "VALUE",
      created_at: "2026-12-21T00:00:00Z",
      scores: { version: 2, answers, attentionPass: true, durationSec: 88, consentResearch: false, raw: { PA: 4 } },
    },
    // V2 with consent -> included anonymously
    {
      id: "r3",
      user_id: secretUuid,
      name: secretName,
      login_id: secretSno,
      profile_type: "COLLAB",
      created_at: "2026-12-22T01:00:00Z",
      scores: {
        version: 2,
        answers,
        guide: { q1: 2, q2: null },
        attentionPass: true,
        durationSec: 104,
        consentResearch: true,
        raw: { PA: 4, MP: 3.67, VS: 3.33, CC: 4.67, CT: 3.67, SC: 4, CD: 3, IR: 3.33 },
      },
    },
  ];
  const csv = buildAnonymousResearchCsv(rows);
  assert.ok(!csv.includes(secretName));
  assert.ok(!csv.includes(secretSno));
  assert.ok(!csv.includes(secretUuid));
  assert.ok(!csv.includes("姓名"));
  assert.ok(!csv.includes("学号"));
  const lines = csv.trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^R0001,2,2026-12-22T01:00:00Z,104,1,COLLAB,/);
});
