// 兵工铸魂·智绘易学AI思政教学应用软件 V1.0
// 基于数据库记录生成教师端与学校端统计，不保留任何模拟或估算指标。

import {
  ATTENTION_EXPECTED_VALUE,
  CASES,
  CASE_ORDER,
  DIMS,
  TYPES,
  attentionQ,
  dimMeta,
  lv,
  qs,
  toLevel,
  toLevelV2,
} from "../constants.js";

export const EVENT_LABELS = {
  case_study: "案例学习",
  daily_question: "每日问题",
  ai_deepseek: "DeepSeek 调用",
  ai_qwen: "图像识别调用",
};

export function formatDateTime(value) {
  if (!value) return "暂无";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "暂无";
  return date.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(value) {
  if (!value) return "暂无";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "暂无";
  return date.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function extractCareInfo(row) {
  if (!row) return { guide: null, isGuide: false, wantsTalk: false, carePriority: 0 };
  const rawGuide = row.scores?.guide;
  const guide =
    rawGuide && typeof rawGuide === "object" ? { q1: rawGuide.q1 ?? null, q2: rawGuide.q2 ?? null } : null;
  const wantsTalk = guide?.q2 === 2;
  const isGuide = Boolean(wantsTalk || row.profile_type === "GUIDE" || guide?.q1 === 3);
  const carePriority = wantsTalk ? 2 : isGuide ? 1 : 0;
  return { guide, isGuide, wantsTalk, carePriority };
}

export function sanitizeMatchInfo(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  if (/匹配|命中/.test(text)) return "";
  return text;
}

export function getAssessmentVersion(row) {
  return Number(row?.scores?.version) === 2 ? 2 : 1;
}

export function computeProfileV2(answers) {
  const sums = {};
  const counts = {};
  const raw = {};
  const lvls = {};
  DIMS.forEach(function (dim) {
    sums[dim] = 0;
    counts[dim] = 0;
  });
  const itemAnswers = {};
  qs.forEach(function (question) {
    const val = Number(answers[question.id]) || 0;
    sums[question.dim] += val;
    counts[question.dim] += 1;
    itemAnswers[question.id] = val;
  });
  if (answers[attentionQ.id] !== undefined) {
    itemAnswers[attentionQ.id] = Number(answers[attentionQ.id]);
  }
  const attentionPass = Number(answers[attentionQ.id]) === ATTENTION_EXPECTED_VALUE;

  DIMS.forEach(function (dim) {
    const mean = counts[dim] > 0 ? Math.round((sums[dim] / counts[dim]) * 100) / 100 : 0;
    raw[dim] = mean;
    lvls[dim] = toLevelV2(mean);
  });

  const userVector = DIMS.map(function (dim) {
    return lv(lvls[dim]);
  });
  const candidates = Object.values(TYPES)
    .filter(function (type) {
      return type.pattern;
    })
    .map(function (type) {
      const pattern = type.pattern.split("").map(lv);
      let distance = 0;
      let exact = 0;
      for (let index = 0; index < DIMS.length; index += 1) {
        const difference = Math.abs(userVector[index] - pattern[index]);
        distance += difference;
        if (difference === 0) exact += 1;
      }
      return { ...type, distance, exact, similarity: Math.max(0, Math.round((1 - distance / 16) * 100)) };
    })
    .sort(function (a, b) {
      return a.distance !== b.distance ? a.distance - b.distance : b.exact - a.exact;
    });

  const best = candidates[0];
  const guideQ1 = answers.guide_gate_q1 ?? null;
  const needsGuide = guideQ1 === 3;
  const guideQ2 = needsGuide ? (answers.guide_gate_q2 ?? null) : null;
  const guide = { q1: guideQ1, q2: guideQ2 };
  if (needsGuide) {
    return {
      raw,
      lvls,
      best,
      final: TYPES.GUIDE,
      matchInfo: "系统已生成引导建议",
      guide,
      itemAnswers,
      attentionPass,
    };
  }
  if (best.similarity < 55) {
    return { raw, lvls, best, final: TYPES.GROW, matchInfo: "", guide, itemAnswers, attentionPass };
  }
  return { raw, lvls, best, final: best, matchInfo: "", guide, itemAnswers, attentionPass };
}

export function buildProfileFromAssessment(row) {
  const scores = row?.scores || {};
  const version = getAssessmentVersion(row);
  const maxDimScore = version === 2 ? 5 : 8;
  const raw = {};
  const lvls = {};
  DIMS.forEach(function (dim) {
    const val = Number(scores.raw?.[dim]) || 0;
    raw[dim] = version === 2 ? Math.round(val * 100) / 100 : val;
    lvls[dim] = scores.lvls?.[dim] || toLevel(raw[dim], version);
  });
  const care = extractCareInfo(row);
  return {
    version,
    maxDimScore,
    raw,
    lvls,
    final: TYPES[row?.profile_type] || TYPES.GROW,
    matchInfo: sanitizeMatchInfo(scores.matchInfo),
    createdAt: row?.created_at || null,
    guide: care.guide,
    isGuide: care.isGuide,
    wantsTalk: care.wantsTalk,
    carePriority: care.carePriority,
    attentionPass: typeof scores.attentionPass === "boolean" ? scores.attentionPass : null,
    durationSec: typeof scores.durationSec === "number" ? scores.durationSec : null,
    consentResearch: Boolean(scores.consentResearch),
  };
}

export function latestAssessmentByUser(assessments) {
  const map = new Map();
  assessments.forEach(function (row) {
    const current = map.get(row.user_id);
    if (!current || new Date(row.created_at) >= new Date(current.created_at)) {
      map.set(row.user_id, row);
    }
  });
  return map;
}

export function filterAssessmentsByVersion(assessments, version) {
  if (version !== 1 && version !== 2) return assessments;
  return assessments.filter(function (row) {
    return getAssessmentVersion(row) === version;
  });
}

export function buildStudentRecords(profiles, assessments, activities, options = {}) {
  const scopedAssessments = filterAssessmentsByVersion(assessments, options.version);
  const latestMap = latestAssessmentByUser(scopedAssessments);
  return profiles
    .map(function (profile) {
      const ownAssessments = scopedAssessments
        .filter(function (row) {
          return row.user_id === profile.id;
        })
        .sort(function (a, b) {
          return new Date(b.created_at) - new Date(a.created_at);
        });
      const ownActivities = activities.filter(function (row) {
        return row.user_id === profile.id;
      });
      const latest = latestMap.get(profile.id) || null;
      const builtProfile = latest ? buildProfileFromAssessment(latest) : null;
      return {
        id: profile.id,
        loginId: profile.login_id,
        name: profile.name,
        classCode: profile.class_code || "未分班",
        major: profile.major || "未填写专业",
        groupName: profile.group_name || "",
        assessments: ownAssessments,
        latestAssessment: latest,
        profile: builtProfile,
        isGuide: Boolean(builtProfile?.isGuide),
        wantsTalk: Boolean(builtProfile?.wantsTalk),
        carePriority: builtProfile?.carePriority || 0,
        activities: ownActivities,
        activityCounts: summarizeActivityCounts(ownActivities),
      };
    })
    .sort(function (a, b) {
      return a.loginId.localeCompare(b.loginId);
    });
}

export function sortRecordsForTeacher(studentRecords) {
  return studentRecords.slice().sort(function (a, b) {
    if (b.carePriority !== a.carePriority) {
      return b.carePriority - a.carePriority;
    }
    return a.loginId.localeCompare(b.loginId);
  });
}

export function summarizeActivityCounts(activities) {
  const counts = { case_study: 0, daily_question: 0, ai_deepseek: 0, ai_kimi: 0 };
  activities.forEach(function (row) {
    // Preserve historical storage IDs while exposing a provider-current summary field.
    const eventType = row.event_type === "ai_qwen" ? "ai_kimi" : row.event_type;
    if (counts[eventType] !== undefined) counts[eventType] += 1;
  });
  counts.total = counts.case_study + counts.daily_question + counts.ai_deepseek + counts.ai_kimi;
  return counts;
}

export function computeDimensionAverages(studentRecords, options = {}) {
  const targetVersion = options.version;
  const assessed = studentRecords.filter(function (student) {
    if (!student.profile) return false;
    if (targetVersion === 1 || targetVersion === 2) {
      return student.profile.version === targetVersion;
    }
    return true;
  });
  const precision = targetVersion === 2 ? 100 : 10;
  return DIMS.map(function (dim) {
    if (assessed.length === 0) {
      return { dim, name: dimMeta[dim].name, avg: null };
    }
    const sum = assessed.reduce(function (total, student) {
      return total + (student.profile.raw[dim] || 0);
    }, 0);
    return {
      dim,
      name: dimMeta[dim].name,
      avg: Math.round((sum / assessed.length) * precision) / precision,
    };
  });
}

export function buildTypeDistribution(studentRecords) {
  const counts = new Map();
  studentRecords.forEach(function (student) {
    if (!student.profile) return;
    const code = student.profile.final.code;
    counts.set(code, (counts.get(code) || 0) + 1);
  });
  return Object.values(TYPES)
    .map(function (type) {
      return {
        code: type.code,
        cn: type.cn,
        color: type.color,
        count: counts.get(type.code) || 0,
      };
    })
    .filter(function (item) {
      return item.count > 0;
    });
}

export function buildClassStats(studentRecords) {
  const groups = new Map();
  studentRecords.forEach(function (student) {
    const key = student.classCode;
    if (!groups.has(key)) {
      groups.set(key, { className: key, students: [], assessed: [] });
    }
    const group = groups.get(key);
    group.students.push(student);
    if (student.profile) group.assessed.push(student);
  });
  return Array.from(groups.values())
    .map(function (group) {
      const typeCounts = new Map();
      group.assessed.forEach(function (student) {
        const code = student.profile.final.code;
        typeCounts.set(code, (typeCounts.get(code) || 0) + 1);
      });
      let dominant = "暂无";
      let dominantCount = 0;
      typeCounts.forEach(function (count, code) {
        if (count > dominantCount) {
          dominantCount = count;
          dominant = TYPES[code]?.cn || "暂无";
        }
      });
      return {
        className: group.className,
        total: group.students.length,
        assessed: group.assessed.length,
        participation: group.students.length ? Math.round((group.assessed.length / group.students.length) * 100) : 0,
        dominant,
      };
    })
    .sort(function (a, b) {
      return a.className.localeCompare(b.className);
    });
}

export function buildMajorStats(studentRecords) {
  const groups = new Map();
  studentRecords.forEach(function (student) {
    if (!groups.has(student.major)) {
      groups.set(student.major, { major: student.major, students: 0, assessed: 0 });
    }
    const group = groups.get(student.major);
    group.students += 1;
    if (student.profile) group.assessed += 1;
  });
  return Array.from(groups.values())
    .map(function (group) {
      return {
        ...group,
        participation: group.students ? Math.round((group.assessed / group.students) * 100) : 0,
      };
    })
    .sort(function (a, b) {
      return a.major.localeCompare(b.major);
    });
}

export function startOfWeek(date) {
  const value = new Date(date);
  const day = value.getDay() || 7;
  value.setHours(0, 0, 0, 0);
  value.setDate(value.getDate() - day + 1);
  return value;
}

export function buildWeeklyAssessments(assessments, weekCount) {
  const totalWeeks = weekCount || 4;
  const currentWeek = startOfWeek(new Date());
  const buckets = [];
  for (let i = totalWeeks - 1; i >= 0; i -= 1) {
    const start = new Date(currentWeek);
    start.setDate(start.getDate() - i * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    buckets.push({
      label: `${start.getMonth() + 1}/${start.getDate()}`,
      start,
      end,
      count: 0,
    });
  }
  assessments.forEach(function (row) {
    const time = new Date(row.created_at).getTime();
    buckets.forEach(function (bucket) {
      if (time >= bucket.start.getTime() && time < bucket.end.getTime()) {
        bucket.count += 1;
      }
    });
  });
  return buckets;
}

export function buildTopicHeat(activities) {
  const counts = new Map();
  activities.forEach(function (row) {
    if (row.event_type !== "case_study" || !row.reference_id) return;
    const topic = CASES[row.reference_id]?.tags?.[0];
    if (!topic) return;
    counts.set(topic, (counts.get(topic) || 0) + 1);
  });
  const maxCount = Math.max(0, ...counts.values());
  if (maxCount === 0) return [];
  const palette = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#06b6d4", "#a855f7"];
  return Array.from(counts.entries())
    .sort(function (a, b) {
      return b[1] - a[1];
    })
    .slice(0, 5)
    .map(function ([topic, count], index) {
      return {
        topic,
        count,
        heat: Math.round((count / maxCount) * 100),
        color: palette[index % palette.length],
      };
    });
}

export function buildCaseCoverage(activities) {
  const covered = new Set();
  activities.forEach(function (row) {
    if (row.event_type === "case_study" && row.reference_id && CASES[row.reference_id]) {
      covered.add(row.reference_id);
    }
  });
  return { covered: covered.size, total: CASE_ORDER.length };
}

export function topAndWeakDimensions(averages, limit) {
  const valid = averages.filter(function (item) {
    return item.avg !== null;
  });
  const sorted = valid.slice().sort(function (a, b) {
    return b.avg - a.avg;
  });
  return {
    top: sorted.slice(0, limit || 3),
    weak: sorted.slice(-(limit || 3)).reverse(),
    hasData: valid.length > 0,
  };
}

function csvCell(value) {
  const text = String(value == null ? "" : value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function buildRosterCsv(studentRecords) {
  const header = ["学号", "姓名", "班级", "专业", "是否完成测评", "量表版本", "画像类型", "八维分数", "最近测评时间"];
  const lines = [header.map(csvCell).join(",")];
  studentRecords.forEach(function (student) {
    const profile = student.profile;
    const scores = profile
      ? DIMS.map(function (dim) {
          return `${dim}:${profile.raw[dim]}`;
        }).join(";")
      : "";
    lines.push(
      [
        student.loginId,
        student.name,
        student.classCode,
        student.major,
        profile ? "是" : "否",
        profile ? `V${profile.version}` : "暂无",
        profile ? profile.final.cn : "暂无",
        scores,
        profile ? formatDateTime(profile.createdAt) : "暂无",
      ]
        .map(csvCell)
        .join(",")
    );
  });
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function buildAnonymousResearchCsv(assessments) {
  const questionIds = qs.map(function (q) {
    return q.id;
  });
  const header = [
    "anonymous_id",
    "version",
    "submitted_at",
    "duration_sec",
    "attention_pass",
    "profile_type",
    ...questionIds,
    attentionQ.id,
    "guide_q1",
    "guide_q2",
    ...DIMS,
  ];
  const consented = (assessments || [])
    .filter(function (row) {
      return getAssessmentVersion(row) === 2 && row?.scores?.consentResearch === true;
    })
    .slice()
    .sort(function (a, b) {
      return new Date(a.created_at) - new Date(b.created_at);
    });

  const lines = [header.map(csvCell).join(",")];
  consented.forEach(function (row, index) {
    const scores = row.scores || {};
    const answers = scores.answers || {};
    const guide = scores.guide || {};
    const raw = scores.raw || {};
    const anonId = `R${String(index + 1).padStart(4, "0")}`;
    const cols = [
      anonId,
      2,
      row.created_at || "",
      scores.durationSec ?? "",
      typeof scores.attentionPass === "boolean" ? (scores.attentionPass ? "1" : "0") : "",
      row.profile_type || "",
      ...questionIds.map(function (qid) {
        return answers[qid] ?? "";
      }),
      answers[attentionQ.id] ?? "",
      guide.q1 ?? "",
      guide.q2 ?? "",
      ...DIMS.map(function (dim) {
        return raw[dim] ?? "";
      }),
    ];
    lines.push(cols.map(csvCell).join(","));
  });
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
