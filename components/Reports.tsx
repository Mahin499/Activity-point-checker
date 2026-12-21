import { useState } from "react";
import { groups, byCode, version } from "@/lib/catalog";
import type { Ledger } from "@/lib/engine";
import type { State } from "@/lib/model";
import { download } from "@/lib/files";
import { Select, semesters } from "./UI";
import { GroupCards, type Go } from "./Home";
export default function Reports({
  state,
  go,
  l,
}: {
  state: State;
  go: Go;
  l: Ledger;
}) {
  const [sem, S] = useState(""),
    [error, E] = useState("");
  const p = state.profile!;
  const records = state.entries.filter((e) => !sem || e.semester === +sem);
  const rows = records.map((e) => {
    const x = l.rows.find((row) => row.id === e.id)!;
    return [
      "S" + e.semester + " " + e.date,
      e.title + " / " + e.organizer,
      [
        e.code,
        groups[x.group - 1],
        e.code ? "PDF p." + byCode[e.code]?.pdf : "",
      ].join(" "),
      String(x.raw),
      String(x.points),
      String(x.provisional),
      String(x.status === "Issuer Verified" ? x.points : 0),
      e.sfa?.status==="Evidence requested"?"Evidence requested":x.status,
      [
        e.files.map((f) => f.name).join(", ") || "Manual",
        e.notes,
        x.reason,
        e.sfa && [e.sfa.status,e.sfa.reviewer,e.sfa.reviewedAt,e.sfa.ruleVersion,e.sfa.reason].filter(Boolean).join(" · "),
        e.assessment?.referenceNote,
      ]
        .filter(Boolean)
        .join(" | "),
    ];
  });
  const head = [
    "Term / date",
    "Activity / issuer",
    "Rule / group",
    "Base",
    "Confirmed",
    "Provisional",
    "Issuer verified",
    "Status",
    "Evidence / notes / assessment",
  ];
  const summary = groups.map(
    (g, i) =>
      "Group " +
      g +
      "  " +
      l.groups[i] +
      " confirmed, " +
      l.provisionalGroups[i] +
      " provisional, " +
      l.verifiedGroups[i] +
      " issuer verified, " +
      l.deficits[i] +
      " remaining",
  );
  const title =
    "PointUp KTU  /  Unofficial activity record  /  " +
    (sem ? "Semester " + sem : "All semesters");
  const totals =
    "Programme progress " +
    l.progress +
    "/" +
    l.total +
    "  |  " +
    l.raw +
    " confirmed  |  " +
    l.provisional +
    " provisional  |  " +
    l.verified +
    " issuer verified  |  " +
    l.aiPoints +
    " AI  |  " + l.sfaPoints + " SFA  |  " +
    l.remaining +
    " remaining";
  const student = [p.name, p.register, p.college, version].join("  /  ");
  const name = "PointUp-" + (sem ? "S" + sem : "all");
  async function pdf() {
    try {
      const [{ jsPDF }, { autoTable }] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ]);
      const doc = new jsPDF({ orientation: "landscape", unit: "pt" });
      doc.setTextColor("#175cc0").setFontSize(17).text(title, 30, 34);
      doc.setTextColor("#263246").setFontSize(10);
      const lines = doc.splitTextToSize(student, 770);
      doc.text(lines, 30, 56);
      const y = 62 + lines.length * 12;
      doc.text(
        [
          totals,
          ...summary,
          "Personal assessment only. Official KTU verification is separate.",
        ],
        30,
        y,
      );
      autoTable(doc, {
        head: [head],
        body: rows,
        startY: y + 66,
        margin: 30,
        styles: { fontSize: 8, cellPadding: 6 },
        columnStyles: {
          0: { cellWidth: 68 },
          1: { cellWidth: 132 },
          2: { cellWidth: 70 },
          3: { cellWidth: 42 },
          4: { cellWidth: 46 },
          5: { cellWidth: 52 },
          6: { cellWidth: 48 },
          7: { cellWidth: 78 },
        },
        didParseCell:({section,row,column,cell})=>{
          if(section!=="body"||![4,5,7].includes(column.index))return;
          const r=rows[row.index];
          if(r[7]==="SFA Rejected")cell.styles.textColor="#b6233e";
          else if(r[5]!=="0")cell.styles.textColor="#985102";
          else if(r[4]!=="0")cell.styles.textColor="#0869e4";
        },
        headStyles: { fillColor: [23, 106, 220] },
      });
      doc.save(name + ".pdf");
    } catch {
      E("Could not create PDF. Try again or export CSV.");
    }
  }
  function csv() {
    const lines = [
      [title],
      [student],
      [totals],
      ...summary.map((x) => [x]),
      head,
      ...rows,
    ];
    const quote = (s: string) =>
      '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
    download(
      new Blob(
        ["\ufeff" + lines.map((row) => row.map(quote).join(",")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
      name + ".csv",
    );
  }
  return (
    <div className="stack">
      <GroupCards l={l} go={go} />
      <section className="glass pane stack">
        <h2>Activity history</h2>
        <p>{totals}</p>
        <p className="hint">
          Programme totals include all semesters. Filtering keeps the original
          cap allocations.
        </p>
        <Select
          label="Report period"
          options={semesters(p.programme)}
          empty="All semesters"
          value={sem}
          onChange={S}
        />
        <div className="actions">
          <button className="primary" onClick={pdf}>
            Download PDF
          </button>
          <button className="secondary" onClick={csv}>
            Export CSV
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {rows.map((r, i) => (
          <button
            className="between history"
            key={i}
            onClick={() => go("Certificates", records[i].id)}
          >
            <span>
              {r[0]} · {records[i].title} · {r[7]}
            </span>
            <b className={r[7]==="SFA Rejected"?"rejected":r[5]!=="0"?"pending-ink":r[4]!=="0"?"confirmed-ink":""}>
              {r[4] !== "0"
                ? `${r[4]} pts`
                : r[5] !== "0"
                  ? `${r[5]} prov.`
                  : "0 pts"}
            </b>
          </button>
        ))}
      </section>
    </div>
  );
}
