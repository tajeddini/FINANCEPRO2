/* ---------- صفحهٔ یادداشت‌ها ---------- */
import { useMemo, useState } from "react";
import { CalendarDays, Check, PencilLine, Pin, PinOff, Plus, RotateCcw, Search, StickyNote, Trash2 } from "lucide-react";
import { useStore, type Note } from "../lib/data";
import { faDate, faNum, todayISO, uid } from "../lib/utils";
import { Empty, Field, JalaliPicker, MicButton, Modal, TInput, TSelect, useToast } from "../ui";

const NOTE_COLORS = [
  { name: "زرد", value: "#ffd76b" },
  { name: "نعنایی", value: "#7fe0b4" },
  { name: "آبی", value: "#8fd3ff" },
  { name: "صورتی", value: "#ffb3cd" },
  { name: "بنفش", value: "#c9b3ff" },
];

function sortByNewestRegistration<T extends object>(items: T[]): T[] {
  return items
    .map((item, idx) => {
      const raw = "createdAt" in item ? item.createdAt : undefined;
      const ts = typeof raw === "number" ? raw : typeof raw === "string" ? Date.parse(raw) || 0 : 0;
      return { item, idx, ts };
    })
    .sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : b.idx - a.idx))
    .map(({ item }) => item);
}

export default function NotesPage() {
  const { state, mutate, trashItem } = useStore();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Note | null>(null);
  const [openForm, setOpenForm] = useState(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(todayISO());
  const [body, setBody] = useState("");
  const [color, setColor] = useState(NOTE_COLORS[0].value);
  const [cat, setCat] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("__all");
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [tab, setTab] = useState<"notes" | "checklists">("notes");
  const [checklistForm, setChecklistForm] = useState<{ title: string; items: string } | null>(null);
  const [newChecklistItem, setNewChecklistItem] = useState<Record<string, string>>({});

  const catOptions = useMemo(() => {
    const s = new Set<string>();
    for (const n of state.notes) if (n.cat) s.add(n.cat);
    return [...s];
  }, [state.notes]);
  const hasUncategorized = state.notes.some((note) => !note.cat);
  const effectiveCategoryFilter = categoryFilter === "__all"
    ? "__all"
    : categoryFilter === "__uncategorized"
      ? hasUncategorized ? "__uncategorized" : "__all"
      : catOptions.includes(categoryFilter) ? categoryFilter : "__all";

  const notes = useMemo(() => {
    const term = q.trim().toLowerCase();
    return state.notes
      .map((note, idx) => ({
        note,
        idx,
        ts: typeof note.createdAt === "number" ? note.createdAt : 0,
      }))
      .filter(({ note }) => !term || [note.title, note.body, note.cat ?? ""].join("\n").toLowerCase().includes(term))
      .filter(({ note }) => effectiveCategoryFilter === "__all"
        || (effectiveCategoryFilter === "__uncategorized" ? !note.cat : note.cat === effectiveCategoryFilter))
      .sort((a, b) => Number(b.note.pinned ?? false) - Number(a.note.pinned ?? false)
        || (b.ts !== a.ts ? b.ts - a.ts : b.idx - a.idx))
      .map(({ note }) => note);
  }, [state.notes, q, effectiveCategoryFilter]);
  const sortedChecklists = useMemo(() => sortByNewestRegistration(state.checklists), [state.checklists]);

  const startEdit = (n: Note) => {
    setEditing(n); setTitle(n.title); setDate(n.date); setBody(n.body); setColor(n.color); setCat(n.cat ?? ""); setCreatingCategory(false);
    setOpenForm(true);
  };

  const save = () => {
    if (!title.trim()) return toast("warn", "عنوان یادداشت را بنویسید.");
    if (editing) {
      mutate((d) => {
        const n = d.notes.find((x) => x.id === editing.id);
        if (n) Object.assign(n, { title: title.trim(), date, body: body.trim(), color, cat: cat.trim() || undefined });
      }, `یادداشت «${title.trim()}» ویرایش شد`);
      toast("ok", "یادداشت ویرایش شد.");
    } else {
      mutate((d) => {
        d.notes.unshift({ id: uid(), title: title.trim(), date, body: body.trim(), color, cat: cat.trim() || undefined, pinned: false, createdAt: Date.now() });
      }, `یادداشت «${title.trim()}» ثبت شد`);
      toast("ok", "یادداشت ذخیره شد.");
    }
    setOpenForm(false); setEditing(null);
  };

  const togglePin = (n: Note) => {
    mutate((d) => {
      const x = d.notes.find((y) => y.id === n.id);
      if (x) x.pinned = !x.pinned;
    }, n.pinned ? `سنجاق «${n.title}» برداشته شد` : `«${n.title}» سنجاق شد`);
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rise-in">
        <h1 className="font-display text-3xl md:text-4xl flex items-center gap-3">
          <StickyNote className="w-8 h-8" style={{ color: "var(--fp-accent)" }} /> یادداشت‌ها
        </h1>
        {tab === "notes" ? (
          <button className="btn btn-gold" onClick={() => { setEditing(null); setTitle(""); setDate(todayISO()); setBody(""); setColor(NOTE_COLORS[0].value); setCat(""); setCreatingCategory(false); setOpenForm(true); }}>
            <Plus className="w-4 h-4" strokeWidth={3} /> یادداشت جدید
          </button>
        ) : (
          <button className="btn btn-gold" onClick={() => setChecklistForm({ title: "", items: "" })}>
            <Plus className="w-4 h-4" strokeWidth={3} /> چک‌لیست جدید
          </button>
        )}
      </div>

      <div className="flex gap-1.5 rise-in" role="tablist" aria-label="یادداشت‌ها و چک‌لیست‌ها">
        <button role="tab" aria-selected={tab === "notes"} className={`chip ${tab === "notes" ? "chip-on" : ""}`} onClick={() => setTab("notes")}>یادداشت‌ها</button>
        <button role="tab" aria-selected={tab === "checklists"} className={`chip ${tab === "checklists" ? "chip-on" : ""}`} onClick={() => setTab("checklists")}>چک‌لیست‌ها</button>
      </div>

      {tab === "notes" && (
        <div className="grid gap-3 rise-in" style={{ ["--d" as string]: "40ms" }}>
          <div className="relative max-w-md">
            <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3" style={{ color: "var(--fp-text3)" }} />
            <TInput className="!ps-9" placeholder="جست‌وجو در یادداشت‌ها…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-1.5" aria-label="فیلتر دستهٔ یادداشت‌ها">
            <button type="button" className={`chip ${effectiveCategoryFilter === "__all" ? "chip-on" : ""}`} onClick={() => setCategoryFilter("__all")}>همه</button>
            {catOptions.map((category) => (
              <button key={category} type="button" className={`chip ${effectiveCategoryFilter === category ? "chip-on" : ""}`} onClick={() => setCategoryFilter(category)}>{category}</button>
            ))}
            {hasUncategorized && (
              <button type="button" className={`chip ${effectiveCategoryFilter === "__uncategorized" ? "chip-on" : ""}`} onClick={() => setCategoryFilter("__uncategorized")}>بدون دسته</button>
            )}
          </div>
        </div>
      )}

      {tab === "notes" && (notes.length === 0 ? (
        <div className="card rise-in" style={{ ["--d" as string]: "80ms" }}>
          <Empty text={q.trim()
            ? "یادداشتی با این عبارت پیدا نشد."
            : effectiveCategoryFilter !== "__all"
              ? "یادداشتی در این دسته پیدا نشد."
              : "هنوز یادداشتی ندارید — اولین را بسازید."} />
        </div>
      ) : (
        <div className="columns-1 sm:columns-2 lg:columns-3 gap-4 [column-fill:balance]">
          {notes.map((n, i) => (
            <div key={n.id}
              className="group relative min-w-0 break-inside-avoid mb-4 rounded-xl p-5 shadow-md transition-all duration-200 hover:-translate-y-1 hover:shadow-xl rise-in"
              style={{ background: n.color, color: "#0d2c24", ["--d" as string]: `${Math.min(i, 6) * 60}ms`, transform: `rotate(${(i % 3 - 1) * 0.6}deg)` }}>
              <span className="absolute -top-1.5 right-6 w-3.5 h-3.5 rounded-full shadow-inner"
                style={{ background: "color-mix(in srgb, #0d2c24 22%, transparent)", boxShadow: "inset 0 1px 2px rgba(0,0,0,.35)" }} />
              <div className="flex items-start justify-between gap-2">
                <h3 className="min-w-0 font-display text-xl leading-snug break-words [overflow-wrap:anywhere]">{n.title}</h3>
                <button onClick={() => togglePin(n)} title={n.pinned ? "برداشتن سنجاق" : "سنجاق کردن"}
                  className="shrink-0 cursor-pointer transition-transform hover:scale-110"
                  style={{ color: n.pinned ? "#c2410c" : "rgba(13,44,36,0.4)" }}>
                  {n.pinned ? <Pin className="w-4 h-4" fill="currentColor" /> : <PinOff className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[10.5px] font-black mt-1 flex items-center gap-1.5 flex-wrap opacity-80">
                <span className="flex items-center gap-1.5"><CalendarDays className="w-3.5 h-3.5" /> {faDate(n.date)}</span>
                {n.cat && <span className="px-1.5 py-0.5 rounded-full" style={{ background: "rgba(13,44,36,0.12)" }}>{n.cat}</span>}
              </p>
              {n.body && <p className="text-[13px] font-bold leading-7 mt-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{n.body}</p>}
              <div className="flex justify-end gap-1.5 mt-4">
                <button className="flex items-center gap-1 text-[11px] font-black px-2.5 py-1.5 rounded-lg cursor-pointer transition-transform hover:scale-105 active:scale-95"
                  style={{ background: "rgba(13,44,36,0.14)", color: "#0d2c24", border: "1px solid rgba(13,44,36,0.25)" }}
                  onClick={() => startEdit(n)}>
                  <PencilLine className="w-3.5 h-3.5" /> ویرایش
                </button>
                <button className="flex items-center gap-1 text-[11px] font-black px-2.5 py-1.5 rounded-lg cursor-pointer transition-transform hover:scale-105 active:scale-95"
                  style={{ background: "rgba(190,40,40,0.18)", color: "#8f1d1d", border: "1px solid rgba(190,40,40,0.35)" }}
                  onClick={() => trashItem("notes", n.id, n.title)}>
                  <Trash2 className="w-3.5 h-3.5" /> حذف
                </button>
              </div>
            </div>
          ))}
        </div>
      ))}

      {tab === "checklists" && (
        <div className="grid gap-3">
          {sortedChecklists.length === 0 ? (
            <div className="card"><Empty text="چک‌لیست آماده‌ای ندارید — برای سفر، خرید یا کارهای ماهانه یکی بسازید." /></div>
          ) : (
            sortedChecklists.map((checklist) => {
              const doneCount = checklist.items.filter((item) => item.done).length;
              const pct = checklist.items.length ? Math.round(doneCount / checklist.items.length * 100) : 0;
              return (
                <section key={checklist.id} className="card p-5 rise-in">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div className="min-w-0">
                      <h2 className="text-[14px] font-black truncate">{checklist.title}</h2>
                      <p className="text-[10.5px] font-bold mt-1" style={{ color: "var(--fp-text3)" }}>
                        {faNum(doneCount)} از {faNum(checklist.items.length)} انجام شد
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button className="btn btn-ghost btn-sm" onClick={() => {
                        mutate((d) => {
                          const target = d.checklists.find((item) => item.id === checklist.id);
                          if (target) target.items.forEach((item) => { item.done = false; });
                        }, `تیک‌های «${checklist.title}» ریست شد`);
                        toast("ok", "همهٔ تیک‌ها ریست شدند.");
                      }}><RotateCcw className="w-3.5 h-3.5" /> ریست تیک‌ها</button>
                      <button className="icon-btn !w-9 !h-9" title="حذف چک‌لیست"
                        onClick={() => trashItem("checklists", checklist.id, checklist.title)}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden mb-3" style={{ background: "var(--fp-bg3)" }}>
                    <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: "var(--fp-mint)" }} />
                  </div>
                  <div className="grid gap-2">
                    {checklist.items.map((item) => (
                      <div key={item.id} className="flex items-center gap-2.5 rounded-xl border px-3 py-2"
                        style={{ borderColor: "var(--fp-border)", background: "var(--fp-bg)" }}>
                        <button type="button" aria-label={item.done ? "برگرداندن آیتم" : "انجام آیتم"}
                          onClick={() => mutate((d) => {
                            const target = d.checklists.find((entry) => entry.id === checklist.id)?.items.find((entry) => entry.id === item.id);
                            if (target) target.done = !target.done;
                          })}
                          className="w-5 h-5 rounded-md grid place-items-center shrink-0 border"
                          style={{ borderColor: item.done ? "var(--fp-mint)" : "var(--fp-border2)", background: item.done ? "var(--fp-mint)" : "transparent" }}>
                          {item.done && <Check className="w-3.5 h-3.5" strokeWidth={3.5} style={{ color: "#071b16" }} />}
                        </button>
                        <span className={`min-w-0 flex-1 text-[12.5px] font-bold break-words [overflow-wrap:anywhere] ${item.done ? "line-through opacity-55" : ""}`}>{item.text}</span>
                        <button type="button" className="icon-btn !w-8 !h-8 shrink-0" title="حذف آیتم"
                          onClick={() => mutate((d) => {
                            const target = d.checklists.find((entry) => entry.id === checklist.id);
                            if (target) target.items = target.items.filter((entry) => entry.id !== item.id);
                          }, "آیتم چک‌لیست حذف شد")}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2 mt-3">
                    <TInput value={newChecklistItem[checklist.id] ?? ""}
                      onChange={(event) => setNewChecklistItem((current) => ({ ...current, [checklist.id]: event.target.value }))}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                        const text = (newChecklistItem[checklist.id] ?? "").trim();
                        if (!text) return;
                        mutate((d) => {
                          const target = d.checklists.find((entry) => entry.id === checklist.id);
                          if (target) target.items.push({ id: uid(), text, done: false });
                        });
                        setNewChecklistItem((current) => ({ ...current, [checklist.id]: "" }));
                      }}
                      placeholder="آیتم جدید..." />
                    <button type="button" className="btn btn-gold btn-sm shrink-0" onClick={() => {
                      const text = (newChecklistItem[checklist.id] ?? "").trim();
                      if (!text) return toast("warn", "متن آیتم را بنویسید.");
                      mutate((d) => {
                        const target = d.checklists.find((entry) => entry.id === checklist.id);
                        if (target) target.items.push({ id: uid(), text, done: false });
                      });
                      setNewChecklistItem((current) => ({ ...current, [checklist.id]: "" }));
                    }}><Plus className="w-4 h-4" /></button>
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}

      <Modal open={!!checklistForm} onClose={() => setChecklistForm(null)} title="چک‌لیست جدید">
        {checklistForm && (
          <div className="grid gap-3.5">
            <Field label="عنوان چک‌لیست"><TInput value={checklistForm.title} onChange={(event) => setChecklistForm({ ...checklistForm, title: event.target.value })} placeholder="مثلاً: وسایل سفر" autoFocus /></Field>
            <Field label="آیتم‌ها (با خط جدید یا کاما جدا کنید)" hint="می‌توانید این‌ها را خالی بگذارید و بعداً اضافه کنید.">
              <textarea value={checklistForm.items} onChange={(event) => setChecklistForm({ ...checklistForm, items: event.target.value })}
                rows={6} className="input !leading-7 resize-y" placeholder={"پاسپورت\nکارت بانکی\nشارژر"}
                style={{ background: "var(--fp-bg)", border: "1px solid var(--fp-border)" }} />
            </Field>
            <div className="flex justify-end gap-2 mt-1">
              <button className="btn btn-ghost" onClick={() => setChecklistForm(null)}>انصراف</button>
              <button className="btn btn-gold" onClick={() => {
                const title = checklistForm.title.trim();
                if (!title) return toast("warn", "عنوان چک‌لیست را بنویسید.");
                const items = checklistForm.items.split(/[\n,،]/).map((text) => text.trim()).filter(Boolean);
                mutate((d) => {
                  d.checklists.unshift({
                    id: uid(), title, createdAt: Date.now(),
                    items: items.map((text) => ({ id: uid(), text, done: false })),
                  });
                }, `چک‌لیست «${title}» ساخته شد`);
                toast("ok", "چک‌لیست آماده ساخته شد.");
                setChecklistForm(null);
              }}><Plus className="w-4 h-4" /> ذخیره</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={openForm} onClose={() => { setOpenForm(false); setEditing(null); }} title={editing ? "ویرایش یادداشت" : "یادداشت جدید"}>
        <div className="grid gap-3.5">
          <Field label="عنوان"><TInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً: ایدهٔ پس‌انداز" autoFocus /></Field>
          <Field label="تاریخ (شمسی)"><JalaliPicker value={date} onChange={setDate} /></Field>
          <Field label="رنگ یادداشت">
            <div className="flex gap-2">
              {NOTE_COLORS.map((c) => (
                <button key={c.value} title={c.name} onClick={() => setColor(c.value)}
                  className="w-8 h-8 rounded-full cursor-pointer transition-transform hover:scale-110"
                  style={{ background: c.value, outline: color === c.value ? "2.5px solid var(--fp-text)" : "none", outlineOffset: 2 }} />
              ))}
            </div>
          </Field>
          <Field label="دسته (اختیاری)" hint="برای گروه‌بندی یادداشت‌ها — مثلاً: کار، خانه، ایده">
            <div className="grid gap-2">
              <TSelect value={creatingCategory ? "__new__" : cat}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === "__new__") {
                    setCreatingCategory(true);
                    setCat("");
                  } else {
                    setCreatingCategory(false);
                    setCat(value);
                  }
                }}>
                <option value="">بدون دسته</option>
                {catOptions.map((category) => <option key={category} value={category}>{category}</option>)}
                <option value="__new__">+ ساخت دستهٔ جدید</option>
              </TSelect>
              {creatingCategory && (
                <TInput value={cat} onChange={(event) => setCat(event.target.value)} placeholder="نام دستهٔ جدید" autoFocus />
              )}
            </div>
          </Field>
          <Field label="متن یادداشت" hint="می‌توانید با میکروفون هم بنویسید.">
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5}
              placeholder="هر چه در ذهن دارید همین‌جا بنویسید…"
              className="input !leading-7 resize-y" style={{ background: "var(--fp-bg)", border: "1px solid var(--fp-border)" }} />
            <div className="mt-2"><MicButton onText={(tt) => setBody(tt)} baseText={body} /></div>
          </Field>
          <div className="flex justify-end gap-2 mt-1">
            <button className="btn btn-ghost" onClick={() => setOpenForm(false)}>انصراف</button>
            <button className="btn btn-gold" onClick={save}><Plus className="w-4 h-4" strokeWidth={3} /> ذخیره</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
