// 兵工铸魂·智绘易学AI思政教学应用软件 V1.0
// 教师端班级八维雷达图：对比学生个人画像与本班已测评学生均值。
import { DIMS, cyan, dark2, dimMeta, gray2, gray3, green, purple, red, text1, yellow } from "../../constants.js";
import { computeDimensionAverages } from "../../api/analytics.js";

const LEVEL_RATIO = { L: 0.25, M: 0.58, H: 0.92 };

export default function ClassRadar({ student, classRecords }) {
  const version = student.profile.version || 1;
  const sameVersionRecords = classRecords.filter(function (item) {
    return item.profile && (item.profile.version || 1) === version;
  });
  const classAverages = computeDimensionAverages(sameVersionRecords, { version });
  const assessedPeers = sameVersionRecords.length;
  const hasClass = assessedPeers > 1;
  const angleStep = (Math.PI * 2) / DIMS.length;
  const centerX = 160;
  const centerY = 135;
  const radius = 74;
  const maxDimScore = student.profile.maxDimScore || (version === 2 ? 5 : 8);

  function point(index, ratio) {
    const angle = -Math.PI / 2 + index * angleStep;
    return { x: centerX + radius * ratio * Math.cos(angle), y: centerY + radius * ratio * Math.sin(angle) };
  }
  function buildPath(ratios) {
    return (
      ratios
        .map(function (ratio, index) {
          const item = point(index, ratio);
          return `${index === 0 ? "M" : "L"} ${item.x.toFixed(1)} ${item.y.toFixed(1)}`;
        })
        .join(" ") + " Z"
    );
  }

  const personalPath = buildPath(
    DIMS.map(function (dim) {
      return LEVEL_RATIO[student.profile.lvls[dim]] || 0.5;
    })
  );
  const classPath = buildPath(
    classAverages.map(function (item) {
      return item.avg === null ? 0 : Math.min(1, Math.max(0.06, item.avg / maxDimScore));
    })
  );
  const grids = [0.33, 0.67, 1]
    .map(function (ratio) {
      return DIMS.map(function (_, index) {
        return point(index, ratio);
      });
    })
    .map(function (items) {
      return (
        items
          .map(function (item, index) {
            return `${index === 0 ? "M" : "L"} ${item.x.toFixed(1)} ${item.y.toFixed(1)}`;
          })
          .join(" ") + " Z"
      );
    });

  return (
    <div
      style={{
        background: dark2,
        borderRadius: 14,
        border: "1px solid rgba(139,92,246,0.15)",
        padding: "16px 18px",
        marginBottom: 16,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 12,
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div>
          <div style={{ fontSize: 15, color: text1, fontWeight: 700 }}>
            本班八维画像均值（{student.classCode} · V{version} 量表）
          </div>
          <div style={{ fontSize: 12, color: gray2, marginTop: 3 }}>
            同版本已测评 {assessedPeers} 人 · 数据来自本人测评记录
          </div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 10px",
              background: "rgba(34,211,238,0.08)",
              borderRadius: 8,
              border: "1px solid rgba(34,211,238,0.2)",
            }}
          >
            <div style={{ width: 10, height: 10, borderRadius: 2, background: cyan }} />
            <div style={{ fontSize: 12, color: text1, fontWeight: 600 }}>该生</div>
          </div>
          {hasClass && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "5px 10px",
                background: "rgba(192,132,252,0.08)",
                borderRadius: 8,
                border: "1px solid rgba(192,132,252,0.2)",
              }}
            >
              <div
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 2,
                  background: "transparent",
                  border: "2px dashed " + purple,
                }}
              />
              <div style={{ fontSize: 12, color: text1, fontWeight: 600 }}>班级均值</div>
            </div>
          )}
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
        <svg width="320" height="270" viewBox="0 0 320 270" style={{ maxWidth: "100%", height: "auto" }}>
          {grids.map(function (path, index) {
            return <path key={index} d={path} fill="none" stroke="rgba(148,163,184,0.2)" strokeWidth="1" />;
          })}
          {DIMS.map(function (dim, index) {
            const item = point(index, 1);
            return (
              <line
                key={dim}
                x1={centerX}
                y1={centerY}
                x2={item.x.toFixed(1)}
                y2={item.y.toFixed(1)}
                stroke="rgba(148,163,184,0.18)"
                strokeWidth="1"
              />
            );
          })}
          {hasClass && (
            <path
              d={classPath}
              fill="rgba(192,132,252,0.15)"
              stroke={purple}
              strokeWidth="1.5"
              strokeLinejoin="round"
              strokeDasharray="4 2"
            />
          )}
          <path d={personalPath} fill="rgba(34,211,238,0.14)" stroke={cyan} strokeWidth="2" strokeLinejoin="round" />
          {DIMS.map(function (dim, index) {
            const item = point(index, 1.22);
            const anchor = item.x < centerX - 4 ? "end" : item.x > centerX + 4 ? "start" : "middle";
            const levelColor =
              student.profile.lvls[dim] === "H" ? green : student.profile.lvls[dim] === "M" ? yellow : red;
            return (
              <g key={dim}>
                <text x={item.x} y={item.y - 3} textAnchor={anchor} fontSize="13" fontWeight="700" fill={levelColor}>
                  {dim}
                </text>
                <text x={item.x} y={item.y + 13} textAnchor={anchor} fontSize="12.5" fill={gray3}>
                  {dimMeta[dim].name}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {hasClass ? (
        <div
          style={{
            padding: "10px 12px",
            background: "rgba(192,132,252,0.06)",
            borderRadius: 10,
            border: "1px solid rgba(192,132,252,0.18)",
          }}
        >
          <div style={{ fontSize: 12, color: purple, fontWeight: 700, marginBottom: 8 }}>
            与班级均值对比（个人得分 / 班级均分）
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {DIMS.map(function (dim) {
              const average = classAverages.find(function (item) {
                return item.dim === dim;
              });
              const personal = student.profile.raw[dim];
              const difference = average.avg === null ? 0 : Math.round((personal - average.avg) * 10) / 10;
              const color = difference > 0 ? green : difference < 0 ? red : gray3;
              const icon = difference > 0 ? "▲" : difference < 0 ? "▼" : "=";
              return (
                <div
                  key={dim}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "4px 10px",
                    borderRadius: 999,
                    background:
                      difference > 0
                        ? "rgba(34,197,94,0.08)"
                        : difference < 0
                          ? "rgba(248,113,113,0.08)"
                          : "rgba(30,41,59,0.6)",
                    border:
                      "1px solid " +
                      (difference > 0
                        ? "rgba(74,222,128,0.25)"
                        : difference < 0
                          ? "rgba(248,113,113,0.25)"
                          : "rgba(148,163,184,0.25)"),
                  }}
                >
                  <span style={{ fontSize: 12, color: color, fontWeight: 700 }}>{icon}</span>
                  <span style={{ fontSize: 12, color: color, fontWeight: 600 }}>{dimMeta[dim].name}</span>
                  <span style={{ fontSize: 12, color: gray3 }}>
                    {personal} / {average.avg === null ? "暂无" : average.avg}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          style={{
            padding: "10px 12px",
            background: "rgba(15,23,42,0.5)",
            borderRadius: 10,
            fontSize: 13,
            color: gray3,
          }}
        >
          本班暂无其他已测评学生，暂只能展示该生个人画像。
        </div>
      )}
    </div>
  );
}
