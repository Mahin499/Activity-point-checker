import { useState } from "react";
import { eventSchema, type State, today } from "@/lib/model";
import type { Save } from "./Tracker";
export default function Publish({ state, save }: { state: State; save: Save }) {
  const [msg, M] = useState(""),
    [text, T] = useState(
      JSON.stringify(
        {
          title: "",
          organizer: "",
          code: "",
          points: 0,
          place: "",
          district: "",
          mode: "Online",
          source: "",
          link: "",
          deadline: "",
          start: "",
          checked: today(),
          conditions: "",
          hours: 1,
          fee: "",
          list: "",
        },
        null,
        2,
      ),
    );
  return (
    <section className="glass pane stack">
      <h2>Curated listings</h2>
      <p>
        Check the official page, eligibility, scope, links and dates before
        publishing. Include an approval list reference for courses. Listings
        require a recheck every 30 days.
      </p>
      <label>
        Import or edit one JSON listing
        <textarea rows={18} value={text} onChange={(e) => T(e.target.value)} />
      </label>
      <button
        className="primary"
        onClick={async () => {
          try {
            const event = eventSchema.parse({
              id: crypto.randomUUID(),
              ...JSON.parse(text),
            });
            await save({ action: "publish", event });
            M("Published.");
            T(JSON.stringify(event, null, 2));
          } catch (e) {
            M((e as Error).message);
          }
        }}
      >
        Verify and publish
      </button>
      <p>{msg}</p>
      {state.events.map((e) => (
        <div key={e.id} className="between">
          <button
            className="link"
            onClick={() => T(JSON.stringify(e, null, 2))}
          >
            {e.title}
          </button>
          <button
            className="danger"
            onClick={() => {
              if (confirm("Withdraw this listing and its bookmarks?"))
                save({ action: "withdraw", id: e.id }).catch((e) =>
                  M(e.message),
                );
            }}
          >
            Withdraw
          </button>
        </div>
      ))}
    </section>
  );
}
