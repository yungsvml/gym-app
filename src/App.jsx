import React, { useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Download, Plus, Trash2, Copy, RefreshCcw } from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

// ----------------------
// Helper utilities
// ----------------------
const LS_KEY = "ppl-maurice-tracker-v2"; // stable key for v1-like build

const todayISO = () => new Date().toISOString().slice(0, 10);

function loadState() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.error(e);
    return null;
  }
}

function saveState(state) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch (e) {
    console.error(e);
  }
}

function weekOf(dateStr) {
  // Returns YYYY-WW for grouping
  const d = new Date(dateStr);
  const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  // Thursday in current week decides the year.
  tmp.setUTCDate(tmp.getUTCDate() + 4 - (tmp.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp - yearStart) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

// ----------------------
// Program templates (PPL)
// ----------------------
const PPL_TEMPLATES = {
  Push: [
    { name: "Pompes lestées / tempo", target: "Pecs/Triceps", defaultSets: 4, defaultReps: "12-20", notes: "Lent 3-1-2" },
    { name: "Pompes pieds surélevés / TRX chest press", target: "Pecs/Epaules", defaultSets: 3, defaultReps: "12-15", notes: "Contrôle" },
    { name: "TRX Pike Push-up / Handstand hold", target: "Epaules", defaultSets: 3, defaultReps: "Max", notes: "Force" },
    { name: "Dips (lest si facile)", target: "Triceps/Pecs", defaultSets: 3, defaultReps: "12-20", notes: "Amplitude" },
    { name: "Élévations latérales 10kg (lentes)", target: "Deltoïdes", defaultSets: 3, defaultReps: "15-20", notes: "3s montée" },
    { name: "Hollow body hold", target: "Core", defaultSets: 3, defaultReps: "30-60s", notes: "Gainage" },
  ],
  Pull: [
    { name: "Tractions pronation", target: "Dos", defaultSets: 4, defaultReps: "Max (8-15)", notes: "Scapula basse" },
    { name: "Tractions supination", target: "Biceps/Dos", defaultSets: 3, defaultReps: "Max", notes: "Contrôle" },
    { name: "Inverted rows TRX", target: "Dos", defaultSets: 3, defaultReps: "12-15", notes: "Pieds +/− avancés" },
    { name: "Row unilatéral haltère 10kg (lent)", target: "Dos", defaultSets: 3, defaultReps: "15-20", notes: "3-1-2" },
    { name: "Curl biceps tempo 3-1-3", target: "Biceps", defaultSets: 3, defaultReps: "12-15", notes: "Égo off" },
    { name: "Face pull élastique/TRX", target: "Arrière d'épaule", defaultSets: 3, defaultReps: "20", notes: "Posture" },
  ],
  Legs: [
    { name: "Bulgarian split squat", target: "Quads/Fessiers", defaultSets: 4, defaultReps: "15-20", notes: "Tempo 3-1-2" },
    { name: "Pistol squat assisté (TRX)", target: "Quads", defaultSets: 3, defaultReps: "6-10", notes: "Stabilité" },
    { name: "Hip thrust 1 jambe", target: "Fessiers/Ischios", defaultSets: 4, defaultReps: "12-15", notes: "Pause en haut" },
    { name: "Fentes marchées 2×10kg", target: "Quads/Fessiers", defaultSets: 3, defaultReps: "20 pas", notes: "Grandes foulées" },
    { name: "Mollets unilatéraux surélevés", target: "Mollets", defaultSets: 4, defaultReps: "20-25", notes: "Explosif contrôlé" },
    { name: "Plank with reach", target: "Core", defaultSets: 3, defaultReps: "30-60s", notes: "Anti-rotation" },
  ],
};

// ----------------------
// Basic rule-based "coach" suggestions
// ----------------------
function coachFeedback(session, previousBest = {}) {
  const bullets = [];
  const totalSets = session.exercises.reduce((s, e) => s + Number(e.sets || 0), 0);
  if (totalSets >= 15) bullets.push("Bon volume – pense à bien dormir (7h) pour récupérer.");
  if (session.mobilityDone && Number(session.mobilityMinutes || 0) > 0) bullets.push(`✅ Mobilité ${session.mobilityMinutes} min – posture : tu avances !`);
  if (!session.mobilityDone || Number(session.mobilityMinutes || 0) === 0) bullets.push("Ajoute 10 min de mobilité en fin de séance.");
  if (session.coreDone) bullets.push("Core ok – gainage = base calisthenics.");
  if (session.cardio === "Sprint") bullets.push("Sprints : récup 60-90s, reste explosif.");
  const highRPE = session.exercises.some(e => Number(e.rpe || 0) >= 9);
  if (highRPE) bullets.push("RPE élevé : envisage 1 set de moins ou tempo contrôlé.");
  const improved = session.exercises.some(e => {
    const key = `${e.name}`;
    const prev = previousBest[key];
    if (!prev) return false;
    const curReps = (e.reps || "").split("/").map(x => Number(x.trim())).filter(Boolean);
    const prevBest = Math.max(...prev, 0);
    return curReps.some(r => r > prevBest);
  });
  if (improved) bullets.push("Progression reps 👌 continue +1-2/semaine.");
  if (bullets.length === 0) bullets.push("Solide. Priorise la technique et la régularité.");
  return bullets.slice(0, 4);
}

function defaultSession(type = "Push") {
  return {
    id: Math.random().toString(36).slice(2),
    date: todayISO(),
    type,
    duration: 50,
    energy: "🟢",
    cardio: "Rien",
    mobilityDone: false,
    mobilityMinutes: 0,
    coreDone: false,
    notes: "",
    exercises: (PPL_TEMPLATES[type] || []).map(t => ({
      name: t.name,
      target: t.target,
      sets: t.defaultSets,
      reps: typeof t.defaultReps === "number" ? String(t.defaultReps) : t.defaultReps,
      load: "",
      tempo: t.notes || "",
      rpe: 7,
      comment: "",
    })),
  };
}

// ----------------------
// Dev tests (console only)
// ----------------------
function runDevTests() {
  try {
    // Test 1: weekOf format
    const w = weekOf("2025-09-16");
    console.assert(/^\d{4}-W\d{2}$/.test(w), "weekOf format invalid", w);

    // Test 2: coachFeedback mobility bullet
    const sess = defaultSession("Push");
    sess.mobilityDone = true; sess.mobilityMinutes = 10; sess.exercises[0].sets = 5;
    const fb = coachFeedback(sess, {});
    console.assert(fb.some(b => b.includes("Mobilité")), "coachFeedback no mobility bullet");

    // Test 3: join newline should be correct
    const lines = ["a", "b", "c"]; const text = lines.join("\n");
    console.assert(text === "a\nb\nc", "newline join failed", text);
  } catch (e) {
    console.warn("[TEST] Soft error:", e);
  }
}

// ----------------------
// Main App
// ----------------------
  const [state, setState] = useState(() =>
    loadState() || {
      user: {
        location: "Maurice (jusqu'au 21 oct)",
        goal: "Perte de body fat + posture + mobilité + esthétique calisthenics",
      },
      sessions: [],
    }
  );
  const [tab, setTab] = useState("log");
  const [working, setWorking] = useState(defaultSession("Push"));

  useEffect(() => saveState(state), [state]);
  useEffect(() => { if (typeof window !== "undefined") runDevTests(); }, []);

  const weeks = useMemo(() => {
    const map = {};
    for (const s of state.sessions) {
      const w = weekOf(s.date);
      map[w] = map[w] || [];
      map[w].push(s);
    }
    return map;
  }, [state.sessions]);

  const weekKeys = Object.keys(weeks).sort();

  const previousBest = useMemo(() => {
    const best = {};
    for (const s of state.sessions) {
      for (const e of s.exercises) {
        const key = `${e.name}`;
        const reps = (e.reps || "").split("/").map(x => Number(x.trim())).filter(Boolean);
        if (!reps.length) continue;
        best[key] = best[key] || [];
        best[key].push(Math.max(...reps));
      }
    }
    return best;
  }, [state.sessions]);

  const chartData = useMemo(() => weekKeys.map(wk => ({ week: wk, sessions: weeks[wk].length })), [weekKeys, weeks]);

  function resetForm(type) { setWorking(defaultSession(type)); }
  function addExerciseRow() {
    setWorking(w => ({
      ...w,
      exercises: [...w.exercises, { name: "Exercice perso", target: "", sets: 3, reps: "", load: "", tempo: "", rpe: 7, comment: "" }],
    }));
  }
  function removeExerciseRow(idx) { setWorking(w => ({ ...w, exercises: w.exercises.filter((_, i) => i !== idx) })); }
  function saveSession() { setState(s => ({ ...s, sessions: [...s.sessions, working] })); setTab("history"); resetForm(working.type); }
  function exportJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `ppl-tracker-${todayISO()}.json`; a.click(); URL.revokeObjectURL(url);
  }
  function importJSON(e) {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { try { const data = JSON.parse(reader.result); setState(data); } catch { alert("Fichier invalide"); } };
    reader.readAsText(file);
  }
  function copyWeeklyRecap(weekKey) {
    const list = weeks[weekKey] || []; const planned = 5; const done = list.length; const lines = [];
    lines.push(`# Récap semaine ${weekKey}`);
    lines.push(`Séances prévues: ${planned} | Séances faites: ${done}`);
    for (const s of list) {
      lines.push(`\n**${s.date} – ${s.type} (${s.duration} min, énergie ${s.energy})**`);
      for (const e of s.exercises) {
        lines.push(`- ${e.name}: ${e.sets}x [${e.reps}] ${e.load ? `| charge: ${e.load}` : ""} ${e.tempo ? `| tempo: ${e.tempo}` : ""} ${e.rpe ? `| RPE ${e.rpe}` : ""}`);
      }
      lines.push(`Mob: ${s.mobilityDone ? `✅ (${s.mobilityMinutes || 0}m)` : "❌"} | Core: ${s.coreDone ? "✅" : "❌"} | Cardio: ${s.cardio}`);
    }
    const text = lines.join("\n");
    navigator.clipboard.writeText(text);
  }
export default function App() {
  return (
    <div className="min-h-screen bg-white text-neutral-900 p-6">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-center mb-2">New look. Even more tracking.</h1>
        <p className="text-center text-neutral-600 mb-8">Suivi PPL – Maurice ➜ Suisse • local & privé • focus perte de gras, posture & mobilité.</p>

        <Tabs value={tab} onValueChange={setTab} className="w-full">
          <TabsList className="grid grid-cols-4 w-full mb-4 rounded-2xl">
            <TabsTrigger value="log">Nouvelle séance</TabsTrigger>
            <TabsTrigger value="history">Historique</TabsTrigger>
            <TabsTrigger value="weekly">Récap hebdo</TabsTrigger>
            <TabsTrigger value="settings">Réglages & Export</TabsTrigger>
          </TabsList>

          {/* LOG TAB */}
          <TabsContent value="log">
            <Card className="shadow-sm">
              <CardContent className="p-4 md:p-6 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                  <div>
                    <Label>Date</Label>
                    <Input type="date" value={working.date} onChange={e => setWorking({ ...working, date: e.target.value })} />
                  </div>
                  <div>
                    <Label>Type</Label>
                    <Select value={working.type} onValueChange={(v) => setWorking({ ...working, type: v })}>
                      <SelectTrigger><SelectValue placeholder="Type" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Push">Push</SelectItem>
                        <SelectItem value="Pull">Pull</SelectItem>
                        <SelectItem value="Legs">Legs</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Durée (min)</Label>
                    <Input type="number" min={10} max={120} value={working.duration} onChange={e => setWorking({ ...working, duration: Number(e.target.value) })} />
                  </div>
                  <div>
                    <Label>Énergie</Label>
                    <Select value={working.energy} onValueChange={(v) => setWorking({ ...working, energy: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="🔴">🔴</SelectItem>
                        <SelectItem value="🟡">🟡</SelectItem>
                        <SelectItem value="🟢">🟢</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <Label>Cardio</Label>
                    <Select value={working.cardio} onValueChange={(v) => setWorking({ ...working, cardio: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Rien">Rien</SelectItem>
                        <SelectItem value="Marche">Marche</SelectItem>
                        <SelectItem value="Sprint">Sprint</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-2 mt-6 md:mt-8">
                    <Checkbox id="mob" checked={working.mobilityDone} onCheckedChange={(v) => {
                      const on = Boolean(v);
                      setWorking({ ...working, mobilityDone: on, mobilityMinutes: on ? (working.mobilityMinutes || 10) : 0 });
                    }} />
                    <Label htmlFor="mob">Mobilité faite</Label>
                    <div className="ml-auto w-36">
                      <Select value={String(working.mobilityMinutes || 0)} onValueChange={(val) => setWorking({ ...working, mobilityMinutes: Number(val), mobilityDone: Number(val) > 0 })}>
                        <SelectTrigger disabled={!working.mobilityDone}><SelectValue placeholder="min" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0">0 min</SelectItem>
                          <SelectItem value="5">5 min</SelectItem>
                          <SelectItem value="10">10 min</SelectItem>
                          <SelectItem value="15">15 min</SelectItem>
                          <SelectItem value="20">20 min</SelectItem>
                          <SelectItem value="30">30 min</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-6 md:mt-8">
                    <Checkbox id="core" checked={working.coreDone} onCheckedChange={(v) => setWorking({ ...working, coreDone: Boolean(v) })} />
                    <Label htmlFor="core">Core fait</Label>
                  </div>
                </div>

                <div className="border-t pt-4">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-semibold">Exercices</h3>
                    <div className="flex gap-2">
                      <Select onValueChange={resetForm}>
                        <SelectTrigger className="w-36"><SelectValue placeholder="Charger template" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Push">Template Push</SelectItem>
                          <SelectItem value="Pull">Template Pull</SelectItem>
                          <SelectItem value="Legs">Template Legs</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button variant="outline" onClick={addExerciseRow}><Plus className="w-4 h-4 mr-1"/>Ajouter</Button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {working.exercises.map((e, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-white p-3 rounded-2xl shadow-sm border">
                        <div className="col-span-12 md:col-span-3">
                          <Label>Exercice</Label>
                          <Input value={e.name} onChange={ev => { const val = ev.target.value; setWorking(w => { const ex = [...w.exercises]; ex[idx] = { ...ex[idx], name: val }; return { ...w, exercises: ex }; }); }} />
                        </div>
                        <div className="col-span-4 md:col-span-1">
                          <Label>Séries</Label>
                          <Input type="number" value={e.sets} onChange={ev => { const val = Number(ev.target.value); setWorking(w => { const ex = [...w.exercises]; ex[idx] = { ...ex[idx], sets: val }; return { ...w, exercises: ex }; }); }} />
                        </div>
                        <div className="col-span-8 md:col-span-2">
                          <Label>Reps / temps</Label>
                          <Input placeholder="Ex: 12/12/10/9" value={e.reps} onChange={ev => { const val = ev.target.value; setWorking(w => { const ex = [...w.exercises]; ex[idx] = { ...ex[idx], reps: val }; return { ...w, exercises: ex }; }); }} />
                        </div>
                        <div className="col-span-6 md:col-span-2">
                          <Label>Charge / variante</Label>
                          <Input placeholder="kg ou variante" value={e.load} onChange={ev => { const val = ev.target.value; setWorking(w => { const ex = [...w.exercises]; ex[idx] = { ...ex[idx], load: val }; return { ...w, exercises: ex }; }); }} />
                        </div>
                        <div className="col-span-6 md:col-span-2">
                          <Label>Tempo / notes</Label>
                          <Input placeholder="3-1-2" value={e.tempo} onChange={ev => { const val = ev.target.value; setWorking(w => { const ex = [...w.exercises]; ex[idx] = { ...ex[idx], tempo: val }; return { ...w, exercises: ex }; }); }} />
                        </div>
                        <div className="col-span-6 md:col-span-1">
                          <Label>RPE</Label>
                          <Input type="number" min={1} max={10} value={e.rpe} onChange={ev => { const val = Number(ev.target.value); setWorking(w => { const ex = [...w.exercises]; ex[idx] = { ...ex[idx], rpe: val }; return { ...w, exercises: ex }; }); }} />
                        </div>
                        <div className="col-span-6 md:col-span-1 flex justify-end">
                          <Button variant="ghost" onClick={() => removeExerciseRow(idx)}><Trash2 className="w-4 h-4"/></Button>
                        </div>
                        <div className="col-span-12">
                          <Label>Commentaire</Label>
                          <Input placeholder="technique, sensation, douleur, etc." value={e.comment} onChange={ev => { const val = ev.target.value; setWorking(w => { const ex = [...w.exercises]; ex[idx] = { ...ex[idx], comment: val }; return { ...w, exercises: ex }; }); }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label>Notes de séance</Label>
                    <Textarea rows={4} value={working.notes} onChange={e => setWorking({ ...working, notes: e.target.value })} />
                  </div>
                  <div className="bg-neutral-100 rounded-2xl p-3">
                    <p className="text-sm font-semibold mb-1">Conseils du coach (automatique)</p>
                    <ul className="list-disc pl-5 text-sm space-y-1">
                      {coachFeedback(working, previousBest).map((b, i) => <li key={i}>{b}</li>)}
                    </ul>
                  </div>
                </div>

                <div className="flex gap-2 justify-end">
                  <Button variant="outline" onClick={() => resetForm(working.type)}><RefreshCcw className="w-4 h-4 mr-1"/>Reset</Button>
                  <Button onClick={saveSession}>Enregistrer la séance</Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* HISTORY TAB */}
          <TabsContent value="history">
            <div className="grid md:grid-cols-2 gap-4">
              {state.sessions.slice().reverse().map((s) => (
                <Card key={s.id} className="shadow-sm">
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="w-full">
                        <p className="font-semibold">{s.date} – {s.type}</p>
                        <p className="text-xs text-neutral-600">{s.duration} min • énergie {s.energy} • Cardio {s.cardio}</p>
                      </div>
                    </div>
                    <div className="text-sm">
                      <ul className="list-disc pl-5 space-y-1">
                        {s.exercises.map((e, i) => (
                          <li key={i}><span className="font-medium">{e.name}</span>: {e.sets}x [{e.reps}] {e.load && `| ${e.load}`} {e.tempo && `| ${e.tempo}`} {e.rpe && `| RPE ${e.rpe}`}</li>
                        ))}
                      </ul>
                    </div>
                    <p className="text-xs text-neutral-600">Mob: {s.mobilityDone ? `✅ (${s.mobilityMinutes || 0}m)` : "❌"} • Core: {s.coreDone ? "✅" : "❌"}</p>
                    {s.notes && <p className="text-sm bg-neutral-50 p-2 rounded">📝 {s.notes}</p>}
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          {/* WEEKLY TAB */}
          <TabsContent value="weekly">
            <div className="grid lg:grid-cols-3 gap-4">
              <Card className="lg:col-span-2 shadow-sm">
                <CardContent className="p-4">
                  <p className="font-semibold mb-2">Séances par semaine</p>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData}>
                        <XAxis dataKey="week" hide={false} />
                        <YAxis allowDecimals={false} />
                        <Tooltip />
                        <Line type="monotone" dataKey="sessions" strokeWidth={2} dot />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <div className="space-y-4">
                {weekKeys.slice(-6).map(wk => (
                  <Card key={wk} className="shadow-sm">
                    <CardContent className="p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold">Semaine {wk}</p>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => copyWeeklyRecap(wk)}><Copy className="w-4 h-4 mr-1"/>Copier récap</Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </TabsContent>

          {/* SETTINGS TAB */}
          <TabsContent value="settings">
            <Card className="shadow-sm">
              <CardContent className="p-4 space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <Label>Contexte</Label>
                    <Textarea rows={5} value={`${state.user.location} | ${state.user.goal}`} readOnly />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label>Import / Export</Label>
                    <div className="flex gap-2">
                      <Button onClick={exportJSON}><Download className="w-4 h-4 mr-1"/>Exporter JSON</Button>
                      <div>
                        <Input type="file" accept="application/json" onChange={importJSON} />
                      </div>
                    </div>
                    <p className="text-xs text-neutral-600">Exporte tes données pour les partager avec le coach, ou réimporte-les plus tard.</p>
                  </div>
                </div>

                <div className="bg-neutral-100 p-3 rounded-2xl">
                  <p className="font-semibold mb-1">Intégration Coach (ChatGPT)</p>
                  <p className="text-sm mb-2">Clique sur « Copier récap » dans l’onglet Hebdo, puis colle dans ta conversation coach pour un feedback détaillé. (Local only, pas d’API.)</p>
                </div>

                <div className="text-xs text-neutral-500">Astuce : vise 50–70 min de mobilité cumulée / semaine. 1–2 séances de sprint suffisent.</div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
