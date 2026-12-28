"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@supabase/supabase-js";
import ClientHomePanel from "../components/client/ClientHomePanel";
import ClientPreview from "../components/client/ClientPreview";
import HistoryImport from "../components/admin/HistoryImport";
import ClientCheckinWizard from "../components/client/ClientCheckinWizard";
import WorkoutCompletionPanel from "../components/client/WorkoutCompletionPanel";
import useWorkoutSync from "../components/client/useWorkoutSync";
import useWorkoutDraft from "../components/client/useWorkoutDraft";
import {
  completedWorkoutDays,
  forgetWorkoutAccount,
  openWorkout,
  prepareWorkoutShell,
  readWorkout,
  readWorkoutAccount,
  readWorkouts,
  saveWorkoutAccount,
  watchWorkoutStorage,
  WorkoutChangedError,
  workoutKey,
  workoutLocalDate,
  workoutNumber,
  workoutRequest,
  workoutSeries,
  workoutSeriesKey,
  workoutUploadLabel,
  workoutUuid,
  workoutWeekAtDate,
  writeWorkout
} from "../lib/workout-offline.mjs";
import TmfitPdfComposer from "../components/professional/TmfitPdfComposer";
import CoachMobile from "../components/professional/CoachMobile";
import {
  Activity,
  BookOpen,
  CalendarDays,
  Bell,
  BellRing,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Dumbbell,
  Eye,
  EyeOff,
  FileText,
  HomeIcon,
  History,
  Link as LinkIcon,
  LifeBuoy,
  LogOut,
  Megaphone,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  Search,
  Scale,
  Timer,
  Trash2,
  Upload,
  UserPlus,
  UserRound,
  Users,
  X
} from "lucide-react";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

async function tmfitNoStoreFetch(input, init = {}) {
  return globalThis.fetch(input, {
    ...init,
    cache: "no-store"
  });
}

const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        global: { fetch: tmfitNoStoreFetch }
      })
    : null;
const LEGAL_VERSION = "tmfit-v1.0";
const APP_VERSION = "v5.4.4";
const APP_VERSION_LABEL = "TMFIT Pro v5.4.4";


function setTmfitTimerAudioSession(type = "ambient") {
  if (typeof navigator === "undefined") return;

  try {
    if (navigator.audioSession && "type" in navigator.audioSession) {
      navigator.audioSession.type = type;
    }
  } catch (error) {
    console.warn(
      "TMFIT audio session non disponibile",
      error?.message || error
    );
  }
}

function getTmfitTimerAudioContext() {
  if (typeof window === "undefined") return null;

  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;

    if (!window.__tmfitTimerAudioContext) {
      window.__tmfitTimerAudioContext = new AudioContext();
    }

    return window.__tmfitTimerAudioContext;
  } catch (error) {
    console.warn("TMFIT timer audio context unavailable", error?.message || error);
    return null;
  }
}

function createTmfitAlarmWavDataUri() {
  if (typeof window === "undefined") return "";

  try {
    if (window.__tmfitAlarmWavDataUri) return window.__tmfitAlarmWavDataUri;

    const sampleRate = 22050;
    const durationSeconds = 0.92;
    const samples = Math.floor(sampleRate * durationSeconds);
    const bytesPerSample = 2;
    const dataSize = samples * bytesPerSample;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    function writeString(offset, value) {
      for (let index = 0; index < value.length; index += 1) {
        view.setUint8(offset + index, value.charCodeAt(index));
      }
    }

    function softEnvelope(localT, duration, attack = 0.035, release = 0.18) {
      if (localT < attack) return localT / attack;
      if (localT > duration - release) return Math.max(0, (duration - localT) / release);
      return 1;
    }

    function softTone(localT, frequency, duration, amplitude = 0.34) {
      const envelope = softEnvelope(localT, duration);
      const fundamental = Math.sin(2 * Math.PI * frequency * localT);
      const harmonic = 0.12 * Math.sin(2 * Math.PI * frequency * 2 * localT);
      return (fundamental + harmonic) * envelope * amplitude;
    }

    writeString(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, "WAVE");
    writeString(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * bytesPerSample, true);
    view.setUint16(32, bytesPerSample, true);
    view.setUint16(34, 16, true);
    writeString(36, "data");
    view.setUint32(40, dataSize, true);

    for (let index = 0; index < samples; index += 1) {
      const t = index / sampleRate;
      let value = 0;

      // Segnale originale TMFIT: tre impulsi brevi e distinti.
      // La cadenza richiama un allarme moderno senza copiare suoni Apple.
      if (t < 0.14) {
        value = softTone(t, 880, 0.14, 0.31);
      } else if (t >= 0.22 && t < 0.36) {
        value = softTone(t - 0.22, 1046, 0.14, 0.31);
      } else if (t >= 0.44 && t < 0.62) {
        value = softTone(t - 0.44, 880, 0.18, 0.34);
      }

      const clipped = Math.max(-1, Math.min(1, value));
      view.setInt16(44 + index * bytesPerSample, clipped * 32767, true);
    }

    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    }

    window.__tmfitAlarmWavDataUri = `data:audio/wav;base64,${window.btoa(binary)}`;
    return window.__tmfitAlarmWavDataUri;
  } catch (error) {
    console.warn("TMFIT timer alarm wav unavailable", error?.message || error);
    return "";
  }
}

function getTmfitTimerAudioElement() {
  if (typeof window === "undefined") return null;

  try {
    if (!window.__tmfitTimerAudioElement) {
      const source = createTmfitAlarmWavDataUri();
      if (!source) return null;

      const audio = new Audio(source);
      audio.loop = true;
      audio.preload = "auto";
      audio.volume = 0.72;
      audio.muted = false;
      audio.setAttribute("playsinline", "true");
      window.__tmfitTimerAudioElement = audio;
    }

    return window.__tmfitTimerAudioElement;
  } catch (error) {
    console.warn("TMFIT timer audio element unavailable", error?.message || error);
    return null;
  }
}

function primeTmfitTimerAudio() {
  if (typeof window === "undefined") return;

  setTmfitTimerAudioSession("ambient");

  try {
    const context = getTmfitTimerAudioContext();
    if (!context) return;

    if (context.state === "suspended") {
      context.resume?.();
    }

    // Sblocca Web Audio durante un gesto dell'utente senza avviare un media
    // element: in questo modo Spotify/Apple Music non vengono presi in carico
    // da TMFIT durante il conto alla rovescia.
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const startAt = context.currentTime;

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(440, startAt);
    gain.gain.setValueAtTime(0.00001, startAt);
    gain.gain.setValueAtTime(0.00001, startAt + 0.04);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + 0.05);

    window.__tmfitTimerAudioUnlocked = true;
  } catch (error) {
    window.__tmfitTimerAudioUnlocked = false;
    console.warn(
      "TMFIT timer audio context prime unavailable",
      error?.message || error
    );
  }
}

function vibrateTmfitTimerAlarm() {
  try {
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([320, 140, 320]);
    }
  } catch (error) {
    console.warn("TMFIT timer vibration unavailable", error?.message || error);
  }
}

function playTmfitTimerAlarmBurst() {
  if (typeof window === "undefined") return;

  vibrateTmfitTimerAlarm();

  try {
    const context = getTmfitTimerAudioContext();
    if (!context) return;

    if (context.state === "suspended") {
      context.resume?.();
    }

    const now = context.currentTime;
    const pattern = [
      { offset: 0, frequency: 880, duration: 0.14 },
      { offset: 0.22, frequency: 1046, duration: 0.14 },
      { offset: 0.44, frequency: 880, duration: 0.18 }
    ];

    pattern.forEach(({ offset, frequency, duration }) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = now + offset;
      const end = start + duration;

      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, end);

      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(end + 0.04);
    });
  } catch (error) {
    console.warn("TMFIT timer sound unavailable", error?.message || error);
  }
}

function stopTmfitTimerAlarmLoop() {
  if (typeof window === "undefined") return;

  try {
    const loop = window.__tmfitTimerAlarmLoop;
    if (loop?.soundInterval) {
      window.clearInterval(loop.soundInterval);
    }
    if (loop?.vibrationInterval) {
      window.clearInterval(loop.vibrationInterval);
    }

    window.__tmfitTimerAlarmLoop = null;

    // Pulisce anche un eventuale elemento audio rimasto aperto da una
    // precedente versione dell'app, senza crearne uno nuovo.
    const audio = window.__tmfitTimerAudioElement;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }

    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(0);
    }

    setTmfitTimerAudioSession("auto");
  } catch (error) {
    console.warn(
      "TMFIT timer alarm stop unavailable",
      error?.message || error
    );
  }
}

function startTmfitTimerAlarmLoop() {
  if (typeof window === "undefined") return;

  try {
    stopTmfitTimerAlarmLoop();
    setTmfitTimerAudioSession("ambient");

    // Suoneria locale: brevi impulsi Web Audio ripetuti fino alla pressione
    // di “Riprendi allenamento”. Non viene usato un elemento audio/media in
    // loop, così si riduce il rischio di mettere in pausa la musica esterna.
    playTmfitTimerAlarmBurst();

    const soundInterval = window.setInterval(() => {
      playTmfitTimerAlarmBurst();
    }, 1120);

    const vibrationInterval = window.setInterval(() => {
      vibrateTmfitTimerAlarm();
    }, 1800);

    window.__tmfitTimerAlarmLoop = {
      soundInterval,
      vibrationInterval
    };
  } catch (error) {
    console.warn(
      "TMFIT timer alarm loop unavailable",
      error?.message || error
    );
  }
}

function playTmfitTimerAlarm() {
  startTmfitTimerAlarmLoop();
}
const LEGAL_DOCUMENTS = {
  terms: {
    title: "Termini e condizioni",
    label: "Termini",
    eyebrow: "Utilizzo piattaforma",
    text: [
      "La piattaforma TM FIT è uno strumento digitale riservato alla gestione del percorso di coaching, allenamento, alimentazione e monitoraggio dei progressi.",
      "L’utente si impegna a utilizzare la piattaforma in modo corretto, a non condividere le proprie credenziali e a comunicare dati veritieri e aggiornati.",
      "La piattaforma non sostituisce il parere medico, una diagnosi clinica o una prescrizione sanitaria. In presenza di patologie, sintomi o condizioni particolari è necessario rivolgersi al proprio medico."
    ]
  },
  privacy: {
    title: "Privacy policy",
    label: "Privacy",
    eyebrow: "Dati personali",
    text: [
      "I dati personali inseriti nella piattaforma vengono trattati per consentire la gestione del percorso di coaching, la comunicazione tra professionista e cliente e il monitoraggio dei risultati.",
      "I dati possono includere informazioni anagrafiche, contatti, check-in, misurazioni, fotografie di progresso, dati relativi ad allenamento e alimentazione.",
      "I dati sono utilizzati esclusivamente per le finalità connesse al servizio TM FIT e non vengono ceduti a terzi per finalità commerciali."
    ]
  },
  consent: {
    title: "Consenso trattamento dati coaching",
    label: "Consenso coaching",
    eyebrow: "Allenamento · dieta · progressi",
    text: [
      "L’utente autorizza il trattamento dei dati necessari alla gestione del proprio percorso personalizzato.",
      "Il consenso riguarda dati utili alla valutazione dei progressi, alla programmazione dell’allenamento, alla gestione dell’alimentazione, dei check-in e delle comunicazioni interne.",
      "Il consenso può essere revocato secondo le modalità previste dall’informativa privacy, fermo restando che alcuni dati potrebbero essere necessari per erogare correttamente il servizio."
    ]
  }
};
const today = () => new Date().toISOString().slice(0, 10);

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function fullName(client) {
  return `${client?.first_name || ""} ${client?.last_name || ""}`.trim() || "Cliente";
}

function normalizeClientServiceType(valueOrClient) {
  const raw = typeof valueOrClient === "object"
    ? valueOrClient?.service_type
    : valueOrClient;
  const value = String(raw || "NA").trim().toUpperCase().replace("N+A", "NA");
  if (value === "N" || value === "A" || value === "NA") return value;
  return "NA";
}

function clientServiceShortLabel(valueOrClient) {
  const value = normalizeClientServiceType(valueOrClient);
  return value === "NA" ? "N+A" : value;
}

function clientServiceLongLabel(valueOrClient) {
  const value = normalizeClientServiceType(valueOrClient);
  if (value === "N") return "Solo nutrizione";
  if (value === "A") return "Solo allenamento";
  return "Nutrizione + allenamento";
}

function clientNeedsNutrition(valueOrClient) {
  const value = normalizeClientServiceType(valueOrClient);
  return value === "N" || value === "NA";
}

function clientNeedsTraining(valueOrClient) {
  const value = normalizeClientServiceType(valueOrClient);
  return value === "A" || value === "NA";
}

function clientServicePillClass(valueOrClient) {
  const value = normalizeClientServiceType(valueOrClient);
  if (value === "N") return "bg-emerald-100 text-emerald-800";
  if (value === "A") return "bg-sky-100 text-sky-800";
  return "bg-teal-300 text-slate-950";
}

function numberOrNull(value) {
  if (value === "" || value === null || value === undefined) return null;
  const normalized = typeof value === "string" ? value.replace(",", ".").trim() : value;
  const parsed = Number(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

const WORKOUT_GROUP_META_REGEX = /\[TMFIT_GROUP:([^:\]]+)(?::([^\]]*))?\]/i;

function normalizeWorkoutGroupType(value) {
  const text = String(value || "").trim().toLowerCase();

  if (["superset", "superserie", "super_set"].includes(text)) {
    return "superserie";
  }

  if (["triset", "tri_set", "tri-set"].includes(text)) {
    return "triset";
  }

  return "";
}

function cleanWorkoutNotes(value) {
  return String(value || "")
    .replace(WORKOUT_GROUP_META_REGEX, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Editor notes are the source of truth; imported execution_mode is a legacy fallback.
function workoutExerciseExecutionText(exercise) {
  const notes = cleanWorkoutNotes(exercise?.notes || exercise?.smart_notes || "");
  return notes || String(exercise?.execution_mode || "").trim();
}

function parseWorkoutGroupFromNotes(value) {
  const match = String(value || "").match(WORKOUT_GROUP_META_REGEX);

  if (!match) {
    return { type: "", label: "" };
  }

  return {
    type: normalizeWorkoutGroupType(match[1]),
    label: String(match[2] || "").trim()
  };
}

function workoutGroupMetaForExercise(exercise = {}) {
  const fromFields = normalizeWorkoutGroupType(
    exercise.group_type || exercise.set_group_type || exercise.superset_type
  );
  const fromNotes = parseWorkoutGroupFromNotes(exercise.notes || exercise.smart_notes || "");
  const type = fromFields || fromNotes.type;

  return {
    type,
    label: String(
      exercise.group_label || exercise.set_group_label || exercise.superset_label || fromNotes.label || ""
    ).trim()
  };
}

function workoutGroupLabel(metaOrExercise = {}) {
  const meta = metaOrExercise.type !== undefined
    ? metaOrExercise
    : workoutGroupMetaForExercise(metaOrExercise);

  if (!meta.type) return "";

  const base = meta.type === "triset" ? "Triset" : "Superserie";
  return meta.label ? `${base} ${meta.label}` : base;
}

function buildWorkoutExecutionBlocks(exercises = []) {
  const blocks = [];
  let index = 0;

  while (index < exercises.length) {
    const exercise = exercises[index];
    const meta = workoutGroupMetaForExercise(exercise);
    const type = normalizeWorkoutGroupType(meta.type);
    const label = String(meta.label || "").trim().toUpperCase();

    if (!type) {
      blocks.push({
        key: `single-${exercise?.id || index}`,
        type: "single",
        label: "",
        exerciseIndexes: [index]
      });
      index += 1;
      continue;
    }

    const expectedSize = type === "triset" ? 3 : 2;
    const exerciseIndexes = [index];
    let cursor = index + 1;

    while (cursor < exercises.length) {
      const nextMeta = workoutGroupMetaForExercise(exercises[cursor]);
      const nextType = normalizeWorkoutGroupType(nextMeta.type);
      const nextLabel = String(nextMeta.label || "").trim().toUpperCase();

      if (nextType !== type) break;

      if (label || nextLabel) {
        if (nextLabel !== label) break;
        exerciseIndexes.push(cursor);
        cursor += 1;
        continue;
      }

      if (exerciseIndexes.length >= expectedSize) break;
      exerciseIndexes.push(cursor);
      cursor += 1;
    }

    if (exerciseIndexes.length < 2) {
      blocks.push({
        key: `single-${exercise?.id || index}`,
        type: "single",
        label: "",
        exerciseIndexes: [index]
      });
      index += 1;
      continue;
    }

    blocks.push({
      key: `${type}-${label || "group"}-${index}`,
      type,
      label,
      exerciseIndexes
    });
    index = cursor;
  }

  return blocks;
}

function encodeWorkoutNotes(value, groupType, groupLabel) {
  const cleaned = cleanWorkoutNotes(value);
  const type = normalizeWorkoutGroupType(groupType);

  if (!type) return cleaned;

  const label = String(groupLabel || "").trim();
  const marker = `[TMFIT_GROUP:${type}${label ? `:${label}` : ""}]`;

  return [cleaned, marker].filter(Boolean).join("\n");
}

function builderWithWorkoutGroupMarkers(builder) {
  const next = clone(builder || {});

  (next.days || []).forEach((day) => {
    (day.exercises || []).forEach((exercise) => {
      const groupMeta = workoutGroupMetaForExercise(exercise);
      exercise.notes = encodeWorkoutNotes(
        exercise.notes,
        groupMeta.type,
        groupMeta.label
      );
    });
  });

  return next;
}

function isRecordActive(item) {
  const status = String(item?.status || "active").toLowerCase();
  return !["archived", "deleted", "inactive", "removed"].includes(status);
}

function dietStatusValue(diet) {
  return String(diet?.status || "active").toLowerCase();
}

function isDietPublished(diet) {
  const status = dietStatusValue(diet);
  return ["active", "published"].includes(status);
}

function isDietDraft(diet) {
  return dietStatusValue(diet) === "draft";
}

function isDietRemoved(diet) {
  const status = dietStatusValue(diet);
  return ["inactive", "removed", "archived", "deleted"].includes(status);
}

function dietStatusLabel(diet) {
  if (isDietDraft(diet)) return "Bozza";
  if (isDietPublished(diet)) return "Pubblicata";
  return "Non visibile";
}

function dietStatusPillClass(diet) {
  if (isDietDraft(diet)) return "bg-amber-300 text-slate-950";
  if (isDietPublished(diet)) return "bg-[#07111f] text-white";
  return "bg-slate-100 text-slate-500";
}

function programStatusValue(program) {
  return String(program?.status || "active").toLowerCase();
}

function isProgramPublished(program) {
  return ["active", "published"].includes(programStatusValue(program));
}

function isProgramDraft(program) {
  return programStatusValue(program) === "draft";
}

function isProgramRemoved(program) {
  const status = programStatusValue(program);
  return ["archived", "inactive", "removed", "deleted"].includes(status);
}

function programStatusLabel(program) {
  if (isProgramPublished(program)) return "Pubblicata";
  if (isProgramDraft(program)) return "Bozza";
  return "Non visibile";
}

function programStatusPillClass(program) {
  if (isProgramPublished(program)) return "bg-teal-300 text-slate-950";
  if (isProgramDraft(program)) return "bg-amber-300 text-slate-950";
  return "bg-slate-200 text-slate-700";
}

function formatAdminUploadDate(value) {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();

  return `${day}-${month}-${year}`;
}

function sortByOrder(items = [], field = "sort_order") {
  return [...items].sort((a, b) => {
    const left = a?.[field] ?? 999;
    const right = b?.[field] ?? 999;
    return left - right;
  });
}

function normalizePlans(plans = []) {
  return plans.map((plan) => ({
    ...plan,
    workout_weeks: sortByOrder(plan.workout_weeks || [], "week_number").map(
      (week) => ({
        ...week,
        workout_days: sortByOrder(week.workout_days || []).map((day) => ({
          ...day,
          workout_blocks: sortByOrder(day.workout_blocks || []).map((block) => ({
            ...block,
            workout_exercises: sortByOrder(block.workout_exercises || []).map(
              (exercise) => ({
                ...exercise,
                workout_exercise_sets: sortByOrder(
                  exercise.workout_exercise_sets || [],
                  "set_number"
                ),
                workout_exercise_progressions: sortByOrder(
                  exercise.workout_exercise_progressions || [],
                  "week_number"
                )
              })
            )
          }))
        }))
      })
    )
  }));
}

function usePersistedState(key, initialValue) {
  const [value, setValue] = useState(() => {
    if (typeof window === "undefined") return initialValue;
    return window.localStorage.getItem(key) || initialValue;
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, value || "");
    }
  }, [key, value]);

  return [value, setValue];
}

function safeReadLocalJson(key, fallback = null) {
  if (!key || typeof window === "undefined") return fallback;

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (error) {
    console.warn("TMFIT local restore:", error?.message || error);
    return fallback;
  }
}

function safeWriteLocalJson(key, value) {
  if (!key || typeof window === "undefined") return;

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("TMFIT local save:", error?.message || error);
  }
}

function safeRemoveLocal(key) {
  if (!key || typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(key);
  } catch (error) {
    console.warn("TMFIT local remove:", error?.message || error);
  }
}

function professionalProgramDraftKey(userId, clientId) {
  if (!userId || !clientId) return "";
  return `tmfit_prof_program_builder_${userId}_${clientId}`;
}

function recentLegacyWorkout(userId) {
  for (const offset of [0, 86_400_000]) {
    const date = new Date(Date.now() - offset).toISOString().slice(0, 10);
    const key = `tmfit_client_workout_live_${userId}_${date}`;
    const snapshot = safeReadLocalJson(key, null);
    if (snapshot?.planId && snapshot?.dayId && isRecentWorkoutDraft(snapshot)) return { key, snapshot };
  }
  return null;
}

function isRecentWorkoutDraft(snapshot) {
  if (!snapshot?.updatedAt) return true;
  const updated = new Date(snapshot.updatedAt).getTime();
  if (Number.isNaN(updated)) return true;
  return Date.now() - updated < 1000 * 60 * 60 * 18;
}

function tmfitWorkoutDurationWeeks(planOrValue) {
  const raw =
    planOrValue && typeof planOrValue === "object"
      ? planOrValue?.duration_weeks
      : planOrValue;
  return Math.max(1, Math.min(12, Number(raw) || 4));
}

function tmfitWorkoutProgressionHasConfiguredData(progression) {
  if (!progression) return false;

  return [
    progression.target_sets,
    progression.target_reps,
    progression.target_load_text,
    progression.target_load_kg,
    progression.target_rpe,
    progression.target_rir,
    progression.recovery_seconds,
    progression.notes
  ].some((value) => String(value ?? "").trim() !== "");
}

function tmfitWorkoutConfiguredWeekNumbers(plan) {
  const configured = new Set();
  const materializedWeeks = new Set();

  (plan?.workout_weeks || []).forEach((week) => {
    const materializedWeekNumber = Number(week?.week_number) || 0;
    if (materializedWeekNumber >= 1 && materializedWeekNumber <= 12) {
      materializedWeeks.add(materializedWeekNumber);
    }

    (week?.workout_days || []).forEach((day) => {
      (day?.workout_blocks || []).forEach((block) => {
        (block?.workout_exercises || []).forEach((exercise) => {
          (exercise?.workout_exercise_progressions || []).forEach((progression) => {
            const weekNumber = Number(progression?.week_number) || 0;
            if (
              weekNumber >= 1 &&
              weekNumber <= 12 &&
              tmfitWorkoutProgressionHasConfiguredData(progression)
            ) {
              configured.add(weekNumber);
            }
          });
        });
      });
    });
  });

  const durationWeeks = tmfitWorkoutDurationWeeks(plan);
  const maxConfiguredWeek = Math.max(0, ...Array.from(configured));
  const maxMaterializedWeek = Math.max(0, ...Array.from(materializedWeeks));

  // La durata del programma decide quante settimane il cliente può selezionare.
  // Per i programmi legacy recuperiamo anche eventuali settimane già materializzate
  // o progressioni salvate oltre duration_weeks. Il selettore è sempre contiguo:
  // 1,2,3,4... anche quando un singolo esercizio non cambia in una settimana.
  const effectiveWeeks = Math.max(
    1,
    Math.min(12, Math.max(durationWeeks, maxConfiguredWeek, maxMaterializedWeek))
  );

  return Array.from({ length: effectiveWeeks }).map((_, index) => index + 1);
}

function tmfitWorkoutResolveWeek(plan, requestedWeek) {
  const options = tmfitWorkoutConfiguredWeekNumbers(plan);
  const requested = Number(requestedWeek);

  if (options.includes(requested)) return requested;

  if (Number.isFinite(requested)) {
    const previous = options.filter((weekNumber) => weekNumber <= requested).pop();
    if (previous) return previous;
  }

  return options[0] || 1;
}

function tmfitWorkoutProgressionForWeek(exercise, weekNumber) {
  const requestedWeek = Math.max(1, Number(weekNumber) || 1);
  const progressions = (exercise?.workout_exercise_progressions || [])
    .filter((progression) => tmfitWorkoutProgressionHasConfiguredData(progression))
    .slice()
    .sort((left, right) =>
      (Number(left?.week_number) || 0) - (Number(right?.week_number) || 0)
    );

  const exact = progressions.find(
    (progression) => Number(progression?.week_number) === requestedWeek
  );
  if (exact) return exact;

  // Se l'esercizio non cambia nella settimana selezionata, conserva l'ultima
  // prescrizione disponibile. Esempio: W1 = 3x8, W2 vuota => W2 = 3x8.
  return (
    progressions
      .filter((progression) => Number(progression?.week_number) < requestedWeek)
      .pop() || null
  );
}

function tmfitWorkoutMaterializedWeekForSelection(plan, weekNumber) {
  const requestedWeek = Math.max(1, Number(weekNumber) || 1);
  const weeks = (plan?.workout_weeks || [])
    .filter((week) => Array.isArray(week?.workout_days) && week.workout_days.length > 0)
    .slice()
    .sort((left, right) =>
      (Number(left?.week_number) || 0) - (Number(right?.week_number) || 0)
    );

  const exact = weeks.find(
    (week) => Number(week?.week_number) === requestedWeek
  );
  if (exact) return exact;

  // Se i giorni di allenamento sono materializzati solo nella settimana base,
  // riutilizziamo la settimana precedente più vicina. La settimana selezionata
  // resta comunque quella richiesta e determina i target/progressioni.
  return (
    weeks
      .filter((week) => Number(week?.week_number) < requestedWeek)
      .pop() || weeks[0] || null
  );
}

function tmfitWorkoutWeekForPlan(plan) {
  if (!plan?.start_date) return tmfitWorkoutConfiguredWeekNumbers(plan)[0] || 1;

  return workoutWeekAtDate(plan.start_date, workoutLocalDate(), tmfitWorkoutConfiguredWeekNumbers(plan).length);
}

function tmfitPlannedSets(item, week) {
  const progression = tmfitWorkoutProgressionForWeek(item, week);
  const realSets = sortByOrder(item?.workout_exercise_sets || [], "set_number");
  const progressionReps = workoutProgressionRepsBySet(progression, item);
  const baseReps = workoutRepsSequence(item?.reps || "");
  const desiredCount = Math.max(
    1,
    progressionReps.length ||
      Number(progression?.target_sets) ||
      realSets.length ||
      baseReps.length ||
      Number(item?.sets) ||
      Number(item?.series) ||
      1
  );

  return Array.from({ length: desiredCount }).map((_, index) => {
    const existingSet = realSets[index] || null;

    return {
      ...(existingSet || {}),
      id: existingSet?.id || null,
      temp_id:
        existingSet?.temp_id ||
        `virtual-${item.id}-w${week}-${index + 1}`,
      set_number: index + 1,
      target_reps:
        progressionReps[index] ||
        workoutTargetRepsForSet(progression?.target_reps, index) ||
        existingSet?.target_reps ||
        baseReps[index] ||
        workoutTargetRepsForSet(item?.reps, index) ||
        item?.reps ||
        "",
      target_rpe:
        progression?.target_rpe || existingSet?.target_rpe || item?.target_rpe || "",
      target_rir:
        progression?.target_rir || existingSet?.target_rir || item?.target_rir || "",
      recovery_seconds:
        progression?.recovery_seconds ||
        existingSet?.recovery_seconds ||
        item?.recovery_seconds ||
        item?.rest_seconds ||
        90,
      target_load_text:
        progression?.target_load_text || existingSet?.target_load_text || "",
      target_load_kg:
        progression?.target_load_kg || existingSet?.target_load_kg || ""
    };
  });
}

function advanceTmfitWorkoutSnapshot(plan, day, snapshot = {}) {
  if (!plan || !day || !snapshot?.resting) return snapshot;

  const exercises = (day.workout_blocks || [])
    .flatMap((block) => block.workout_exercises || [])
    .filter(Boolean);
  const executionBlocks = buildWorkoutExecutionBlocks(exercises);
  const executionSteps = executionBlocks.flatMap((block) => {
    if (block.type === "single") {
      const exerciseIndex = block.exerciseIndexes[0];
      const count = tmfitPlannedSets(exercises[exerciseIndex], snapshot.selectedWeek).length;

      return Array.from({ length: count }).map((_, setIndex) => ({
        exerciseIndex,
        setIndex
      }));
    }

    const roundCount = Math.max(
      0,
      ...block.exerciseIndexes.map((exerciseIndex) =>
        tmfitPlannedSets(exercises[exerciseIndex], snapshot.selectedWeek).length
      )
    );
    const steps = [];

    for (let roundIndex = 0; roundIndex < roundCount; roundIndex += 1) {
      block.exerciseIndexes.forEach((exerciseIndex) => {
        if (
          roundIndex <
          tmfitPlannedSets(exercises[exerciseIndex], snapshot.selectedWeek).length
        ) {
          steps.push({ exerciseIndex, setIndex: roundIndex });
        }
      });
    }

    return steps;
  });
  const currentIndex = executionSteps.findIndex(
    (step) =>
      Number(step.exerciseIndex) === Number(snapshot.exerciseIndex || 0) &&
      Number(step.setIndex) === Number(snapshot.setIndex || 0)
  );
  const nextStep =
    currentIndex >= 0 && currentIndex < executionSteps.length - 1
      ? executionSteps[currentIndex + 1]
      : null;

  if (nextStep) {
    return {
      ...snapshot,
      exerciseIndex: nextStep.exerciseIndex,
      setIndex: nextStep.setIndex,
      resting: false,
      finished: false,
      updatedAt: new Date().toISOString()
    };
  }

  return {
    ...snapshot,
    resting: false,
    finished: currentIndex >= 0,
    updatedAt: new Date().toISOString()
  };
}

function Button({ children, className = "", type = "button", ...props }) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center rounded-2xl px-4 py-3 text-sm font-black transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

function Card({ children, className = "" }) {
  return (
    <section
      className={`rounded-[1.6rem] border border-slate-200 bg-white shadow-sm ${className}`}
    >
      {children}
    </section>
  );
}

function Input({ className = "", ...props }) {
  return (
    <input
      {...props}
      className={`w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold outline-none focus:border-teal-300 ${className}`}
    />
  );
}
function BuilderCellInput({ className = "", ...props }) {
  return (
    <input
      {...props}
      className={`h-10 w-full min-w-[72px] rounded-xl border border-slate-200 bg-white px-2 text-center text-sm font-black text-slate-950 outline-none transition focus:border-teal-300 focus:ring-2 focus:ring-teal-100 ${className}`}
    />
  );
}
function Textarea({ className = "", ...props }) {
  return (
    <textarea
      {...props}
      className={`min-h-24 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold outline-none focus:border-teal-300 ${className}`}
    />
  );
}

function Select({ className = "", children, ...props }) {
  return (
    <select
      {...props}
      className={`w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold outline-none focus:border-teal-300 ${className}`}
    >
      {children}
    </select>
  );
}

function Label({ title, children, className = "", labelClassName = "" }) {
  return (
    <label className={`block ${className}`}>
      <span className={`mb-1 block text-xs font-black uppercase tracking-wider text-slate-400 ${labelClassName}`}>
        {title}
      </span>
      {children}
    </label>
  );
}

function Empty({ title, text }) {
  return (
    <div className="rounded-3xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
      <p className="font-black text-slate-800">{title}</p>
      {text && (
        <p className="mt-1 text-sm font-semibold text-slate-500">{text}</p>
      )}
    </div>
  );
}

function Pill({ children, className = "" }) {
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-black ${className}`}
    >
      {children}
    </span>
  );
}

function supplementStatusClass(status) {
  const value = String(status || "TARGET").toUpperCase();
  if (value === "CORE") return "bg-teal-100 text-teal-800";
  if (value === "SPORT") return "bg-sky-100 text-sky-800";
  if (value === "CLINICO") return "bg-red-100 text-red-800";
  if (value === "EVIDENZA LIMITATA") return "bg-amber-100 text-amber-800";
  return "bg-slate-100 text-slate-700";
}

function preferredSupplementProduct(supplement) {
  const products = Array.isArray(supplement?.supplement_products)
    ? supplement.supplement_products
    : [];

  return (
    products.find((product) => product?.is_recommended !== false) ||
    products[0] ||
    null
  );
}

function buildSupplementClientInstruction(units, timing) {
  const cleanUnits = String(units || "").trim();
  const cleanTiming = String(timing || "").trim();
  const first = cleanUnits ? `Assumi ${cleanUnits.replace(/[.]$/, "")}.` : "";
  return [first, cleanTiming].filter(Boolean).join(" ").trim();
}

function tmfitLocalDateKey(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return today();

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function defaultSupplementReminderEnabled(supplement = {}) {
  const frequency = String(supplement?.default_frequency || supplement?.frequency || "")
    .trim()
    .toLowerCase();

  if (!frequency) return true;

  return ![
    "al bisogno",
    "secondo necessit",
    "sessioni target",
    "competizione",
    "uso occasionale"
  ].some((term) => frequency.includes(term));
}

function ClientSupplementProtocol({ supplements = [] }) {
  const activeSupplements = supplements.filter(
    (item) => String(item?.status || "active").toLowerCase() === "active"
  );

  if (activeSupplements.length === 0) {
    return (
      <Card className="p-5">
        <Empty
          title="Nessun integratore assegnato"
          text="Il professionista non ha ancora inserito un protocollo di integrazione."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="px-1">
        <h3 className="text-xl font-black tracking-tight text-slate-950">Integrazione</h3>
        <p className="mt-1 text-sm font-semibold text-slate-500">
          Le indicazioni da seguire per gli integratori assegnati.
        </p>
      </div>

      <div className="space-y-3">
        {activeSupplements.map((item) => {
          const instruction = String(item.client_instruction || "").trim();

          return (
            <Card key={item.id} className="overflow-hidden">
              <div className="p-5">
                <h4 className="text-lg font-black text-slate-950">
                  {item.supplement_name || "Integratore"}
                </h4>

                <div className="mt-3 rounded-[1.2rem] bg-slate-50 p-4">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-teal-700">
                    Modalità di assunzione
                  </p>
                  <p className="mt-2 whitespace-pre-line text-sm font-semibold leading-6 text-slate-800">
                    {instruction || "Segui le indicazioni inserite dal professionista."}
                  </p>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function ClientSupplementReminder({ supplements = [], logs = [], busyId = "", onToggle }) {
  const reminderSupplements = supplements.filter(
    (item) =>
      String(item?.status || "active").toLowerCase() === "active" &&
      item?.reminder_enabled !== false
  );

  if (reminderSupplements.length === 0) return null;

  const completedIds = new Set(
    logs
      .filter((log) => log?.completed !== false)
      .map((log) => String(log.assignment_id))
  );
  const completedCount = reminderSupplements.filter((item) =>
    completedIds.has(String(item.id))
  ).length;
  const allCompleted = completedCount === reminderSupplements.length;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-teal-700">
            Promemoria integrazione
          </p>
          <h3 className="mt-1 text-lg font-black text-slate-950">
            {allCompleted ? "Completato per oggi" : "Da assumere oggi"}
          </h3>
        </div>
        <Pill className={allCompleted ? "bg-teal-100 text-teal-800" : "bg-slate-100 text-slate-700"}>
          {completedCount}/{reminderSupplements.length}
        </Pill>
      </div>

      <div className="space-y-2 p-3">
        {reminderSupplements.map((item) => {
          const checked = completedIds.has(String(item.id));
          const busy = String(busyId) === String(item.id);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onToggle?.(item, !checked)}
              disabled={busy}
              className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition active:scale-[.99] disabled:opacity-60 ${
                checked
                  ? "border-teal-200 bg-teal-50"
                  : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <div className="min-w-0">
                <p className={`truncate text-sm font-black ${checked ? "text-teal-900" : "text-slate-950"}`}>
                  {item.supplement_name || "Integratore"}
                </p>
                <p className={`mt-0.5 text-xs font-bold ${checked ? "text-teal-700" : "text-slate-500"}`}>
                  {checked ? "Assunto oggi" : "Hai assunto questo integratore?"}
                </p>
              </div>

              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 transition ${
                  checked
                    ? "border-teal-500 bg-teal-500 text-white"
                    : "border-slate-300 bg-white text-transparent"
                }`}
                aria-hidden="true"
              >
                <Check size={17} />
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function BrandLogo({
  className = "",
  white = true,
  compact = false,
  size = "default"
}) {
  let sizeClass = "h-14 md:h-16";

  if (compact) {
    sizeClass = "h-9 md:h-10";
  }

  if (size === "login") {
    sizeClass = "h-28 md:h-36";
  }

  return (
    <img
      src="/tmfit-logo.png"
      alt="TM FIT"
      className={`${sizeClass} w-auto object-contain ${
        white ? "brightness-0 invert" : ""
      } ${className}`}
      onError={(event) => {
        event.currentTarget.style.display = "none";
      }}
    />
  );
}
function AppFooter({ role = "coach" }) {
  const isClient = role === "client";

  return (
    <footer className="mt-6 border-t border-white/10 bg-[#07111f] text-white">
      <div
        className={`mx-auto flex max-w-7xl flex-col px-4 md:flex-row md:items-center md:justify-between md:px-6 ${
          isClient
            ? "gap-3 py-5 pb-[calc(7.25rem+env(safe-area-inset-bottom))] md:py-5 md:pb-5"
            : "gap-4 py-7 pb-32 md:py-7 md:pb-7"
        }`}
      >
        <div>
          <p className={isClient ? "text-sm font-black tracking-wide" : "text-sm font-black tracking-wide"}>
            TM FIT Coaching Platform
          </p>

          <p className="mt-1 text-xs font-semibold text-slate-400">
            Allenamento · nutrizione · monitoraggio · progressi
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Pill className="bg-white/10 text-white">
            {role === "coach" ? "Area professionista" : "Area cliente"}
          </Pill>

          <Pill className="bg-teal-300 text-slate-950">
            Webapp privata
          </Pill>

        </div>

        {!isClient && (
          <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-400">
            <button type="button" className="hover:text-white">
              Termini
            </button>

            <button type="button" className="hover:text-white">
              Privacy
            </button>

            <button type="button" className="hover:text-white">
              Assistenza
            </button>
          </div>
        )}
      </div>
    </footer>
  );
}function LegalDrawerSection({ userProfile, title = "Documenti legali" }) {
  const [expanded, setExpanded] = useState(false);
  const [openLegal, setOpenLegal] = useState(null);

  const legalItems = [
    {
      key: "terms",
      label: "Termini",
      accepted:
        userProfile?.terms_version === LEGAL_VERSION &&
        Boolean(userProfile?.terms_accepted_at),
      date: userProfile?.terms_accepted_at
    },
    {
      key: "privacy",
      label: "Privacy",
      accepted:
        userProfile?.privacy_version === LEGAL_VERSION &&
        Boolean(userProfile?.privacy_accepted_at),
      date: userProfile?.privacy_accepted_at
    },
    {
      key: "consent",
      label: "Consenso coaching",
      accepted:
        userProfile?.coaching_consent_version === LEGAL_VERSION &&
        Boolean(userProfile?.coaching_consent_accepted_at),
      date: userProfile?.coaching_consent_accepted_at
    }
  ];

  const acceptedCount = legalItems.filter((item) => item.accepted).length;

  function formatDate(value) {
    if (!value) return "";

    try {
      return new Intl.DateTimeFormat("it-IT", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
      }).format(new Date(value));
    } catch {
      return "";
    }
  }

  return (
    <>
      <div className="mb-3 overflow-hidden rounded-3xl border border-white/10 bg-white/5">
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left"
        >
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-300">
              {title}
            </p>

            <p className="mt-1 text-xs font-bold text-slate-400">
              Termini, Privacy e consenso coaching
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-black ${
                acceptedCount === 3
                  ? "bg-teal-300 text-slate-950"
                  : "bg-white/10 text-white"
              }`}
            >
              {acceptedCount}/3
            </span>

            <span className="text-lg font-black text-white">
              {expanded ? "−" : "+"}
            </span>
          </div>
        </button>

        {expanded && (
          <div className="border-t border-white/10 px-4 pb-4 pt-3">
            <div className="space-y-2">
              {legalItems.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white/5 px-3 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                        item.accepted
                          ? "bg-teal-300 text-slate-950"
                          : "bg-white/10 text-white"
                      }`}
                    >
                      {item.accepted ? "✓" : "!"}
                    </span>

                    <div className="min-w-0">
                      <p className="truncate text-xs font-black text-white">
                        {item.label}
                      </p>

                      <p
                        className={`mt-0.5 text-[11px] font-bold ${
                          item.accepted ? "text-teal-300" : "text-slate-400"
                        }`}
                      >
                        {item.accepted
                          ? `Accettato ${formatDate(item.date)}`
                          : "Non accettato"}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setOpenLegal(item.key)}
                    className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-black text-teal-300 transition hover:bg-white/15"
                  >
                    Leggi
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <LegalDocumentModal
        documentKey={openLegal}
        onClose={() => setOpenLegal(null)}
      />
    </>
  );
}
function SideDrawer({
  open,
  onClose,
  tabs,
  active,
  onChange,
  role = "coach",
  onLogout,
  userProfile,
  side = "left"
}) {
  const drawerSideClass = side === "right" ? "right-0" : "left-0";
  const drawerClosedClass = side === "right" ? "translate-x-full" : "-translate-x-full";

  useEffect(() => {
    if (!open || typeof window === "undefined") return undefined;

    const scrollY = window.scrollY;
    const body = document.body;
    const html = document.documentElement;
    const previousBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow
    };
    const previousHtmlStyles = {
      overflow: html.style.overflow,
      overscrollBehavior: html.style.overscrollBehavior
    };

    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";

    return () => {
      body.style.position = previousBodyStyles.position;
      body.style.top = previousBodyStyles.top;
      body.style.left = previousBodyStyles.left;
      body.style.right = previousBodyStyles.right;
      body.style.width = previousBodyStyles.width;
      body.style.overflow = previousBodyStyles.overflow;
      html.style.overflow = previousHtmlStyles.overflow;
      html.style.overscrollBehavior = previousHtmlStyles.overscrollBehavior;

      window.requestAnimationFrame(() => {
        window.scrollTo({ top: scrollY, left: 0, behavior: "auto" });
      });
    };
  }, [open]);

  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Chiudi menu"
          onClick={onClose}
          className="fixed inset-0 z-[70] bg-slate-950/50 backdrop-blur-sm"
        />
      )}

      <aside
        className={`fixed bottom-0 top-0 z-[80] w-[86%] max-w-sm transform bg-[#07111f] text-white shadow-2xl transition md:w-96 ${drawerSideClass} ${
          open ? "translate-x-0" : drawerClosedClass
        }`}
      >
        <div className="flex h-full flex-col">
          <div className="border-b border-white/10 p-5 tmfit-safe-drawer">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-300">
                  Menu
                </p>

                <h2 className="mt-2 text-2xl font-black">
                  TM FIT
                </h2>

                <p className="mt-1 text-sm font-semibold text-slate-400">
                  {role === "coach" ? "Area professionista" : "Area cliente"}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="rounded-2xl bg-white/10 p-3"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <nav className="flex-1 space-y-2 overflow-y-auto p-4">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onChange(tab.id);
                  onClose();
                }}
                className={`flex w-full items-center gap-3 rounded-3xl px-4 py-4 text-left text-sm font-black ${
                  active === tab.id
                    ? "bg-teal-300 text-slate-950"
                    : "bg-white/5 text-white hover:bg-white/10"
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="border-t border-white/10 p-4">
            <LegalDrawerSection
                userProfile={userProfile}
                title={role === "client" ? "Documenti e privacy" : "Documenti legali"}
              />
              
            <Button
              onClick={onLogout}
              className="w-full bg-white text-slate-950"
            >
              <LogOut size={17} className="mr-2" />
              Esci
            </Button>
          </div>
        </div>
      </aside>
    </>
  );
}
function TopTabs({ tabs, active, onChange, contained = false }) {
  const mobileGridClass =
    tabs.length <= 4
      ? "grid-cols-4"
      : tabs.length === 5
      ? "grid-cols-5"
      : tabs.length === 6
      ? "grid-cols-6"
      : "grid-cols-4";

  return (
    <>
      <div className="sticky top-0 z-20 hidden border-b border-slate-200 bg-white/95 px-3 py-3 backdrop-blur-xl md:block md:px-6">
        <div className="mx-auto flex max-w-7xl gap-2 overflow-x-auto pb-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`flex shrink-0 items-center gap-2 rounded-2xl px-4 py-3 text-sm font-black ${
                active === tab.id
                  ? "bg-[#07111f] text-white shadow-lg"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className={`fixed bottom-0 z-50 border-t border-slate-200/80 bg-white px-3 pb-[calc(0.35rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-12px_30px_rgba(15,23,42,0.08)] md:hidden ${
          contained
            ? "left-1/2 w-full max-w-[480px] -translate-x-1/2"
            : "left-0 right-0"
        }`}
      >
        <div className={`grid ${mobileGridClass} gap-1 rounded-[1.35rem] border border-slate-200 bg-white p-1 shadow-sm`}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`flex min-w-0 flex-col items-center justify-center rounded-[1rem] px-0.5 font-black leading-none transition active:scale-[.96] ${
                tabs.length === 5 ? "h-12 text-[10px]" : "h-11 text-[8.5px]"
              } ${
                active === tab.id
                  ? "bg-[#07111f] text-white"
                  : "text-slate-500"
              }`}
            >
              <span className={`mb-0.5 ${tabs.length === 5 ? "scale-[.92]" : "scale-[.82]"}`}>{tab.icon}</span>
              <span className="max-w-full truncate">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

const TMFIT_VAPID_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

function tmfitUrlBase64ToUint8Array(value) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const normalized = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(normalized);
  return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
}

function tmfitPushIsSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function tmfitIsIosDevice() {
  if (typeof navigator === "undefined") return false;

  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent || "") ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function tmfitIsStandalonePwa() {
  if (typeof window === "undefined") return false;

  return Boolean(
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.navigator?.standalone
  );
}

async function registerTmfitServiceWorker() {
  if (!tmfitPushIsSupported()) return null;

  try {
    if (window.__tmfitServiceWorkerRegistration) {
      return window.__tmfitServiceWorkerRegistration;
    }

    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/"
    });
    const readyRegistration = await navigator.serviceWorker.ready;
    window.__tmfitServiceWorkerRegistration = readyRegistration || registration;
    return window.__tmfitServiceWorkerRegistration;
  } catch (error) {
    console.warn("TMFIT service worker non disponibile", error?.message || error);
    return null;
  }
}

async function persistTmfitPushSubscription(subscription, userId, clientId) {
  if (!subscription || !userId || !supabase) return false;

  const payload = {
    user_id: userId,
    client_id: clientId ? Number(clientId) : null,
    endpoint: subscription.endpoint,
    subscription: subscription.toJSON(),
    user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
    enabled: true,
    updated_at: new Date().toISOString()
  };

  const { error } = await supabase
    .from("push_subscriptions")
    .upsert(payload, { onConflict: "endpoint" });

  if (error) {
    console.warn("TMFIT salvataggio notifiche non riuscito", error.message);
    return false;
  }

  return true;
}

async function currentTmfitPushSubscription() {
  if (!tmfitPushIsSupported() || Notification.permission !== "granted") {
    return null;
  }

  const registration = await registerTmfitServiceWorker();
  if (!registration) return null;
  return registration.pushManager.getSubscription();
}


function tmfitRestNotificationTag(jobId) {
  const safeJobId = String(jobId || "").trim();
  return safeJobId ? `tmfit-rest-${safeJobId}` : "tmfit-rest-timer";
}

async function closeTmfitRestNotification(jobId) {
  if (!jobId || typeof navigator === "undefined" || !navigator.serviceWorker) {
    return false;
  }

  try {
    const registration = await registerTmfitServiceWorker();
    if (!registration?.getNotifications) return false;

    const notifications = await registration.getNotifications({
      tag: tmfitRestNotificationTag(jobId)
    });
    notifications.forEach((notification) => notification.close());
    return true;
  } catch (error) {
    console.warn(
      "TMFIT chiusura notifica timer non riuscita",
      error?.message || error
    );
    return false;
  }
}

async function enableTmfitPushNotifications(userId, clientId) {
  if (!tmfitPushIsSupported()) {
    return { ok: false, status: "unsupported" };
  }

  if (tmfitIsIosDevice() && !tmfitIsStandalonePwa()) {
    return { ok: false, status: "install_required" };
  }

  if (!TMFIT_VAPID_PUBLIC_KEY) {
    return { ok: false, status: "configuration_missing" };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, status: permission === "denied" ? "denied" : "prompt" };
  }

  const registration = await registerTmfitServiceWorker();
  if (!registration) return { ok: false, status: "unsupported" };

  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: tmfitUrlBase64ToUint8Array(TMFIT_VAPID_PUBLIC_KEY)
    });
  }

  const persisted = await persistTmfitPushSubscription(
    subscription,
    userId,
    clientId
  );

  return {
    ok: persisted,
    status: persisted ? "enabled" : "save_failed",
    subscription
  };
}

function PushNotificationSetup({
  userId,
  clientId,
  compact = false,
  onEnabled
}) {
  const [status, setStatus] = useState("checking");
  const [busy, setBusy] = useState(false);

  async function refreshStatus() {
    if (!tmfitPushIsSupported()) {
      setStatus("unsupported");
      return;
    }

    if (tmfitIsIosDevice() && !tmfitIsStandalonePwa()) {
      setStatus("install_required");
      return;
    }

    if (Notification.permission === "denied") {
      setStatus("denied");
      return;
    }

    const registration = await registerTmfitServiceWorker();
    const subscription = await registration?.pushManager?.getSubscription?.();

    if (Notification.permission === "granted" && subscription) {
      await persistTmfitPushSubscription(subscription, userId, clientId);
      setStatus("enabled");
      return;
    }

    setStatus("prompt");
  }

  useEffect(() => {
    refreshStatus();
  }, [userId, clientId]);

  async function handleEnable() {
    if (busy) return;
    setBusy(true);

    try {
      const result = await enableTmfitPushNotifications(userId, clientId);
      setStatus(result.status);

      if (result.ok) {
        onEnabled?.();
      }
    } catch (error) {
      console.warn("TMFIT attivazione notifiche non riuscita", error?.message || error);
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  const enabled = status === "enabled";
  const title = enabled
    ? "Notifiche recupero attive"
    : status === "install_required"
    ? "Installa TMFIT su iPhone"
    : status === "denied"
    ? "Notifiche bloccate"
    : "Avvisi anche fuori da TMFIT";

  const text = enabled
    ? "Alla fine del recupero riceverai l’avviso anche con schermo bloccato. Quando TMFIT è aperta, la suoneria resta attiva finché non premi Riprendi."
    : status === "install_required"
    ? "Su iPhone apri Condividi → Aggiungi alla schermata Home, poi avvia TMFIT dalla nuova icona e abilita le notifiche."
    : status === "denied"
    ? "Riattiva le notifiche dalle impostazioni del browser o della webapp TMFIT."
    : status === "unsupported"
    ? "Questo browser non supporta le notifiche push della webapp."
    : status === "configuration_missing"
    ? "Configurazione notifiche non completa."
    : "Per utilizzare Allenati devi abilitare le notifiche: il timer potrà avvisarti anche quando passi a un’altra app o blocchi lo schermo.";

  if (compact) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-black text-white">{title}</p>
            <p className="mt-1 text-[11px] font-semibold leading-5 text-slate-300">
              {text}
            </p>
          </div>

          {!enabled && !["unsupported", "denied"].includes(status) && (
            <button
              type="button"
              onClick={handleEnable}
              disabled={busy || status === "checking"}
              className="shrink-0 rounded-xl bg-teal-300 px-3 py-2 text-[11px] font-black text-slate-950 disabled:opacity-50"
            >
              {busy ? "Attivazione..." : status === "install_required" ? "Istruzioni" : "Attiva"}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <Card className="border border-teal-200 bg-teal-50 p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#07111f] text-teal-300">
            <Timer size={20} />
          </div>
          <div>
            <p className="text-sm font-black text-slate-950">{title}</p>
            <p className="mt-1 text-xs font-semibold leading-5 text-slate-600">
              {text}
            </p>
          </div>
        </div>

        {!enabled && !["unsupported", "denied"].includes(status) && (
          <Button
            type="button"
            onClick={handleEnable}
            disabled={busy || status === "checking"}
            className="w-full bg-[#07111f] text-white sm:w-auto"
          >
            {busy ? "Attivazione..." : status === "install_required" ? "Come installare" : "Attiva notifiche"}
          </Button>
        )}

        {enabled && (
          <Pill className="bg-teal-300 text-slate-950">Attive</Pill>
        )}
      </div>
    </Card>
  );
}

function RestTimer({
  seconds = 90,
  autoStart = false,
  prominent = false,
  userId = "",
  clientId = null,
  timerKey = "",
  controllerRef = null,
  exerciseName = "",
  currentSeries = null,
  totalSeries = null,
  workoutName = "",
  offlineAlarmAt = null,
  onAlarmAtChange
}) {
  const initialSeconds = Math.max(1, Math.min(3599, Number(seconds) || 90));
  const storageKey = useMemo(
    () =>
      `tmfit_rest_timer_v3_${userId || "guest"}_${
        timerKey || String(initialSeconds)
      }`,
    [userId, timerKey, initialSeconds]
  );
  const [configuredSeconds, setConfiguredSeconds] = useState(initialSeconds);
  const [remaining, setRemaining] = useState(initialSeconds);
  const [running, setRunning] = useState(false);
  const [alertActive, setAlertActive] = useState(false);
  const [alarmAt, setAlarmAt] = useState(null);
  const [pushStatus, setPushStatus] = useState("idle");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMinutes, setPickerMinutes] = useState(
    Math.floor(initialSeconds / 60)
  );
  const [pickerSeconds, setPickerSeconds] = useState(initialSeconds % 60);
  const alarmAtRef = useRef(null);
  const pushJobIdRef = useRef("");
  const pushStopTokenRef = useRef("");
  const mountedRef = useRef(true);
  const scheduleGenerationRef = useRef(0);
  const stopTimerRef = useRef(null);

  function formatTimerValue(value) {
    const safe = Math.max(0, Number(value) || 0);
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
  }

  function syncPicker(value) {
    const safe = Math.max(1, Math.min(3599, Number(value) || initialSeconds));
    setPickerMinutes(Math.floor(safe / 60));
    setPickerSeconds(safe % 60);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTmfitTimerAlarmLoop();
    };
  }, []);

  useEffect(() => {
    if (!controllerRef) return undefined;

    controllerRef.current = {
      stop: () => stopTimerRef.current?.()
    };

    return () => {
      if (controllerRef.current?.stop) controllerRef.current = null;
    };
  }, [controllerRef]);

  function writeSnapshot(patch = {}) {
    if (!storageKey) return;

    const previous = safeReadLocalJson(storageKey, {});
    safeWriteLocalJson(storageKey, {
      ...previous,
      timerKey,
      initialSeconds,
      durationSeconds: configuredSeconds,
      alarmAt: alarmAtRef.current,
      pushJobId: pushJobIdRef.current || previous.pushJobId || "",
      pushStopToken:
        pushStopTokenRef.current || previous.pushStopToken || "",
      updatedAt: new Date().toISOString(),
      ...patch
    });
  }

  async function cancelScheduledPush(
    jobId = pushJobIdRef.current,
    { keepalive = false } = {}
  ) {
    if ((!jobId && !timerKey) || !supabase || navigator.onLine === false) return false;

    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (!accessToken) return false;

      const response = await fetch("/api/rest-timer/schedule", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          job_id: jobId || null,
          timer_key: timerKey || null,
          client_id: clientId ? Number(clientId) : null
        }),
        keepalive
      });

      if (response.ok && jobId) {
        await closeTmfitRestNotification(jobId);
      }

      return response.ok;
    } catch (error) {
      console.warn(
        "TMFIT annullamento timer push non riuscito",
        error?.message || error
      );
      return false;
    }
  }

  async function schedulePush(delaySeconds) {
    if (!supabase || delaySeconds <= 0 || navigator.onLine === false) return null;

    const generation = scheduleGenerationRef.current;

    try {
      const subscription = await currentTmfitPushSubscription();
      if (!subscription) {
        if (mountedRef.current) setPushStatus("not_enabled");
        return null;
      }

      const { data } = await supabase.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (!accessToken) return null;

      if (pushJobIdRef.current) {
        await cancelScheduledPush(pushJobIdRef.current);
        pushJobIdRef.current = "";
      }

      if (mountedRef.current) setPushStatus("scheduling");

      const response = await fetch("/api/rest-timer/schedule", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({
          seconds: Math.max(1, Math.ceil(delaySeconds)),
          client_id: clientId ? Number(clientId) : null,
          timer_key: timerKey || null,
          exercise_name: String(exerciseName || "").slice(0, 120),
          current_series: Number(currentSeries) || null,
          total_series: Number(totalSeries) || null,
          workout_name: String(workoutName || "").slice(0, 120)
        })
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok || !result.job_id) {
        if (mountedRef.current) setPushStatus("error");
        return null;
      }

      if (generation !== scheduleGenerationRef.current) {
        await cancelScheduledPush(result.job_id);
        return null;
      }

      pushJobIdRef.current = result.job_id;
      pushStopTokenRef.current = String(result.stop_token || "");
      writeSnapshot({
        pushJobId: result.job_id,
        pushStopToken: pushStopTokenRef.current
      });

      if (mountedRef.current) setPushStatus("scheduled");
      return result.job_id;
    } catch (error) {
      console.warn(
        "TMFIT programmazione notifica non riuscita",
        error?.message || error
      );
      if (mountedRef.current) setPushStatus("error");
      return null;
    }
  }

  async function stopAlert() {
    scheduleGenerationRef.current += 1;
    const currentJobId = pushJobIdRef.current;
    pushJobIdRef.current = "";
    pushStopTokenRef.current = "";

    setAlertActive(false);
    setPushStatus("idle");
    stopTmfitTimerAlarmLoop();
    safeRemoveLocal(storageKey);

    await cancelScheduledPush(currentJobId);
    await closeTmfitRestNotification(currentJobId);

    try {
      navigator.vibrate?.(0);
      navigator.clearAppBadge?.();
    } catch {
      // Funzioni opzionali: nessuna azione necessaria.
    }
  }

  async function stopTimer({ resetToCoach = false } = {}) {
    scheduleGenerationRef.current += 1;
    const currentJobId = pushJobIdRef.current;
    pushJobIdRef.current = "";
    pushStopTokenRef.current = "";

    const nextValue = resetToCoach ? initialSeconds : configuredSeconds;
    alarmAtRef.current = null;
    setAlarmAt(null);
    setRunning(false);
    setAlertActive(false);
    setPushStatus("idle");
    setRemaining(nextValue);
    stopTmfitTimerAlarmLoop();
    safeRemoveLocal(storageKey);

    if (resetToCoach) {
      setConfiguredSeconds(initialSeconds);
      syncPicker(initialSeconds);
    }

    void cancelScheduledPush(currentJobId, { keepalive: true });
    void closeTmfitRestNotification(currentJobId);

    try {
      navigator.vibrate?.(0);
      navigator.clearAppBadge?.();
    } catch {
      // Funzioni opzionali.
    }

    return true;
  }

  stopTimerRef.current = stopTimer;

  function triggerTimerFinished() {
    if (alertActive) return;

    setAlertActive(true);
    setRemaining(0);
    setRunning(false);
    writeSnapshot({
      completed: true,
      alertActive: true,
      alarmAt: alarmAtRef.current
    });

    if (typeof document === "undefined" || document.visibilityState === "visible") {
      playTmfitTimerAlarm();
    }

    try {
      navigator.vibrate?.([240, 120, 240]);
      navigator.setAppBadge?.(1);
    } catch {
      // La vibrazione e il badge non sono disponibili su tutti i dispositivi.
    }
  }

  function beginLocalTimer(durationSeconds, existingAlarmAt = null) {
    const safeDuration = Math.max(
      1,
      Math.min(3599, Number(durationSeconds) || initialSeconds)
    );
    const nextAlarmAt = existingAlarmAt || Date.now() + safeDuration * 1000;

    setConfiguredSeconds(safeDuration);
    syncPicker(safeDuration);
    alarmAtRef.current = nextAlarmAt;
    setAlarmAt(nextAlarmAt);
    if (!existingAlarmAt) onAlarmAtChange?.(nextAlarmAt);
    setRemaining(Math.max(0, Math.ceil((nextAlarmAt - Date.now()) / 1000)));
    setAlertActive(false);
    setRunning(nextAlarmAt > Date.now());
    writeSnapshot({
      completed: nextAlarmAt <= Date.now(),
      alertActive: nextAlarmAt <= Date.now(),
      alarmAt: nextAlarmAt,
      durationSeconds: safeDuration
    });

    if (nextAlarmAt <= Date.now()) {
      triggerTimerFinished();
    }
  }

  async function startTimer(durationOverride = configuredSeconds) {
    const safeDuration = Math.max(
      1,
      Math.min(3599, Number(durationOverride) || initialSeconds)
    );

    // Il countdown visibile deve partire subito: non aspettiamo Supabase/QStash.
    // Prima invalidiamo logicamente l'eventuale programmazione precedente, poi
    // avviamo il timer locale e solo dopo sincronizziamo la push in background.
    primeTmfitTimerAudio();
    scheduleGenerationRef.current += 1;
    const generation = scheduleGenerationRef.current;
    const previousJobId = pushJobIdRef.current;

    pushJobIdRef.current = "";
    pushStopTokenRef.current = "";
    setAlertActive(false);
    setPushStatus("idle");
    stopTmfitTimerAlarmLoop();

    try {
      navigator.vibrate?.(0);
      navigator.clearAppBadge?.();
    } catch {
      // API opzionali.
    }

    beginLocalTimer(safeDuration);
    writeSnapshot({ pushJobId: "", pushStopToken: "" });

    // La pulizia della vecchia push può richiedere rete, ma non deve mai
    // ritardare l'avvio del countdown mostrato al cliente.
    await cancelScheduledPush(previousJobId);
    if (generation !== scheduleGenerationRef.current) return;

    await schedulePush(safeDuration);
  }

  async function adjustTimer(deltaSeconds) {
    const baseValue = running ? remaining : configuredSeconds;
    const nextValue = Math.max(
      5,
      Math.min(3599, Number(baseValue || initialSeconds) + deltaSeconds)
    );

    setConfiguredSeconds(nextValue);
    syncPicker(nextValue);

    if (running) {
      await startTimer(nextValue);
      return;
    }

    if (alertActive) await stopAlert();
    setRemaining(nextValue);
    alarmAtRef.current = null;
    setAlarmAt(null);
    setRunning(false);
    safeRemoveLocal(storageKey);
  }

  async function applyPickerTimer() {
    const selected = Math.max(
      1,
      Math.min(3599, Number(pickerMinutes) * 60 + Number(pickerSeconds))
    );
    setPickerOpen(false);
    await startTimer(selected);
  }

  useEffect(() => {
    let cancelled = false;
    const saved = safeReadLocalJson(storageKey, null);
    const savedAlarmAt = Number(saved?.alarmAt) || 0;
    const savedDuration = Math.max(
      1,
      Math.min(3599, Number(saved?.durationSeconds) || initialSeconds)
    );
    const savedMatches =
      savedAlarmAt &&
      Number(saved?.initialSeconds || initialSeconds) === initialSeconds &&
      String(saved?.timerKey || timerKey || "") === String(timerKey || "");

    setConfiguredSeconds(savedMatches ? savedDuration : initialSeconds);
    syncPicker(savedMatches ? savedDuration : initialSeconds);

    if (savedMatches) {
      pushJobIdRef.current = saved?.pushJobId || "";
      pushStopTokenRef.current = saved?.pushStopToken || "";
      alarmAtRef.current = savedAlarmAt;
      setAlarmAt(savedAlarmAt);

      const nextRemaining = Math.max(
        0,
        Math.ceil((savedAlarmAt - Date.now()) / 1000)
      );
      setRemaining(nextRemaining);
      setRunning(nextRemaining > 0);
      setAlertActive(false);
      if (nextRemaining === 0) triggerTimerFinished();
      if (saved?.pushJobId) setPushStatus("scheduled");
      return () => {
        cancelled = true;
      };
    }

    setRemaining(initialSeconds);
    setRunning(false);
    setAlertActive(false);
    setAlarmAt(null);
    alarmAtRef.current = null;
    pushJobIdRef.current = "";
    pushStopTokenRef.current = "";

    if (offlineAlarmAt) {
      beginLocalTimer(initialSeconds, offlineAlarmAt);
      return undefined;
    }
    if (autoStart) {
      const timeout = window.setTimeout(() => {
        if (!cancelled) startTimer(initialSeconds);
      }, 80);

      return () => {
        cancelled = true;
        window.clearTimeout(timeout);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [initialSeconds, autoStart, storageKey, timerKey]);

  useEffect(() => {
    if (!running || !alarmAt) return undefined;

    const tick = () => {
      const nextRemaining = Math.max(
        0,
        Math.ceil((alarmAt - Date.now()) / 1000)
      );
      setRemaining(nextRemaining);

      if (nextRemaining <= 0) {
        triggerTimerFinished();
      }
    };

    tick();
    const interval = window.setInterval(tick, 500);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", tick);
    };
  }, [running, alarmAt, alertActive]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker) {
      return undefined;
    }

    const handleServiceWorkerMessage = (event) => {
      const payload = event?.data || {};
      if (payload.type !== "TMFIT_REST_TIMER_STOP") return;

      const stoppedJobId = String(payload.jobId || "");
      const activeJobId = String(pushJobIdRef.current || "");

      // Una notifica scaduta deve poter chiudere esclusivamente il timer che
      // l'ha generata. In particolare, se il timer successivo è appena partito
      // e la sua nuova push è ancora in fase di programmazione, activeJobId può
      // essere temporaneamente vuoto: non bisogna spegnere quel nuovo countdown.
      if (stoppedJobId && (!activeJobId || stoppedJobId !== activeJobId)) return;

      scheduleGenerationRef.current += 1;
      pushJobIdRef.current = "";
      pushStopTokenRef.current = "";
      setAlertActive(false);
      setRunning(false);
      setPushStatus("idle");
      stopTmfitTimerAlarmLoop();
      safeRemoveLocal(storageKey);

      try {
        navigator.vibrate?.(0);
        navigator.clearAppBadge?.();
      } catch {
        // API opzionali.
      }
    };

    navigator.serviceWorker.addEventListener("message", handleServiceWorkerMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleServiceWorkerMessage);
    };
  }, [storageKey]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const refreshAfterBackground = () => {
      const target = alarmAtRef.current;
      if (!target) return;

      const nextRemaining = Math.max(
        0,
        Math.ceil((target - Date.now()) / 1000)
      );
      setRemaining(nextRemaining);

      if (nextRemaining <= 0) {
        triggerTimerFinished();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshAfterBackground();
      }
    };

    window.addEventListener("focus", refreshAfterBackground);
    window.addEventListener("pageshow", refreshAfterBackground);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", refreshAfterBackground);
      window.removeEventListener("pageshow", refreshAfterBackground);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [alertActive, running]);

  async function handlePushEnabled() {
    if (running && remaining > 0) {
      await schedulePush(remaining);
    }
  }

  const minutes = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const completed = remaining === 0;
  const customDuration = configuredSeconds !== initialSeconds;

  return (
    <>
      <div
        id={prominent ? "tmfit-rest-timer" : undefined}
        className={
          prominent
            ? "sticky top-0 z-20 rounded-[1.8rem] border-2 border-teal-300 bg-[#07111f] p-4 text-white shadow-xl"
            : "rounded-3xl border border-slate-200 bg-white p-4 text-slate-950"
        }
      >
        <div className="grid gap-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={
                  prominent
                    ? "flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal-300 text-slate-950"
                    : "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700"
                }
              >
                <Timer size={24} />
              </div>

              <div className="min-w-0">
                <p
                  className={
                    prominent
                      ? "text-[11px] font-black uppercase tracking-[0.25em] text-teal-300"
                      : "text-[11px] font-black uppercase tracking-[0.25em] text-slate-400"
                  }
                >
                  Recupero
                </p>

                <p
                  className={
                    prominent
                      ? "mt-1 text-5xl font-black leading-none tracking-tight text-white"
                      : "mt-1 text-3xl font-black leading-none tracking-tight text-slate-950"
                  }
                >
                  {minutes}:{String(secs).padStart(2, "0")}
                </p>

                <p
                  className={
                    prominent
                      ? "mt-1 text-xs font-bold text-slate-300"
                      : "mt-1 text-xs font-bold text-slate-500"
                  }
                >
                  {completed
                    ? alertActive
                      ? "Recupero terminato: riprendi con la prossima serie."
                      : "Timer interrotto."
                    : running
                    ? "Timer in corso · la musica continua normalmente"
                    : "Pronto per partire"}
                </p>
              </div>
            </div>

            {prominent && (
              <div className="rounded-2xl bg-white/10 px-3 py-2 text-center">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-300">
                  Push
                </p>
                <p className="mt-1 text-xs font-black text-white">
                  {pushStatus === "scheduled" ? "PRONTA" : "AUTO"}
                </p>
              </div>
            )}
          </div>

          <div
            className={
              prominent
                ? "rounded-2xl bg-white/10 p-3"
                : "rounded-2xl bg-slate-50 p-3"
            }
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p
                  className={
                    prominent
                      ? "text-[10px] font-black uppercase tracking-[0.18em] text-slate-400"
                      : "text-[10px] font-black uppercase tracking-[0.18em] text-slate-400"
                  }
                >
                  Tempo del professionista
                </p>
                <p className={prominent ? "mt-1 text-sm font-black text-white" : "mt-1 text-sm font-black text-slate-900"}>
                  {formatTimerValue(initialSeconds)}
                </p>
              </div>

              {customDuration && (
                <Pill className={prominent ? "bg-teal-300 text-slate-950" : "bg-teal-100 text-teal-800"}>
                  Personalizzato {formatTimerValue(configuredSeconds)}
                </Pill>
              )}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => adjustTimer(-15)}
                className={
                  prominent
                    ? "h-11 rounded-xl bg-white/10 px-2 text-xs font-black text-white active:scale-[.97]"
                    : "h-11 rounded-xl border border-slate-200 bg-white px-2 text-xs font-black text-slate-700 active:scale-[.97]"
                }
              >
                −15 sec
              </button>

              <button
                type="button"
                onClick={() => {
                  syncPicker(running ? remaining : configuredSeconds);
                  setPickerOpen(true);
                }}
                className={
                  prominent
                    ? "h-11 rounded-xl bg-teal-300 px-2 text-xs font-black text-slate-950 active:scale-[.97]"
                    : "h-11 rounded-xl bg-[#07111f] px-2 text-xs font-black text-white active:scale-[.97]"
                }
              >
                Imposta
              </button>

              <button
                type="button"
                onClick={() => adjustTimer(15)}
                className={
                  prominent
                    ? "h-11 rounded-xl bg-white/10 px-2 text-xs font-black text-white active:scale-[.97]"
                    : "h-11 rounded-xl border border-slate-200 bg-white px-2 text-xs font-black text-slate-700 active:scale-[.97]"
                }
              >
                +15 sec
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => startTimer(configuredSeconds)}
              className={
                prominent
                  ? "h-12 rounded-2xl bg-teal-300 px-3 text-xs font-black text-slate-950 active:scale-[.97]"
                  : "h-11 rounded-xl bg-[#07111f] px-3 text-xs font-black text-white active:scale-[.97]"
              }
            >
              {running ? "Riavvia timer" : "Avvia timer"}
            </button>

            <button
              type="button"
              onClick={() => stopTimer()}
              className={
                prominent
                  ? "h-12 rounded-2xl bg-white/10 px-3 text-xs font-black text-white active:scale-[.97]"
                  : "h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-black text-slate-700 active:scale-[.97]"
              }
            >
              Interrompi
            </button>
          </div>

          {customDuration && (
            <button
              type="button"
              onClick={() => stopTimer({ resetToCoach: true })}
              className={
                prominent
                  ? "text-center text-[11px] font-black uppercase tracking-[0.16em] text-teal-300"
                  : "text-center text-[11px] font-black uppercase tracking-[0.16em] text-teal-700"
              }
            >
              Ripristina tempo del professionista
            </button>
          )}

          <PushNotificationSetup
            userId={userId}
            clientId={clientId}
            compact
            onEnabled={handlePushEnabled}
          />

          {alertActive && (
            <button
              type="button"
              onClick={stopAlert}
              className={
                prominent
                  ? "h-14 rounded-[1.2rem] bg-teal-300 px-4 text-sm font-black uppercase tracking-[0.16em] text-slate-950 shadow-lg active:scale-[.97]"
                  : "h-12 rounded-2xl bg-teal-300 px-4 text-sm font-black uppercase tracking-[0.14em] text-slate-950 shadow-lg active:scale-[.97]"
              }
            >
              Interrompi richiamo
            </button>
          )}

          {prominent && (
            <p className="text-center text-[11px] font-bold leading-5 text-slate-400">
              Puoi modificare il recupero senza cambiare il tempo prescritto nella scheda. Stop, cambio serie e uscita da Allenati annullano anche la push programmata.
            </p>
          )}
        </div>
      </div>

      {pickerOpen && (
        <div className="fixed inset-0 z-[190] flex items-end justify-center bg-slate-950/70 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-10 backdrop-blur-sm">
          <button
            type="button"
            aria-label="Chiudi selettore timer"
            onClick={() => setPickerOpen(false)}
            className="absolute inset-0"
          />

          <div className="relative z-[191] w-full max-w-[440px] rounded-[2rem] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                  Timer personalizzato
                </p>
                <h3 className="mt-1 text-2xl font-black text-slate-950">
                  Imposta recupero
                </h3>
                <p className="mt-1 text-sm font-semibold text-slate-500">
                  Su iPhone i selettori si aprono con la rotella nativa.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-slate-700"
                aria-label="Chiudi"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <Label title="Minuti">
                <Select
                  value={pickerMinutes}
                  onChange={(event) => setPickerMinutes(Number(event.target.value))}
                  className="h-14 text-lg font-black"
                >
                  {Array.from({ length: 60 }).map((_, value) => (
                    <option key={`timer-minute-${value}`} value={value}>
                      {value} min
                    </option>
                  ))}
                </Select>
              </Label>

              <Label title="Secondi">
                <Select
                  value={pickerSeconds}
                  onChange={(event) => setPickerSeconds(Number(event.target.value))}
                  className="h-14 text-lg font-black"
                >
                  {Array.from({ length: 60 }).map((_, value) => (
                    <option key={`timer-second-${value}`} value={value}>
                      {value} sec
                    </option>
                  ))}
                </Select>
              </Label>
            </div>

            <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-center">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                Durata scelta
              </p>
              <p className="mt-1 text-4xl font-black text-slate-950">
                {formatTimerValue(Number(pickerMinutes) * 60 + Number(pickerSeconds))}
              </p>
            </div>

            <button
              type="button"
              onClick={applyPickerTimer}
              className="mt-4 h-14 w-full rounded-2xl bg-[#07111f] px-4 text-sm font-black uppercase tracking-[0.14em] text-white active:scale-[.98]"
            >
              Avvia questo timer
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function LegalDocumentModal({ documentKey, onClose }) {
  const selectedDocument = documentKey ? LEGAL_DOCUMENTS[documentKey] : null;

  if (!selectedDocument) return null;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center px-4 py-8">
      <button
        type="button"
        aria-label="Chiudi documento legale"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/75 backdrop-blur-sm"
      />

      <div className="relative z-[121] max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-[2rem] border border-white/10 bg-[#07111f] p-6 text-white shadow-2xl md:p-8">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-300">
              {selectedDocument.eyebrow}
            </p>

            <h2 className="mt-2 text-2xl font-black">
              {selectedDocument.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-white/10 p-3"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
          {selectedDocument.text.map((paragraph, index) => (
            <p
              key={index}
              className="text-sm font-semibold leading-7 text-slate-300"
            >
              {paragraph}
            </p>
          ))}
        </div>

        <div className="mt-6 rounded-2xl bg-white/10 p-4">
          <p className="text-xs font-semibold leading-5 text-slate-400">
            I testi sono una base operativa e andranno validati prima
            dell’utilizzo reale con clienti.
          </p>
        </div>

        <Button
          onClick={onClose}
          className="mt-5 w-full bg-teal-300 text-slate-950 hover:bg-teal-200"
        >
          Ho letto
        </Button>
      </div>
    </div>
  );
}
function LegalLinksPanel() {
  const [expanded, setExpanded] = useState(false);
  const [openLegal, setOpenLegal] = useState(null);

  return (
    <>
      <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-white/[.06] text-left">
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left"
        >
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-300">
              Documenti legali
            </p>

            <p className="mt-1 text-xs font-semibold text-slate-300">
              Termini, Privacy e consenso coaching
            </p>
          </div>

          <span className="text-lg font-black text-white">
            {expanded ? "−" : "+"}
          </span>
        </button>

        {expanded && (
          <div className="border-t border-white/10 px-4 pb-4 pt-3">
            <div className="grid gap-2">
              {Object.entries(LEGAL_DOCUMENTS).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setOpenLegal(key)}
                  className="flex w-full items-center justify-between rounded-xl bg-white/10 px-3 py-3 text-left text-xs font-black text-white transition hover:bg-white/15"
                >
                  <span>{item.label}</span>
                  <span className="text-teal-300">Leggi</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <LegalDocumentModal
        documentKey={openLegal}
        onClose={() => setOpenLegal(null)}
      />
    </>
  );
}
function LoginScreen({ onSignedIn, onCancel } = {}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(event) {
    event.preventDefault();
    setError("");

    if (!supabase) {
      setError("Supabase non configurato.");
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    setLoading(false);

    if (error) setError(error.message);
    else onSignedIn?.();
  }

  return (
    <div className="min-h-screen bg-[#07111f] px-5 py-8 text-white">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center">
        <form
          onSubmit={handleLogin}
          className="w-full rounded-[2rem] border border-white/10 bg-white/[.06] p-6 shadow-2xl backdrop-blur-xl"
        >
          <div className="mb-8 text-center">
  <div className="flex justify-center">
    <BrandLogo size="login" className="-mb-5 drop-shadow-2xl md:-mb-7" white />
  </div>

  <p className="mt-0 text-lg font-black tracking-tight text-white">
    Dott. Matteo Trobbiani
  </p>

  <p className="mt-1 text-sm font-bold text-slate-300">
    Allenamento & Nutrizione
  </p>

  <div className="mt-4 inline-flex rounded-full border border-teal-300/30 bg-teal-300/10 px-4 py-2 text-[11px] font-black uppercase tracking-[0.25em] text-teal-300">
    Webapp Coaching
  </div>
</div>
          {error && (
            <div className="mb-4 rounded-2xl border border-red-300 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-100">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-2xl border border-white/10 bg-white/10 px-4 py-4 font-semibold outline-none"
              placeholder="Email"
            />

            <input
              type="password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-2xl border border-white/10 bg-white/10 px-4 py-4 font-semibold outline-none"
              placeholder="Password"
            />

            <Button
  type="submit"
  disabled={loading}
  className="w-full bg-teal-300 text-slate-950 hover:bg-teal-200"
>
  {loading ? "Accesso..." : "Accedi"}
</Button>
              <LegalLinksPanel />
          </div>
        {onCancel && (
          <button type="button" onClick={onCancel} className="mt-4 w-full text-sm font-bold text-teal-300">
            Torna alla seduta sul dispositivo
          </button>
        )}
          </form>
      </div>
    </div>
  );
}
function LegalAcceptanceScreen({ session, onAccepted, onLogout }) {
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [coachingConsentAccepted, setCoachingConsentAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const canContinue =
    termsAccepted && privacyAccepted && coachingConsentAccepted;

  async function acceptLegal(event) {
    event.preventDefault();

    if (!canContinue) {
      setError("Devi accettare Termini, Privacy e consenso trattamento dati.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/accept-legal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          terms_accepted: termsAccepted,
          privacy_accepted: privacyAccepted,
          coaching_consent_accepted: coachingConsentAccepted
        })
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "Errore durante accettazione consensi.");
        return;
      }
if (typeof window !== "undefined") {
  window.localStorage.setItem(
    "tmfit_legal_status",
    JSON.stringify({
      termsAccepted: true,
      privacyAccepted: true,
      coachingConsentAccepted: true,
      version: LEGAL_VERSION,
      updatedAt: new Date().toISOString()
    })
  );
}
      onAccepted(result.profile);
    } catch (error) {
      setError(error.message || "Errore imprevisto.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#07111f] px-5 py-8 text-white">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-2xl items-center">
        <form
          onSubmit={acceptLegal}
          className="w-full rounded-[2rem] border border-white/10 bg-white/[.06] p-6 shadow-2xl backdrop-blur-xl md:p-8"
        >
          <div className="mb-6 text-center">
            <p className="text-xs font-black uppercase tracking-[0.35em] text-teal-300">
              TM FIT
            </p>

            <h1 className="mt-3 text-3xl font-black">
              Prima di continuare
            </h1>

            <p className="mt-3 text-sm font-semibold leading-6 text-slate-300">
              Per usare la piattaforma devi accettare Termini, Privacy e
              consenso al trattamento dei dati necessari alla gestione del
              percorso di coaching.
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-2xl border border-red-300 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-100">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <label className="flex gap-3 rounded-2xl border border-white/10 bg-white/10 p-4">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(event) => setTermsAccepted(event.target.checked)}
                className="mt-1"
              />

              <span>
                <span className="block font-black">
                  Accetto Termini e condizioni
                </span>

                <span className="mt-1 block text-sm font-semibold leading-6 text-slate-300">
                  Confermo di aver letto e accettato le condizioni di utilizzo
                  della piattaforma TM FIT.
                </span>
              </span>
            </label>

            <label className="flex gap-3 rounded-2xl border border-white/10 bg-white/10 p-4">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={(event) => setPrivacyAccepted(event.target.checked)}
                className="mt-1"
              />

              <span>
                <span className="block font-black">
                  Accetto la Privacy policy
                </span>

                <span className="mt-1 block text-sm font-semibold leading-6 text-slate-300">
                  Confermo di aver letto l’informativa privacy relativa al
                  trattamento dei dati personali.
                </span>
              </span>
            </label>

            <label className="flex gap-3 rounded-2xl border border-white/10 bg-white/10 p-4">
              <input
                type="checkbox"
                checked={coachingConsentAccepted}
                onChange={(event) =>
                  setCoachingConsentAccepted(event.target.checked)
                }
                className="mt-1"
              />

              <span>
                <span className="block font-black">
                  Acconsento al trattamento dati per il percorso coaching
                </span>

                <span className="mt-1 block text-sm font-semibold leading-6 text-slate-300">
                  Acconsento al trattamento dei dati necessari alla gestione di
                  allenamento, dieta, check-in, misurazioni e progressi.
                </span>
              </span>
            </label>
          </div>

          <div className="mt-6 flex flex-col gap-3 md:flex-row">
            <Button
              type="submit"
              disabled={!canContinue || loading}
              className="flex-1 bg-teal-300 text-slate-950 hover:bg-teal-200"
            >
              {loading ? "Salvataggio..." : "Accetta e continua"}
            </Button>

            <Button
              onClick={onLogout}
              className="border border-white/10 bg-white/10 text-white"
            >
              Esci
            </Button>
          </div>

          <p className="mt-5 text-xs font-semibold leading-5 text-slate-400">
            I testi legali definitivi dovranno essere caricati e validati
            prima dell’utilizzo reale con clienti.
          </p>
        </form>
      </div>
    </div>
  );
}
function defaultProgressions() {
  return [1, 2, 3, 4].map((week) => ({
    temp_id: uid(),
    week_number: week,
    target_sets: "",
    target_reps: "",
    target_load_text: "",
    target_load_kg: "",
    target_rpe: "",
    target_rir: "",
    recovery_seconds: "",
    notes: ""
  }));
}

function defaultExerciseRow() {
  return {
    temp_id: uid(),
    exercise_name: "",
    exercise_media_id: "",
    sets: "3",
    reps: "8-10",
    recovery_seconds: 90,
    target_rpe: "",
    target_rir: "",
    video_url: "",
    image_url: "",
    notes: "",
    group_type: "",
    group_label: "",
    has_weekly_progression: false,
    progressions: defaultProgressions()
  };
}

function defaultWorkoutDay(letter = "A") {
  return {
    temp_id: uid(),
    title: `Allenamento ${letter}`,
    estimated_minutes: 60,
    notes: "",
    exercises: [defaultExerciseRow()]
  };
}

function createSmartBuilder() {
  return {
    title: "Programma allenamento",
    goal: "",
    start_date: today(),
    end_date: "",
    duration_weeks: 4,
    level: "intermedio",
    location: "palestra",
    notes: "",
    days: [defaultWorkoutDay("A")]
  };
}

function ExerciseMediaPreview({ media }) {
  if (!media) {
    return (
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-xs font-black text-slate-400">
        IMG
      </div>
    );
  }

  if (media.image_url) {
    return (
      <img
        src={media.image_url}
        alt={media.name}
        className="h-16 w-16 rounded-2xl border border-slate-200 object-cover"
      />
    );
  }

  return (
    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-50 text-center text-[10px] font-black text-teal-700">
      TMFIT
    </div>
  );
}

const DIET_TYPE_OPTIONS = [
  { value: "daily_pdf", label: "Giornaliera" },
  { value: "weekly_pdf", label: "Settimanale" },
  { value: "options_pdf", label: "A opzioni" },
  { value: "file", label: "PDF dieta" }
];

function dietTypeLabel(value) {
  const found = DIET_TYPE_OPTIONS.find((item) => item.value === value);
  return found?.label || "PDF dieta";
}

function dietPeriodLabel(diet) {
  if (!diet?.start_date && !diet?.end_date) return "Periodo non impostato";
  return `${diet?.start_date || "—"} → ${diet?.end_date || "—"}`;
}

function dietDisplayTitle(diet) {
  return diet?.title || diet?.file_name || "Piano alimentare";
}

function dietIsPdf(diet) {
  const fileName = String(diet?.file_name || "").toLowerCase();
  const filePath = String(diet?.file_path || "").toLowerCase();
  return fileName.endsWith(".pdf") || filePath.includes(".pdf");
}

function safePdfDownloadName(value, fallback = "TMFIT-piano-alimentare.pdf") {
  const clean = String(value || "")
    .trim()
    .replace(/[^a-zA-Z0-9À-ÿ._ -]/g, "")
    .replace(/\s+/g, "-");

  if (!clean) return fallback;
  return clean.toLowerCase().endsWith(".pdf") ? clean : `${clean}.pdf`;
}


function tmfitWorkoutPdfLatin1(value) {
  return String(value ?? "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/×/g, "x")
    .replace(/€/g, "EUR")
    .replace(/•/g, "-")
    .normalize("NFC")
    .split("")
    .map((char) => (char.charCodeAt(0) <= 255 ? char : "?"))
    .join("");
}

function tmfitWorkoutPdfEscape(value) {
  return tmfitWorkoutPdfLatin1(value)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function tmfitWorkoutPdfBytes(value) {
  const clean = tmfitWorkoutPdfLatin1(value);
  const bytes = new Uint8Array(clean.length);

  for (let index = 0; index < clean.length; index += 1) {
    bytes[index] = clean.charCodeAt(index) & 0xff;
  }

  return bytes;
}

function tmfitWrapWorkoutPdfText(value, size = 10, maxWidth = 500) {
  const text = tmfitWorkoutPdfLatin1(value).trim();
  if (!text) return [""];

  const maxChars = Math.max(22, Math.floor(maxWidth / Math.max(4.8, size * 0.52)));
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";

  words.forEach((word) => {
    const candidate = line ? `${line} ${word}` : word;

    if (candidate.length <= maxChars) {
      line = candidate;
      return;
    }

    if (line) lines.push(line);

    if (word.length <= maxChars) {
      line = word;
      return;
    }

    for (let start = 0; start < word.length; start += maxChars) {
      const chunk = word.slice(start, start + maxChars);
      if (chunk.length === maxChars) lines.push(chunk);
      else line = chunk;
    }
  });

  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function tmfitWorkoutPdfProgression(exercise, weekNumber) {
  return tmfitWorkoutProgressionForWeek(exercise, weekNumber);
}

function tmfitWorkoutPdfExerciseSummary(exercise, weekNumber) {
  const progression = tmfitWorkoutPdfProgression(exercise, weekNumber);
  const targetSets =
    progression?.target_sets ||
    exercise?.workout_exercise_sets?.length ||
    exercise?.sets ||
    exercise?.series ||
    "-";
  const targetReps = progression?.target_reps || exercise?.reps || "-";
  const recovery =
    progression?.recovery_seconds ??
    exercise?.recovery_seconds ??
    exercise?.rest_seconds ??
    "";
  const rpe = progression?.target_rpe ?? exercise?.target_rpe ?? "";
  const rir = progression?.target_rir ?? exercise?.target_rir ?? "";
  const parts = [workoutSetsRepsDisplay(targetSets, targetReps)];

  if (String(recovery).trim()) parts.push(`rec. ${compactWorkoutRecoveryLabel(recovery)}`);
  if (String(rpe).trim()) parts.push(`RPE ${rpe}`);
  if (String(rir).trim()) parts.push(`RIR ${rir}`);

  return parts.join(" | ");
}

function buildTmfitTrainingPlanPdfBytes({
  clientName = "",
  plan = null,
  trainingDays = [],
  weekNumber = 1
}) {
  const PAGE_WIDTH = 595;
  const PAGE_HEIGHT = 842;
  const COLORS = {
    navy: "0.027 0.067 0.122",
    navySoft: "0.075 0.118 0.180",
    teal: "0.345 0.878 0.816",
    tealDark: "0.035 0.480 0.450",
    tealSoft: "0.902 0.984 0.973",
    paper: "0.965 0.973 0.984",
    white: "1 1 1",
    ink: "0.025 0.035 0.075",
    slate: "0.310 0.365 0.450",
    muted: "0.560 0.610 0.690",
    border: "0.865 0.890 0.925",
    surface: "0.945 0.958 0.975",
    warm: "0.995 0.975 0.900"
  };

  const pages = [];
  let currentPage = null;
  let flowY = 0;
  let currentWorkoutMeta = null;

  function createPage(background = COLORS.paper) {
    currentPage = [];
    pages.push(currentPage);
    currentPage.push({
      type: "rect",
      x: 0,
      y: 0,
      w: PAGE_WIDTH,
      h: PAGE_HEIGHT,
      fill: background,
      radius: 0
    });
    return currentPage;
  }

  function pushRect(x, y, w, h, options = {}) {
    currentPage.push({
      type: "rect",
      x,
      y,
      w,
      h,
      radius: Number(options.radius) || 0,
      fill: options.fill || "",
      stroke: options.stroke || "",
      lineWidth: Number(options.lineWidth) || 0.8
    });
  }

  function pushLine(x1, y1, x2, y2, options = {}) {
    currentPage.push({
      type: "line",
      x1,
      y1,
      x2,
      y2,
      stroke: options.stroke || COLORS.border,
      lineWidth: Number(options.lineWidth) || 0.8
    });
  }

  function textWidth(text, size = 10, bold = false) {
    const factor = bold ? 0.56 : 0.52;
    return tmfitWorkoutPdfLatin1(text).length * size * factor;
  }

  function pushText(text, x, y, options = {}) {
    currentPage.push({
      type: "text",
      text: tmfitWorkoutPdfLatin1(text),
      x,
      y,
      size: Number(options.size) || 10,
      bold: Boolean(options.bold),
      color: options.color || COLORS.ink
    });
  }

  function pushCenteredText(text, x, y, w, options = {}) {
    const size = Number(options.size) || 10;
    const bold = Boolean(options.bold);
    const measured = textWidth(text, size, bold);
    pushText(text, x + Math.max(0, (w - measured) / 2), y, options);
  }

  function pushPill(text, x, y, w, h, options = {}) {
    pushRect(x, y, w, h, {
      fill: options.fill || COLORS.teal,
      stroke: options.stroke || "",
      radius: h / 2
    });
    const size = Number(options.size) || 8;
    const baseline = y + h / 2 - size * 0.34;
    pushCenteredText(text, x, baseline, w, {
      size,
      bold: options.bold !== false,
      color: options.color || COLORS.ink
    });
  }

  function workoutLetter(index) {
    if (index < 26) return String.fromCharCode(65 + index);
    return String(index + 1);
  }

  function workoutExerciseCount(day) {
    return sortByOrder(day?.workout_blocks || []).reduce(
      (sum, block) => sum + sortByOrder(block?.workout_exercises || []).length,
      0
    );
  }

  function workoutIntensityLabel(exercise, progression) {
    const rir = progression?.target_rir ?? exercise?.target_rir ?? "";
    const rpe = progression?.target_rpe ?? exercise?.target_rpe ?? "";
    if (String(rir).trim()) return `RIR ${rir}`;
    if (String(rpe).trim()) return `RPE ${rpe}`;
    return "-";
  }

  function workoutMetricValues(exercise) {
    const progression = tmfitWorkoutPdfProgression(exercise, weekNumber);
    const sets =
      progression?.target_sets ||
      exercise?.workout_exercise_sets?.length ||
      exercise?.sets ||
      exercise?.series ||
      "-";
    const reps = progression?.target_reps || exercise?.reps || "-";
    const recovery =
      progression?.recovery_seconds ??
      exercise?.recovery_seconds ??
      exercise?.rest_seconds ??
      "";

    return {
      seriesReps: workoutSetsRepsDisplay(sets, reps),
      recovery: String(recovery).trim() ? compactWorkoutRecoveryLabel(recovery) : "-",
      intensity: workoutIntensityLabel(exercise, progression)
    };
  }

  function compactOneLine(value, size, maxWidth) {
    const clean = tmfitWorkoutPdfLatin1(value).replace(/\s+/g, " ").trim();
    if (!clean) return "";
    if (textWidth(clean, size, false) <= maxWidth) return clean;

    let text = clean;
    while (text.length > 8 && textWidth(`${text}...`, size, false) > maxWidth) {
      text = text.slice(0, -1);
    }
    return `${text.trim()}...`;
  }

  function drawFooter(pageIndex, pageCount) {
    const page = pages[pageIndex];
    const savedPage = currentPage;
    currentPage = page;
    pushLine(34, 34, 561, 34, { stroke: COLORS.border, lineWidth: 0.6 });
    pushText("TMFIT", 34, 19, { size: 8, bold: true, color: COLORS.tealDark });
    pushText(`${plan?.title || "Scheda allenamento"} - settimana ${weekNumber}`, 72, 19, {
      size: 7.5,
      color: COLORS.muted
    });
    const pageText = `${pageIndex + 1}/${pageCount}`;
    pushText(pageText, 561 - textWidth(pageText, 7.5, true), 19, {
      size: 7.5,
      bold: true,
      color: COLORS.slate
    });
    currentPage = savedPage;
  }

  function drawWorkoutHeader(day, dayIndex, continuation = false) {
    createPage(COLORS.paper);
    currentWorkoutMeta = { day, dayIndex };

    const letter = workoutLetter(dayIndex);
    const exerciseCount = workoutExerciseCount(day);
    const title = day?.title || `Allenamento ${letter}`;
    const titleLines = tmfitWrapWorkoutPdfText(title, continuation ? 15 : 18, 360).slice(0, 2);
    const hasTwoTitleLines = titleLines.length > 1;

    if (continuation) {
      pushRect(0, 774, PAGE_WIDTH, 68, { fill: COLORS.navy });
      pushText("TMFIT", 34, 815, { size: 9.5, bold: true, color: COLORS.teal });
      pushPill(`ALLENAMENTO ${letter}`, 34, 788, 112, 24, {
        fill: COLORS.teal,
        color: COLORS.ink,
        size: 7.5
      });
      const continuationTitle = compactOneLine(title, 15, 300);
      pushText(continuationTitle, 160, 795, { size: 15, bold: true, color: COLORS.white });
      pushText("CONTINUA", 503, 795, { size: 7.2, bold: true, color: "0.72 0.78 0.86" });
      flowY = 758;
      return;
    }

    const headerBottom = 708;
    pushRect(0, headerBottom, PAGE_WIDTH, PAGE_HEIGHT - headerBottom, { fill: COLORS.navy });

    pushText("TMFIT", 34, 814, { size: 10.5, bold: true, color: COLORS.teal });
    pushText("SCHEDA ALLENAMENTO", 74, 814, { size: 7.2, bold: true, color: "0.75 0.81 0.88" });
    pushPill(`SETTIMANA ${weekNumber}`, 455, 800, 106, 25, {
      fill: COLORS.navySoft,
      color: "0.92 0.95 0.98",
      size: 7.4
    });

    pushPill(`ALLENAMENTO ${letter}`, 34, 770, 114, 26, {
      fill: COLORS.teal,
      color: COLORS.ink,
      size: 7.7
    });

    titleLines.forEach((line, index) => {
      pushText(line, 166, 777 - index * 21, {
        size: 18,
        bold: true,
        color: COLORS.white
      });
    });

    const metaY = 738;
    const planLine = [plan?.title, plan?.goal].filter(Boolean).join(" - ");
    if (planLine) {
      pushText(compactOneLine(planLine, 8.5, 500), 34, metaY, {
        size: 8.5,
        bold: true,
        color: "0.77 0.82 0.89"
      });
    } else if (clientName) {
      pushText(compactOneLine(clientName, 8.5, 500), 34, metaY, {
        size: 8.5,
        bold: true,
        color: "0.77 0.82 0.89"
      });
    }

    const metricsY = 713;
    pushPill(`${exerciseCount} ESERCIZI`, 34, metricsY, 94, 24, {
      fill: COLORS.navySoft,
      color: COLORS.white,
      size: 7.4
    });
    pushPill(`${day?.estimated_minutes || 60} MIN`, 136, metricsY, 82, 24, {
      fill: COLORS.navySoft,
      color: COLORS.white,
      size: 7.4
    });
    if (clientName) {
      pushText(compactOneLine(clientName, 8, 310), 240, metricsY + 7, {
        size: 8,
        bold: true,
        color: "0.82 0.87 0.93"
      });
    }

    flowY = 690;
  }

  function ensureWorkoutSpace(height) {
    if (flowY - height >= 48) return;
    drawWorkoutHeader(currentWorkoutMeta.day, currentWorkoutMeta.dayIndex, true);
  }

  function drawBlockLabel(label) {
    ensureWorkoutSpace(24);
    const clean = compactOneLine(String(label || "Blocco").toUpperCase(), 7.6, 430);
    pushText(clean, 42, flowY - 2, { size: 7.6, bold: true, color: COLORS.tealDark });
    const lineStart = 42 + Math.min(220, textWidth(clean, 7.6, true) + 12);
    pushLine(lineStart, flowY + 1, 553, flowY + 1, { stroke: COLORS.border, lineWidth: 0.7 });
    flowY -= 19;
  }

  function drawExerciseCard(exercise, exerciseIndex) {
    const metrics = workoutMetricValues(exercise);
    const groupLabel = workoutGroupLabel(exercise);
    const exerciseTitle = String(exercise?.exercise_name || "Esercizio").trim();
    const execution = workoutExerciseExecutionText(exercise).replace(/\s+/g, " ").trim();

    const titleMaxWidth = groupLabel ? 300 : 405;
    const titleLines = tmfitWrapWorkoutPdfText(exerciseTitle, 9.6, titleMaxWidth);
    const executionLines = execution
      ? tmfitWrapWorkoutPdfText(execution, 7.1, 398)
      : [];
    const titleExtra = Math.max(0, titleLines.length - 1) * 10;
    const executionExtra = Math.max(0, executionLines.length - 1) * 8;
    const cardHeight = 49 + titleExtra + executionExtra;
    ensureWorkoutSpace(cardHeight + 4);

    const cardTop = flowY;
    const cardBottom = cardTop - cardHeight;

    pushRect(34, cardBottom, 527, cardHeight, {
      fill: COLORS.white,
      stroke: COLORS.border,
      lineWidth: 0.7,
      radius: 12
    });

    pushRect(45, cardTop - 34, 24, 24, { fill: COLORS.surface, radius: 8 });
    pushCenteredText(String(exerciseIndex + 1), 45, cardTop - 26, 24, {
      size: 7.6,
      bold: true,
      color: COLORS.slate
    });

    titleLines.forEach((line, lineIndex) => {
      pushText(line, 82, cardTop - 17 - lineIndex * 10, {
        size: 9.6,
        bold: true,
        color: COLORS.ink
      });
    });

    if (groupLabel) {
      pushPill(groupLabel.toUpperCase(), 452, cardTop - 30, 94, 18, {
        fill: COLORS.tealSoft,
        color: COLORS.tealDark,
        size: 6.1
      });
    }

    const metricY = cardTop - 36 - titleExtra;
    const metricSpecs = [
      { label: "SERIE/REPS", value: metrics.seriesReps, width: 102, split: 46 },
      { label: "REC", value: metrics.recovery, width: 76, split: 27 },
      { label: "INT.", value: metrics.intensity, width: 88, split: 28 }
    ];
    let metricX = 82;
    metricSpecs.forEach((metric) => {
      pushRect(metricX, metricY, metric.width, 15, {
        fill: COLORS.surface,
        radius: 6
      });
      pushText(metric.label, metricX + 6, metricY + 5, {
        size: 5.1,
        bold: true,
        color: COLORS.muted
      });
      const valueText = compactOneLine(metric.value, 7.6, metric.width - metric.split - 8);
      pushText(valueText, metricX + metric.split, metricY + 4.4, {
        size: 7.6,
        bold: true,
        color: COLORS.ink
      });
      metricX += metric.width + 6;
    });

    if (executionLines.length) {
      const noteTopY = cardBottom + 6.2 + executionExtra;
      pushText("ESECUZIONE", 82, noteTopY + 0.3, {
        size: 5.6,
        bold: true,
        color: COLORS.tealDark
      });
      executionLines.forEach((line, lineIndex) => {
        pushText(line, 138, noteTopY - lineIndex * 8, {
          size: 7.1,
          color: COLORS.slate
        });
      });
    }

    flowY = cardBottom - 4;
  }

  trainingDays.forEach(({ day }, dayIndex) => {
    drawWorkoutHeader(day, dayIndex, false);
    const blocks = sortByOrder(day?.workout_blocks || []);
    let globalExerciseIndex = 0;

    blocks.forEach((block, blockIndex) => {
      const exercises = sortByOrder(block?.workout_exercises || []);
      if (!exercises.length) return;

      if (block?.title || blocks.length > 1) {
        drawBlockLabel(block?.title || `Blocco ${blockIndex + 1}`);
      }

      exercises.forEach((exercise) => {
        drawExerciseCard(exercise, globalExerciseIndex);
        globalExerciseIndex += 1;
      });
    });
  });

  const pageCount = pages.length;
  pages.forEach((_, index) => drawFooter(index, pageCount));

  function roundedRectPath(item) {
    const x = Number(item.x) || 0;
    const y = Number(item.y) || 0;
    const w = Number(item.w) || 0;
    const h = Number(item.h) || 0;
    const r = Math.max(0, Math.min(Number(item.radius) || 0, w / 2, h / 2));

    if (!r) return `${x} ${y} ${w} ${h} re`;

    const k = r * 0.5522847498;
    const x0 = x;
    const x1 = x + r;
    const x2 = x + w - r;
    const x3 = x + w;
    const y0 = y;
    const y1 = y + r;
    const y2 = y + h - r;
    const y3 = y + h;

    return [
      `${x1} ${y0} m`,
      `${x2} ${y0} l`,
      `${x2 + k} ${y0} ${x3} ${y1 - k} ${x3} ${y1} c`,
      `${x3} ${y2} l`,
      `${x3} ${y2 + k} ${x2 + k} ${y3} ${x2} ${y3} c`,
      `${x1} ${y3} l`,
      `${x1 - k} ${y3} ${x0} ${y2 + k} ${x0} ${y2} c`,
      `${x0} ${y1} l`,
      `${x0} ${y1 - k} ${x1 - k} ${y0} ${x1} ${y0} c`,
      "h"
    ].join(" ");
  }

  const objects = [];
  const catalogId = 1;
  const pagesId = 2;
  const regularFontId = 3;
  const boldFontId = 4;
  let nextObjectId = 5;
  const pageIds = [];

  objects[regularFontId] =
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[boldFontId] =
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";

  pages.forEach((page) => {
    const pageId = nextObjectId++;
    const contentId = nextObjectId++;
    pageIds.push(pageId);

    const content = page
      .map((item) => {
        if (item.type === "text") {
          const fontName = item.bold ? "F2" : "F1";
          return `BT /${fontName} ${item.size} Tf ${item.color || COLORS.ink} rg 1 0 0 1 ${item.x} ${item.y} Tm (${tmfitWorkoutPdfEscape(item.text)}) Tj ET`;
        }

        if (item.type === "line") {
          return `${item.stroke || COLORS.border} RG ${item.lineWidth || 0.8} w ${item.x1} ${item.y1} m ${item.x2} ${item.y2} l S`;
        }

        if (item.type === "rect") {
          const path = roundedRectPath(item);
          const commands = [];
          if (item.fill) commands.push(`${item.fill} rg`);
          if (item.stroke) commands.push(`${item.stroke} RG ${item.lineWidth || 0.8} w`);
          commands.push(path);
          if (item.fill && item.stroke) commands.push("B");
          else if (item.fill) commands.push("f");
          else commands.push("S");
          return commands.join(" ");
        }

        return "";
      })
      .filter(Boolean)
      .join("\n");

    objects[contentId] = `<< /Length ${tmfitWorkoutPdfLatin1(content).length} >>\nstream\n${content}\nendstream`;
    objects[pageId] =
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 ${regularFontId} 0 R /F2 ${boldFontId} 0 R >> >> ` +
      `/Contents ${contentId} 0 R >>`;
  });

  objects[pagesId] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  objects[catalogId] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;

  let pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [0];
  const maxObjectId = objects.length - 1;

  for (let id = 1; id <= maxObjectId; id += 1) {
    offsets[id] = tmfitWorkoutPdfLatin1(pdf).length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }

  const xrefOffset = tmfitWorkoutPdfLatin1(pdf).length;
  pdf += `xref\n0 ${maxObjectId + 1}\n`;
  pdf += "0000000000 65535 f \n";

  for (let id = 1; id <= maxObjectId; id += 1) {
    pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }

  pdf +=
    `trailer\n<< /Size ${maxObjectId + 1} /Root ${catalogId} 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF`;

  return tmfitWorkoutPdfBytes(pdf);
}
function downloadTmfitTrainingPlanPdf({
  clientName = "",
  plan = null,
  trainingDays = [],
  weekNumber = 1
}) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (!plan || !trainingDays.length) {
    window.alert("Non ci sono allenamenti disponibili da inserire nel PDF.");
    return;
  }

  try {
    const pdfBytes = buildTmfitTrainingPlanPdfBytes({
      clientName,
      plan,
      trainingDays,
      weekNumber
    });
    const blob = new Blob([pdfBytes], { type: "application/pdf" });
    const objectUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    const rawFileName = `TMFIT-${clientName || "cliente"}-${plan?.title || "scheda"}-settimana-${weekNumber}.pdf`;

    link.href = objectUrl;
    link.download = safePdfDownloadName(rawFileName, "TMFIT-scheda-allenamento.pdf");
    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1800);
  } catch (error) {
    console.warn("Generazione PDF scheda non riuscita", error?.message || error);
    window.alert("Non è stato possibile generare il PDF della scheda. Riprova.");
  }
}

function storagePathBelongsToClient(path, clientId) {
  if (!path || clientId === null || clientId === undefined) return false;

  const cleanPath = String(path).replace(/^\/+/, "");
  const cleanClientId = String(clientId);

  return cleanPath === cleanClientId || cleanPath.startsWith(`${cleanClientId}/`);
}

function canCoachAccessDietFile(diet, selectedClient) {
  if (!diet?.file_path || !selectedClient?.id) return false;
  if (String(diet.client_id) !== String(selectedClient.id)) return false;
  return storagePathBelongsToClient(diet.file_path, selectedClient.id);
}

function canClientAccessPublishedDietFile(diet, client) {
  if (!diet?.file_path || !client?.id) return false;
  if (!isDietPublished(diet)) return false;
  if (String(diet.client_id) !== String(client.id)) return false;
  return storagePathBelongsToClient(diet.file_path, client.id);
}

const DIET_EXTRACT_START = "TMFIT_DIET_EXTRACT_START";
const DIET_EXTRACT_END = "TMFIT_DIET_EXTRACT_END";
const DIET_PARSER_SKIP_INTRO_PAGES = 6;
const DIET_DAY_NAMES = [
  "Lunedì",
  "Martedì",
  "Mercoledì",
  "Giovedì",
  "Venerdì",
  "Sabato",
  "Domenica"
];
const DIET_SHIFT_CONTAINERS = [
  { token: "MATTINA", label: "Turno mattina" },
  { token: "POMERIGGIO", label: "Turno pomeriggio" },
  { token: "SERA", label: "Turno sera" },
  { token: "NOTTE", label: "Turno notte" },
  { token: "SMONTO", label: "Turno smonto" }
];
const DIET_MEAL_BASES = ["COLAZIONE", "PRANZO", "MERENDA", "CENA"];
const DIET_SECTION_BASES = [
  "COLAZIONE",
  "COLAZIONE 1",
  "COLAZIONE 2",
  "COLAZIONE 3",
  "PRANZO",
  "PRANZO 1",
  "PRANZO 2",
  "MERENDA",
  "SPUNTINO",
  "SPUNTINO 1",
  "SPUNTINO 2",
  "PRE WORKOUT",
  "POST WORKOUT",
  "INTRA WORKOUT",
  "PRE NANNA",
  "CENA",
  "CENA 1",
  "FRUTTA",
  "CENA 2",
  "CENA 3"
];

function stripDietExtractBlock(value) {
  const raw = String(value || "");
  const startIndex = raw.indexOf(DIET_EXTRACT_START);
  const endIndex = raw.indexOf(DIET_EXTRACT_END);

  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
    return raw.trim();
  }

  return `${raw.slice(0, startIndex)}${raw.slice(endIndex + DIET_EXTRACT_END.length)}`.trim();
}

function dietExtractedInfo(diet) {
  const raw = String(diet?.notes || "");
  const startIndex = raw.indexOf(DIET_EXTRACT_START);
  const endIndex = raw.indexOf(DIET_EXTRACT_END);

  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
    return null;
  }

  const jsonText = raw
    .slice(startIndex + DIET_EXTRACT_START.length, endIndex)
    .trim();

  if (!jsonText) return null;

  try {
    const parsed = JSON.parse(jsonText);
    const hasDailyCards = Array.isArray(parsed.days) && parsed.days.length > 0;
    const hasOptionCards =
      Array.isArray(parsed.optionGroups) && parsed.optionGroups.length > 0;

    if (!hasDailyCards && !hasOptionCards) return null;

    const sanitized = sanitizeExtractedDietForMeals(parsed);
    const hasSanitizedDailyCards = Array.isArray(sanitized?.days) && sanitized.days.length > 0;
    const hasSanitizedOptionCards =
      Array.isArray(sanitized?.optionGroups) && sanitized.optionGroups.length > 0;

    if (!hasSanitizedDailyCards && !hasSanitizedOptionCards) return null;

    return sanitized;
  } catch (error) {
    console.warn("TMFIT dieta: estrazione PDF non leggibile", error?.message || error);
    return null;
  }
}

function dietStructuredInfo(diet) {
  const rawNotes = stripDietExtractBlock(diet?.notes || "");
  const info = {
    calorieTarget: "",
    summary: "",
    coachNotes: "",
    extraNotes: "",
    rawNotes
  };

  if (!rawNotes) return info;

  const chunks = rawNotes
    .split(/\n\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);

  const extra = [];

  chunks.forEach((chunk) => {
    const normalized = chunk.toLowerCase();

    if (normalized.startsWith("target kcal:")) {
      info.calorieTarget = chunk.replace(/^target kcal:\s*/i, "").trim();
      return;
    }

    if (normalized.startsWith("riepilogo:")) {
      info.summary = chunk.replace(/^riepilogo:\s*/i, "").trim();
      return;
    }

    if (normalized.startsWith("note coach:")) {
      info.coachNotes = chunk.replace(/^note coach:\s*/i, "").trim();
      return;
    }

    extra.push(chunk);
  });

  info.extraNotes = extra.join("\n\n");

  if (!info.coachNotes && !info.summary && !info.calorieTarget && rawNotes) {
    info.coachNotes = rawNotes;
  }

  return info;
}

function normalizeDietToken(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\-–—_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function cleanDietPdfLine(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();
}

function isDietPdfPageNumber(line) {
  return /^pag(?:ina)?\.?\s*\d+(?:\s*(?:\/|di)\s*\d+)?$/i.test(line);
}

function escapeDietRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function titleCaseDietLabel(value) {
  return String(value || "")
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function dietMealLabel(value) {
  const normalized = normalizeDietToken(value);

  if (normalized.startsWith("COLAZIONE")) return "Colazione";
  if (normalized.startsWith("PRANZO")) return "Pranzo";
  if (normalized.startsWith("MERENDA")) return "Merenda";
  if (normalized.startsWith("SPUNTINO")) return "Spuntino";
  if (normalized.startsWith("PRE WORKOUT")) return "Pre workout";
  if (normalized.startsWith("POST WORKOUT")) return "Post workout";
  if (normalized.startsWith("INTRA WORKOUT")) return "Intra workout";
  if (normalized.startsWith("PRE NANNA")) return "Pre nanna";
  if (normalized.startsWith("CENA")) return "Cena";
  if (normalized.startsWith("FRUTTA")) return "Frutta";
  if (normalized.startsWith("PASTO LIBERO")) return "Pasto libero";

  return titleCaseDietLabel(value) || "Pasto";
}

function detectDynamicDietSectionBase(line) {
  const normalized = normalizeDietToken(line);
  const match = normalized.match(
    /^(COLAZIONE|PRANZO|MERENDA|SPUNTINO|PRE WORKOUT|POST WORKOUT|INTRA WORKOUT|PRE NANNA|CENA|FRUTTA)(?:\s+\d+)?(?:\s*[-:]\s*.+)?$/
  );

  if (!match) return null;

  return dietMealLabel(match[1]);
}

function isDietFoodStart(value) {
  return /^\d+[,.]?\d*\s*(g|gr|kg|ml|l|kcal|cal)\b/i.test(String(value || "").trim());
}

function isDietAlternativeLine(value) {
  const normalized = normalizeDietToken(value);
  return normalized.startsWith("OPPURE") || normalized.startsWith("O ");
}

function isDietNoteLine(value) {
  const normalized = normalizeDietToken(value);
  return (
    normalized.startsWith("NOTE AL PASTO") ||
    normalized.startsWith("NOTA AL PASTO") ||
    normalized.startsWith("NOTE") ||
    normalized.startsWith("NOTA")
  );
}

function isDietMealNoteHeadingLine(value) {
  const normalized = normalizeDietToken(value);
  return (
    normalized.startsWith("NOTE AL PASTO") ||
    normalized.startsWith("NOTA AL PASTO")
  );
}

function extractDietMealNoteIntro(value) {
  const clean = cleanDietPdfLine(value);

  if (!isDietMealNoteHeadingLine(clean)) return null;

  return clean
    .replace(/^note\s+al\s+pasto\s*/i, "")
    .replace(/^nota\s+al\s+pasto\s*/i, "")
    .replace(/^[:\-–—]+\s*/i, "")
    .trim();
}

function stripDietMealNotePrefix(value) {
  const clean = cleanDietPdfLine(value);
  if (!clean) return "";

  return clean
    .replace(/^note\s+al\s+pasto\s*/i, "")
    .replace(/^nota\s+al\s+pasto\s*/i, "")
    .replace(/^note\s*/i, "")
    .replace(/^nota\s*/i, "")
    .replace(/^[:\-–—]+\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function compactDietMealNoteLines(notes = []) {
  const parts = [];

  (Array.isArray(notes) ? notes : notes ? [notes] : [])
    .map(cleanDietPdfLine)
    .filter(Boolean)
    .forEach((line) => {
      const intro = extractDietMealNoteIntro(line);
      const clean = stripDietMealNotePrefix(intro !== null ? intro : line);

      if (!clean) return;
      if (parts[parts.length - 1] === clean) return;
      parts.push(clean);
    });

  const merged = parts
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  return merged ? [merged] : [];
}

function splitDietItemsAndMealNotes(items = []) {
  const foodItems = [];
  const notes = [];
  let readingMealNotes = false;

  (items || []).map(cleanDietPdfLine).filter(Boolean).forEach((line) => {
    const introNote = extractDietMealNoteIntro(line);

    if (introNote !== null) {
      readingMealNotes = true;
      if (introNote) notes.push(introNote);
      return;
    }

    if (readingMealNotes) {
      notes.push(line);
      return;
    }

    foodItems.push(line);
  });

  return { foodItems, notes: compactDietMealNoteLines(notes) };
}

function findDietSectionBase(line) {
  const dynamicBase = detectDynamicDietSectionBase(line);
  if (dynamicBase) return dynamicBase;

  const normalized = normalizeDietToken(line);

  const base = DIET_SECTION_BASES
    .slice()
    .sort((a, b) => b.length - a.length)
    .find((item) => {
      const token = normalizeDietToken(item);
      return (
        normalized === token ||
        normalized.startsWith(`${token} `) ||
        normalized.startsWith(`${token} -`) ||
        normalized.startsWith(`${token}:`)
      );
    });

  if (!base) return null;

  const cleanBase = normalizeDietToken(base).replace(/\s+\d+$/, "");
  return dietMealLabel(cleanBase);
}

function isDietNonMealHeading(line) {
  const normalized = normalizeDietToken(line);

  if (!normalized) return true;

  // "Pasto libero" nelle indicazioni generali NON è mai un alimento o
  // un pasto strutturato. Escludilo anche dalle estrazioni gia salvate,
  // altrimenti una nota diventa l'unica card visibile al cliente.
  if (/^PASTO LIBERO\b/.test(normalized)) return true;

  const blockedStarts = [
    "PIANO ALIMENTARE",
    "ALLENAMENTO",
    "TM FIT",
    "TMFIT",
    "LINEE GUIDA",
    "IDRATAZIONE",
    "REGOLE GENERALI",
    "FRUTTA E VERDURA",
    "CONDIMENTI",
    "BEVANDE",
    "TABELLA STAGIONALITA",
    "TABELLA STAGIONALITA'",
    "TABELLA STAGIONALITA’",
    "RIPARTIZIONE CALORICA",
    "GRASSI",
    "CARBOIDRATI",
    "PROTEINE",
    "INTEGRAZIONE",
    "NOTE GENERALI",
    "PESO:",
    "DURATA PROGRAMMA",
    "STRUTTURATO SU",
    "OBIETTIVO:",
    "LISTA DELLA SPESA",
    "LISTA ALIMENTI",
    "ALTRO",
    "BEVANDE ANALCOLICHE",
    "CARNE",
    "CEREALI E TUBERI",
    "DOLCI",
    "FARINE",
    "FRUTTA SECCA",
    "GRASSI E CONDIMENTI",
    "LATTE E DERIVATI",
    "LEGUMI",
    "ORTAGGI E VERDURE",
    "PESCE",
    "UOVA"
  ];

  return blockedStarts.some((item) => normalized.startsWith(normalizeDietToken(item)));
}


function isDietDailyTailStopLine(line) {
  const normalized = normalizeDietToken(line);

  if (!normalized) return false;

  // I riepiloghi SIFA successivi alla dieta giornaliera iniziano spesso con
  // intestazioni come "1550 CAL - D". Dopo Domenica questa è una chiusura
  // inequivocabile del piano verticale e impedisce di rileggere la matrice
  // settimanale/lista della spesa come nuove card.
  if (/^\d+(?:[.,]\d+)?\s*(?:CAL|KCAL)\b/.test(normalized)) {
    return true;
  }

  const stopStarts = [
    "DIETA",
    "WEEK",
    "SETTIMANA",
    "LISTA ALIMENTI",
    "LISTA DELLA SPESA",
    "SOSTITUZIONI",
    "BANCA DATI",
    "TABELLA",
    "ALTRO",
    "CARNE",
    "CEREALI E TUBERI",
    "DOLCI",
    "FARINE",
    "FRUTTA SECCA",
    "GRASSI E CONDIMENTI",
    "LATTE E DERIVATI",
    "LEGUMI",
    "ORTAGGI E VERDURE",
    "PESCE",
    "UOVA"
  ];

  return stopStarts.some((item) => normalized.startsWith(normalizeDietToken(item)));
}

function shouldStopDailyDietAfterSunday(currentDay, currentMeal, line) {
  const currentDayName = canonicalDietDayName(currentDay?.day || currentDay?.title || "");

  if (normalizeDietToken(currentDayName) !== normalizeDietToken("Domenica")) {
    return false;
  }

  const hasSundayContent =
    Boolean(currentMeal) ||
    ((currentDay?.meals || currentDay?.sections || []).length || 0) > 0;

  if (!hasSundayContent) return false;

  // NON interrompere Domenica solo perché una riga estratta dal PDF coincide
  // con un nome di giorno. PDF.js può spezzare una frase come
  // "... (se sabato cena abbondante ...)" in tre righe e produrre una riga
  // autonoma "Sabato". Il vero termine del piano viene riconosciuto dalla
  // matrice settimanale o dalle intestazioni di coda (lista alimenti, tabella, ecc.).
  if (lineLooksLikeDietWeeklyMatrixHeader(line)) {
    return true;
  }

  return isDietDailyTailStopLine(line);
}

function shouldStopDailyDietAtPlanTail(currentDay, currentMeal, line) {
  if (shouldStopDailyDietAfterSunday(currentDay, currentMeal, line)) {
    return true;
  }

  const currentContainer = currentDay?.day || currentDay?.title || "";
  if (!isDietShiftContainer(currentContainer)) return false;

  const hasShiftContent =
    Boolean(currentMeal) ||
    ((currentDay?.meals || currentDay?.sections || []).length || 0) > 0;

  // Nei piani organizzati per turni non esiste Domenica come chiusura naturale.
  // La prima intestazione di coda (WEEK, lista alimenti, sostituzioni, tabella...)
  // chiude definitivamente l'ultimo turno, evitando di trascinare la banca alimenti
  // dentro l'ultima opzione della Cena.
  return hasShiftContent && isDietDailyTailStopLine(line);
}

function dietLineLooksLikeMealFood(line) {
  const normalized = normalizeDietToken(line);

  if (!normalized) return false;
  if (isDietFoodStart(line)) return true;
  if (isDietAlternativeLine(line) && /\d+[,.]?\d*\s*(G|GR|KG|ML|L|KCAL|CAL)\b/.test(normalized)) return true;
  if (/\d+[,.]?\d*\s*(G|GR|KG|ML|L|KCAL|CAL)\b/.test(normalized)) return true;

  const foodWords = [
    "YOGURT",
    "PANE",
    "PASTA",
    "RISO",
    "COUS COUS",
    "PATATE",
    "GALLETTE",
    "WASA",
    "UOVA",
    "ALBUME",
    "POLLO",
    "TACCHINO",
    "TONNO",
    "MERLUZZO",
    "NASELLO",
    "SALMONE",
    "BRESAOLA",
    "FESA",
    "PROSCIUTTO",
    "RICOTTA",
    "LATTE",
    "FRUTTA",
    "VERDURE",
    "ORTAGGI",
    "OLIO",
    "PARMIGIANO",
    "PIADINA",
    "GNOCCHI",
    "FIOCCHI",
    "MUESLI",
    "AVENA",
    "QUINOA",
    "FARRO",
    "CECI",
    "FAGIOLI",
    "LENTICCHIE",
    "MOZZARELLA",
    "FIOCCHI DI LATTE"
  ];

  return foodWords.some((word) => normalized.includes(word));
}

function dietSectionHasMealFood(items = []) {
  const { foodItems } = splitDietItemsAndMealNotes(items || []);
  return foodItems.some((item) => dietLineLooksLikeMealFood(item));
}


function dietOptionLooksLikeMealNoteBlock(option) {
  if (!option) return false;

  const rawTitle = cleanDietPdfLine(option.name || option.title || "");
  const title = normalizeDietToken(rawTitle);
  const itemLines = Array.isArray(option.items)
    ? option.items.map(cleanDietPdfLine).filter(Boolean)
    : [];
  const noteLines = Array.isArray(option.notes)
    ? option.notes.map(cleanDietPdfLine).filter(Boolean)
    : option.notes
    ? [cleanDietPdfLine(option.notes)].filter(Boolean)
    : [];
  const lines = [rawTitle, ...itemLines, ...noteLines].filter(Boolean);
  const joined = normalizeDietToken(lines.join(" "));

  if (!joined) return false;

  const hasRealFoodEntry = itemLines.some(dietLineLooksLikeRealFoodEntry);

  // Una vera Opzione numerata, con alimenti e grammature, non deve mai
  // diventare una nota solo perche' un'alternativa cita omelette, muffin, ecc.
  // Esempio reale: Opzione 2 -> 20g proteine / 150g omelette / 5g frutta secca.
  if (/^OPZIONE\s+\d+\b/.test(title) && hasRealFoodEntry) return false;

  const hasStrongNoteLanguage = [
    "OPZIONE PER",
    "PER OMELETTE",
    "OMELETTE",
    "CUOCERE",
    "A FINE COTTURA",
    "SE OMELETTE",
    "SE COLAZIONE",
    "VERDURE MAX",
    "PRANZO E CENA",
    "RIDURRE OLIO",
    "PASTO POST ALLENAMENTO",
    "NEI GIORNI DI ALLENAMENTO",
    "NEI GIORNI DI RIPOSO",
    "MUFFIN",
    "ERITRITOLO",
    "LIEVITO"
  ].some((fragment) => joined.includes(fragment));

  // Se il titolo/opzione contiene istruzioni operative o frasi di nota,
  // non è una vera opzione alimentare: resta nel box "Note al pasto".
  if (hasStrongNoteLanguage) return true;

  // Un blocco generico "Opzione" senza alimenti reali, ma composto da frasi
  // tipo note, è quasi sempre una nota spezzata dal PDF.
  if (title === "OPZIONE" && !hasRealFoodEntry) {
    return itemLines.length > 0 || noteLines.length > 0;
  }

  return false;
}

function dietOptionNoteLines(option) {
  if (!option) return [];

  const rawTitle = cleanDietPdfLine(option.name || option.title || "");
  const title = normalizeDietToken(rawTitle);
  const itemLines = Array.isArray(option.items)
    ? option.items.map(cleanDietPdfLine).filter(Boolean)
    : [];
  const noteLines = Array.isArray(option.notes)
    ? option.notes.map(cleanDietPdfLine).filter(Boolean)
    : option.notes
    ? [cleanDietPdfLine(option.notes)].filter(Boolean)
    : [];

  // Non mostriamo la sola intestazione generica "Opzione": non è contenuto utile.
  const titleLines = title && title !== "OPZIONE" ? [rawTitle] : [];
  return [...titleLines, ...itemLines, ...noteLines].filter(Boolean);
}

// Nei PDF SIFA un'opzione può trovarsi tutta su una riga del testo PDF.
// Le alternative e un alimento finale (es. 5g frutta secca) devono essere
// visualizzati come righe separate, mantenendo il testo e le grammature.
function splitRecoveredDietFoodText(value) {
  const text = cleanDietPdfLine(value);
  if (!text) return [];

  // Le parentesi appartengono all'alimento corrente: "oppure" dentro
  // '(oppure 150 gr di omelette)' non è un separatore di una nuova card.
  // Separiamo soltanto alternative esterne, nuovi alimenti dopo una parentesi
  // chiusa o voci distinte da punto e virgola. Non cambiamo il testo originale.
  const parts = [];
  let depth = 0;
  let start = 0;
  function emit(end) {
    const chunk = cleanDietPdfLine(text.slice(start, end));
    if (chunk) parts.push(chunk);
    start = end;
  }
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '(') depth += 1;
    else if (char === ')') depth = Math.max(0, depth - 1);
    if (depth !== 0 || index <= start) continue;
    if (char === ';' && /\d/.test(text.slice(index + 1))) {
      emit(index);
      start = index + 1;
      continue;
    }
    if (!/\s/.test(char)) continue;
    const next = text.slice(index).match(/^\s+(?:oppure\b|o\s+(?=\d+[,.]?\d*\s*(?:g|gr|kg|ml|l)\b))/i);
    if (next) {
      emit(index);
      start = index + next[0].match(/^\s*/)[0].length;
      index = start - 1;
      continue;
    }
    // Un nuovo alimento dopo una parentesi completa ("...) 5g frutta")
    // deve rimanere una nuova riga. Non usare quantità dentro la parentesi.
    const previous = text.slice(start, index).trim();
    const following = text.slice(index).match(/^\s+(?=\d+[,.]?\d*\s*(?:g|gr|kg|ml|l)\b)/i);
    if (following && previous.endsWith(')')) {
      emit(index);
      start = index + following[0].length;
      index = start - 1;
    }
  }
  emit(text.length);
  return parts.map(cleanDietPdfLine).filter(Boolean);
}

// Recupera le opzioni numerate dalle Note al pasto storiche, anche quando
// più righe sono state unite in una sola nota e "Opzione 2" non è a inizio testo.
// Richiede una quantità + unità immediatamente dopo il numero dell'opzione:
// "se scegli l'opzione 2" o "opzione per omelette" NON sono intestazioni.
function recoverNumberedDietOptionsFromNotes(notes = []) {
  const text = (Array.isArray(notes) ? notes : [notes])
    .map(cleanDietPdfLine).filter(Boolean).join(" ");
  if (!text) return { options: [], notes: [] };

  const marker = /\bopzione\s*(\d{1,2})\s*[:\-–—]?\s*(?=\d+[,.]?\d*\s*(?:g|gr|kg|ml|l|kcal|cal)\b)/gi;
  const markers = [...text.matchAll(marker)];
  if (!markers.length) return { options: [], notes: [text] };

  const remainingNotes = [];
  const options = [];
  const intro = cleanDietPdfLine(text.slice(0, markers[0].index));
  if (stripDietMealNotePrefix(intro)) remainingNotes.push(intro);

  for (let index = 0; index < markers.length; index += 1) {
    const match = markers[index];
    const start = match.index + match[0].length;
    const end = markers[index + 1]?.index ?? text.length;
    const foodText = cleanDietPdfLine(text.slice(start, end));
    const foodItems = splitRecoveredDietFoodText(foodText);
    if (!foodItems.some(dietLineLooksLikeRealFoodEntry)) {
      remainingNotes.push(cleanDietPdfLine(text.slice(match.index, end)));
      continue;
    }
    const title = `Opzione ${Number(match[1])}`;
    options.push({ name: title, title, items: foodItems, notes: [], options: [] });
  }

  return { options, notes: remainingNotes };
}

function normalizeDietMealOptionsAndNotes(section, baseNotes = []) {
  const safeNotes = Array.isArray(baseNotes)
    ? baseNotes.map(cleanDietPdfLine).filter(Boolean)
    : [];
  const safeOptions = [];

  (Array.isArray(section?.options) ? section.options : []).forEach((option) => {
    if (!option) return;

    if (dietOptionLooksLikeMealNoteBlock(option)) {
      safeNotes.push(...dietOptionNoteLines(option));
      return;
    }

    const normalizedOption = normalizeDietMealSection(option);
    if (normalizedOption) {
      // Alcune vecchie card avevano l'opzione 2 annidata nelle note
      // dell'opzione 1. Non nascondere questa opzione nel livello interno.
      const nestedOptions = Array.isArray(normalizedOption.options) ? normalizedOption.options : [];
      safeOptions.push({ ...normalizedOption, options: [] }, ...nestedOptions);
    }
  });

  // Recupera le card già salvate con una o più opzioni confluite nelle note.
  // Si applica anche se la vecchia importazione ha unito una nota legittima
  // e "Opzione 2 20g ..." nella stessa stringa.
  const recoveredFromNotes = recoverNumberedDietOptionsFromNotes(safeNotes);
  const remainingNotes = [...recoveredFromNotes.notes];
  const seenOptionTitles = new Set(
    safeOptions.map((option) => normalizeDietToken(option.title || option.name))
  );
  recoveredFromNotes.options.forEach((recovered) => {
    const title = normalizeDietToken(recovered.title || recovered.name);
    if (!seenOptionTitles.has(title)) {
      seenOptionTitles.add(title);
      safeOptions.push(recovered);
    } else {
      // La fonte contiene due versioni diverse con lo stesso numero:
      // non eliminare silenziosamente gli alimenti della seconda.
      const existing = safeOptions.find((option) => normalizeDietToken(option.title || option.name) === title);
      const existingText = (existing?.items || []).map(cleanDietPdfLine).join(" ");
      const recoveredText = recovered.items.map(cleanDietPdfLine).join(" ");
      if (!existingText.includes(recoveredText) && !recoveredText.includes(existingText)) {
        remainingNotes.push(`${recovered.title}: ${recoveredText}`);
      }
    }
  });

  safeOptions.sort((a, b) => {
    const numberA = Number(normalizeDietToken(a.title || a.name).match(/^OPZIONE (\d+)$/)?.[1]);
    const numberB = Number(normalizeDietToken(b.title || b.name).match(/^OPZIONE (\d+)$/)?.[1]);
    return Number.isFinite(numberA) && Number.isFinite(numberB) ? numberA - numberB : 0;
  });

  return {
    notes: compactDietMealNoteLines(remainingNotes),
    options: safeOptions
  };
}

function normalizeDietMealSection(section) {
  if (!section) return null;

  const title = section.name || section.title || "";
  if (isDietNonMealHeading(title)) return null;

  const rawItems = (section.items || [])
    .map(cleanDietPdfLine)
    .filter((line) => line && !isDietPdfPageNumber(line));
  const preparedItems = /^opzione\s*\d+\b/i.test(title) && rawItems.length === 1
    ? splitRecoveredDietFoodText(rawItems[0])
    : rawItems;
  const split = splitDietItemsAndMealNotes(preparedItems);
  const existingNotes = Array.isArray(section.notes)
    ? section.notes.map(cleanDietPdfLine).filter(Boolean)
    : section.notes
    ? [cleanDietPdfLine(section.notes)].filter(Boolean)
    : [];
  // Le righe dopo "Note al pasto" devono uscire sempre dagli alimenti
  // e finire nel box note del pasto/opzione corrispondente.
  // Inoltre, se il PDF spezza una nota trasformandola in un blocco "Opzione"
  // (es. "OPZIONE PER OMELETTE..."), quel blocco viene riagganciato qui alle note.
  const normalizedOptionsAndNotes = normalizeDietMealOptionsAndNotes(section, [
    ...existingNotes,
    ...split.notes
  ]);
  const notes = normalizedOptionsAndNotes.notes;
  const options = normalizedOptionsAndNotes.options;
  const items = split.foodItems;

  if (!dietSectionHasMealFood(items) && options.length === 0) return null;

  return {
    ...section,
    items,
    notes,
    options
  };
}


function dietLineLooksLikeRealFoodEntry(line) {
  const normalized = normalizeDietToken(line);

  if (!normalized) return false;
  if (isDietFoodStart(line)) return true;

  return isDietAlternativeLine(line) && /\d+[,.]?\d*\s*(G|GR|KG|ML|L|KCAL|CAL)\b/.test(normalized);
}

function dietLineLooksLikeDetachedMealNoteFragment(line) {
  const normalized = normalizeDietToken(line);

  if (!normalized) return false;
  if (dietLineLooksLikeRealFoodEntry(line)) return false;

  const noteFragments = [
    "SE ",
    "SE COLAZIONE",
    "COLAZIONE 1",
    "COLAZIONE 2",
    "COLAZIONE)",
    "NEL PASTO POST",
    "PASTO POST ALLENAMENTO",
    "NEI GIORNI",
    "GIORNI DI ALLENAMENTO",
    "GIORNI DI RIPOSO",
    "PORZIONI DI FRUTTA",
    "PORZIONE DI FRUTTA",
    "PRANZO E CENA",
    "CENA RIDURRE",
    "RIDURRE OLIO",
    "OLIO A PRANZO",
    "OLIO A",
    "GR DI",
    "VERDURE MAX",
    "OMELETTE",
    "CUOCERE",
    "MUFFIN",
    "ERITRITOLO",
    "LIEVITO",
    "POSSIBILE SOSTITUIRE",
    "AGGIUNGERE"
  ];

  return noteFragments.some((fragment) => normalized.startsWith(fragment) || normalized.includes(fragment));
}

function mealHasVisibleNotes(meal) {
  const notes = Array.isArray(meal?.notes)
    ? meal.notes
    : meal?.notes
    ? [meal.notes]
    : [];

  return notes.map(cleanDietPdfLine).filter(Boolean).length > 0;
}

function mergeDietDetachedNoteMeals(sections = [], warnings = []) {
  const merged = [];

  (sections || []).forEach((section) => {
    if (!section) return;

    const items = Array.isArray(section.items)
      ? section.items.map(cleanDietPdfLine).filter(Boolean)
      : [];
    const options = Array.isArray(section.options) ? section.options.filter(Boolean) : [];
    const notes = Array.isArray(section.notes)
      ? section.notes.map(cleanDietPdfLine).filter(Boolean)
      : section.notes
      ? [cleanDietPdfLine(section.notes)].filter(Boolean)
      : [];
    const hasRealFood = items.some(dietLineLooksLikeRealFoodEntry);
    const allItemsAreDetachedNotes =
      items.length > 0 && items.every(dietLineLooksLikeDetachedMealNoteFragment);
    const previous = merged[merged.length - 1];

    // Se il PDF spezza una nota su più righe, alcune righe possono essere scambiate
    // per un nuovo pasto solo perché contengono parole come COLAZIONE, PRANZO o CENA.
    // In quel caso non devono diventare card: vanno riattaccate alla nota del pasto precedente.
    if (
      previous &&
      mealHasVisibleNotes(previous) &&
      options.length === 0 &&
      notes.length === 0 &&
      !hasRealFood &&
      allItemsAreDetachedNotes
    ) {
      previous.notes = compactDietMealNoteLines([
        ...(Array.isArray(previous.notes) ? previous.notes : previous.notes ? [previous.notes] : []),
        ...items
      ]);
      warnings.push(`Riga di nota riagganciata al pasto precedente: ${items.join(" ")}`);
      return;
    }

    merged.push({
      ...section,
      items,
      notes,
      options
    });
  });

  return merged;
}


function trimSundayMealsAfterDietTail(dayName, meals = [], warnings = []) {
  const cleanDay = canonicalDietDayName(dayName || "");

  if (normalizeDietToken(cleanDay) !== normalizeDietToken("Domenica")) {
    return meals;
  }

  const normalizedNames = (meals || []).map((meal) =>
    normalizeDietToken(meal?.name || meal?.title || "")
  );
  const preNannaIndex = normalizedNames.findIndex((name) => name.startsWith("PRE NANNA"));

  if (preNannaIndex >= 0 && preNannaIndex < meals.length - 1) {
    warnings.push("Contenuto dopo Pre nanna di Domenica escluso: probabile tabella o banca alimenti successiva al piano.");
    return meals.slice(0, preNannaIndex + 1);
  }

  const cenaIndex = normalizedNames.findIndex((name) => name.startsWith("CENA"));
  const restartAfterCena = cenaIndex >= 0 && normalizedNames
    .slice(cenaIndex + 1)
    .some((name) =>
      name.startsWith("COLAZIONE") ||
      name.startsWith("PRANZO") ||
      name.startsWith("SPUNTINO") ||
      name.startsWith("MERENDA")
    );

  if (restartAfterCena) {
    warnings.push("Contenuto dopo Cena di Domenica escluso: probabile tabella successiva al piano settimanale.");
    return meals.slice(0, cenaIndex + 1);
  }

  return meals;
}

function sanitizeExtractedDietForMeals(parsed) {
  if (!parsed || typeof parsed !== "object") return parsed;

  const cloned = { ...parsed };
  const hiddenWarnings = [];

  const days = Array.isArray(cloned.days) ? cloned.days : [];
  const normalizedDays = mergeDuplicateDietDays(
    days
      .map((day) => {
        const sections = day.meals || day.sections || [];
        const cleanSections = sections
          .map((section) => normalizeDietMealSection(section))
          .filter(Boolean);
        const noteSafeSections = mergeDietDetachedNoteMeals(cleanSections, hiddenWarnings);

        const cleanDayName = canonicalDietDayName(day.day || day.title || "");
        const visibleSections = trimSundayMealsAfterDietTail(
          cleanDayName || day.day || day.title,
          noteSafeSections,
          hiddenWarnings
        );

        return {
          ...day,
          day: cleanDayName || day.day || day.title,
          title: cleanDayName || day.title || day.day,
          meals: visibleSections,
          sections: visibleSections
        };
      })
      .filter((day) => (day.meals || day.sections || []).length > 0)
  );
  cloned.days = Array.from(normalizedDays || []);
  hiddenWarnings.push(...(normalizedDays?.warnings || []));

  if (cloned.days.length > 0) {
    const usesShiftContainers = cloned.days.some((day) =>
      day.containerType === "shift" || isDietShiftContainer(day.day || day.title || "")
    );
    cloned.containerMode = usesShiftContainers ? "shifts" : "days";
  }

  const optionGroups = Array.isArray(cloned.optionGroups) ? cloned.optionGroups : [];
  cloned.optionGroups = optionGroups
    .map((group) => {
      const title = group.meal || group.title || "";
      if (isDietNonMealHeading(title)) {
        hiddenWarnings.push(`Sezione non pasto esclusa: ${title}`);
        return null;
      }

      const cleanOptions = (group.options || [])
        .map((option) => normalizeDietMealSection(option))
        .filter(Boolean);

      if (cleanOptions.length === 0) return null;

      return {
        ...group,
        options: cleanOptions
      };
    })
    .filter(Boolean);

  cloned.warnings = [
    ...(Array.isArray(cloned.warnings) ? cloned.warnings : []),
    ...hiddenWarnings
  ].filter(Boolean);

  return cloned;
}

function detectDietGenericHeading(line) {
  const clean = cleanDietPdfLine(line);

  if (!clean) return null;
  if (lineLooksLikeDietWeeklyMatrixHeader(clean)) return null;
  if (clean.length > 72) return null;
  if (isDietNonMealHeading(clean)) return null;
  if (isDietFoodStart(clean) || isDietAlternativeLine(clean) || isDietNoteLine(clean)) return null;
  if (/\d+\s*(g|gr|kg|ml|l)\b/i.test(clean)) return null;

  const base = findDietSectionBase(clean);

  if (!base) return null;

  return {
    base,
    title: clean
  };
}

function detectDietDayLine(line) {
  const normalized = normalizeDietToken(line);
  return DIET_DAY_NAMES.find((day) => normalizeDietToken(day) === normalized) || null;
}

function detectDietShiftLine(line) {
  const normalized = normalizeDietToken(line);
  if (!normalized) return null;

  const match = normalized.match(
    /^TURNO(?:\s+DI)?\s+(MATTINA|POMERIGGIO|SERA|NOTTE|SMONTO)(?:\s+ALIMENTI)?$/
  );

  if (!match) return null;

  return (
    DIET_SHIFT_CONTAINERS.find((shift) => shift.token === match[1])?.label ||
    `Turno ${match[1].toLowerCase()}`
  );
}

function detectDietPlanContainerLine(line) {
  return detectDietDayLine(line) || detectDietShiftLine(line);
}

function isDietShiftContainer(value) {
  return Boolean(detectDietShiftLine(value));
}

function countDietDayNamesInLine(line) {
  const normalized = normalizeDietToken(line);
  if (!normalized) return 0;

  return DIET_DAY_NAMES.reduce((sum, day) => {
    const token = normalizeDietToken(day);
    const pattern = new RegExp(`(^|\\s)${token}(?=\\s|$)`, "i");
    return sum + (pattern.test(normalized) ? 1 : 0);
  }, 0);
}

function lineLooksLikeDietWeeklyMatrixHeader(line) {
  return countDietDayNamesInLine(line) >= 3;
}

function countUniqueDietDayNames(lines = []) {
  const found = new Set();

  (lines || []).forEach((line) => {
    const normalized = normalizeDietToken(line);
    if (!normalized) return;

    DIET_DAY_NAMES.forEach((day) => {
      const token = normalizeDietToken(day);
      const pattern = new RegExp(`(^|\\s)${token}(?=\\s|$)`, "i");
      if (pattern.test(normalized)) found.add(token);
    });
  });

  return found.size;
}

function countUniqueDietShiftNames(lines = []) {
  const found = new Set();

  (lines || []).forEach((line) => {
    const shift = detectDietShiftLine(line);
    if (shift) found.add(normalizeDietToken(shift));
  });

  return found.size;
}

function canonicalDietDayName(value) {
  const normalized = normalizeDietToken(value);
  if (!normalized) return "";

  return (
    DIET_DAY_NAMES.find((day) => normalizeDietToken(day) === normalized) ||
    detectDietShiftLine(value) ||
    cleanDietPdfLine(value)
  );
}

function mergeDuplicateDietDays(days = []) {
  const normalizedDays = [];
  const warnings = [];

  (days || []).forEach((day) => {
    if (!day) return;

    const rawLabel = day.day || day.title || "";
    const label = canonicalDietDayName(rawLabel) || rawLabel;
    const key = normalizeDietToken(label || rawLabel);
    const meals = Array.isArray(day.meals || day.sections)
      ? (day.meals || day.sections).filter(Boolean)
      : [];

    if (!key || meals.length === 0) return;

    const previous = normalizedDays[normalizedDays.length - 1];
    const previousKey = previous ? normalizeDietToken(previous.day || previous.title || "") : "";

    // Uniamo solo blocchi consecutivi dello stesso giorno: tipico caso di pagina spezzata.
    // Non uniamo mai un Lunedì trovato dopo Martedì/Mercoledì, perché il contenuto deve
    // finire appena inizia il giorno successivo. Questo evita di trascinare pasti nel giorno sbagliato.
    if (previous && previousKey === key) {
      const previousMeals = Array.isArray(previous.meals || previous.sections)
        ? previous.meals || previous.sections
        : [];
      const combinedMeals = [...previousMeals, ...meals];
      previous.meals = combinedMeals;
      previous.sections = combinedMeals;
      return;
    }

    if (normalizedDays.some((item) => normalizeDietToken(item.day || item.title || "") === key)) {
      warnings.push(`Giorno ripetuto non consecutivo mantenuto separato per non mischiare i pasti: ${label}.`);
    }

    normalizedDays.push({
      ...day,
      day: label,
      title: label || day.title || rawLabel,
      meals: [...meals],
      sections: [...meals]
    });
  });

  normalizedDays.warnings = warnings;
  return normalizedDays;
}

function countDietDailyMeals(extractedDiet) {
  const days = Array.isArray(extractedDiet?.days) ? extractedDiet.days : [];

  return days.reduce(
    (sum, day) => sum + ((day.meals || day.sections || []).length || 0),
    0
  );
}

function countDietOptionCards(extractedDiet) {
  const optionGroups = Array.isArray(extractedDiet?.optionGroups)
    ? extractedDiet.optionGroups
    : [];

  return optionGroups.reduce(
    (sum, group) => sum + ((group.options || []).length || 0),
    0
  );
}

function detectStrictDailyMealHeading(line) {
  const clean = cleanDietPdfLine(line);
  const normalized = normalizeDietToken(clean);

  if (!normalized) return null;

  const strictMeals = [
    "COLAZIONE",
    "PRANZO",
    "MERENDA",
    "SPUNTINO",
    "PRE WORKOUT",
    "POST WORKOUT",
    "INTRA WORKOUT",
    "PRE NANNA",
    "CENA",
    "FRUTTA"
  ];

  const exact = strictMeals.find((meal) => normalized === meal);
  if (exact) return dietMealLabel(exact);

  // Compatibilità con piani che inseriscono il contesto direttamente nel titolo
  // del pasto, ad esempio "COLAZIONE TURNO MATTINA" o "COLAZIONE DOPO NOTTE".
  // Nei PDF con intestazione autonoma "TURNO ... - alimenti", invece, il turno
  // viene gestito come contenitore principale e il pasto resta semplicemente Colazione.
  const contextualMeal = normalized.match(
    /^(COLAZIONE|PRANZO|MERENDA|SPUNTINO|PRE WORKOUT|POST WORKOUT|INTRA WORKOUT|PRE NANNA|CENA|FRUTTA)\s+(DOPO NOTTE|(?:TURNO\s+)?(?:MATTINA|POMERIGGIO|SERA|NOTTE|SMONTO))$/
  );

  if (contextualMeal) {
    return `${dietMealLabel(contextualMeal[1])} ${contextualMeal[2].toLowerCase()}`.trim();
  }

  const numbered = normalized.match(
    /^(COLAZIONE|PRANZO|MERENDA|SPUNTINO|PRE WORKOUT|POST WORKOUT|INTRA WORKOUT|PRE NANNA|CENA|FRUTTA)\s+\d+$/
  );

  return numbered ? dietMealLabel(numbered[1]) : null;
}

function detectDailyMealHeading(line) {
  // In modalità giornaliera il titolo del pasto deve essere un'intestazione reale.
  // Frasi come "COLAZIONE 1 NEL PASTO POST ALLENAMENTO" o
  // "PRANZO E CENA RIDURRE OLIO" sono note, non nuovi pasti.
  return detectStrictDailyMealHeading(line);
}

function detectOptionMealHeading(line) {
  return detectDietGenericHeading(line);
}

function detectDietOptionMarker(line) {
  const clean = cleanDietPdfLine(line);
  const normalized = normalizeDietToken(clean);

  // Sono opzioni solo le intestazioni reali "Opzione" oppure "Opzione 1/2/3".
  // Frasi come "OPZIONE PER OMELETTE" sono note al pasto, non nuove opzioni.
  const numbered = clean.match(/^Opzione\s*(\d+)\s*[:\-–—]?\s*$/i);
  if (numbered) return `Opzione ${Number(numbered[1])}`;
  if (normalized === "OPZIONE") return clean;

  return null;
}

function compactDietItems(lines = []) {
  const ignoredStarts = [
    "PIANO ALIMENTARE",
    "ALLENAMENTO",
    "TM FIT",
    "TMFIT",
    "LISTA GIORNALIERA",
    "WEEK 1 - ALIMENTI"
  ];

  return lines
    .map(cleanDietPdfLine)
    .filter(Boolean)
    .filter((line) => {
      const normalized = normalizeDietToken(line);
      if (lineLooksLikeDietWeeklyMatrixHeader(line)) return false;
      if (isDietNonMealHeading(line)) return false;
      return !ignoredStarts.some((start) => normalized.startsWith(start));
    })
    .slice(0, 80);
}

function pushDietMeal(target, meal) {
  if (!meal) return;

  const compactItems = compactDietItems(meal.items || []);
  const split = splitDietItemsAndMealNotes(compactItems);
  const items = split.foodItems;
  const existingNotes = Array.isArray(meal.notes)
    ? meal.notes.map(cleanDietPdfLine).filter(Boolean)
    : meal.notes
    ? [cleanDietPdfLine(meal.notes)].filter(Boolean)
    : [];
  // Se il PDF ha "Note al pasto" in mezzo alle righe, tutto ciò che segue
  // viene separato dagli alimenti e messo nel box Note al pasto.
  const notes = compactDietMealNoteLines([
    ...existingNotes,
    ...split.notes
  ]);
  const options = Array.isArray(meal.options)
    ? meal.options
        .map((option) => normalizeDietMealSection(option))
        .filter(Boolean)
    : [];

  if (items.length === 0 && options.length === 0) return;
  if (isDietNonMealHeading(meal.name || meal.title || "")) return;
  if (!dietSectionHasMealFood(items) && options.length === 0) return;

  target.push({
    name: meal.name,
    title: meal.title || meal.name,
    items,
    notes,
    options
  });
}

function cutDietLinesForDaily(lines) {
  const startIndex = lines.findIndex((line) =>
    normalizeDietToken(line).startsWith("LISTA GIORNALIERA")
  );
  const safeStart = startIndex >= 0 ? startIndex + 1 : 0;

  const nextListIndex = lines.findIndex((line, index) => {
    if (index <= safeStart + 20) return false;
    return normalizeDietToken(line).startsWith("LISTA GIORNALIERA");
  });

  return lines.slice(safeStart, nextListIndex > safeStart ? nextListIndex : undefined);
}

// Isola le opzioni alimentari da eventuali giornate speciali successive
// (es. VENERDI con colazione, pranzo, merenda, prepartita e cena propri).
function findDietOptionsSpecialDayStart(lines = [], safeStart = 0) {
  let optionMarkers = 0;
  let hasMealHeader = false;

  for (let index = safeStart; index < lines.length; index += 1) {
    const line = cleanDietPdfLine(lines[index]);
    if (detectOptionMealHeading(line)) hasMealHeader = true;
    if (detectDietOptionMarker(line)) optionMarkers += 1;
    const day = detectDietDayLine(line);
    if (!day || !hasMealHeader || optionMarkers < 2) continue;

    // Non interrompere le opzioni per una semplice menzione del giorno
    // in una nota: occorrono almeno due nuovi pasti con quantità reali.
    const upcoming = lines.slice(index + 1, index + 32);
    const specialAnchors = upcoming.filter((item) =>
      isDietFoodStart(item) && dietSpecialMealLabel(item)
    );
    if (specialAnchors.length >= 2) return index;
  }
  return -1;
}

function cutDietLinesForOptions(lines) {
  const weekStart = lines.findIndex((line) =>
    normalizeDietToken(line).startsWith("WEEK 1 - ALIMENTI")
  );
  const safeStart = weekStart >= 0 ? weekStart + 1 : 0;

  const tailIndex = lines.findIndex((line, index) => {
    if (index <= safeStart + 20) return false;
    return normalizeDietToken(line) === "WEEK 1" || normalizeDietToken(line) === "ALTRO";
  });
  const specialDayStart = findDietOptionsSpecialDayStart(lines, safeStart);
  const stops = [tailIndex, specialDayStart].filter((index) => index > safeStart);
  return lines.slice(safeStart, stops.length ? Math.min(...stops) : undefined);
}

// Le annotazioni tra parentesi nei piani SIFA indicano il pasto speciale;
// non sono nuove opzioni numerate e non devono finire nelle note dell'ultimo spuntino.
function dietSpecialMealLabel(line) {
  const value = cleanDietPdfLine(line);
  const annotations = [...value.matchAll(/\(([^)]{1,90})\)/g)].map((match) =>
    normalizeDietToken(match[1])
  );
  for (const annotation of annotations) {
    if (/^COLAZIONE\b/.test(annotation)) return "Colazione";
    if (/^PRANZO\b/.test(annotation)) return "Pranzo";
    if (/^MERENDA\b/.test(annotation)) return "Merenda";
    if (/^PREPARTITA\b/.test(annotation)) return "Prepartita";
    if (/^CENA\b/.test(annotation)) return "Cena post-partita";
  }
  return "";
}

function parseDietSpecialDaysAfterOptions(lines = [], sourceName = "") {
  const firstDayIndex = findDietOptionsSpecialDayStart(lines);
  if (firstDayIndex < 0) return [];
  const days = [];
  let currentDay = null;
  let currentMeal = null;

  function pushMeal() {
    if (!currentMeal || !currentDay) return;
    const items = compactDietItems(currentMeal.items || []);
    if (dietSectionHasMealFood(items)) currentDay.meals.push({
      name: currentMeal.name, title: currentMeal.name, items, notes: [], options: []
    });
    currentMeal = null;
  }
  function pushDay() {
    pushMeal();
    if (currentDay?.meals?.length) {
      currentDay.sections = currentDay.meals;
      days.push(currentDay);
    }
    currentDay = null;
  }

  for (let index = firstDayIndex; index < lines.length; index += 1) {
    const line = cleanDietPdfLine(lines[index]);
    if (!line) continue;
    if (index > firstDayIndex && isDietDailyTailStopLine(line)) break;
    const dayName = detectDietDayLine(line);
    if (dayName) {
      pushDay();
      currentDay = { day: dayName, title: dayName, meals: [], sourceName };
      continue;
    }
    if (!currentDay) continue;
    const label = dietSpecialMealLabel(line);
    if (label && isDietFoodStart(line)) {
      pushMeal();
      currentMeal = { name: label, items: [] };
    }
    if (currentMeal && (isDietFoodStart(line) || isDietAlternativeLine(line))) {
      currentMeal.items.push(line);
    }
  }
  pushDay();
  return days;
}

const DIET_MEAL_RAW_PATTERN =
  "COLAZIONE|PRANZO|MERENDA|SPUNTINO|PRE[-\\s]*WORKOUT|POST[-\\s]*WORKOUT|INTRA[-\\s]*WORKOUT|PRE[-\\s]*NANNA|CENA|PASTO[-\\s]*LIBERO";

const DIET_MEAL_LOOKAHEAD_RAW_PATTERN =
  "COLAZIONE|PRANZO|MERENDA|SPUNTINO|PRE[-\\s]*WORKOUT|POST[-\\s]*WORKOUT|INTRA[-\\s]*WORKOUT|PRE[-\\s]*NANNA|CENA|PASTO[-\\s]*LIBERO";

function splitDietEmbeddedParserLine(line) {
  const clean = cleanDietPdfLine(line);
  if (!clean) return [];

  // Alcuni PDF riportano intestazione e primo alimento sulla stessa riga:
  // "Opzione 2 20g proteine ..." deve diventare due righe logiche.
  const numberedOptionWithFood = clean.match(
    /^(Opzione\s*\d+)\s*(?:[:\-–—]\s*)?(\d+[,.]?\d*\s*(?:g|gr|kg|ml|l|kcal|cal)\b.*)$/i
  );
  if (numberedOptionWithFood) {
    return [cleanDietPdfLine(numberedOptionWithFood[1]), cleanDietPdfLine(numberedOptionWithFood[2])];
  }

  const dayPattern = DIET_DAY_NAMES.map(escapeDietRegex).join("|");
  const mealPattern = DIET_MEAL_RAW_PATTERN;

  let prepared = clean
    .replace(/\s+/g, " ")
    // Un nome di giorno dentro una frase NON è mai un nuovo giorno.
    // I giorni vengono riconosciuti soltanto come intestazioni autonome oppure a inizio riga.
    // Così frasi come "se sabato cena..." o "domenica pranzo..." restano nell’opzione/pasto.
    // Non separiamo MAI un giorno solo perché compare come ultimo token di una riga.
    // Nei PDF SIFA una frase può andare a capo proprio dopo parole come "sabato"
    // (es. "... pane di grano duro (se sabato"), e in quel caso il giorno è testo del pasto.
    // Giorno + pasto all'inizio della riga: stessa protezione contro frasi come
    // "sabato cena abbondante...".
    .replace(
      new RegExp(
        `(^|\\n)\\s*(${dayPattern})\\s+(${mealPattern})(?=$|\\s+(?:\\d|OPZIONE\\b|NOTE?\\b))`,
        "gi"
      ),
      "$1$2\n$3"
    )
    // Non separiamo più ogni parola-pasto quando compare dentro una frase.
    // Esempi come "SE COLAZIONE 1..." o "PRANZO E CENA RIDURRE..."
    // sono note al pasto e non devono creare nuove card.
    .replace(new RegExp(`\\b(${mealPattern})(?=\\d)`, "gi"), "$1\n")
    .replace(/([a-zà-ÿ0-9\)])\s*(Opzione\s+\d+)/gi, "$1\n$2")
    .replace(/([a-zà-ÿ0-9\)])\s*(Note\s*al\s*pasto)/gi, "$1\n$2")
    .replace(/([a-zà-ÿ0-9\)])\s*(Nota\s*al\s*pasto)/gi, "$1\n$2")
    .replace(/\b(Note|Nota)\s*al\s*pasto\s*[:\-–—]?\s*/gi, "Note al pasto ")
    .replace(new RegExp(`(Note\\s+al\\s+pasto)(?=\\s*(${DIET_MEAL_LOOKAHEAD_RAW_PATTERN}|Opzione\\s+\\d+|${dayPattern})\\b)`, "gi"), "$1\n")
    .replace(new RegExp(`((?:${DIET_MEAL_RAW_PATTERN})\\s+\\d+\\s*[-:][^0-9]{2,48})\\s+(?=\\d+[,.]?\\d*\\s*(?:g|gr|kg|ml|l)\\b)`, "gi"), "$1\n");

  return prepared
    .split(/\n+/)
    .map(cleanDietPdfLine)
    .filter(Boolean);
}

function mergeSplitDietMealNoteHeadings(lines = []) {
  const merged = [];

  for (let index = 0; index < lines.length; index += 1) {
    const current = cleanDietPdfLine(lines[index]);
    const next = cleanDietPdfLine(lines[index + 1]);
    const normalizedCurrent = normalizeDietToken(current);
    const normalizedNext = normalizeDietToken(next);

    if (normalizedCurrent === "NOTE" && normalizedNext.startsWith("AL PASTO")) {
      const rest = next.replace(/^al\s+pasto\s*/i, "").trim();
      merged.push(rest ? `Note al pasto ${rest}` : "Note al pasto");
      index += 1;
      continue;
    }

    merged.push(current);
  }

  return merged.filter(Boolean);
}

function mergeDietParentheticalContinuations(lines = []) {
  const merged = [];
  let buffer = "";
  let depth = 0;
  let bufferedLines = 0;

  function parenDelta(value) {
    const clean = String(value || "");
    return (clean.match(/\(/g) || []).length - (clean.match(/\)/g) || []).length;
  }

  function flushBuffer() {
    if (buffer) merged.push(cleanDietPdfLine(buffer));
    buffer = "";
    depth = 0;
    bufferedLines = 0;
  }

  (lines || []).forEach((rawLine) => {
    const clean = cleanDietPdfLine(rawLine);
    if (!clean) return;

    if (buffer) {
      buffer = cleanDietPdfLine(`${buffer} ${clean}`);
      depth += parenDelta(clean);
      bufferedLines += 1;

      // Le parentesi dei PDF SIFA possono essere spezzate su più item/righe da PDF.js.
      // Ricomponiamo il testo PRIMA di cercare intestazioni come Sabato o Cena, così
      // nessuna parola interna a una nota/opzione può diventare un giorno o un pasto.
      if (depth <= 0 || bufferedLines >= 4) flushBuffer();
      return;
    }

    const delta = parenDelta(clean);
    const canStartContinuation =
      delta > 0 &&
      clean.includes("(") &&
      (isDietFoodStart(clean) || isDietAlternativeLine(clean));

    if (canStartContinuation) {
      buffer = clean;
      depth = delta;
      bufferedLines = 1;
      return;
    }

    merged.push(clean);
  });

  flushBuffer();
  return merged.filter(Boolean);
}

function expandDietLinesForParsing(lines = [], mode = "daily") {
  const expanded = [];
  const preparedLines = mergeDietParentheticalContinuations(
    mergeSplitDietMealNoteHeadings(
      lines.flatMap((line) => splitDietEmbeddedParserLine(line))
    )
  );

  // Conserviamo il contesto delle parentesi anche quando il PDF manda a capo una frase.
  // Dentro una parentesi i nomi dei giorni e dei pasti sono testo, non intestazioni.
  let parenthesisDepth = 0;
  const contextualLines = preparedLines.map((line) => {
    const clean = cleanDietPdfLine(line);
    const startsInsideParenthesis = parenthesisDepth > 0;
    const opens = (clean.match(/\(/g) || []).length;
    const closes = (clean.match(/\)/g) || []).length;
    parenthesisDepth = Math.max(0, parenthesisDepth + opens - closes);
    return { line: clean, startsInsideParenthesis };
  });

  contextualLines.forEach(({ line, startsInsideParenthesis }) => {
    const clean = cleanDietPdfLine(line);
    if (!clean) return;

    if (startsInsideParenthesis) {
      expanded.push(clean);
      return;
    }

    const normalized = normalizeDietToken(clean);
    let handled = false;

    const shiftContainer = detectDietShiftLine(clean);

    if (shiftContainer) {
      expanded.push(shiftContainer);
      return;
    }

    DIET_DAY_NAMES.forEach((day) => {
      if (handled) return;

      const dayToken = normalizeDietToken(day);
      if (normalized === dayToken) {
        expanded.push(day);
        handled = true;
        return;
      }

      if (normalized.startsWith(`${dayToken} `)) {
        const rest = clean.slice(day.length).trim();
        const normalizedRest = normalizeDietToken(rest);
        const embeddedMealMatch = normalizedRest.match(
          new RegExp(`^(${DIET_MEAL_RAW_PATTERN})(?:\\s+(.+))?$`, "i")
        );
        const embeddedMealRest = cleanDietPdfLine(embeddedMealMatch?.[2] || "");
        const startsWithMealHeading = Boolean(
          embeddedMealMatch &&
            (
              !embeddedMealRest ||
              isDietFoodStart(embeddedMealRest) ||
              Boolean(detectDietOptionMarker(embeddedMealRest)) ||
              extractDietMealNoteIntro(embeddedMealRest) !== null
            )
        );

        // Non trasformare in intestazione frasi come
        // "sabato cena abbondante 50 gr pane)": qui Sabato è parte del testo del pasto.
        if (startsWithMealHeading) {
          expanded.push(day);
          if (rest) expanded.push(...splitDietEmbeddedParserLine(rest));
          handled = true;
        }
      }
    });

    if (handled) return;

    const headingBase = DIET_SECTION_BASES
      .slice()
      .sort((a, b) => b.length - a.length)
      .find((meal) => normalized.startsWith(`${normalizeDietToken(meal)} `));

    if (headingBase) {
      const rest = clean.slice(headingBase.length).trim();

      if (rest && isDietFoodStart(rest)) {
        expanded.push(dietMealLabel(headingBase));
        expanded.push(rest);
        return;
      }
    }

    const dynamicHeading = normalized.match(
      /^(COLAZIONE|PRANZO|MERENDA|SPUNTINO|PRE WORKOUT|POST WORKOUT|INTRA WORKOUT|PRE NANNA|CENA|FRUTTA)(?:\s+\d+)?\s+(.+)$/
    );

    if (dynamicHeading && isDietFoodStart(dynamicHeading[2])) {
      expanded.push(dietMealLabel(dynamicHeading[1]));
      expanded.push(clean.slice(clean.toUpperCase().indexOf(dynamicHeading[2])).trim());
      return;
    }

    expanded.push(clean);
  });

  return mergeSplitDietMealNoteHeadings(expanded);
}

function extractionHasCards(extractedDiet) {
  if (!extractedDiet) return false;

  const hasDailyCards =
    Array.isArray(extractedDiet.days) && extractedDiet.days.length > 0;
  const hasOptionCards =
    Array.isArray(extractedDiet.optionGroups) &&
    extractedDiet.optionGroups.length > 0;

  return hasDailyCards || hasOptionCards;
}

function parseDailyDietLines(lines, sourceName) {
  const scopedLines = expandDietLinesForParsing(cutDietLinesForDaily(lines), "daily");
  const days = [];
  let currentDay = null;
  let currentMeal = null;
  let currentMealOption = null;
  let readingMealNotes = false;
  let pendingInlineDayFragment = false;

  function dietDayPosition(value) {
    const normalized = normalizeDietToken(value);
    return DIET_DAY_NAMES.findIndex((day) => normalizeDietToken(day) === normalized);
  }

  function currentMealIsEndOfDay() {
    const normalized = normalizeDietToken(currentMeal?.name || currentMeal?.title || "");
    return (
      normalized.startsWith("CENA") ||
      normalized.startsWith("PRE NANNA") ||
      normalized.startsWith("PASTO LIBERO")
    );
  }

  function nextMeaningfulLine(index) {
    for (let nextIndex = index + 1; nextIndex < scopedLines.length; nextIndex += 1) {
      const candidate = cleanDietPdfLine(scopedLines[nextIndex]);
      if (candidate) return candidate;
    }
    return "";
  }

  function isRealDayHeader(dayName, lineIndex) {
    if (!dayName) return false;

    const nextLine = nextMeaningfulLine(lineIndex);
    const nextMeal = detectStrictDailyMealHeading(nextLine);

    // Un giorno del piano deve essere seguito da una vera intestazione di pasto.
    // Una parola "sabato/domenica/..." isolata dentro una frase non soddisfa
    // questa condizione e resta nel testo del pasto.
    if (!nextMeal) return false;

    if (!currentDay || isDietShiftContainer(currentDay?.day || currentDay?.title || "")) {
      return true;
    }

    const currentPosition = dietDayPosition(currentDay?.day || currentDay?.title || "");
    const candidatePosition = dietDayPosition(dayName);

    // Dopo l'avvio del piano accettiamo solo il giorno cronologicamente successivo
    // e solo dopo un vero pasto di chiusura giornata. Questo impedisce che parole
    // come "sabato" dentro un'opzione di Domenica diventino un nuovo giorno.
    return (
      currentPosition >= 0 &&
      candidatePosition === currentPosition + 1 &&
      currentMealIsEndOfDay()
    );
  }

  function activeDailyMealTarget() {
    return currentMealOption || currentMeal;
  }

  function activeDailyMealNoteTarget() {
    // "Note al pasto" appartiene al pasto corrente e resta lì fino al prossimo
    // pasto reale. Non deve mai trasformarsi in una nuova opzione solo perché
    // dentro la frase compare "Opzione", "Colazione", "Pranzo" o "Cena".
    return currentMeal;
  }

  function startMealOption(title) {
    if (!currentMeal) return;

    const cleanTitle = cleanDietPdfLine(title) || `Opzione ${(currentMeal.options || []).length + 1}`;
    currentMeal.options = Array.isArray(currentMeal.options) ? currentMeal.options : [];
    currentMealOption = {
      name: cleanTitle,
      title: cleanTitle,
      items: [],
      notes: []
    };
    currentMeal.options.push(currentMealOption);
    readingMealNotes = false;
  }

  function addCurrentMealNote(line) {
    const target = activeDailyMealNoteTarget();
    if (!target) return;

    const clean = cleanDietPdfLine(line);
    if (!clean) return;

    target.notes = Array.isArray(target.notes) ? target.notes : [];
    target.notes.push(clean);
  }

  function addCurrentMealItem(line) {
    const target = activeDailyMealTarget();
    if (!target) return;

    const clean = cleanDietPdfLine(line);
    if (!clean) return;

    target.items = Array.isArray(target.items) ? target.items : [];
    target.items.push(clean);
  }

  function appendCurrentMealItemFragment(line) {
    const target = activeDailyMealTarget();
    if (!target) return;

    const clean = cleanDietPdfLine(line);
    if (!clean) return;

    target.items = Array.isArray(target.items) ? target.items : [];

    if (target.items.length === 0) {
      target.items.push(clean);
      return;
    }

    const lastIndex = target.items.length - 1;
    target.items[lastIndex] = cleanDietPdfLine(`${target.items[lastIndex]} ${clean}`);
  }

  let stopParsingDaily = false;

  scopedLines.forEach((line, lineIndex) => {
    if (stopParsingDaily) return;

    if (shouldStopDailyDietAtPlanTail(currentDay, currentMeal, line)) {
      if (currentDay) {
        pushDietMeal(currentDay.meals, currentMeal);
        if ((currentDay.meals || []).length > 0) {
          days.push(currentDay);
        }
      }

      currentDay = null;
      currentMeal = null;
      currentMealOption = null;
      readingMealNotes = false;
      stopParsingDaily = true;
      return;
    }

    if (lineLooksLikeDietWeeklyMatrixHeader(line)) {
      return;
    }

    const shiftContainerName = detectDietShiftLine(line);
    const dayCandidate = detectDietDayLine(line);
    const acceptedDayName =
      dayCandidate && isRealDayHeader(dayCandidate, lineIndex) ? dayCandidate : null;
    const containerName = shiftContainerName || acceptedDayName;

    // Se PDF.js ha spezzato una frase proprio sul nome di un giorno
    // (es. "... (se" / "sabato" / "cena abbondante ...)"), quel token NON è
    // un'intestazione: viene ricucito alla riga alimentare precedente.
    if (dayCandidate && !acceptedDayName && !shiftContainerName && currentMeal) {
      appendCurrentMealItemFragment(line);
      pendingInlineDayFragment = true;
      return;
    }

    if (containerName) {
      pendingInlineDayFragment = false;
      if (currentDay) {
        pushDietMeal(currentDay.meals, currentMeal);
        days.push(currentDay);
      }

      currentDay = {
        day: containerName,
        title: containerName,
        containerType: isDietShiftContainer(containerName) ? "shift" : "day",
        meals: []
      };
      currentMeal = null;
      currentMealOption = null;
      readingMealNotes = false;
      return;
    }

    if (!currentDay) return;

    if (pendingInlineDayFragment) {
      const strictMealAfterFragment = detectDailyMealHeading(line);
      const nextDayAfterFragment = detectDietDayLine(line);
      const shiftAfterFragment = detectDietShiftLine(line);
      const optionAfterFragment = detectDietOptionMarker(line);
      const noteAfterFragment = extractDietMealNoteIntro(line);

      if (
        !strictMealAfterFragment &&
        !nextDayAfterFragment &&
        !shiftAfterFragment &&
        !optionAfterFragment &&
        noteAfterFragment === null
      ) {
        appendCurrentMealItemFragment(line);
        pendingInlineDayFragment = false;
        return;
      }

      pendingInlineDayFragment = false;
    }

    const optionMarker = detectDietOptionMarker(line);

    if (readingMealNotes && currentMeal) {
      const strictMealName = detectDailyMealHeading(line);
      // Una nuova opzione reale puo' iniziare anche dopo una nota relativa
      // all'opzione precedente. Richiediamo una intestazione autonoma numerata
      // seguita da un alimento con grammatura per non spezzare note discorsive.
      const cleanLine = cleanDietPdfLine(line);
      const isNumberedOptionHeading = Boolean(
        optionMarker && /^opzione\s+\d+\s*[:\-–—]?\s*$/i.test(cleanLine)
      );
      if (isNumberedOptionHeading && dietLineLooksLikeRealFoodEntry(nextMeaningfulLine(lineIndex))) {
        startMealOption(optionMarker);
        return;
      }
      const inlineOption = cleanLine.match(
        /^opzione\s*(\d+)\s*[:\-–—]?\s*(\d+[,.]?\d*\s*(?:g|gr|kg|ml|l|kcal|cal)\b.*)$/i
      );
      if (inlineOption) {
        startMealOption(`Opzione ${Number(inlineOption[1])}`);
        splitRecoveredDietFoodText(inlineOption[2]).forEach(addCurrentMealItem);
        return;
      }

      // Una nota termina SOLO davanti a un vero nuovo pasto scritto come
      // intestazione autonoma: COLAZIONE, PRANZO, MERENDA, CENA, FRUTTA, ecc.
      // Tutto il resto resta nella nota, anche se contiene parole come
      // "OPZIONE", "COLAZIONE", "PRANZO" o "CENA" dentro una frase.
      if (!strictMealName) {
        addCurrentMealNote(line);
        return;
      }
    }

    const mealName = detectDailyMealHeading(line);

    if (mealName) {
      pushDietMeal(currentDay.meals, currentMeal);
      currentMeal = {
        name: mealName,
        items: [],
        notes: [],
        options: []
      };
      currentMealOption = null;
      readingMealNotes = false;
      return;
    }

    if (!currentMeal) return;

    if (optionMarker) {
      startMealOption(optionMarker);
      return;
    }

    const introNote = extractDietMealNoteIntro(line);

    if (introNote !== null) {
      readingMealNotes = true;
      currentMealOption = null;
      if (introNote) addCurrentMealNote(introNote);
      return;
    }

    if (readingMealNotes) {
      addCurrentMealNote(line);
      return;
    }

    addCurrentMealItem(line);
  });

  if (currentDay) {
    pushDietMeal(currentDay.meals, currentMeal);
    days.push(currentDay);
  }

  const parsedDays = days.filter((day) => day.meals.length > 0);
  const usesShiftContainers = parsedDays.some((day) =>
    day.containerType === "shift" || isDietShiftContainer(day.day || day.title || "")
  );

  return {
    version: 1,
    format: "daily_pdf",
    containerMode: usesShiftContainers ? "shifts" : "days",
    sourceName,
    extractedAt: new Date().toISOString(),
    days: parsedDays,
    optionGroups: [],
    warnings: parsedDays.length === 0
      ? ["Nessun giorno o turno riconosciuto nel PDF."]
      : usesShiftContainers
      ? ["Parsing per turni: ogni intestazione TURNO è un contenitore principale; Colazione, Pranzo, Merenda e Cena restano pasti interni con opzioni e note associate."]
      : ["Parsing giornaliero stretto: ogni giorno termina appena viene riconosciuto il giorno successivo; Domenica chiude il piano prima di tabelle o banche alimenti successive."]
  };
}


function parseOptionsDietLines(lines, sourceName) {
  const scopedLines = expandDietLinesForParsing(cutDietLinesForOptions(lines), "options");
  const groupsMap = new Map();
  let currentOption = null;
  let readingMealNotes = false;

  function addCurrentOptionNote(line) {
    if (!currentOption) return;

    const clean = cleanDietPdfLine(line);
    if (!clean) return;

    currentOption.notes = Array.isArray(currentOption.notes)
      ? currentOption.notes
      : [];
    currentOption.notes.push(clean);
  }

  function pushCurrentOption() {
    if (!currentOption) return;

    const split = splitDietItemsAndMealNotes(compactDietItems(currentOption.items || []));
    const items = split.foodItems;
    const existingNotes = Array.isArray(currentOption.notes)
      ? currentOption.notes.map(cleanDietPdfLine).filter(Boolean)
      : [];
    const notes = compactDietMealNoteLines([...existingNotes, ...split.notes]);

    if (
      items.length === 0 ||
      isDietNonMealHeading(currentOption.base || currentOption.title || "") ||
      !dietSectionHasMealFood(items)
    ) {
      currentOption = null;
      readingMealNotes = false;
      return;
    }

    if (!groupsMap.has(currentOption.base)) {
      groupsMap.set(currentOption.base, []);
    }

    groupsMap.get(currentOption.base).push({
      title: currentOption.title,
      items,
      notes
    });

    currentOption = null;
    readingMealNotes = false;
  }

  scopedLines.forEach((line) => {
    const dayName = detectDietDayLine(line);

    if (dayName || lineLooksLikeDietWeeklyMatrixHeader(line)) {
      pushCurrentOption();
      currentOption = null;
      readingMealNotes = false;
      return;
    }

    const optionMarker = detectDietOptionMarker(line);

    if (optionMarker && currentOption) {
      const base = currentOption.base;

      if ((currentOption.items || []).length > 0 || (currentOption.notes || []).length > 0) {
        pushCurrentOption();
      } else {
        currentOption = null;
      }

      currentOption = {
        base,
        title: optionMarker,
        items: [],
        notes: []
      };
      readingMealNotes = false;
      return;
    }

    const heading = detectOptionMealHeading(line);

    if (heading) {
      pushCurrentOption();
      currentOption = {
        base: heading.base,
        title: heading.title,
        items: [],
        notes: []
      };
      readingMealNotes = false;
      return;
    }

    if (!currentOption) return;

    const introNote = extractDietMealNoteIntro(line);

    if (introNote !== null) {
      readingMealNotes = true;
      if (introNote) addCurrentOptionNote(introNote);
      return;
    }

    if (readingMealNotes) {
      addCurrentOptionNote(line);
      return;
    }

    currentOption.items.push(line);
  });

  pushCurrentOption();

  const optionGroups = Array.from(groupsMap.entries())
    .map(([meal, options]) => ({
      meal,
      options
    }))
    .filter((group) => group.options.length > 0);

  return {
    version: 1,
    format: "options_pdf",
    sourceName,
    extractedAt: new Date().toISOString(),
    days: [],
    optionGroups,
    warnings: optionGroups.length === 0 ? ["Nessuna opzione riconosciuta nel PDF."] : []
  };
}

async function loadPdfJsForDietExtraction() {
  if (typeof window === "undefined") {
    throw new Error("Lettura PDF disponibile solo nel browser.");
  }

  function configurePdfJs(pdfjsLib) {
    if (!pdfjsLib) return null;

    pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

    return pdfjsLib;
  }

  if (window.pdfjsLib) {
    return configurePdfJs(window.pdfjsLib);
  }

  await new Promise((resolve, reject) => {
    const existingScript = document.querySelector("script[data-tmfit-pdfjs='true']");

    if (existingScript) {
      if (window.pdfjsLib) {
        resolve();
        return;
      }

      const timeout = window.setTimeout(() => {
        if (window.pdfjsLib) {
          resolve();
          return;
        }

        reject(new Error("Il lettore PDF sta impiegando troppo tempo a caricarsi."));
      }, 12000);

      existingScript.addEventListener(
        "load",
        () => {
          window.clearTimeout(timeout);
          resolve();
        },
        { once: true }
      );
      existingScript.addEventListener(
        "error",
        () => {
          window.clearTimeout(timeout);
          reject(new Error("Impossibile caricare il lettore PDF automatico."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
    script.async = true;
    script.dataset.tmfitPdfjs = "true";

    const timeout = window.setTimeout(() => {
      reject(new Error("Il lettore PDF sta impiegando troppo tempo a caricarsi."));
    }, 12000);

    script.onload = () => {
      window.clearTimeout(timeout);
      resolve();
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error("Impossibile caricare il lettore PDF automatico."));
    };
    document.head.appendChild(script);
  });

  if (!window.pdfjsLib) {
    throw new Error("Lettore PDF automatico non disponibile.");
  }

  return configurePdfJs(window.pdfjsLib);
}

function pdfTextItemsToLines(items = []) {
  const rows = [];

  items.forEach((item) => {
    const text = cleanDietPdfLine(item?.str || "");
    if (!text) return;

    const transform = item?.transform || [];
    const x = Number(transform[4] || 0);
    const y = Number(transform[5] || 0);
    const existing = rows.find((row) => Math.abs(row.y - y) < 3);

    if (existing) {
      existing.items.push({ x, text });
    } else {
      rows.push({ y, items: [{ x, text }] });
    }
  });

  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) =>
      row.items
        .sort((a, b) => a.x - b.x)
        .map((item) => item.text)
        .join(" ")
        .trim()
    )
    .filter(Boolean);
}

function selectDietMealParsingPages(pageChunks = [], parseStartPage = 1) {
  const selectedLines = [];
  const seenContainers = new Set();
  let sawSunday = false;
  let sawMealContent = false;
  let parseEndPage = Math.max(1, Number(parseStartPage) || 1);
  let stoppedBeforePage = null;
  let excludedReason = "";

  function registerContainers(lines = []) {
    (lines || []).forEach((line) => {
      if (detectStrictDailyMealHeading(line) || detectOptionMealHeading(line)) {
        sawMealContent = true;
      }
      const containerName = detectDietPlanContainerLine(line);
      if (!containerName) return;

      const normalized = normalizeDietToken(containerName);
      if (normalized) seenContainers.add(normalized);

      if (normalized === normalizeDietToken("Domenica")) {
        sawSunday = true;
      }
    });
  }

  for (const chunk of pageChunks || []) {
    const pageNumber = Number(chunk?.pageNumber || parseEndPage || parseStartPage || 1);
    const pageLines = (chunk?.lines || []).map(cleanDietPdfLine).filter(Boolean);
    if (pageLines.length === 0) continue;

    // I PDF SIFA possono contenere, dopo le pagine giornaliere verticali,
    // una tabella riepilogativa settimanale orizzontale. Quella tabella duplica
    // i giorni e può essere spezzata su due pagine: non deve mai alimentare
    // le card Pasti, altrimenti l'ultima giornata (tipicamente Domenica) può
    // risultare troncata o mescolata con il riepilogo.
    const weeklyMatrixIndex = pageLines.findIndex((line) =>
      lineLooksLikeDietWeeklyMatrixHeader(line)
    );

    if (weeklyMatrixIndex >= 0) {
      const beforeMatrix = pageLines.slice(0, weeklyMatrixIndex);
      const beforeMatrixHasPlanContent = beforeMatrix.some(
        (line) =>
          Boolean(detectDietPlanContainerLine(line)) ||
          Boolean(detectDailyMealHeading(line)) ||
          dietLineLooksLikeRealFoodEntry(line)
      );

      // Titoli come "1550 CAL - D" che precedono la matrice non fanno parte
      // della Cena di Domenica e non devono essere trascinati nelle card.
      if (beforeMatrix.length > 0 && beforeMatrixHasPlanContent) {
        selectedLines.push(...beforeMatrix);
        registerContainers(beforeMatrix);
        parseEndPage = pageNumber;
      } else if (selectedLines.length > 0) {
        parseEndPage = Math.max(parseStartPage, pageNumber - 1);
      } else {
        parseEndPage = Math.max(1, pageNumber - 1);
      }

      stoppedBeforePage = pageNumber;
      excludedReason = "weekly_matrix";
      break;
    }

    // Dopo Domenica, eventuali pagine di lista alimenti / lista della spesa /
    // banca dati sono allegati del PDF, non prosecuzione della giornata.
    // Se una di queste sezioni inizia a metà pagina, conserviamo solo ciò che
    // viene prima dell'intestazione di coda.
    let tailIndex = -1;
    if (sawSunday) {
      tailIndex = pageLines.findIndex((line) => isDietDailyTailStopLine(line));
    } else if (sawMealContent) {
      // Nelle diete a opzioni la lista degli alimenti segue le card senza
      // un contenitore Domenica. Fermarsi anche in questo formato.
      tailIndex = pageLines.findIndex((line) => {
        const normalized = normalizeDietToken(line);
        return normalized === "ALTRO" ||
          normalized === "LISTA DELLA SPESA" ||
          normalized === "LISTA ALIMENTI" ||
          normalized === "BANCA DATI";
      });
    }

    if (tailIndex >= 0) {
      const beforeTail = pageLines.slice(0, tailIndex);
      const beforeTailHasPlanContent = beforeTail.some((line) =>
        Boolean(detectDietPlanContainerLine(line)) ||
        Boolean(detectStrictDailyMealHeading(line)) ||
        Boolean(detectOptionMealHeading(line)) ||
        dietLineLooksLikeRealFoodEntry(line)
      );
      if (beforeTailHasPlanContent) {
        selectedLines.push(...beforeTail);
        registerContainers(beforeTail);
        parseEndPage = pageNumber;
      } else {
        parseEndPage = Math.max(parseStartPage, pageNumber - 1);
      }

      stoppedBeforePage = pageNumber;
      excludedReason = "plan_tail";
      break;
    }

    selectedLines.push(...pageLines);
    registerContainers(pageLines);
    parseEndPage = pageNumber;
  }

  return {
    lines: selectedLines,
    parseEndPage,
    stoppedBeforePage,
    excludedReason,
    seenContainerCount: seenContainers.size
  };
}

// Individua la PRIMA pagina che contiene davvero una dieta, evitando l'ipotesi
// che tutti i PDF abbiano esattamente 6 pagine introduttive.
// È un criterio strutturale: intestazione giorno/turno + pasto + alimento,
// oppure esplicito indice LISTA GIORNALIERA / WEEK 1 - ALIMENTI.
function findDietFirstContentPage(pageChunks = []) {
  const first = (pageChunks || []).find((chunk) => {
    const lines = (chunk.lines || []).map(cleanDietPdfLine).filter(Boolean);
    if (!lines.length) return false;
    if (lines.some((line) =>
      /^(LISTA GIORNALIERA|WEEK\s+1\s*[-–—]\s*ALIMENTI)\b/i.test(line)
    )) return true;
    const hasContainer = lines.some((line) => Boolean(detectDietPlanContainerLine(line)));
    const hasMeal = lines.some((line) => Boolean(detectStrictDailyMealHeading(line)));
    const hasFood = lines.some((line) => dietLineLooksLikeRealFoodEntry(line));
    const hasNumberedOption = lines.some((line) => Boolean(detectDietOptionMarker(line)));
    const hasOptionMeal = lines.some((line) => Boolean(detectOptionMealHeading(line)));

    // Identifica anche piani a opzioni privi dei giorni della settimana.
    // Altrimenti un VENERDI eccezionale a pagina 12 può essere scambiato
    // per l'inizio del piano e far perdere COLAZIONE/PRANZO/MERENDA/CENA.
    const isOptionsPage = hasOptionMeal && hasNumberedOption && hasFood;
    const isDailyPage = hasContainer && hasMeal && hasFood;
    return (isOptionsPage || isDailyPage) && !lines.some(lineLooksLikeDietWeeklyMatrixHeader);
  });
  // Assenza reale della sezione pasti: NON ripiegare sulla pagina 1.
  // Nei PDF tronchi rimangono solo indicazioni generali (es. "Pasto libero")
  // e da queste non si deve generare alcuna card.
  return first?.pageNumber || 0;
}

async function extractDietTextFromPdfFile(file, options = {}) {
  const pdfjsLib = await loadPdfJsForDietExtraction();
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pageCount = Number(pdf.numPages || 0);
  const pageChunks = [];

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pageChunks.push({
      pageNumber,
      lines: pdfTextItemsToLines(content.items || [])
        .filter((line) => !isDietPdfPageNumber(line))
    });
  }

  const explicitSkip = options.skipIntroPages;
  // La prima pagina e' trovata in base alle intestazioni vere dei pasti,
  // non al numero fisso di pagine introduttive.
  const detectedFirstPage = findDietFirstContentPage(pageChunks);
  if (!detectedFirstPage) {
    throw new Error(
      `PDF incompleto per le card (${pageCount} pagine): non è presente la sezione ` +
      `con Colazione/Pranzo/Merenda/Cena e alimenti. Verifica in SIFA che ` +
      `l'esportazione includa le pagine dei pasti. Le note sul "Pasto libero" ` +
      `non vengono convertite in card. Nessuna card è stata salvata.`
    );
  }
  const parseStartPage = explicitSkip !== undefined && explicitSkip !== null
    ? Math.max(1, Math.min(pageCount || 1, Number(explicitSkip) + 1 || 1))
    : detectedFirstPage;
  const selectedPages = pageChunks.filter((chunk) => chunk.pageNumber >= parseStartPage);
  const scoped = selectDietMealParsingPages(selectedPages, parseStartPage);
  const parseEndPage = Math.max(
    parseStartPage,
    Math.min(pageCount || parseStartPage, Number(scoped.parseEndPage || pageCount || parseStartPage))
  );

  return {
    lines: (scoped.lines || []).map(cleanDietPdfLine).filter(Boolean),
    pageCount,
    parseStartPage,
    parseEndPage,
    stoppedBeforePage: scoped.stoppedBeforePage || null,
    excludedReason: scoped.excludedReason || '',
    skippedIntroPages: Math.max(0, parseStartPage - 1),
    excludedTailPages: Math.max(0, pageCount - parseEndPage)
  };
}

// Verifica una proprietà misurabile prima di salvare le card:
// ogni intestazione autonoma "Opzione N" letta dal PDF deve avere una card.
// Il conteggio è globale e conservativo: soltanto intestazioni isolate e
// opzioni con alimenti vengono considerate, non frasi tipo "scegli opzione 2".
function auditDietOptionCount(lines = [], parsed = {}) {
  const sourceMarkers = (lines || []).map(cleanDietPdfLine)
    .filter((line) => /^opzione\s*\d+\s*[:\-–—]?\s*$/i.test(line)).length;
  const dayOptions = (parsed.days || []).reduce((total, day) => total +
    (day.meals || day.sections || []).reduce((count, meal) => count +
      (meal.options || []).filter((option) =>
        (option.items || []).some(dietLineLooksLikeRealFoodEntry)
      ).length, 0), 0);
  // Alcuni PDF dispongono i titoli inline con il primo alimento: contiamo
  // anche questi, ma solo se sono marcatori a inizio riga, non frasi discorsive.
  const inlineMarkers = (lines || []).filter((line) =>
    /^opzione\s*\d+\s+(?=\d+[,.]?\d*\s*(?:g|gr|kg|ml|l)\b)/i.test(line)
  ).length;
  const expected = sourceMarkers + inlineMarkers;
  return {
    expected,
    recognized: dayOptions,
    ok: !expected || dayOptions >= expected,
    message: dayOptions < expected
      ? `Controllo opzioni: il PDF contiene almeno ${expected} intestazioni numerate, ma sono state create ${dayOptions} card. Verificare l'anteprima prima di pubblicare.`
      : ''
  };
}

function scoreDietExtraction(extractedDiet) {
  if (!extractedDiet) return 0;

  const days = Array.isArray(extractedDiet.days) ? extractedDiet.days : [];
  const optionGroups = Array.isArray(extractedDiet.optionGroups)
    ? extractedDiet.optionGroups
    : [];
  const dailyMeals = days.reduce(
    (sum, day) => sum + ((day.meals || day.sections || []).length || 0),
    0
  );
  const optionCount = optionGroups.reduce(
    (sum, group) => sum + ((group.options || []).length || 0),
    0
  );
  const foodRows = [
    ...days.flatMap((day) => day.meals || day.sections || []),
    ...optionGroups.flatMap((group) => group.options || [])
  ].reduce((sum, section) => sum + ((section.items || []).length || 0), 0);

  return days.length * 25 + dailyMeals * 8 + optionGroups.length * 18 + optionCount * 8 + Math.min(foodRows, 120);
}

async function extractDietPdfForApp(file, dietType) {
  const textExtraction = await extractDietTextFromPdfFile(file);
  const lines = textExtraction.lines || [];
  const extractionMeta = {
    pageCount: textExtraction.pageCount || 0,
    parseStartPage: textExtraction.parseStartPage || 1,
    parseEndPage: textExtraction.parseEndPage || textExtraction.pageCount || 1,
    stoppedBeforePage: textExtraction.stoppedBeforePage || null,
    excludedReason: textExtraction.excludedReason || "",
    excludedTailPages: textExtraction.excludedTailPages || 0,
    skippedIntroPages: textExtraction.skippedIntroPages || 0,
    parseScope: textExtraction.skippedIntroPages > 0
      ? `pagine ${textExtraction.parseStartPage}-${textExtraction.parseEndPage || textExtraction.pageCount}`
      : textExtraction.parseEndPage && textExtraction.parseEndPage < textExtraction.pageCount
      ? `pagine 1-${textExtraction.parseEndPage}`
      : "intero PDF"
  };
  const daily = sanitizeExtractedDietForMeals(parseDailyDietLines(lines, file.name));
  const options = sanitizeExtractedDietForMeals(parseOptionsDietLines(lines, file.name));
  options.specialDays = parseDietSpecialDaysAfterOptions(lines, file.name);

  // Impedisce l'archiviazione silenziosa di una lettura parziale:
  // ogni intestazione Opzione N autonoma deve corrispondere a una card.
  const sourceOptionLines = cutDietLinesForOptions(lines);
  const expectedOptionCount = sourceOptionLines.filter((line) =>
    Boolean(detectDietOptionMarker(line))
  ).length;
  const recognizedOptionCount = countDietOptionCards(options);
  const expectedOptionSections = new Set(sourceOptionLines
    .map((line) => detectOptionMealHeading(line)?.base)
    .filter(Boolean));
  const recognizedOptionSections = new Set((options.optionGroups || [])
    .map((group) => group.meal).filter(Boolean));
  if (expectedOptionCount >= 2 &&
      (recognizedOptionCount < expectedOptionCount ||
       [...expectedOptionSections].some((base) => !recognizedOptionSections.has(base)))) {
    throw new Error(
      `Lettura incompleta del PDF: rilevate ${expectedOptionCount} opzioni ma solo ` +
      `${recognizedOptionCount} card valide. Nessuna card parziale è stata salvata.`
    );
  }
  const wantsOptions = dietType === "options_pdf";
  const primary = wantsOptions ? options : daily;
  const fallback = wantsOptions ? daily : options;
  const primaryScore = scoreDietExtraction(primary);
  const fallbackScore = scoreDietExtraction(fallback);
  const uniqueDayCount = countUniqueDietDayNames(lines);
  const uniqueShiftCount = countUniqueDietShiftNames(lines);
  const dailyDayCount = Array.isArray(daily.days) ? daily.days.length : 0;
  const dailyMealCount = countDietDailyMeals(daily);
  const hasShiftStructure = uniqueShiftCount > 0 || daily.containerMode === "shifts";

  if (uniqueDayCount >= 3 || uniqueShiftCount >= 2 || dailyDayCount >= 2) {
    if (dailyDayCount >= 2 && dailyMealCount > 0) {
      return {
        ...daily,
        ...extractionMeta,
        format: "daily_pdf",
        parseScore: scoreDietExtraction(daily),
        alternativeScore: scoreDietExtraction(options),
        warnings: [
          ...(daily.warnings || []),
          ...(() => {
            const audit = auditDietOptionCount(lines, daily);
            return audit.ok ? [] : [audit.message];
          })(),
          ...(wantsOptions
            ? [
                hasShiftStructure
                  ? "Sono stati riconosciuti turni di lavoro: la dieta è stata organizzata per turno, con i pasti al suo interno."
                  : "Sono stati riconosciuti giorni settimanali: la dieta è stata organizzata per giorno, non come opzioni generiche."
              ]
            : [])
        ].filter(Boolean)
      };
    }

    return {
      version: 1,
      format: "daily_pdf",
      containerMode: hasShiftStructure ? "shifts" : "days",
      sourceName: file.name,
      extractedAt: new Date().toISOString(),
      days: [],
      optionGroups: [],
      ...extractionMeta,
      parseScore: 0,
      alternativeScore: scoreDietExtraction(options),
      warnings: hasShiftStructure
        ? [
            "Nel PDF sono state riconosciute intestazioni di turno, ma non abbastanza pasti strutturati per generare le card senza mescolare le sezioni.",
            "Controlla che ogni turno abbia intestazioni autonome per Colazione, Pranzo, Merenda e Cena."
          ]
        : [
            "Nel PDF sono stati riconosciuti i giorni della settimana, ma il testo sembra una tabella orizzontale. Le card non sono state generate per evitare di mischiare Lunedì, Martedì e gli altri giorni in Colazione/Pranzo/Merenda/Cena.",
            "Usa il PDF con lista giornaliera verticale oppure importa la dieta da Excel per una lettura perfetta."
          ]
    };
  }

  if (primaryScore > 0 && primaryScore >= fallbackScore * 0.92) {
    return {
      ...primary,
      ...extractionMeta,
      parseScore: primaryScore,
      alternativeScore: fallbackScore
    };
  }

  if (fallbackScore > 0) {
    return {
      ...fallback,
      ...extractionMeta,
      parseScore: fallbackScore,
      alternativeScore: primaryScore,
      warnings: [
        ...(fallback.warnings || []),
        "Formato selezionato non riconosciuto perfettamente: TMFIT ha usato il parsing alternativo più leggibile."
      ]
    };
  }

  return {
    ...primary,
    ...extractionMeta,
    parseScore: primaryScore,
    alternativeScore: fallbackScore,
    warnings: [
      ...(primary.warnings || []),
      "PDF letto, ma non sono state riconosciute card pasti. Verifica che il PDF sia esportato come testo e non come immagine."
    ]
  };
}

async function extractDietPdfFromUrlForApp(url, sourceName, dietType) {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("Non riesco a scaricare il PDF per l’analisi automatica.");
  }

  const blob = await response.blob();
  const file = new File([blob], sourceName || "dieta.pdf", {
    type: blob.type || "application/pdf"
  });

  return extractDietPdfForApp(file, dietType);
}


function cleanWorkoutPdfLine(value) {
  return String(value || "")
    .replace(/\uFFFC/g, "")
    .replace(/[\u0000-\u001f]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();
}

function normalizeWorkoutPdfText(value) {
  return cleanWorkoutPdfLine(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

function compactWorkoutPdfText(value) {
  return normalizeWorkoutPdfText(value).replace(/[^A-Z0-9]/g, "");
}

function splitWorkoutPdfLine(line) {
  const clean = cleanWorkoutPdfLine(line);
  if (!clean) return [];

  return clean
    .replace(/\b(A\s*L\s*L\s*E\s*N\s*A\s*M\s*E\s*N\s*T\s*O\s+[A-Z])\b/gi, "\n$1\n")
    .replace(/\b(ALLENAMENTO\s+[A-Z])\b/gi, "\n$1\n")
    .replace(/\b(ESERCIZIO\s+SERIE\/RIP\s+RECUPERO\s+MODALIT[ÀA]\s+ESECUZIONE\s+SUPERSET)\b/gi, "\n$1\n")
    .replace(/\b(Sett\.?\s*\d+)\b/gi, "\n$1\n")
    .replace(/\b(SS\s*\d+)\b/gi, "\n$1\n")
    .split("\n")
    .map(cleanWorkoutPdfLine)
    .filter(Boolean);
}

function normalizeWorkoutPdfLines(lines = []) {
  return lines.flatMap(splitWorkoutPdfLine).map(cleanWorkoutPdfLine).filter(Boolean);
}

function pdfTextItemsToWorkoutRows(items = []) {
  const rows = [];

  items.forEach((item) => {
    const text = cleanWorkoutPdfLine(item?.str || "");
    if (!text) return;

    const transform = item?.transform || [];
    const x = Number(transform[4] || 0);
    const y = Number(transform[5] || 0);
    const existing = rows.find((row) => Math.abs(row.y - y) < 3);

    if (existing) {
      existing.items.push({ x, text });
    } else {
      rows.push({ y, items: [{ x, text }] });
    }
  });

  return rows
    .sort((a, b) => b.y - a.y)
    .map((row, index) => {
      const items = row.items.sort((a, b) => a.x - b.x);

      return {
        index,
        y: row.y,
        text: cleanWorkoutPdfLine(items.map((item) => item.text).join(" ")),
        items
      };
    })
    .filter((row) => row.text);
}

async function extractWorkoutTextFromPdfFile(file) {
  const pdfjsLib = await loadPdfJsForDietExtraction();
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pageCount = Number(pdf.numPages || 0);
  const pages = [];
  const workoutPages = [];

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const items = content.items || [];
    pages.push(...pdfTextItemsToLines(items));
    workoutPages.push({
      pageNumber,
      rows: pdfTextItemsToWorkoutRows(items)
    });
  }

  return {
    lines: normalizeWorkoutPdfLines(pages),
    pages: workoutPages,
    pageCount
  };
}

function extractWorkoutDayLetter(line) {
  const compact = compactWorkoutPdfText(line);
  const match = compact.match(/ALLENAMENTO([A-Z])/);
  return match?.[1] || "";
}

function isWorkoutTableHeader(line) {
  const compact = compactWorkoutPdfText(line);
  return (
    compact.includes("ESERCIZIOSERIE") ||
    compact.includes("SERIERIP") ||
    compact.includes("RECUPERO") ||
    compact.includes("MODALITAESECUZIONE") ||
    compact === "SUPERSET"
  );
}

function isWorkoutRecoveryLine(line) {
  const text = normalizeWorkoutPdfText(line);
  if (text === "—" || text === "-") return true;
  return /\b\d+\s*(-|–)?\s*\d*\s*SEC\b/.test(text) || /\bSEC\s+TRA\s+GIRI\b/.test(text);
}

function workoutRecoverySeconds(line) {
  const text = String(line || "");
  const range = text.match(/(\d+)\s*(?:-|–)\s*(\d+)\s*sec/i);
  if (range) return Number(range[1]) || Number(range[2]) || 90;

  const single = text.match(/(\d+)\s*sec/i);
  if (single) return Number(single[1]) || 90;

  return 90;
}

function isWorkoutSupersetToken(line) {
  return /^SS\s*\d+$/i.test(cleanWorkoutPdfLine(line));
}

function isWorkoutBadExerciseTitle(line) {
  const clean = cleanWorkoutPdfLine(line);
  const text = normalizeWorkoutPdfText(clean);
  const compact = compactWorkoutPdfText(clean);

  if (!clean || clean.length < 3) return true;
  if (/^SETT\.?\s*\d+/i.test(clean)) return true;
  if (isWorkoutRecoveryLine(clean) || isWorkoutSupersetToken(clean)) return true;
  if (compact.includes("PIANODIALLENAMENTO")) return true;
  if (compact.includes("METODOPROGRESSIONERISULTATI")) return true;
  if (compact.includes("PROGRAMMA")) return true;
  if (compact.includes("ATLETA")) return true;
  if (compact.includes("DURATA")) return true;
  if (compact.includes("OBIETTIVO")) return true;
  if (compact.includes("ALLENAMENTI")) return true;
  if (compact.includes("DISCIPLINA")) return true;
  if (compact.includes("ALLENAMENTOGUIDATO")) return true;
  if (compact.includes("DRMATTEOTROBBIANI")) return true;
  if (compact.includes("BIOLOGONUTRIZIONISTA")) return true;
  if (compact.startsWith("ALLENAMENTO")) return true;
  if (isWorkoutTableHeader(clean)) return true;
  if (text.includes("CIRCUITO") || text.includes("SUPERSET;") || text.includes("ECCENTRICA") || text.includes("ISOMETRIA")) return true;
  if (/^(RIR|RPE|REST|DROP|CLUSTER|ELASTICO|MINI-BAND|PARZIALI|DENSITY|TEMPO|MECHANICAL|CONCENTRICA|ANTI-ROTAZIONE|ANTI-ESTENSIONE)\b/i.test(clean)) return true;
  if (/^\d+(?:-\d+)?\s*(?:x|sec|reps?|giri?)\b/i.test(clean)) return true;
  if (/\b(RIR|RPE)\b/i.test(clean) && !/[a-zA-ZÀ-ÿ]{4,}\s+[a-zA-ZÀ-ÿ]{4,}/.test(clean)) return true;
  return false;
}

function isWorkoutExerciseStart(lines, index) {
  const line = lines[index];
  if (isWorkoutBadExerciseTitle(line)) return false;

  for (let offset = 1; offset <= 6; offset += 1) {
    const next = lines[index + offset] || "";
    if (/^Sett\.?\s*1/i.test(next)) return true;
  }

  return false;
}

function parseWorkoutSetsReps(value) {
  const text = cleanWorkoutPdfLine(value).replace(/×/g, "x");
  const result = {
    sets: "",
    reps: "",
    target_rir: "",
    target_rpe: ""
  };

  const rir = text.match(/\bRIR\s*([0-9]+(?:\s*(?:-|–)\s*[0-9]+)?)/i);
  if (rir) result.target_rir = rir[1].replace(/\s+/g, "");

  const rpe = text.match(/\bRPE\s*([0-9]+(?:\s*(?:-|–)\s*[0-9]+)?)/i);
  if (rpe) result.target_rpe = rpe[1].replace(/\s+/g, "");

  const setRep = text.match(/(\d+(?:\s*(?:-|–)\s*\d+)?)\s*x\s*([^;]+)/i);
  if (setRep) {
    result.sets = setRep[1].replace(/\s+/g, "");
    result.reps = cleanWorkoutPdfLine(
      setRep[2]
        .replace(/\bRIR\b.*$/i, "")
        .replace(/\bRPE\b.*$/i, "")
    );
    return result;
  }

  const minutes = text.match(/(\d+\s*(?:-|–)?\s*\d*\s*min(?:uti)?)/i);
  if (minutes) {
    result.sets = "1";
    result.reps = minutes[1].replace(/\s+/g, " ");
    return result;
  }

  const seconds = text.match(/(\d+\s*(?:-|–)?\s*\d*\s*sec(?:\/lato)?)/i);
  if (seconds) {
    result.sets = "1";
    result.reps = seconds[1].replace(/\s+/g, " ");
    return result;
  }

  const giri = text.match(/(\d+\s*giri?)/i);
  if (giri) {
    result.sets = "1";
    result.reps = giri[1];
    return result;
  }

  return result;
}

function parseWorkoutExerciseSegment(segment = [], durationWeeks = 4) {
  const cleanSegment = segment.map(cleanWorkoutPdfLine).filter(Boolean);
  const exerciseName = cleanSegment[0] || "";
  const supersetLine = [...cleanSegment].reverse().find(isWorkoutSupersetToken) || "";
  const groupLabel = supersetLine.replace(/\s+/g, "").toUpperCase();
  const recoveryIndex = cleanSegment.findIndex((line, index) => index > 0 && isWorkoutRecoveryLine(line));
  const recoveryLine = recoveryIndex >= 0 ? cleanSegment[recoveryIndex] : "";
  const recoverySeconds = recoveryLine ? workoutRecoverySeconds(recoveryLine) : 90;
  const weekValues = new Map();

  for (let index = 0; index < cleanSegment.length; index += 1) {
    const line = cleanSegment[index];
    const weekMatch = line.match(/^Sett\.?\s*(\d+)\s*(.*)$/i);
    if (!weekMatch) continue;

    const weekNumber = Number(weekMatch[1]) || 0;
    const parts = [];
    if (weekMatch[2]) parts.push(weekMatch[2]);

    for (let inner = index + 1; inner < cleanSegment.length; inner += 1) {
      const next = cleanSegment[inner];
      if (/^Sett\.?\s*\d+/i.test(next)) break;
      if (isWorkoutRecoveryLine(next)) break;
      if (isWorkoutSupersetToken(next)) break;
      if (parts.length >= 3) break;
      parts.push(next);
    }

    weekValues.set(weekNumber, cleanWorkoutPdfLine(parts.join(" ")));
  }

  const recoveryStart = recoveryIndex >= 0 ? recoveryIndex + 1 : cleanSegment.length;
  const executionLines = cleanSegment
    .slice(recoveryStart)
    .filter((line) => !isWorkoutSupersetToken(line) && line !== "—" && line !== "-")
    .filter((line) => !/^Sett\.?\s*\d+/i.test(line));
  const executionMode = cleanWorkoutPdfLine(executionLines.join(" "));
  const lastWeek = Math.max(0, ...Array.from(weekValues.keys()));
  const firstWeek = Math.min(...Array.from(weekValues.keys()).filter((value) => Number.isFinite(value)));
  const baseWeekValue = weekValues.get(1) || weekValues.get(firstWeek) || weekValues.get(lastWeek) || "";
  const parsedBase = parseWorkoutSetsReps(baseWeekValue);
  const hasSuperset = Boolean(groupLabel) || /\bSUPERSET\b/i.test(executionMode);
  const safeDurationWeeks = Math.max(Number(durationWeeks) || 4, lastWeek || 4);

  const progressions = Array.from({ length: safeDurationWeeks }).map((_, index) => {
    const weekNumber = index + 1;
    const value = weekValues.get(weekNumber) || "";
    const parsed = parseWorkoutSetsReps(value);

    return {
      temp_id: uid(),
      week_number: weekNumber,
      target_sets: parsed.sets,
      target_reps: parsed.reps,
      target_load_text: value,
      target_load_kg: "",
      target_rpe: parsed.target_rpe,
      target_rir: parsed.target_rir,
      recovery_seconds: recoveryLine ? String(recoverySeconds) : "",
      notes: value && !parsed.sets && !parsed.reps ? value : ""
    };
  });

  return {
    temp_id: uid(),
    exercise_name: exerciseName,
    exercise_media_id: "",
    sets: parsedBase.sets || "3",
    reps: parsedBase.reps || baseWeekValue || "8-10",
    recovery_seconds: recoverySeconds,
    target_rpe: parsedBase.target_rpe,
    target_rir: parsedBase.target_rir,
    video_url: "",
    image_url: "",
    notes: executionMode,
    group_type: hasSuperset ? "superserie" : "",
    group_label: hasSuperset ? groupLabel || "SS" : "",
    has_weekly_progression: weekValues.size > 0,
    progressions
  };
}

function parseWorkoutDayLines(dayLines = [], durationWeeks = 4) {
  const lines = dayLines.filter((line) => !isWorkoutTableHeader(line));
  const starts = [];

  lines.forEach((line, index) => {
    if (isWorkoutExerciseStart(lines, index)) starts.push(index);
  });

  return starts
    .map((start, position) => {
      const end = starts[position + 1] ?? lines.length;
      return parseWorkoutExerciseSegment(lines.slice(start, end), durationWeeks);
    })
    .filter((exercise) => exercise.exercise_name);
}

function extractWorkoutProgramGoal(lines = []) {
  const joined = lines.slice(0, 60).join(" ");
  const match = joined.match(/OBIETTIVO\s+(.+?)\s+ALLENAMENTI/i);
  if (match) return cleanWorkoutPdfLine(match[1]);

  const index = lines.findIndex((line) => /^OBIETTIVO$/i.test(cleanWorkoutPdfLine(line)));
  if (index >= 0) {
    return cleanWorkoutPdfLine(lines.slice(index + 1, index + 4).join(" "));
  }

  return "";
}

function extractWorkoutProgramDuration(lines = []) {
  const joined = lines.slice(0, 80).join(" ");
  const match = joined.match(/(\d+)\s*settimane/i);
  return match ? Number(match[1]) || 4 : 4;
}

function extractWorkoutAthleteName(lines = []) {
  const joined = lines.slice(0, 40).join(" ");
  const match = joined.match(/ATLETA\s+(.+?)\s+DURATA/i);
  if (match) return cleanWorkoutPdfLine(match[1]);
  return "";
}


function workoutRowText(row) {
  return cleanWorkoutPdfLine(row?.text || "");
}

function workoutItemsText(items = []) {
  return cleanWorkoutPdfLine(items.map((item) => item.text).join(" "));
}

function workoutColumnItems(row, minX, maxX = Infinity) {
  return (row?.items || []).filter((item) => item.x >= minX && item.x < maxX);
}

function workoutColumnText(row, minX, maxX = Infinity) {
  return workoutItemsText(workoutColumnItems(row, minX, maxX));
}

function workoutExerciseColumnText(row) {
  return workoutColumnText(row, 0, 235);
}

function isWorkoutExerciseTitleFromRow(row) {
  const title = workoutExerciseColumnText(row);
  if (!title) return false;
  return !isWorkoutBadExerciseTitle(title);
}

function extractWorkoutDayMetaFromRow(row) {
  const compact = compactWorkoutPdfText(workoutRowText(row));
  const letter = compact.match(/ALLENAMENTO([A-Z])/)?.[1] || "";
  if (!letter) return null;

  const text = workoutRowText(row);
  const exercises = Number(text.match(/(\d+)\s*esercizi/i)?.[1] || 0) || 0;
  const supersets = Number(text.match(/(\d+)\s*superset/i)?.[1] || 0) || 0;

  return { letter, exercises, supersets };
}

function normalizeWorkoutHyphenation(value) {
  return cleanWorkoutPdfLine(
    String(value || "")
      .replace(/([A-Za-zÀ-ÿ])\-\s+([A-Za-zÀ-ÿ])/g, "$1$2")
      .replace(/\s+\-/g, "-")
  );
}

function parseWorkoutSeriesByColumns(rows = []) {
  const weekValues = new Map();
  let leftWeek = 0;
  let rightWeek = 0;

  rows.forEach((row) => {
    const seriesItems = workoutColumnItems(row, 235, 410);
    if (seriesItems.length === 0) return;

    const leftText = workoutItemsText(seriesItems.filter((item) => item.x < 305));
    const rightText = workoutItemsText(seriesItems.filter((item) => item.x >= 305));

    const processSide = (text, side) => {
      const clean = cleanWorkoutPdfLine(text);
      if (!clean) return;

      const labelMatch = clean.match(/^Sett\.?\s*(\d+)\s*(.*)$/i);
      if (labelMatch) {
        const weekNumber = Number(labelMatch[1]) || 0;
        if (side === "left") leftWeek = weekNumber;
        if (side === "right") rightWeek = weekNumber;

        const remainder = cleanWorkoutPdfLine(labelMatch[2] || "");
        if (remainder) {
          const previous = weekValues.get(weekNumber) || "";
          weekValues.set(weekNumber, cleanWorkoutPdfLine(`${previous} ${remainder}`));
        }
        return;
      }

      const weekNumber = side === "left" ? leftWeek : rightWeek;
      if (!weekNumber) return;

      const previous = weekValues.get(weekNumber) || "";
      weekValues.set(weekNumber, cleanWorkoutPdfLine(`${previous} ${clean}`));
    };

    processSide(leftText, "left");
    processSide(rightText, "right");
  });

  Array.from(weekValues.keys()).forEach((weekNumber) => {
    weekValues.set(weekNumber, normalizeWorkoutHyphenation(weekValues.get(weekNumber)));
  });

  return weekValues;
}

function parseWorkoutExerciseRows(rowSegment = [], titleRowIndex = 0, durationWeeks = 4) {
  const titleRow = rowSegment[titleRowIndex] || rowSegment.find(isWorkoutExerciseTitleFromRow) || null;
  const exerciseName = cleanWorkoutPdfLine(workoutExerciseColumnText(titleRow));
  if (!exerciseName) return null;

  const weekValues = parseWorkoutSeriesByColumns(rowSegment);
  const recoveryLine = cleanWorkoutPdfLine(
    rowSegment
      .map((row) => workoutColumnText(row, 410, 480))
      .filter(Boolean)
      .join(" ")
  );
  const recoverySeconds = recoveryLine ? workoutRecoverySeconds(recoveryLine) : 90;
  const executionMode = normalizeWorkoutHyphenation(
    rowSegment
      .map((row) => workoutColumnText(row, 480, 760))
      .filter(Boolean)
      .join(" ")
  );
  const supersetText = cleanWorkoutPdfLine(
    rowSegment
      .map((row) => workoutColumnText(row, 760, Infinity))
      .filter(Boolean)
      .join(" ")
  );
  const supersetMatch = supersetText.match(/SS\s*\d+/i);
  const groupLabel = supersetMatch ? supersetMatch[0].replace(/\s+/g, "").toUpperCase() : "";
  const lastWeek = Math.max(0, ...Array.from(weekValues.keys()));
  const firstWeek = Math.min(...Array.from(weekValues.keys()).filter((value) => Number.isFinite(value)));
  const baseWeekValue = weekValues.get(1) || weekValues.get(firstWeek) || weekValues.get(lastWeek) || "";
  const parsedBase = parseWorkoutSetsReps(baseWeekValue);
  const hasSuperset = Boolean(groupLabel) || /\bSUPERSET\b/i.test(executionMode);
  const safeDurationWeeks = Math.max(Number(durationWeeks) || 4, lastWeek || 4);

  const progressions = Array.from({ length: safeDurationWeeks }).map((_, index) => {
    const weekNumber = index + 1;
    const value = weekValues.get(weekNumber) || "";
    const parsed = parseWorkoutSetsReps(value);

    return {
      temp_id: uid(),
      week_number: weekNumber,
      target_sets: parsed.sets,
      target_reps: parsed.reps,
      target_load_text: value,
      target_load_kg: "",
      target_rpe: parsed.target_rpe,
      target_rir: parsed.target_rir,
      recovery_seconds: recoveryLine ? String(recoverySeconds) : "",
      notes: value && !parsed.sets && !parsed.reps ? value : ""
    };
  });

  return {
    temp_id: uid(),
    exercise_name: exerciseName,
    exercise_media_id: "",
    sets: parsedBase.sets || "3",
    reps: parsedBase.reps || baseWeekValue || "8-10",
    recovery_seconds: recoverySeconds,
    target_rpe: parsedBase.target_rpe,
    target_rir: parsedBase.target_rir,
    video_url: "",
    image_url: "",
    notes: executionMode,
    group_type: hasSuperset ? "superserie" : "",
    group_label: hasSuperset ? groupLabel || "SS" : "",
    has_weekly_progression: weekValues.size > 0,
    progressions
  };
}

function nearestWorkoutSegmentStart(rows, titleIndex, previousTitleIndex) {
  let start = titleIndex;
  const minIndex = Math.max(previousTitleIndex + 1, titleIndex - 6);

  for (let index = titleIndex - 1; index >= minIndex; index -= 1) {
    const row = rows[index];
    const exerciseColumn = workoutExerciseColumnText(row);
    const seriesColumn = workoutColumnText(row, 235, 410);
    const rowText = workoutRowText(row);

    if (exerciseColumn) break;
    if (isWorkoutTableHeader(rowText)) break;
    if (extractWorkoutDayMetaFromRow(row)) break;
    if (seriesColumn || /Sett\.?\s*\d+/i.test(rowText)) {
      start = index;
      continue;
    }
  }

  return start;
}

function parseWorkoutRowsForDay(rows = [], durationWeeks = 4, expectedCount = 0) {
  const cleanRows = rows.filter((row) => !isWorkoutTableHeader(workoutRowText(row)));
  const titleIndexes = [];

  cleanRows.forEach((row, index) => {
    if (isWorkoutExerciseTitleFromRow(row)) titleIndexes.push(index);
  });

  const segmentStarts = titleIndexes.map((titleIndex, position) =>
    nearestWorkoutSegmentStart(cleanRows, titleIndex, titleIndexes[position - 1] ?? -1)
  );

  const exercises = titleIndexes
    .map((titleIndex, position) => {
      const start = segmentStarts[position];
      const end = segmentStarts[position + 1] ?? cleanRows.length;
      const segment = cleanRows.slice(start, end);
      const localTitleIndex = Math.max(0, titleIndex - start);
      return parseWorkoutExerciseRows(segment, localTitleIndex, durationWeeks);
    })
    .filter(Boolean);

  if (expectedCount && exercises.length > expectedCount) {
    return exercises.slice(0, expectedCount);
  }

  return exercises;
}

function parseWorkoutPdfPagesForBuilder(pages = [], lines = [], sourceName = "scheda.pdf") {
  const normalizedLines = normalizeWorkoutPdfLines(lines);
  const durationWeeks = extractWorkoutProgramDuration(normalizedLines);
  const goal = extractWorkoutProgramGoal(normalizedLines);
  const athleteName = extractWorkoutAthleteName(normalizedLines);
  const flatRows = [];

  (pages || []).forEach((page) => {
    (page.rows || []).forEach((row) => {
      flatRows.push({ ...row, pageNumber: page.pageNumber });
    });
  });

  const dayHeaders = [];
  flatRows.forEach((row, index) => {
    const meta = extractWorkoutDayMetaFromRow(row);
    if (meta) dayHeaders.push({ index, ...meta });
  });

  const days = dayHeaders.map((header, position) => {
    const end = dayHeaders[position + 1]?.index ?? flatRows.length;
    const dayRows = flatRows.slice(header.index + 1, end);
    const exercises = parseWorkoutRowsForDay(dayRows, durationWeeks, header.exercises);

    return {
      temp_id: uid(),
      title: `Allenamento ${header.letter}`,
      estimated_minutes: 60,
      notes: [
        `Importato da PDF${sourceName ? `: ${sourceName}` : ""}`,
        header.exercises ? `PDF: ${header.exercises} esercizi${header.supersets ? ` · ${header.supersets} superset` : ""}.` : ""
      ].filter(Boolean).join("\n"),
      exercises: exercises.length ? exercises : [defaultExerciseRow()]
    };
  });

  const totalExercises = days.reduce((sum, day) => sum + day.exercises.filter((exercise) => exercise.exercise_name).length, 0);
  const expectedExercises = dayHeaders.reduce((sum, header) => sum + (Number(header.exercises) || 0), 0);
  const supersetCount = days.reduce(
    (sum, day) =>
      sum + new Set(day.exercises.map((exercise) => exercise.group_label).filter(Boolean)).size,
    0
  );
  const foundWeeks = days.reduce(
    (max, day) =>
      Math.max(
        max,
        ...day.exercises.flatMap((exercise) =>
          (exercise.progressions || []).filter((progression) => progression.target_load_text).map((progression) => Number(progression.week_number) || 0)
        )
      ),
    0
  );

  return {
    builder: {
      title: athleteName ? `Scheda ${athleteName}` : "Programma importato da PDF",
      goal: goal || "",
      start_date: today(),
      end_date: "",
      duration_weeks: durationWeeks,
      level: "intermedio",
      location: "palestra",
      notes: [
        `Importato da PDF: ${sourceName || "scheda allenamento"}.`,
        expectedExercises ? `Conteggio PDF: ${expectedExercises} esercizi totali.` : "",
        foundWeeks && foundWeeks < durationWeeks
          ? `Nel PDF sono state riconosciute progressioni fino alla settimana ${foundWeeks}; completa manualmente le settimane restanti se necessario.`
          : "Controlla la bozza prima della pubblicazione al cliente."
      ].filter(Boolean).join("\n"),
      days: days.length ? days : [defaultWorkoutDay("A")]
    },
    summary: {
      sourceName,
      pageCount: pages?.length || 0,
      days: days.length,
      exercises: totalExercises,
      expectedExercises,
      groups: supersetCount,
      durationWeeks,
      foundWeeks,
      warnings: [
        days.length === 0 ? "Nessun allenamento riconosciuto nel PDF." : "",
        expectedExercises && totalExercises !== expectedExercises
          ? `Controlla la bozza: letti ${totalExercises} esercizi su ${expectedExercises} indicati nel PDF.`
          : "",
        totalExercises === 0 ? "Nessun esercizio riconosciuto: verifica che il PDF sia esportato come testo." : ""
      ].filter(Boolean)
    }
  };
}

function parseWorkoutPdfLinesForBuilder(lines = [], sourceName = "scheda.pdf") {
  const normalizedLines = normalizeWorkoutPdfLines(lines);
  const durationWeeks = extractWorkoutProgramDuration(normalizedLines);
  const goal = extractWorkoutProgramGoal(normalizedLines);
  const athleteName = extractWorkoutAthleteName(normalizedLines);
  const dayHeaderIndexes = [];

  normalizedLines.forEach((line, index) => {
    const letter = extractWorkoutDayLetter(line);
    if (letter) dayHeaderIndexes.push({ index, letter });
  });

  const days = dayHeaderIndexes.map((header, position) => {
    const end = dayHeaderIndexes[position + 1]?.index ?? normalizedLines.length;
    const dayLines = normalizedLines.slice(header.index + 1, end);
    const exercises = parseWorkoutDayLines(dayLines, durationWeeks);

    return {
      temp_id: uid(),
      title: `Allenamento ${header.letter}`,
      estimated_minutes: 60,
      notes: `Importato da PDF${sourceName ? `: ${sourceName}` : ""}`,
      exercises: exercises.length ? exercises : [defaultExerciseRow()]
    };
  });

  const totalExercises = days.reduce((sum, day) => sum + day.exercises.filter((exercise) => exercise.exercise_name).length, 0);
  const supersetCount = days.reduce(
    (sum, day) =>
      sum + new Set(day.exercises.map((exercise) => exercise.group_label).filter(Boolean)).size,
    0
  );
  const foundWeeks = days.reduce(
    (max, day) =>
      Math.max(
        max,
        ...day.exercises.flatMap((exercise) =>
          (exercise.progressions || []).filter((progression) => progression.target_load_text).map((progression) => Number(progression.week_number) || 0)
        )
      ),
    0
  );

  return {
    builder: {
      title: athleteName ? `Scheda ${athleteName}` : "Programma importato da PDF",
      goal: goal || "",
      start_date: today(),
      end_date: "",
      duration_weeks: durationWeeks,
      level: "intermedio",
      location: "palestra",
      notes: [
        `Importato da PDF: ${sourceName || "scheda allenamento"}.`,
        foundWeeks && foundWeeks < durationWeeks
          ? `Nel PDF sono state riconosciute progressioni fino alla settimana ${foundWeeks}; completa manualmente le settimane restanti se necessario.`
          : "Controlla la bozza prima della pubblicazione al cliente."
      ].filter(Boolean).join("\n"),
      days: days.length ? days : [defaultWorkoutDay("A")]
    },
    summary: {
      sourceName,
      pageCount: 0,
      days: days.length,
      exercises: totalExercises,
      groups: supersetCount,
      durationWeeks,
      foundWeeks,
      warnings: [
        days.length === 0 ? "Nessun allenamento riconosciuto nel PDF." : "",
        totalExercises === 0 ? "Nessun esercizio riconosciuto: verifica che il PDF sia esportato come testo." : ""
      ].filter(Boolean)
    }
  };
}

async function extractWorkoutPdfForBuilder(file) {
  const extraction = await extractWorkoutTextFromPdfFile(file);
  const rowParsed = parseWorkoutPdfPagesForBuilder(
    extraction.pages || [],
    extraction.lines || [],
    file?.name || "scheda.pdf"
  );
  const lineParsed = parseWorkoutPdfLinesForBuilder(extraction.lines || [], file?.name || "scheda.pdf");
  const rowScore = Number(rowParsed.summary?.exercises || 0);
  const lineScore = Number(lineParsed.summary?.exercises || 0);
  const parsed = rowScore >= lineScore ? rowParsed : lineParsed;

  return {
    ...parsed,
    summary: {
      ...parsed.summary,
      pageCount: extraction.pageCount || 0,
      parserMode: rowScore >= lineScore ? "rows" : "lines"
    }
  };
}

async function loadWorkoutExcelLibrary() {
  if (typeof window === "undefined") {
    throw new Error("Import Excel disponibile solo nel browser.");
  }

  if (window.XLSX) return window.XLSX;

  const existingScript = document.getElementById("tmfit-xlsx-library");

  if (existingScript) {
    await new Promise((resolve, reject) => {
      existingScript.addEventListener("load", resolve, { once: true });
      existingScript.addEventListener("error", reject, { once: true });
      setTimeout(resolve, 1200);
    });

    if (window.XLSX) return window.XLSX;
  }

  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.id = "tmfit-xlsx-library";
    script.src = "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js";
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Libreria Excel non caricata. Controlla la connessione e riprova."));
    document.head.appendChild(script);
  });

  if (!window.XLSX) {
    throw new Error("Libreria Excel non disponibile dopo il caricamento.");
  }

  return window.XLSX;
}

function cleanWorkoutExcelCell(value) {
  if (value === null || value === undefined) return "";

  if (value instanceof Date) {
    return value.toLocaleDateString("it-IT");
  }

  return cleanWorkoutPdfLine(
    String(value)
      .replace(/\u00a0/g, " ")
      .replace(/[\r\n]+/g, " · ")
  );
}

function normalizeWorkoutExcelHeader(value) {
  return normalizeWorkoutPdfText(cleanWorkoutExcelCell(value))
    .replace(/[._/\\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function workoutExcelColumnRole(value) {
  const normalized = normalizeWorkoutExcelHeader(value);
  const compact = normalized.replace(/[^A-Z0-9]/g, "");

  if (!normalized) return null;

  const weekMatch = normalized.match(
    /^(?:SETT(?:IMANA)?|WEEK|W)\s*0*([1-9]\d*)\b/i
  );
  if (weekMatch) {
    return { type: "week", weekNumber: Number(weekMatch[1]) };
  }

  if (/ESERCIZ|EXERCISE|MOVIMENTO/.test(compact)) {
    return { type: "exercise" };
  }

  if (
    /SERIE.*RIP|RIP.*SERIE|SETS?.*REPS?|VOLUME|SERIERIP|SERIEBASE|TARGETBASE|PRESCRIZIONEBASE|PRESCRIZIONE/.test(
      compact
    )
  ) {
    return { type: "base" };
  }

  if (/^(?:SERIE|SETS?)$/.test(compact)) {
    return { type: "sets" };
  }

  if (/^(?:RIPETIZIONI?|REPS?)$/.test(compact)) {
    return { type: "reps" };
  }

  if (/RECUPERO|REST|PAUSA/.test(compact)) {
    return { type: "recovery" };
  }

  if (/SUPERSET|SUPERSERIE|TRISET|GRUPPO|CIRCUITO|BLOCCO/.test(compact)) {
    return { type: "group" };
  }

  if (/ESECUZIONE|EXECUTION|MODALITA|INDICAZION|NOTETECNICHE|TECNICA/.test(compact)) {
    return { type: "execution" };
  }

  return null;
}

function workoutExcelHeaderInfo(row = [], rowIndex = -1) {
  const columns = {
    exercise: null,
    base: null,
    sets: null,
    reps: null,
    recovery: null,
    execution: null,
    group: null,
    weeks: new Map()
  };
  let score = 0;

  row.forEach((value, index) => {
    const role = workoutExcelColumnRole(value);
    if (!role) return;

    if (role.type === "week") {
      if (!columns.weeks.has(role.weekNumber)) {
        columns.weeks.set(role.weekNumber, index);
        score += role.weekNumber <= 4 ? 3 : 1;
      }
      return;
    }

    if (columns[role.type] === null) {
      columns[role.type] = index;
      score += role.type === "exercise" ? 6 : role.type === "base" ? 3 : 2;
    }
  });

  return {
    rowIndex,
    score,
    columns,
    valid:
      columns.exercise !== null &&
      (columns.base !== null ||
        (columns.sets !== null && columns.reps !== null) ||
        columns.weeks.size > 0) &&
      score >= 9
  };
}

function findWorkoutExcelHeader(rows = []) {
  let best = null;
  const limit = Math.min(rows.length, 100);

  for (let index = 0; index < limit; index += 1) {
    const candidate = workoutExcelHeaderInfo(rows[index] || [], index);
    if (!best || candidate.score > best.score) best = candidate;
  }

  return best?.valid ? best : null;
}

function defaultWorkoutExcelColumns() {
  return {
    exercise: 0,
    base: 1,
    sets: null,
    reps: null,
    recovery: 2,
    execution: 3,
    group: 4,
    weeks: new Map(
      Array.from({ length: 12 }).map((_, index) => [index + 1, index + 5])
    )
  };
}

function isWorkoutExcelSheetHeader(row = []) {
  const info = workoutExcelHeaderInfo(row);
  return info.valid;
}

function extractWorkoutExcelDayMeta(row = [], fallbackLetter = "") {
  const firstCells = row
    .slice(0, 5)
    .map(cleanWorkoutExcelCell)
    .filter(Boolean);
  const text = cleanWorkoutPdfLine(firstCells.join(" "));
  const normalized = normalizeWorkoutPdfText(text);
  const match = normalized.match(
    /^(?:ALLENAMENTO|WORKOUT|SESSIONE|GIORNO|SCHEDA)\s*[-:]?\s*([A-Z0-9]+)\b(.*)$/i
  );

  if (!match) return null;

  const disabled = /NON\s+USAT|DISATTIV|ESCLUS|SKIP|OFF\b/i.test(normalized);
  const rawSuffix = cleanWorkoutPdfLine(match[2] || "")
    .replace(/^[-:–—\s]+/, "")
    .replace(/\b(?:NON\s+USATO|DISATTIVO|ESCLUSO|SKIP|OFF)\b.*$/i, "")
    .trim();
  const token = String(match[1] || fallbackLetter || "A").toUpperCase();

  return {
    letter: token,
    title: rawSuffix ? `Allenamento ${token} · ${rawSuffix}` : `Allenamento ${token}`,
    disabled
  };
}

function workoutExcelMetadataValue(rows = [], labelPattern) {
  for (const row of rows) {
    const cells = (row || []).map(cleanWorkoutExcelCell);
    const labelIndex = cells.findIndex((cell) => labelPattern.test(cell));
    if (labelIndex < 0) continue;

    const inline = cells[labelIndex].replace(labelPattern, "").replace(/^\s*[:=-]\s*/, "").trim();
    if (inline) return inline;

    const next = cells.slice(labelIndex + 1).find(Boolean);
    if (next) return next;
  }

  return "";
}

function parseWorkoutExcelDuration(rows = []) {
  const text = workoutExcelMetadataValue(rows, /^durata\b/i);
  const match = String(text).match(/(\d+)\s*(?:settimane?|weeks?)?/i);
  const value = match ? Number(match[1]) : 4;
  return Math.max(1, Math.min(12, value || 4));
}

function parseWorkoutExcelGoal(rows = []) {
  return workoutExcelMetadataValue(rows, /^obiettivo\b/i);
}

function parseWorkoutExcelAthlete(rows = []) {
  return workoutExcelMetadataValue(rows, /^(?:nome|atleta|cliente)\b/i);
}

function parseWorkoutExcelTrainingCount(rows = []) {
  const text = workoutExcelMetadataValue(
    rows,
    /^(?:numero\s+allenamenti|n\.?\s*allenamenti|allenamenti)\b/i
  );
  const match = String(text || "").match(/([1-9]\d*)/);
  if (!match) return null;
  return Math.max(1, Math.min(6, Number(match[1]) || 1));
}

function parseWorkoutExcelGroup(value = "", execution = "") {
  const text = cleanWorkoutPdfLine(`${value || ""} ${execution || ""}`);

  if (!text) return { type: "", label: "" };

  const type = /\b(TRI\s*SET|TRISET|TRI-SET)\b/i.test(text)
    ? "triset"
    : /\b(SUPER\s*SET|SUPERSET|SUPERSERIE|SS\s*\d+)\b/i.test(text)
    ? "superserie"
    : "";

  if (!type) return { type: "", label: "" };

  const label =
    text.match(/(?:SUPERSERIE|SUPER\s*SET|SUPERSET|TRI\s*SET|TRISET|TRI-SET)\s*([A-Z]\d*|\d+)/i)?.[1] ||
    text.match(/\bSS\s*(\d+)\b/i)?.[1] ||
    text.match(/\b([A-Z]\d+)\b/i)?.[1] ||
    "";

  return {
    type,
    label: label ? String(label).toUpperCase().replace(/^SS(\d+)$/i, "SS$1") : ""
  };
}

function parseWorkoutExcelRecoverySeconds(value) {
  const text = cleanWorkoutExcelCell(value);
  if (!text || text === "—" || text === "-") return 90;

  const clock = text.match(/^(\d+)\s*:\s*(\d{1,2})$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);

  const minutes = text.match(/(\d+(?:[.,]\d+)?)\s*min/i);
  if (minutes) return Math.max(1, Math.round(Number(minutes[1].replace(",", ".")) * 60));

  const seconds = text.match(/(\d+)\s*(?:sec|secondi?|s)\b/i);
  if (seconds) return Number(seconds[1]) || 90;

  const numeric = Number(text.replace(",", "."));
  return Number.isFinite(numeric) && numeric > 0 ? Math.round(numeric) : 90;
}

function cleanWorkoutExcelWeekValue(value, weekNumber) {
  return cleanWorkoutExcelCell(value)
    .replace(
      new RegExp(`^(?:SETT(?:IMANA)?|WEEK|W)\\s*0*${weekNumber}\\s*[:.\\-–—]?\\s*`, "i"),
      ""
    )
    .trim();
}

function parseWorkoutExcelPrescriptionBlocks(value) {
  const text = cleanWorkoutExcelCell(value).replace(/×/g, "x");
  if (!text) {
    return { blocks: [], totalSets: "", repsBySet: [], reps: "", prescription: "" };
  }

  const blocks = [];
  const matcher = /(\d+)\s*x\s*([^+;·|]+)/gi;
  let match = null;

  while ((match = matcher.exec(text))) {
    const sets = Math.max(0, Number(match[1]) || 0);
    let reps = cleanWorkoutPdfLine(match[2] || "")
      .replace(/\b(?:RIR|RPE|CARICO|LOAD|KG|%)\b.*$/i, "")
      .replace(/^[\s:=-]+|[\s:=-]+$/g, "")
      .trim();

    if (!sets || !reps) continue;

    blocks.push({ sets, reps });
  }

  if (!blocks.length) {
    return { blocks: [], totalSets: "", repsBySet: [], reps: "", prescription: "" };
  }

  const totalSets = blocks.reduce((sum, block) => sum + block.sets, 0);
  const repsBySet = blocks.flatMap((block) =>
    Array.from({ length: block.sets }).map(() => block.reps)
  );
  const reps =
    blocks.length > 1
      ? repsBySet.join(" | ")
      : blocks[0].reps;
  const prescription = blocks
    .map((block) => `${block.sets}x${block.reps}`)
    .join(" + ");

  return {
    blocks,
    totalSets: String(totalSets),
    repsBySet,
    reps,
    prescription
  };
}

function workoutRepsSequence(value) {
  return String(value || "")
    .split("|")
    .map((item) => cleanWorkoutPdfLine(item))
    .filter(Boolean);
}

function workoutTargetRepsForSet(value, setIndex = 0) {
  const sequence = workoutRepsSequence(value);
  if (sequence.length <= 1) return String(value || "").trim();

  return sequence[Math.max(0, Math.min(Number(setIndex) || 0, sequence.length - 1))] || "";
}

function workoutSetsRepsDisplay(sets, reps, fallback = "—") {
  const cleanSets = String(sets ?? "").trim();
  const cleanReps = String(reps ?? "").trim();
  const sequence = workoutRepsSequence(cleanReps);

  if (sequence.length > 1) {
    const blocks = [];
    sequence.forEach((rep) => {
      const previous = blocks[blocks.length - 1];
      if (previous && previous.rep === rep) {
        previous.count += 1;
      } else {
        blocks.push({ rep, count: 1 });
      }
    });

    return blocks.map((block) => `${block.count}×${block.rep}`).join(" + ");
  }

  if (cleanSets && cleanReps) return `${cleanSets}×${cleanReps}`;
  if (cleanSets || cleanReps) return cleanSets || cleanReps;
  return fallback;
}


const TMFIT_WORKOUT_RX_PREFIX = "[[TMFIT_RX:";
const TMFIT_WORKOUT_RX_SUFFIX = "]]";

function cleanStoredWorkoutProgressionNotes(value) {
  return cleanWorkoutPdfLine(
    String(value || "").replace(/\[\[TMFIT_RX:[\s\S]*?\]\]/gi, " ")
  );
}

function storedWorkoutProgressionPrescription(value) {
  const match = String(value || "").match(/\[\[TMFIT_RX:([\s\S]*?)\]\]/i);
  return match ? cleanWorkoutPdfLine(match[1]) : "";
}

function workoutPrescriptionFromValue(value) {
  const structured = parseWorkoutExcelPrescriptionBlocks(value);
  return structured.prescription || "";
}

function workoutProgressionPrescriptionText(progression, exercise = null) {
  if (!progression) {
    return workoutSetsRepsDisplay(exercise?.sets, exercise?.reps, "—");
  }

  const stored = storedWorkoutProgressionPrescription(progression.notes);
  if (stored) return stored.replace(/x/g, "×");

  const fromSource = workoutPrescriptionFromValue(progression._excel_source_value || "");
  if (fromSource) return fromSource.replace(/x/g, "×");

  return workoutSetsRepsDisplay(
    progression.target_sets || exercise?.sets,
    progression.target_reps || exercise?.reps,
    "—"
  );
}

function workoutProgressionRepsBySet(progression, exercise = null) {
  const stored = storedWorkoutProgressionPrescription(progression?.notes);
  const source = stored || progression?._excel_source_value || "";
  const structured = parseWorkoutExcelPrescriptionBlocks(source);
  if (structured.repsBySet.length > 0) return structured.repsBySet;

  const direct = workoutRepsSequence(progression?.target_reps || "");
  if (direct.length > 1) return direct;

  const fallback = workoutRepsSequence(exercise?.reps || "");
  if (!progression && fallback.length > 1) return fallback;

  return [];
}

function workoutProgressionNotesForStorage(progression) {
  const humanNotes = cleanStoredWorkoutProgressionNotes(progression?.notes || "");
  const sourcePrescription =
    workoutPrescriptionFromValue(progression?._excel_source_value || "") ||
    workoutSetsRepsDisplay(progression?.target_sets, progression?.target_reps, "");

  if (!sourcePrescription || sourcePrescription === "—") return humanNotes || null;
  const marker = `${TMFIT_WORKOUT_RX_PREFIX}${sourcePrescription.replace(/×/g, "x")}${TMFIT_WORKOUT_RX_SUFFIX}`;
  return [humanNotes, marker].filter(Boolean).join(" ") || null;
}

function parseWorkoutExcelSetsReps(value) {
  const text = cleanWorkoutExcelCell(value).replace(/×/g, "x");
  const parsed = parseWorkoutSetsReps(text);
  const structured = parseWorkoutExcelPrescriptionBlocks(text);

  if (structured.blocks.length > 0) {
    parsed.sets = structured.totalSets;
    parsed.reps = structured.reps;
    parsed.prescription = structured.prescription;
    parsed.reps_by_set = structured.repsBySet;
    return parsed;
  }

  const explicit = text.match(
    /(\d+(?:\s*(?:-|–)\s*\d+)?)\s*x\s*((?:\d+(?:\s*(?:-|–|\/)\s*\d+)?|AMRAP|MAX|CEDIMENTO)(?:\s*(?:REPS?|SEC|MIN(?:UTI)?|GIRI?))?)/i
  );

  if (explicit) {
    parsed.sets = explicit[1].replace(/\s+/g, "");
    parsed.reps = cleanWorkoutPdfLine(explicit[2]);
  } else if (parsed.reps) {
    parsed.reps = cleanWorkoutPdfLine(
      parsed.reps.replace(
        /\s+(?:RIR|RPE|@|CARICO|TEMPO|PAUSA|NOTE?|KG|%)\b.*$/i,
        ""
      )
    );
  }

  return parsed;
}

function workoutExcelProgressionLoadText(value) {
  const text = cleanWorkoutExcelCell(value);
  if (!text) return "";

  const explicitKg = text.match(
    /(?:@|CARICO\s*[:=]?\s*)?([+\-]?\d+(?:[.,]\d+)?\s*KG)\b/i
  );
  if (explicitKg) return cleanWorkoutPdfLine(explicitKg[1]);

  const percentage = text.match(/(?:@|CARICO\s*[:=]?\s*)?([+\-]?\d+(?:[.,]\d+)?\s*%(?:\s*1\s*RM\b)?)/i);
  if (percentage) return cleanWorkoutPdfLine(percentage[1]);

  return "";
}

// I carichi relativi (percentuali) non sono pesi effettivi in kg.
function workoutTargetLoadLabel(loadText, loadKg) {
  const text = String(loadText ?? "").trim();
  if (text) return /^\d+(?:[.,]\d+)?$/.test(text) ? `${text} kg` : text;
  const kg = String(loadKg ?? "").trim();
  return kg ? `${kg} kg` : "";
}

function workoutTargetLoadKg(loadText, loadKg) {
  const text = String(loadKg ?? "").trim() || String(loadText ?? "").trim();
  const match = text.match(/^(\d+(?:[.,]\d+)?)\s*(?:kg)?$/i);
  return match ? match[1] : "";
}

function workoutExcelProgressionNotes(value) {
  let text = cleanWorkoutExcelCell(value);
  if (!text) return "";

  text = text
    .replace(
      /\b\d+\s*[x×]\s*[^+;·|]+/gi,
      " "
    )
    .replace(/\bRIR\s*\d+(?:\s*(?:-|–)\s*\d+)?/gi, "")
    .replace(/\bRPE\s*\d+(?:\s*(?:-|–)\s*\d+)?/gi, "")
    .replace(/(?:@|CARICO\s*[:=]?\s*)?[+\-]?\d+(?:[.,]\d+)?\s*(?:KG|%(?:\s*1\s*RM\b)?)/gi, "")
    .replace(/[@·;|]+/g, " ");

  return cleanWorkoutPdfLine(text);
}

function workoutExcelCellAt(row, index) {
  if (index === null || index === undefined || index < 0) return "";
  return cleanWorkoutExcelCell(row?.[index]);
}

function workoutExcelWeekValues(row = [], columns = defaultWorkoutExcelColumns(), durationWeeks = 4) {
  const safeWeeks = Math.max(1, Math.min(12, Number(durationWeeks) || 4));
  return Array.from({ length: safeWeeks }).map((_, index) => {
    const weekNumber = index + 1;
    const columnIndex = columns.weeks?.get(weekNumber);
    return cleanWorkoutExcelWeekValue(workoutExcelCellAt(row, columnIndex), weekNumber);
  });
}

function parseWorkoutExcelExerciseRow(
  row = [],
  durationWeeks = 4,
  columns = defaultWorkoutExcelColumns()
) {
  const exerciseName = workoutExcelCellAt(row, columns.exercise);
  const separateSets = workoutExcelCellAt(row, columns.sets);
  const separateReps = workoutExcelCellAt(row, columns.reps);
  const fixed =
    workoutExcelCellAt(row, columns.base) ||
    (separateSets || separateReps
      ? `${separateSets || ""}x${separateReps || ""}`
      : "");
  const recovery = workoutExcelCellAt(row, columns.recovery);
  const execution = workoutExcelCellAt(row, columns.execution);
  const groupRaw = workoutExcelCellAt(row, columns.group);
  const weekValues = workoutExcelWeekValues(row, columns, durationWeeks);

  if (!exerciseName) return null;
  if (extractWorkoutExcelDayMeta(row)) return null;
  if (isWorkoutBadExerciseTitle(exerciseName)) return null;

  const firstWeeklyValue = weekValues.find(Boolean) || "";
  const baseParsed = parseWorkoutExcelSetsReps(fixed || firstWeeklyValue);
  const recoverySeconds = parseWorkoutExcelRecoverySeconds(recovery);
  const groupMeta = parseWorkoutExcelGroup(groupRaw, execution);
  const safeDurationWeeks = Math.max(1, Math.min(12, Number(durationWeeks) || 4));

  const progressions = Array.from({ length: safeDurationWeeks }).map((_, index) => {
    const weekNumber = index + 1;
    const value = weekValues[index] || "";
    const parsed = parseWorkoutExcelSetsReps(value);

    return {
      temp_id: uid(),
      week_number: weekNumber,
      _excel_source_value: value,
      target_sets: value ? parsed.sets || baseParsed.sets : "",
      target_reps: value ? parsed.reps || baseParsed.reps : "",
      target_load_text: value ? workoutExcelProgressionLoadText(value) : "",
      target_load_kg: "",
      target_rpe: value ? parsed.target_rpe || (fixed ? baseParsed.target_rpe : "") : "",
      target_rir: value ? parsed.target_rir || (fixed ? baseParsed.target_rir : "") : "",
      recovery_seconds:
        value && recovery && recovery !== "—" && recovery !== "-"
          ? String(recoverySeconds)
          : "",
      notes: value ? workoutExcelProgressionNotes(value) : ""
    };
  });

  return {
    temp_id: uid(),
    exercise_name: exerciseName,
    exercise_media_id: "",
    sets: baseParsed.sets || "3",
    reps: baseParsed.reps || fixed || firstWeeklyValue || "8-10",
    recovery_seconds: recoverySeconds,
    target_rpe: baseParsed.target_rpe,
    target_rir: baseParsed.target_rir,
    video_url: "",
    image_url: "",
    notes: execution,
    group_type: groupMeta.type,
    group_label: groupMeta.label,
    has_weekly_progression: weekValues.some(Boolean),
    progressions
  };
}

function mergeWorkoutExcelContinuation(
  exercise,
  row = [],
  durationWeeks = 4,
  columns = defaultWorkoutExcelColumns()
) {
  if (!exercise) return false;

  const execution = workoutExcelCellAt(row, columns.execution);
  const recovery = workoutExcelCellAt(row, columns.recovery);
  const groupRaw = workoutExcelCellAt(row, columns.group);
  const weekValues = workoutExcelWeekValues(row, columns, durationWeeks);
  const hasContinuation = Boolean(execution || recovery || groupRaw || weekValues.some(Boolean));

  if (!hasContinuation) return false;

  if (execution) {
    exercise.notes = cleanWorkoutPdfLine(
      [exercise.notes, execution].filter(Boolean).join(" · ")
    );
  }

  if (recovery && recovery !== "—" && recovery !== "-") {
    exercise.recovery_seconds = parseWorkoutExcelRecoverySeconds(recovery);
  }

  const groupMeta = parseWorkoutExcelGroup(groupRaw, execution);
  if (groupMeta.type) exercise.group_type = groupMeta.type;
  if (groupMeta.label) exercise.group_label = groupMeta.label;

  weekValues.forEach((value, index) => {
    if (!value) return;
    const progression = exercise.progressions?.[index];
    if (!progression) return;

    const parsed = parseWorkoutExcelSetsReps(value);
    const loadText = workoutExcelProgressionLoadText(value);
    const notes = workoutExcelProgressionNotes(value);
    progression._excel_source_value = cleanWorkoutPdfLine(
      [progression._excel_source_value, value].filter(Boolean).join(" · ")
    );
    progression.target_sets = parsed.sets || progression.target_sets;
    progression.target_reps = parsed.reps || progression.target_reps;
    progression.target_rpe = parsed.target_rpe || progression.target_rpe;
    progression.target_rir = parsed.target_rir || progression.target_rir;
    progression.target_load_text = cleanWorkoutPdfLine(
      [progression.target_load_text, loadText].filter(Boolean).join(" · ")
    );
    progression.notes = cleanWorkoutPdfLine(
      [progression.notes, notes].filter(Boolean).join(" · ")
    );
  });

  exercise.has_weekly_progression =
    exercise.has_weekly_progression || weekValues.some(Boolean);
  return true;
}

function scoreWorkoutExcelSheet(rows = [], sheetName = "") {
  const header = findWorkoutExcelHeader(rows);
  let score = header?.score || 0;
  if (/^SCHEDA$/i.test(sheetName)) score += 30;
  else if (/SCHEDA|ALLENAMENTO|WORKOUT|PROGRAMMA/i.test(sheetName)) score += 12;

  score += rows.slice(0, 120).filter((row) => extractWorkoutExcelDayMeta(row)).length * 5;
  return { score, header };
}

function parseWorkoutExcelWorkbookForBuilder(workbook, sourceName = "scheda.xlsx") {
  const XLSX = typeof window !== "undefined" ? window.XLSX : null;

  if (!XLSX) {
    throw new Error("Libreria Excel non disponibile.");
  }

  const candidates = (workbook.SheetNames || [])
    .map((sheetName) => {
      const sheet = workbook.Sheets?.[sheetName];
      if (!sheet) return null;

      const rows = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        raw: false,
        defval: "",
        blankrows: false
      });
      const scored = scoreWorkoutExcelSheet(rows, sheetName);
      return { sheetName, rows, ...scored };
    })
    .filter(Boolean)
    .sort((left, right) => right.score - left.score);

  if (candidates.length === 0) {
    throw new Error("Nessun foglio Excel leggibile trovato.");
  }

  const exactSheet = candidates.find((item) => /^SCHEDA$/i.test(item.sheetName));
  const selectedSheets = exactSheet
    ? [exactSheet]
    : candidates.filter(
        (item, index) =>
          item.header?.valid &&
          (index === 0 || /SCHEDA|ALLENAMENTO|WORKOUT|PROGRAMMA/i.test(item.sheetName))
      );
  const sheetsToParse = selectedSheets.length ? selectedSheets : [candidates[0]];
  const allRows = candidates.flatMap((item) => item.rows || []);
  const durationWeeks = parseWorkoutExcelDuration(allRows);
  const goal = parseWorkoutExcelGoal(allRows);
  const athleteName = parseWorkoutExcelAthlete(allRows);
  const trainingCount = parseWorkoutExcelTrainingCount(allRows);
  const days = [];
  const warnings = [];
  let nextFallbackLetterCode = "A".charCodeAt(0);

  sheetsToParse.forEach(({ sheetName, rows, header }) => {
    const columns = header?.columns || defaultWorkoutExcelColumns();
    let currentDay = null;
    let skipCurrentDay = false;
    let lastExercise = null;

    rows.forEach((sourceRow, rowIndex) => {
      const row = Array.from({ length: Math.max(sourceRow.length, 16) }).map(
        (_, index) => sourceRow[index] ?? ""
      );
      const fallbackLetter = String.fromCharCode(nextFallbackLetterCode);
      const dayMeta = extractWorkoutExcelDayMeta(row, fallbackLetter);

      if (dayMeta) {
        const exceedsConfiguredDays =
          trainingCount && days.length >= trainingCount;
        skipCurrentDay = dayMeta.disabled || exceedsConfiguredDays;
        lastExercise = null;
        currentDay = skipCurrentDay
          ? null
          : {
              temp_id: uid(),
              title: dayMeta.title,
              estimated_minutes: 60,
              notes: `Importato da Excel: ${sourceName || "scheda allenamento"}.`,
              exercises: []
            };

        if (currentDay) {
          days.push(currentDay);
          nextFallbackLetterCode += 1;
        }
        return;
      }

      if (rowIndex === header?.rowIndex || isWorkoutExcelSheetHeader(row)) return;

      if (!currentDay && header && rowIndex > header.rowIndex) {
        const fallbackToken = /ALLENAMENTO\s*([A-Z0-9]+)/i.exec(sheetName)?.[1] ||
          String.fromCharCode(nextFallbackLetterCode);
        currentDay = {
          temp_id: uid(),
          title: /^SCHEDA$/i.test(sheetName)
            ? `Allenamento ${fallbackToken}`
            : cleanWorkoutPdfLine(sheetName),
          estimated_minutes: 60,
          notes: `Importato da Excel: ${sourceName || "scheda allenamento"}.`,
          exercises: []
        };
        days.push(currentDay);
        nextFallbackLetterCode += 1;
      }

      if (!currentDay || skipCurrentDay) return;

      const exerciseName = workoutExcelCellAt(row, columns.exercise);
      if (!exerciseName) {
        mergeWorkoutExcelContinuation(lastExercise, row, durationWeeks, columns);
        return;
      }

      const exercise = parseWorkoutExcelExerciseRow(row, durationWeeks, columns);
      if (exercise) {
        currentDay.exercises.push(exercise);
        lastExercise = exercise;
      }
    });
  });

  const uniqueDays = days.filter((day, index, array) => {
    const key = normalizeWorkoutPdfText(day.title);
    return array.findIndex((candidate) => normalizeWorkoutPdfText(candidate.title) === key) === index;
  });

  uniqueDays.forEach((day) => {
    if (!day.exercises.length) {
      warnings.push(`${day.title}: nessun esercizio riconosciuto.`);
      day.exercises = [defaultExerciseRow()];
    }
  });

  const totalExercises = uniqueDays.reduce(
    (sum, day) => sum + day.exercises.filter((exercise) => exercise.exercise_name).length,
    0
  );
  const groupCount = uniqueDays.reduce(
    (sum, day) =>
      sum + new Set(day.exercises.map((exercise) => exercise.group_label).filter(Boolean)).size,
    0
  );
  const foundWeeks = uniqueDays.reduce(
    (max, day) =>
      Math.max(
        max,
        ...day.exercises.flatMap((exercise) =>
          (exercise.progressions || [])
            .filter((progression) =>
              String(progression._excel_source_value || "").trim()
            )
            .map((progression) => Number(progression.week_number) || 0)
        )
      ),
    0
  );
  const declaredDurationWeeks = Math.max(
    1,
    Math.min(12, Number(durationWeeks) || 4)
  );
  const headerWeekNumbers = sheetsToParse.flatMap(({ header }) =>
    Array.from(header?.columns?.weeks?.keys?.() || [])
      .map((value) => Number(value) || 0)
      .filter((value) => value >= 1 && value <= 12)
  );
  const highestWeekColumn = Math.max(0, ...headerWeekNumbers);

  // La durata effettiva non dipende dal fatto che ogni esercizio abbia una
  // progressione in ogni settimana. Se una settimana è vuota, il cliente
  // eredita l'ultima prescrizione precedente. Usiamo invece CONFIG, limitato
  // alle colonne SETT. realmente presenti nel file: CONFIG=5 + colonne W1-W4
  // => 4 settimane; CONFIG=8 + template W1-W12 => 8 settimane.
  const effectiveDurationWeeks = highestWeekColumn
    ? Math.max(1, Math.min(declaredDurationWeeks, highestWeekColumn))
    : declaredDurationWeeks;

  uniqueDays.forEach((day) => {
    day.exercises.forEach((exercise) => {
      exercise.progressions = (exercise.progressions || []).slice(
        0,
        effectiveDurationWeeks
      );
    });
  });

  const incompleteProgressions = 0;
  const sheetLabel = sheetsToParse.map((item) => item.sheetName).join(", ");

  return {
    builder: {
      title: athleteName ? `Scheda ${athleteName}` : "Programma importato da Excel",
      goal: goal || "",
      start_date: today(),
      end_date: "",
      duration_weeks: effectiveDurationWeeks,
      level: "intermedio",
      location: "palestra",
      notes: [
        `Importato da Excel: ${sourceName || "scheda allenamento"}.`,
        `Fonte lettura: ${sheetLabel}. Intestazioni e colonne riconosciute automaticamente.`,
        highestWeekColumn && highestWeekColumn < declaredDurationWeeks
          ? `Il file dichiara ${declaredDurationWeeks} settimane ma contiene colonne fino a SETT. ${highestWeekColumn}. TMFIT userà ${effectiveDurationWeeks} settimane.`
          : foundWeeks && foundWeeks < effectiveDurationWeeks
          ? `Alcuni esercizi non cambiano in tutte le settimane: TMFIT manterrà automaticamente l'ultima prescrizione disponibile nelle settimane successive.`
          : "Controlla la bozza prima della pubblicazione al cliente.",
        incompleteProgressions > 0
          ? `${incompleteProgressions} esercizi hanno una progressione settimanale incompleta.`
          : ""
      ]
        .filter(Boolean)
        .join("\n"),
      days: uniqueDays.length ? uniqueDays : [defaultWorkoutDay("A")]
    },
    summary: {
      sourceName,
      parserMode: "excel-smart",
      sheetName: sheetLabel,
      days: uniqueDays.length,
      exercises: totalExercises,
      expectedExercises: 0,
      groups: groupCount,
      durationWeeks: effectiveDurationWeeks,
      declaredDurationWeeks,
      trainingCount: trainingCount || uniqueDays.length,
      foundWeeks,
      warnings: [
        uniqueDays.length === 0 ? "Nessun allenamento riconosciuto nell’Excel." : "",
        totalExercises === 0
          ? "Nessun esercizio riconosciuto: verifica che siano presenti le intestazioni Esercizio e Settimana 1-12."
          : "",
        incompleteProgressions > 0
          ? `${incompleteProgressions} esercizi hanno una o più settimane senza serie/ripetizioni.`
          : "",
        ...warnings
      ].filter(Boolean)
    }
  };
}

async function extractWorkoutExcelForBuilder(file) {
  const XLSX = await loadWorkoutExcelLibrary();
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
  return parseWorkoutExcelWorkbookForBuilder(workbook, file?.name || "scheda.xlsx");
}

function safeWorkoutExcelFilePart(value, fallback = "scheda") {
  const clean = String(value || fallback)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return clean || fallback;
}

function savedProgramWorkoutDays(program) {
  const weeks = sortByOrder(program?.workout_weeks || [], "week_number");
  const baseWeek = weeks[0] || null;
  return sortByOrder(baseWeek?.workout_days || []);
}

function workoutExcelFixedPrescription(exercise) {
  if (!exercise || exercise.has_weekly_progression) return "";

  const sets = String(exercise.sets || "").trim();
  const reps = String(exercise.reps || "").trim();
  const parts = [];

  if (sets || reps) parts.push(workoutSetsRepsDisplay(sets, reps, ""));

  if (String(exercise.target_rir || "").trim()) {
    parts.push(`RIR ${String(exercise.target_rir).trim()}`);
  }
  if (String(exercise.target_rpe || "").trim()) {
    parts.push(`RPE ${String(exercise.target_rpe).trim()}`);
  }

  return parts.join(" · ");
}

function workoutExcelProgressionPrescription(exercise, weekNumber) {
  const progression = (exercise?.workout_exercise_progressions || []).find(
    (item) => Number(item.week_number) === Number(weekNumber)
  );

  if (!progression) return "";

  const sets = String(progression.target_sets || "").trim();
  const reps = String(progression.target_reps || "").trim();
  const loadText = String(progression.target_load_text || "").trim();
  const loadKg = String(progression.target_load_kg || "").trim();
  const rir = String(progression.target_rir || "").trim();
  const rpe = String(progression.target_rpe || "").trim();
  const notes = String(progression.notes || "").trim();
  const parts = [];

  if (sets || reps) parts.push(workoutSetsRepsDisplay(sets, reps, ""));

  if (loadText) parts.push(loadText);
  else if (loadKg) parts.push(`${loadKg} kg`);

  if (rir) parts.push(`RIR ${rir}`);
  if (rpe) parts.push(`RPE ${rpe}`);
  if (notes) parts.push(notes);

  return parts.join(" · ");
}

function workoutExcelExecutionText(exercise) {
  return workoutExerciseExecutionText(exercise);
}

function workoutExcelGroupText(exercise) {
  const meta = workoutGroupMetaForExercise(exercise || {});
  if (!meta?.type) return "";

  const label = String(meta.label || "").trim();
  if (label) {
    return meta.type === "triset" ? `TRISET ${label}` : `SUPERSERIE ${label}`;
  }

  return meta.type === "triset" ? "TRISET" : "SUPERSET";
}

function workoutExcelDayHeading(day, dayIndex) {
  const letter = String.fromCharCode(65 + dayIndex);
  const rawTitle = String(day?.title || "").trim();
  const normalizedTitle = normalizeWorkoutPdfText(rawTitle);
  const generic = [
    `ALLENAMENTO ${letter}`,
    `ALL. ${letter}`,
    `ALLEN ${letter}`,
    `WORKOUT ${letter}`
  ].includes(normalizedTitle);

  return rawTitle && !generic
    ? `ALLENAMENTO ${letter} - ${rawTitle}`
    : `ALLENAMENTO ${letter}`;
}

function applyWorkoutExcelSheetSizing(sheet, durationWeeks) {
  const weekCount = Math.max(4, Number(durationWeeks) || 4);
  sheet["!cols"] = [
    { wch: 31 },
    { wch: 19 },
    { wch: 13 },
    { wch: 34 },
    { wch: 16 },
    ...Array.from({ length: weekCount }).map(() => ({ wch: 19 }))
  ];
}

async function appendWorkoutExerciseBankFromTemplate(XLSX, workbook) {
  try {
    const response = await fetch("/tmfit-workout-template.xlsx", { cache: "no-store" });
    if (!response.ok) return;

    const templateBuffer = await response.arrayBuffer();
    const templateWorkbook = XLSX.read(templateBuffer, { type: "array", cellDates: false });
    const bankRows = [["DISTRETTO", "ESERCIZIO", "ATTREZZATURA", "LIVELLO"]];
    const bankSourceSheet = templateWorkbook.Sheets?.["BANCA DATI"];
    const legacySheet = templateWorkbook.Sheets?.SCHEDA;

    if (bankSourceSheet) {
      const rows = XLSX.utils.sheet_to_json(bankSourceSheet, {
        header: 1,
        raw: false,
        defval: ""
      });

      rows.slice(1).forEach((row) => {
        const values = [row?.[0], row?.[1], row?.[2], row?.[3]].map((value) =>
          String(value || "").trim()
        );
        if (!values[1]) return;
        bankRows.push(values);
      });
    } else if (legacySheet) {
      const rows = XLSX.utils.sheet_to_json(legacySheet, {
        header: 1,
        raw: false,
        defval: ""
      });

      rows.slice(1).forEach((row) => {
        const values = [row?.[11], row?.[12], row?.[13], row?.[14]].map((value) =>
          String(value || "").trim()
        );
        if (!values[1]) return;
        bankRows.push(values);
      });
    } else {
      return;
    }

    if (bankRows.length <= 1) return;

    const bankSheet = XLSX.utils.aoa_to_sheet(bankRows);
    bankSheet["!cols"] = [
      { wch: 20 },
      { wch: 38 },
      { wch: 24 },
      { wch: 18 }
    ];
    XLSX.utils.book_append_sheet(workbook, bankSheet, "BANCA DATI");
  } catch (error) {
    console.warn("TMFIT export Excel: banca dati non allegata", error?.message || error);
  }
}

async function downloadSavedProgramExcel(program, clientName = "Cliente") {
  if (!program) throw new Error("Programma non disponibile.");

  const XLSX = await loadWorkoutExcelLibrary();
  const days = savedProgramWorkoutDays(program);
  if (!days.length) throw new Error("La scheda non contiene allenamenti da esportare.");

  // Use the TMFIT workbook as a base, retaining the other worksheets.
  // SCHEDA follows the user-provided FINAL layout: A-I and week columns.
  const response = await fetch("/tmfit-workout-finale-template.b64", { cache: "no-store" });
  if (!response.ok) throw new Error("Modello Excel originale non disponibile.");
  const base64Template = (await response.text()).replace(/\s+/g, "");
  if (base64Template.length !== 16368 || !base64Template.startsWith("UEsDB")) {
    throw new Error("Il modello Excel originale è incompleto o non valido.");
  }
  const workbook = XLSX.read(base64Template, {
    type: "base64",
    cellStyles: true
  });
  const source = workbook.Sheets?.SCHEDA;
  if (!source) throw new Error("Il modello Excel non contiene il foglio SCHEDA.");

  const weeks = tmfitWorkoutConfiguredWeekNumbers(program);
  const weekCount = Math.max(4, weeks.length, Number(program.duration_weeks) || 4);
  const client = String(clientName || "Cliente").trim() || "Cliente";
  const allExercises = days.flatMap((day) =>
    sortByOrder((day?.workout_blocks || []).flatMap((block) => block.workout_exercises || []))
  );
  const header = [
    "ESERCIZIO", "SERIE/RIP", "RECUPERO", "MODALITÀ ESECUZIONE",
    "SUPERSET/TRISET",
    ...Array.from({ length: weekCount }, (_, index) => `SETT. ${index + 1}`)
  ];
  const blank = () => Array(header.length).fill("");
  const rows = [
    ["TMFIT · SCHEDA ALLENAMENTO — ESPORTAZIONE BUILDER"],
    ["Scheda compilata automaticamente da TMFIT. Ogni riga contiene un esercizio; le settimane riportano le progressioni salvate."],
    ["Cliente", "", "Durata", "", "Obiettivo", "", "Frequenza", "", "Totale esercizi"],
    ["", client, "", `${weekCount} settimane`, "", program.goal || "", "", `${days.length} giorni`, allExercises.length],
    blank(),
    header
  ];
  const rowKinds = ["title", "description", "metadata", "metadata", "blank", "columns"];
  const numberOfDays = Math.max(3, days.length);

  for (let dayIndex = 0; dayIndex < numberOfDays; dayIndex += 1) {
    const day = days[dayIndex];
    const exercises = day
      ? sortByOrder((day.workout_blocks || []).flatMap((block) => block.workout_exercises || []))
      : [];
    rows.push([
      `ALLENAMENTO ${String.fromCharCode(65 + dayIndex)}`,
      `${exercises.length} esercizi`,
      day?.title || (day ? "" : "Nessun esercizio")
    ]);
    rowKinds.push("day");

    exercises.forEach((exercise) => {
      const base = workoutSetsRepsDisplay(exercise.sets || "", exercise.reps || "", "");
      const row = [
        exercise.exercise_name || "",
        base,
        compactWorkoutRecoveryLabel(exercise.recovery_seconds || ""),
        workoutExcelExecutionText(exercise),
        workoutExcelGroupText(exercise)
      ];
      for (let weekNumber = 1; weekNumber <= weekCount; weekNumber += 1) {
        row.push(
          workoutExcelProgressionPrescription(exercise, weekNumber) ||
            (exercise.has_weekly_progression && weekNumber === 1 ? base : "")
        );
      }
      rows.push(row);
      rowKinds.push("exercise");
    });
    // Preserve 21 rows per day from the user's model; expand when necessary.
    for (let i = exercises.length; i < 21; i += 1) {
      rows.push(blank());
      rowKinds.push("exercise");
    }
  }

  rows.push([
    "REGOLE IMPORTANTI: un esercizio per riga; il foglio SCHEDA contiene esercizi, modalità, superset/triset e progressioni."
  ]);
  rowKinds.push("footer");

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const styleRowByKind = {
    title: 0, description: 1, metadata: 3, blank: 4,
    columns: 5, day: 6, exercise: 7, footer: 72
  };
  rows.forEach((row, rowIndex) => {
    const sourceRow = styleRowByKind[rowKinds[rowIndex]];
    for (let colIndex = 0; colIndex < header.length; colIndex += 1) {
      const addr = XLSX.utils.encode_cell({ r: rowIndex, c: colIndex });
      const refAddr = XLSX.utils.encode_cell({ r: sourceRow, c: Math.min(colIndex, 8) });
      const sourceCell = source[refAddr];
      if (!sourceCell || sourceCell.s === undefined) continue;
      if (!sheet[addr]) sheet[addr] = { t: "z" };
      sheet[addr].s = sourceCell.s;
    }
  });
  sheet["!cols"] = [
    { wch: 32 }, { wch: 19 }, { wch: 15 }, { wch: 37 },
    { wch: 17 }, ...Array.from({ length: weekCount }, () => ({ wch: 22 }))
  ];
  sheet["!rows"] = rowKinds.map((kind) => ({
    hpt: kind === "title" ? 30 : kind === "day" ? 25 : kind === "description" ? 25 : 22
  }));
  workbook.Sheets.SCHEDA = sheet;
  XLSX.writeFile(
    workbook,
    `TMFIT-${safeWorkoutExcelFilePart(client, "cliente")}-${safeWorkoutExcelFilePart(program.title || "scheda", "scheda")}.xlsx`,
    { compression: true, cellStyles: true }
  );
}

function dietExtractToNotesBlock(extractedDiet) {
  if (!extractedDiet) return null;

  const hasDailyCards = Array.isArray(extractedDiet.days) && extractedDiet.days.length > 0;
  const hasOptionCards =
    Array.isArray(extractedDiet.optionGroups) && extractedDiet.optionGroups.length > 0;

  if (!hasDailyCards && !hasOptionCards) return null;

  return `${DIET_EXTRACT_START}\n${JSON.stringify(extractedDiet)}\n${DIET_EXTRACT_END}`;
}
function DietInfoGrid({ diet, compact = false }) {
  const info = dietStructuredInfo(diet);
  const cardClass = compact
    ? "rounded-2xl border border-slate-200 bg-white p-3"
    : "rounded-2xl border border-slate-200 bg-white p-4";

  const items = [
    {
      label: "Formato",
      value: dietTypeLabel(diet?.diet_type),
      helper: dietIsPdf(diet) ? "PDF consultabile" : "File allegato"
    },
    {
      label: "Kcal",
      value: info.calorieTarget || "Nel PDF",
      helper: info.calorieTarget ? "Target indicato" : "Leggi piano completo"
    },
    {
      label: "Periodo",
      value: dietPeriodLabel(diet),
      helper: diet?.created_at
        ? `Caricata il ${formatAdminUploadDate(diet.created_at)}`
        : "Data caricamento non disponibile"
    },
    {
      label: "File",
      value: diet?.file_name || "PDF dieta",
      helper: "Originale SIFA"
    }
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className={cardClass}>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
            {item.label}
          </p>
          <p className="mt-1 truncate text-sm font-black text-slate-950">
            {item.value}
          </p>
          <p className="mt-1 truncate text-[11px] font-bold text-slate-500">
            {item.helper}
          </p>
        </div>
      ))}
    </div>
  );
}

function DietCoachNoteBox({ diet, emptyTitle = "Nessuna nota aggiuntiva" }) {
  const info = dietStructuredInfo(diet);
  const coachText = info.coachNotes || info.extraNotes;

  if (!coachText) {
    return (
      <Empty
        title={emptyTitle}
        text="Consulta il PDF completo per tutti i dettagli del piano."
      />
    );
  }

  return (
    <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5">
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-teal-700">
        Note coach
      </p>
      <p className="mt-3 whitespace-pre-line text-sm font-semibold leading-7 text-slate-600">
        {coachText}
      </p>
    </div>
  );
}

function DietSummaryBox({ diet }) {
  const info = dietStructuredInfo(diet);

  if (!info.summary) return null;

  return (
    <div className="rounded-[1.5rem] border border-teal-100 bg-teal-50 p-5">
      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-teal-700">
        Riepilogo piano
      </p>
      <p className="mt-3 whitespace-pre-line text-sm font-semibold leading-7 text-slate-700">
        {info.summary}
      </p>
    </div>
  );
}


function buildDietFoodGroups(items = [], mealNotes = []) {
  const blocks = [];
  let readingInlineNotes = false;

  function pushFood(line) {
    if (isDietAlternativeLine(line)) {
      const lastFood = [...blocks].reverse().find((block) => block.type === "food");
      if (lastFood) {
        lastFood.alternatives.push(line);
        return;
      }
    }

    blocks.push({
      type: "food",
      text: line,
      alternatives: []
    });
  }

  function pushNote(line) {
    const clean = stripDietMealNotePrefix(line);
    if (!clean) return;

    const previous = blocks[blocks.length - 1];
    if (previous?.type === "note") {
      const merged = compactDietMealNoteLines([previous.text, clean]);
      previous.text = merged[0] || previous.text;
      return;
    }

    blocks.push({
      type: "note",
      text: clean
    });
  }

  (items || []).map(cleanDietPdfLine).filter(Boolean).forEach((line) => {
    const optionMarker = detectDietOptionMarker(line);

    if (optionMarker) {
      readingInlineNotes = false;
      blocks.push({
        type: "option",
        title: optionMarker
      });
      return;
    }

    const introNote = extractDietMealNoteIntro(line);

    if (introNote !== null) {
      readingInlineNotes = true;
      if (introNote) pushNote(introNote);
      return;
    }

    if (readingInlineNotes) {
      pushNote(line);
      return;
    }

    pushFood(line);
  });

  compactDietMealNoteLines(mealNotes).forEach((note) => {
    pushNote(note);
  });

  const dedupedBlocks = blocks.filter((block, index, array) => {
    if (block.type !== "note") return true;
    return array.findIndex((item) => item.type === "note" && item.text === block.text) === index;
  });

  return { blocks: dedupedBlocks };
}

function DietFoodLines({ items = [], notes: mealNotes = [] }) {
  const { blocks } = buildDietFoodGroups(items, mealNotes);

  if (blocks.length === 0) {
    return (
      <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-sm font-bold text-slate-400">
        Nessun alimento disponibile in questa card.
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2.5">
      {blocks.map((block, index) => {
        if (block.type === "option") {
          return (
            <div
              key={`${block.title}-${index}`}
              className="rounded-2xl border border-teal-200 bg-teal-50 px-3.5 py-3"
            >
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-teal-700">
                Opzione
              </p>
              <p className="mt-1 text-sm font-black text-slate-950">
                {block.title}
              </p>
            </div>
          );
        }

        if (block.type === "note") {
          return (
            <div
              key={`${block.text}-${index}`}
              className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3"
            >
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-700">
                Note al pasto
              </p>
              <p className="mt-1 break-words text-xs font-bold leading-5 text-amber-900">
                {block.text}
              </p>
            </div>
          );
        }

        return (
          <div
            key={`${block.text}-${index}`}
            className="rounded-2xl border border-slate-200 bg-white px-3.5 py-3 shadow-sm"
          >
            <div className="flex gap-2.5">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" />
              <p className="min-w-0 break-words text-sm font-black leading-6 text-slate-800">
                {block.text}
              </p>
            </div>

            {block.alternatives.length > 0 && (
              <div className="mt-2 space-y-1.5 border-l-2 border-slate-200 pl-4">
                {block.alternatives.map((alternative, altIndex) => (
                  <p
                    key={`${alternative}-${altIndex}`}
                    className="break-words text-xs font-bold leading-5 text-slate-500"
                  >
                    {alternative}
                  </p>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function dietPlanUsesShiftContainers(extractedDiet) {
  const days = Array.isArray(extractedDiet?.days) ? extractedDiet.days : [];

  return (
    extractedDiet?.containerMode === "shifts" ||
    days.some((day) =>
      day?.containerType === "shift" || isDietShiftContainer(day?.day || day?.title || "")
    )
  );
}

function dietPlanContainerLabel(container) {
  return container?.day || container?.title || "";
}

function dietShiftContainerHeader(container) {
  const label = dietPlanContainerLabel(container) || "Turno";
  return `${label.toUpperCase()} - alimenti`;
}

function DietExtractedPlan({ diet, compact = false }) {
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const [activeOptionGroupIndex, setActiveOptionGroupIndex] = useState(0);
  const extracted = dietExtractedInfo(diet);

  if (!extracted) return null;

  const dailyDays = Array.isArray(extracted.days) ? extracted.days : [];
  const optionGroups = Array.isArray(extracted.optionGroups)
    ? extracted.optionGroups
    : [];
  const specialDays = Array.isArray(extracted.specialDays) ? extracted.specialDays : [];
  const isOptions =
    extracted.format === "options_pdf" ||
    (optionGroups.length > 0 && dailyDays.length === 0);
  const isShiftPlan = !isOptions && dietPlanUsesShiftContainers(extracted);

  const sourceLabel = extracted.sourceName || diet?.file_name || "PDF dieta";
  const visibleDays = compact ? dailyDays.slice(0, 2) : dailyDays;
  const visibleOptionGroups = compact ? optionGroups.slice(0, 3) : optionGroups;
  const warnings = Array.isArray(extracted.warnings) ? extracted.warnings.filter(Boolean) : [];
  const totalMeals = dailyDays.reduce(
    (sum, day) => sum + (day.meals?.length || day.sections?.length || 0),
    0
  );
  const totalOptions = optionGroups.reduce(
    (sum, group) => sum + (group.options?.length || 0),
    0
  );
  const totalFoodRows = dailyDays.reduce((sum, day) => {
    const meals = day.meals || day.sections || [];
    return sum + meals.reduce((mealSum, meal) => mealSum + (meal.items?.length || 0), 0);
  }, 0) + optionGroups.reduce((sum, group) => {
    return sum + (group.options || []).reduce(
      (optionSum, option) => optionSum + (option.items?.length || 0),
      0
    );
  }, 0);

  const safeActiveDayIndex = dailyDays.length
    ? Math.min(activeDayIndex, dailyDays.length - 1)
    : 0;
  const safeActiveOptionGroupIndex = optionGroups.length
    ? Math.min(activeOptionGroupIndex, optionGroups.length - 1)
    : 0;
  const activeDay = dailyDays[safeActiveDayIndex] || null;
  const activeDayMeals = activeDay ? activeDay.meals || activeDay.sections || [] : [];
  const activeOptionGroup = optionGroups[safeActiveOptionGroupIndex] || null;
  const activeOptions = activeOptionGroup?.options || [];

  function renderMealCard(meal, key) {
    const items = meal.items || [];
    const mealOptions = Array.isArray(meal.options)
      ? meal.options.filter((option) =>
          ((option.items || []).length > 0) || ((option.notes || []).length > 0)
        )
      : [];
    const hasStandaloneContent = items.length > 0 || (meal.notes || []).length > 0;

    return (
      <div
        key={key}
        className="w-full rounded-[1.25rem] border border-slate-200 bg-white p-3.5 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-teal-700">
              {meal.name || meal.title || "Pasto"}
            </p>

          </div>

        </div>

        {hasStandaloneContent && (
          <DietFoodLines items={items} notes={meal.notes || []} />
        )}

        {mealOptions.length > 0 && (
          <div className="mt-3 space-y-3">
            {mealOptions.map((option, optionIndex) => (
              <div
                key={`${option.title || option.name || "opzione"}-${optionIndex}`}
                className="rounded-[1.15rem] border border-teal-100 bg-teal-50/50 p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-teal-700">
                      Opzione
                    </p>
                    <p className="mt-1 text-sm font-black text-slate-950">
                      {option.title || option.name || `Opzione ${optionIndex + 1}`}
                    </p>
                  </div>
                </div>
                <DietFoodLines items={option.items || []} notes={option.notes || []} />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }


  function renderOptionCard(group, option, optionIndex) {
    const items = option.items || [];

    return (
      <div
        key={`${group?.meal || group?.title || "gruppo"}-${option.title}-${optionIndex}`}
        className="w-full rounded-[1.25rem] border border-slate-200 bg-white p-3.5 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-teal-700">
              {option.title || `Opzione ${optionIndex + 1}`}
            </p>
            <p className="mt-1 text-xs font-bold text-slate-400">
              {group?.meal || group?.title || "Sezione"}
            </p>
          </div>

        </div>
        <DietFoodLines items={items} notes={option.notes || []} />
      </div>
    );
  }

  return (
    <div className="rounded-[1.6rem] border border-teal-100 bg-teal-50/70 p-4 md:p-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-teal-700">
            Pasti in app
          </p>
          <h3 className="mt-1 text-lg font-black text-slate-950">
            {isOptions ? "Opzioni alimentari" : isShiftPlan ? "Piano per turni" : "Piano giornaliero"}
          </h3>
        </div>

        {!compact && (
          <div className="rounded-2xl bg-white px-4 py-3 text-sm font-black text-teal-700 shadow-sm">
            {isOptions
              ? "Scegli una sezione per consultare le alternative."
              : isShiftPlan
              ? "Scegli un turno per consultare i pasti."
              : "Scegli un giorno per consultare i pasti."}
          </div>
        )}
      </div>



      {!isOptions && (
        <div className="mt-4 space-y-3">
          {!compact && dailyDays.length > 0 && (
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {dailyDays.map((day, dayIndex) => {
                const dayMeals = day.meals || day.sections || [];
                const isActive = safeActiveDayIndex === dayIndex;

                return (
                  <button
                    key={`${day.day || day.title}-${dayIndex}`}
                    type="button"
                    onClick={() => setActiveDayIndex(dayIndex)}
                    className={`shrink-0 rounded-2xl border px-4 py-3 text-left transition active:scale-[.98] ${
                      isActive
                        ? "border-[#07111f] bg-[#07111f] text-white shadow-lg"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    <p className="text-sm font-black">{day.day || day.title}</p>

                  </button>
                );
              })}
            </div>
          )}

          {!compact && activeDay && (
            <div className="overflow-hidden rounded-[1.4rem] border border-slate-200 bg-white">
              {isShiftPlan ? (
                <div className="border-b border-slate-300 bg-slate-200 px-4 py-3 text-center">
                  <p className="text-sm font-semibold italic text-slate-500">
                    {dietShiftContainerHeader(activeDay)}
                  </p>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
                      Giorno selezionato
                    </p>
                    <h4 className="mt-1 text-xl font-black text-slate-950">
                      {activeDay.day || activeDay.title}
                    </h4>
                  </div>
                </div>
              )}

              <div className="grid gap-3 bg-slate-50 p-3">
                {activeDayMeals.length === 0 && (
                  <Empty
                    title="Nessun pasto riconosciuto"
                    text="Consulta il PDF originale per verificare questa giornata."
                  />
                )}

                {activeDayMeals.map((meal, mealIndex) =>
                  renderMealCard(
                    meal,
                    `${activeDay.day || activeDay.title}-${meal.name || meal.title}-${mealIndex}`
                  )
                )}
              </div>
            </div>
          )}

          {compact && visibleDays.map((day, dayIndex) => {
            const dayMeals = day.meals || day.sections || [];

            return (
              <details
                key={`${day.day || day.title}-${dayIndex}`}
                open={dayIndex === 0}
                className="overflow-hidden rounded-[1.4rem] border border-slate-200 bg-white"
              >
                <summary
                  className={`flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 ${
                    isShiftPlan ? "bg-slate-200" : "bg-white"
                  }`}
                >
                  <div className={isShiftPlan ? "w-full text-center" : ""}>
                    <p
                      className={
                        isShiftPlan
                          ? "text-sm font-semibold italic text-slate-500"
                          : "font-black text-slate-950"
                      }
                    >
                      {isShiftPlan ? dietShiftContainerHeader(day) : day.day || day.title}
                    </p>
                  </div>
                  {!isShiftPlan && (
                    <span className="rounded-full bg-teal-100 px-3 py-1 text-[11px] font-black text-teal-700">
                      Apri
                    </span>
                  )}
                </summary>

                <div className="grid gap-3 border-t border-slate-200 bg-slate-50 p-3">
                  {dayMeals.map((meal, mealIndex) =>
                    renderMealCard(
                      meal,
                      `${day.day || day.title}-${meal.name || meal.title}-${mealIndex}`
                    )
                  )}
                </div>
              </details>
            );
          })}


        </div>
      )}

      {isOptions && (
        <div className="mt-4 space-y-3">
          {!compact && optionGroups.length > 0 && (
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {optionGroups.map((group, groupIndex) => {
                const isActive = safeActiveOptionGroupIndex === groupIndex;
                const optionCount = group.options?.length || 0;

                return (
                  <button
                    key={`${group.meal || group.title}-${groupIndex}`}
                    type="button"
                    onClick={() => setActiveOptionGroupIndex(groupIndex)}
                    className={`shrink-0 rounded-2xl border px-4 py-3 text-left transition active:scale-[.98] ${
                      isActive
                        ? "border-[#07111f] bg-[#07111f] text-white shadow-lg"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    <p className="text-sm font-black">{group.meal || group.title}</p>

                  </button>
                );
              })}
            </div>
          )}

          {!compact && activeOptionGroup && (
            <div className="overflow-hidden rounded-[1.4rem] border border-slate-200 bg-white">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
                    Sezione selezionata
                  </p>
                  <h4 className="mt-1 text-xl font-black text-slate-950">
                    {activeOptionGroup.meal || activeOptionGroup.title}
                  </h4>
                </div>

              </div>

              <div className="grid gap-3 bg-slate-50 p-3">
                {activeOptions.length === 0 && (
                  <Empty
                    title="Nessuna opzione riconosciuta"
                    text="Consulta il PDF originale per verificare questa sezione."
                  />
                )}

                {activeOptions.map((option, optionIndex) =>
                  renderOptionCard(activeOptionGroup, option, optionIndex)
                )}
              </div>
            </div>
          )}

          {compact && visibleOptionGroups.map((group, groupIndex) => (
            <details
              key={`${group.meal || group.title}-${groupIndex}`}
              open={groupIndex === 0}
              className="overflow-hidden rounded-[1.4rem] border border-slate-200 bg-white"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4">
                <div>
                  <p className="font-black text-slate-950">{group.meal || group.title}</p>

                </div>
                <span className="rounded-full bg-teal-100 px-3 py-1 text-[11px] font-black text-teal-700">
                  Apri
                </span>
              </summary>

              <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-3">
                {(group.options || []).map((option, optionIndex) =>
                  renderOptionCard(group, option, optionIndex)
                )}
              </div>
            </details>
          ))}


        </div>
      )}
      {isOptions && specialDays.length > 0 && (
        <div className="mt-4 space-y-3">
          <p className="text-xs font-black uppercase tracking-wider text-teal-800">
            Giornate speciali
          </p>
          {specialDays.map((day, dayIndex) => (
            <details
              key={`giornata-speciale-${day.day || dayIndex}`}
              className="overflow-hidden rounded-[1.4rem] border border-slate-200 bg-white"
            >
              <summary className="cursor-pointer px-4 py-4 text-sm font-black text-slate-950">
                {day.day || day.title}
              </summary>
              <div className="grid gap-3 border-t border-slate-200 bg-slate-50 p-3">
                {(day.meals || []).map((meal, index) =>
                  renderMealCard(meal, `special-${dayIndex}-${index}`)
                )}
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

function dietExtractionStats(diet) {
  const extracted = dietExtractedInfo(diet);

  if (!extracted) {
    return {
      hasCards: false,
      isOptions: false,
      statusLabel: "Da analizzare",
      statusText: "Il PDF è presente, ma non ci sono ancora card pasti salvate.",
      statusClass: "bg-amber-100 text-amber-800",
      formatLabel: dietTypeLabel(diet?.diet_type),
      primaryCount: 0,
      primaryLabel: "Sezioni",
      secondaryCount: 0,
      secondaryLabel: "Card",
      totalItems: 0,
      warnings: diet?.file_path
        ? ["Premi Analizza PDF o Rigenera card per creare la visualizzazione pasti."]
        : ["Nessun PDF collegato a questa dieta."],
      confidence: 0,
      parserScopeLabel: "Pagine del piano ancora da identificare"
    };
  }

  const days = Array.isArray(extracted.days) ? extracted.days : [];
  const optionGroups = Array.isArray(extracted.optionGroups)
    ? extracted.optionGroups
    : [];
  const isOptions =
    extracted.format === "options_pdf" ||
    (optionGroups.length > 0 && days.length === 0);

  const totalMeals = days.reduce(
    (sum, day) => sum + ((day.meals || day.sections || []).length || 0),
    0
  );
  const totalOptions = optionGroups.reduce(
    (sum, group) => sum + ((group.options || []).length || 0),
    0
  );
  const totalDailyItems = days.reduce((sum, day) => {
    const meals = day.meals || day.sections || [];
    return (
      sum +
      meals.reduce((mealSum, meal) => mealSum +
        ((meal.items || []).length || 0) +
        (meal.options || []).reduce((optionSum, option) => optionSum + (option.items || []).length, 0)
      , 0)
    );
  }, 0);
  const totalOptionItems = optionGroups.reduce((sum, group) => {
    return (
      sum +
      (group.options || []).reduce(
        (optionSum, option) => optionSum + ((option.items || []).length || 0),
        0
      )
    );
  }, 0);

  const warnings = Array.isArray(extracted.warnings)
    ? extracted.warnings.filter(Boolean)
    : [];
  const rawConfidence = Number(
    extracted.confidence || extracted.score || extracted.parseScore || 0
  );
  const confidence =
    rawConfidence > 100
      ? Math.min(99, Math.max(30, Math.round((rawConfidence / (rawConfidence + 60)) * 100)))
      : rawConfidence;
  const totalCards = isOptions ? totalOptions : totalMeals;
  const totalItems = isOptions ? totalOptionItems : totalDailyItems;
  const skippedIntroPages = Number(extracted.skippedIntroPages || 0);
  const parseStartPage = Number(extracted.parseStartPage || 1);
  const pageCount = Number(extracted.pageCount || 0);
  const parserScopeLabel = skippedIntroPages > 0
    ? `Pasti letti da pagina ${parseStartPage}${pageCount ? ` a ${pageCount}` : ""}. Prime ${skippedIntroPages} pagine escluse.`
    : "Pasti letti dall’intero PDF.";

  let statusLabel = "Card pronte";
  let statusText = "La dieta ha card generate e consultabili nel tab Pasti.";
  let statusClass = "bg-teal-100 text-teal-800";

  if (totalCards === 0) {
    statusLabel = "Da rigenerare";
    statusText = "Il PDF è stato letto, ma le card generate sono insufficienti.";
    statusClass = "bg-amber-100 text-amber-800";
  } else if (warnings.length > 0 || confidence < 70) {
    statusLabel = "Da controllare";
    statusText = "Le card sono state create, ma conviene fare un controllo rapido.";
    statusClass = "bg-amber-100 text-amber-800";
  }

  return {
    hasCards: totalCards > 0,
    isOptions,
    statusLabel,
    statusText,
    statusClass,
    formatLabel: isOptions ? "Formato opzioni" : "Formato giorni",
    primaryCount: isOptions ? optionGroups.length : days.length,
    primaryLabel: isOptions ? "Sezioni" : "Giorni",
    secondaryCount: totalCards,
    secondaryLabel: isOptions ? "Opzioni" : "Pasti",
    totalItems,
    warnings,
    confidence,
    parserScopeLabel
  };
}


function dietTextareaToLines(value) {
  return String(value || "")
    .split(/\n+/)
    .map(cleanDietPdfLine)
    .filter(Boolean);
}

function dietExtractHasVisibleCards(extracted) {
  if (!extracted) return false;

  const days = Array.isArray(extracted.days) ? extracted.days : [];
  const optionGroups = Array.isArray(extracted.optionGroups)
    ? extracted.optionGroups
    : [];

  const dailyCards = days.reduce((sum, day) => {
    const meals = day.meals || day.sections || [];
    return sum + meals.length;
  }, 0);

  const optionCards = optionGroups.reduce((sum, group) => {
    return sum + ((group.options || []).length || 0);
  }, 0);

  return dailyCards + optionCards > 0;
}

function DietManualCardsEditor({
  draft,
  onChange,
  onSave,
  onCancel,
  saving = false
}) {
  if (!draft) return null;

  const days = Array.isArray(draft.days) ? draft.days : [];
  const optionGroups = Array.isArray(draft.optionGroups)
    ? draft.optionGroups
    : [];
  const isOptions =
    draft.format === "options_pdf" ||
    (optionGroups.length > 0 && days.length === 0);
  const isShiftPlan = !isOptions && dietPlanUsesShiftContainers(draft);

  function updateDraft(mutator) {
    const next = clone(draft);

    if (!Array.isArray(next.days)) next.days = [];
    if (!Array.isArray(next.optionGroups)) next.optionGroups = [];

    mutator(next);
    onChange(next);
  }

  function updateMeal(dayIndex, mealIndex, field, value) {
    updateDraft((next) => {
      const meal = next.days[dayIndex].meals[mealIndex];
      meal[field] = value;
      if (field === "name") meal.title = value;
    });
  }

  function updateMealLines(dayIndex, mealIndex, field, value) {
    updateDraft((next) => {
      next.days[dayIndex].meals[mealIndex][field] = dietTextareaToLines(value);
    });
  }

  function addMeal(dayIndex) {
    updateDraft((next) => {
      next.days[dayIndex].meals.push({
        name: "Nuovo pasto",
        title: "Nuovo pasto",
        items: [],
        notes: []
      });
    });
  }

  function removeMeal(dayIndex, mealIndex) {
    updateDraft((next) => {
      next.days[dayIndex].meals.splice(mealIndex, 1);
    });
  }

  function updateMealOption(dayIndex, mealIndex, optionIndex, field, value) {
    updateDraft((next) => {
      const meal = next.days[dayIndex].meals[mealIndex];
      meal.options = Array.isArray(meal.options) ? meal.options : [];
      meal.options[optionIndex][field] = value;
      if (field === "name") meal.options[optionIndex].title = value;
      if (field === "title") meal.options[optionIndex].name = value;
    });
  }

  function updateMealOptionLines(dayIndex, mealIndex, optionIndex, field, value) {
    updateDraft((next) => {
      const meal = next.days[dayIndex].meals[mealIndex];
      meal.options = Array.isArray(meal.options) ? meal.options : [];
      meal.options[optionIndex][field] = dietTextareaToLines(value);
    });
  }

  function addMealOption(dayIndex, mealIndex) {
    updateDraft((next) => {
      const meal = next.days[dayIndex].meals[mealIndex];
      meal.options = Array.isArray(meal.options) ? meal.options : [];
      meal.options.push({
        name: `Opzione ${meal.options.length + 1}`,
        title: `Opzione ${meal.options.length + 1}`,
        items: [],
        notes: []
      });
    });
  }

  function removeMealOption(dayIndex, mealIndex, optionIndex) {
    updateDraft((next) => {
      const meal = next.days[dayIndex].meals[mealIndex];
      meal.options = Array.isArray(meal.options) ? meal.options : [];
      meal.options.splice(optionIndex, 1);
    });
  }

  function updateOptionGroup(groupIndex, value) {
    updateDraft((next) => {
      next.optionGroups[groupIndex].meal = value;
      next.optionGroups[groupIndex].title = value;
    });
  }

  function updateOption(groupIndex, optionIndex, field, value) {
    updateDraft((next) => {
      next.optionGroups[groupIndex].options[optionIndex][field] = value;
    });
  }

  function updateOptionLines(groupIndex, optionIndex, field, value) {
    updateDraft((next) => {
      next.optionGroups[groupIndex].options[optionIndex][field] = dietTextareaToLines(value);
    });
  }

  function addOption(groupIndex) {
    updateDraft((next) => {
      next.optionGroups[groupIndex].options.push({
        title: `Opzione ${(next.optionGroups[groupIndex].options || []).length + 1}`,
        items: [],
        notes: []
      });
    });
  }

  function removeOption(groupIndex, optionIndex) {
    updateDraft((next) => {
      next.optionGroups[groupIndex].options.splice(optionIndex, 1);
    });
  }

  return (
    <div className="rounded-[1.6rem] border-2 border-teal-300 bg-white p-4 shadow-lg md:p-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-teal-700">
            Editor professionista
          </p>
          <h4 className="mt-1 text-xl font-black text-slate-950">
            Correggi card pasti
          </h4>
          <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
            Modifica alimenti e note prima di lasciare la dieta pronta al cliente. Queste istruzioni sono visibili solo lato professionista.
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          <Button
            onClick={onCancel}
            className="border border-slate-200 bg-white px-4 py-2 text-xs text-slate-700"
          >
            Annulla
          </Button>
          <Button
            onClick={onSave}
            disabled={saving}
            className="bg-teal-300 px-4 py-2 text-xs text-slate-950 hover:bg-teal-200"
          >
            {saving ? "Salvataggio..." : "Salva card"}
          </Button>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
        <p className="text-xs font-bold leading-5 text-amber-900">
          Scrivi una voce per riga. Le note inserite nel campo “Note al pasto” compariranno nel riquadro note della card cliente.
        </p>
      </div>

      {!isOptions && (
        <div className="mt-4 space-y-4">
          {days.map((day, dayIndex) => {
            const meals = day.meals || day.sections || [];

            return (
              <details
                key={`${day.day || day.title}-${dayIndex}`}
                open={dayIndex === 0}
                className="overflow-hidden rounded-[1.4rem] border border-slate-200 bg-slate-50"
              >
                <summary
                  className={`flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 ${
                    isShiftPlan ? "bg-slate-200" : "bg-white"
                  }`}
                >
                  <div className={isShiftPlan ? "w-full text-center" : ""}>
                    {!isShiftPlan && (
                      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                        Giorno
                      </p>
                    )}
                    <p
                      className={
                        isShiftPlan
                          ? "text-sm font-semibold italic text-slate-500"
                          : "font-black text-slate-950"
                      }
                    >
                      {isShiftPlan
                        ? dietShiftContainerHeader(day)
                        : day.day || day.title || `Giorno ${dayIndex + 1}`}
                    </p>
                  </div>
                  {!isShiftPlan && (
                    <span className="rounded-full bg-teal-100 px-3 py-1 text-[11px] font-black text-teal-700">
                      Modifica
                    </span>
                  )}
                </summary>

                <div className="space-y-3 border-t border-slate-200 p-3">
                  {meals.map((meal, mealIndex) => (
                    <div
                      key={`${meal.name || meal.title}-${mealIndex}`}
                      className="rounded-[1.2rem] border border-slate-200 bg-white p-4"
                    >
                      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <Label title="Titolo pasto" className="flex-1">
                          <Input
                            value={meal.name || meal.title || ""}
                            onChange={(event) =>
                              updateMeal(dayIndex, mealIndex, "name", event.target.value)
                            }
                          />
                        </Label>
                        <Button
                          onClick={() => removeMeal(dayIndex, mealIndex)}
                          className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                        >
                          Rimuovi pasto
                        </Button>
                      </div>

                      <div className="mt-3 grid gap-3 lg:grid-cols-2">
                        <Label title="Alimenti, uno per riga">
                          <Textarea
                            value={(meal.items || []).join("\n")}
                            onChange={(event) =>
                              updateMealLines(dayIndex, mealIndex, "items", event.target.value)
                            }
                            className="min-h-44 font-semibold leading-6"
                          />
                        </Label>
                        <Label title="Note al pasto, una per riga">
                          <Textarea
                            value={(meal.notes || []).join("\n")}
                            onChange={(event) =>
                              updateMealLines(dayIndex, mealIndex, "notes", event.target.value)
                            }
                            className="min-h-44 border-amber-200 bg-amber-50 font-semibold leading-6"
                          />
                        </Label>
                      </div>

                      <div className="mt-3 space-y-3 rounded-[1.1rem] border border-teal-100 bg-teal-50/60 p-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-teal-700">
                              Opzioni dentro il pasto
                            </p>
                            <p className="mt-1 text-xs font-bold text-slate-500">
                              Se nel file c’è scritto “Opzione”, resterà visibile anche lato cliente.
                            </p>
                          </div>
                          <Button
                            onClick={() => addMealOption(dayIndex, mealIndex)}
                            className="shrink-0 border border-teal-200 bg-white px-3 py-2 text-xs text-teal-700"
                          >
                            Aggiungi opzione
                          </Button>
                        </div>

                        {(meal.options || []).map((option, optionIndex) => (
                          <div
                            key={`${option.title || option.name}-${optionIndex}`}
                            className="rounded-[1rem] border border-teal-100 bg-white p-3"
                          >
                            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                              <Label title="Titolo opzione" className="flex-1">
                                <Input
                                  value={option.title || option.name || ""}
                                  onChange={(event) =>
                                    updateMealOption(
                                      dayIndex,
                                      mealIndex,
                                      optionIndex,
                                      "title",
                                      event.target.value
                                    )
                                  }
                                />
                              </Label>
                              <Button
                                onClick={() => removeMealOption(dayIndex, mealIndex, optionIndex)}
                                className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                              >
                                Rimuovi opzione
                              </Button>
                            </div>

                            <div className="mt-3 grid gap-3 lg:grid-cols-2">
                              <Label title="Alimenti opzione, uno per riga">
                                <Textarea
                                  value={(option.items || []).join("\n")}
                                  onChange={(event) =>
                                    updateMealOptionLines(
                                      dayIndex,
                                      mealIndex,
                                      optionIndex,
                                      "items",
                                      event.target.value
                                    )
                                  }
                                  className="min-h-36 font-semibold leading-6"
                                />
                              </Label>
                              <Label title="Note opzione, una per riga">
                                <Textarea
                                  value={(option.notes || []).join("\n")}
                                  onChange={(event) =>
                                    updateMealOptionLines(
                                      dayIndex,
                                      mealIndex,
                                      optionIndex,
                                      "notes",
                                      event.target.value
                                    )
                                  }
                                  className="min-h-36 border-amber-200 bg-amber-50 font-semibold leading-6"
                                />
                              </Label>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}

                  <Button
                    onClick={() => addMeal(dayIndex)}
                    className="w-full border border-dashed border-teal-300 bg-white text-teal-700"
                  >
                    <Plus size={16} className="mr-2" />
                    Aggiungi pasto
                  </Button>
                </div>
              </details>
            );
          })}
        </div>
      )}

      {isOptions && (
        <div className="mt-4 space-y-4">
          {optionGroups.map((group, groupIndex) => (
            <details
              key={`${group.meal || group.title}-${groupIndex}`}
              open={groupIndex === 0}
              className="overflow-hidden rounded-[1.4rem] border border-slate-200 bg-slate-50"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-white px-4 py-4">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                    Sezione
                  </p>
                  <p className="font-black text-slate-950">
                    {group.meal || group.title || `Sezione ${groupIndex + 1}`}
                  </p>
                </div>
                <span className="rounded-full bg-teal-100 px-3 py-1 text-[11px] font-black text-teal-700">
                  Modifica
                </span>
              </summary>

              <div className="space-y-3 border-t border-slate-200 p-3">
                <Label title="Titolo sezione">
                  <Input
                    value={group.meal || group.title || ""}
                    onChange={(event) => updateOptionGroup(groupIndex, event.target.value)}
                  />
                </Label>

                {(group.options || []).map((option, optionIndex) => (
                  <div
                    key={`${option.title}-${optionIndex}`}
                    className="rounded-[1.2rem] border border-slate-200 bg-white p-4"
                  >
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                      <Label title="Titolo opzione" className="flex-1">
                        <Input
                          value={option.title || ""}
                          onChange={(event) =>
                            updateOption(groupIndex, optionIndex, "title", event.target.value)
                          }
                        />
                      </Label>
                      <Button
                        onClick={() => removeOption(groupIndex, optionIndex)}
                        className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                      >
                        Rimuovi opzione
                      </Button>
                    </div>

                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <Label title="Alimenti, uno per riga">
                        <Textarea
                          value={(option.items || []).join("\n")}
                          onChange={(event) =>
                            updateOptionLines(groupIndex, optionIndex, "items", event.target.value)
                          }
                          className="min-h-44 font-semibold leading-6"
                        />
                      </Label>
                      <Label title="Note al pasto, una per riga">
                        <Textarea
                          value={(option.notes || []).join("\n")}
                          onChange={(event) =>
                            updateOptionLines(groupIndex, optionIndex, "notes", event.target.value)
                          }
                          className="min-h-44 border-amber-200 bg-amber-50 font-semibold leading-6"
                        />
                      </Label>
                    </div>
                  </div>
                ))}

                <Button
                  onClick={() => addOption(groupIndex)}
                  className="w-full border border-dashed border-teal-300 bg-white text-teal-700"
                >
                  <Plus size={16} className="mr-2" />
                  Aggiungi opzione
                </Button>
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}

function DietParseQualityCard({ diet, compact = false, onAnalyze, analyzing = false }) {
  const stats = dietExtractionStats(diet);

  return (
    <div
      className={`rounded-[1.35rem] border border-slate-200 bg-white ${
        compact ? "p-3" : "p-4"
      }`}
    >
      <div className="flex flex-col gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
            Controllo card
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <p className="font-black text-slate-950">
              Visualizzazione cliente
            </p>
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${stats.statusClass}`}>
              {stats.statusLabel}
            </span>
          </div>
          {!compact && (
            <p className="mt-1 text-xs font-bold leading-5 text-slate-500">
              {stats.statusText}
            </p>
          )}
        </div>

        {onAnalyze && (
          <Button
            onClick={onAnalyze}
            disabled={analyzing || !diet?.file_path}
            className="shrink-0 border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-800"
          >
            {analyzing ? "Preparazione..." : stats.hasCards ? "Rigenera vista" : "Genera vista"}
          </Button>
        )}
      </div>

      <div className={`mt-3 grid gap-2 text-center ${compact ? "grid-cols-2" : "grid-cols-2"}`}>
        <div className="rounded-2xl bg-slate-50 p-3">
          <p className="text-sm font-black text-slate-950">{stats.primaryCount}</p>
          <p className="mt-0.5 text-[9px] font-black uppercase tracking-wider text-slate-400">
            {stats.primaryLabel}
          </p>
        </div>
        <div className="rounded-2xl bg-slate-50 p-3">
          <p className="text-sm font-black text-slate-950">{stats.secondaryCount}</p>
          <p className="mt-0.5 text-[9px] font-black uppercase tracking-wider text-slate-400">
            {stats.secondaryLabel}
          </p>
        </div>
      </div>



      {!compact && (
        <p className="mt-3 text-[11px] font-semibold leading-5 text-slate-500">
          Questa è l’anteprima della sezione Pasti che vedrà il cliente. Il PDF resta sempre disponibile nel tab dedicato.
        </p>
      )}
    </div>
  );
}

function pdfViewerSrc(url) {
  if (!url) return "";
  return `${url}#toolbar=1&navpanes=0&scrollbar=1&view=FitH`;
}

function DietPdfPageCanvas({ pdf, pageNumber, mode = "inline" }) {
  const [canvasNode, setCanvasNode] = useState(null);
  const [renderError, setRenderError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function renderPage() {
      if (!pdf || !canvasNode) return;

      setRenderError("");

      try {
        const page = await pdf.getPage(pageNumber);
        const baseViewport = page.getViewport({ scale: 1 });
        const availableWidth = Math.max(
          280,
          Math.min(
            mode === "fullscreen" ? window.innerWidth - 24 : window.innerWidth - 48,
            mode === "fullscreen" ? 980 : 860
          )
        );
        const scale = availableWidth / baseViewport.width;
        const viewport = page.getViewport({ scale });
        const pixelRatio = window.devicePixelRatio || 1;
        const context = canvasNode.getContext("2d");

        canvasNode.width = Math.floor(viewport.width * pixelRatio);
        canvasNode.height = Math.floor(viewport.height * pixelRatio);
        canvasNode.style.width = `${Math.floor(viewport.width)}px`;
        canvasNode.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        context.clearRect(0, 0, viewport.width, viewport.height);

        renderTask = page.render({ canvasContext: context, viewport });
        await renderTask.promise;
      } catch (error) {
        if (!cancelled) {
          setRenderError(error?.message || "Pagina PDF non renderizzata.");
        }
      }
    }

    renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // rendering already completed
        }
      }
    };
  }, [pdf, pageNumber, canvasNode, mode]);

  return (
    <div className="mx-auto w-full max-w-[980px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2">
        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-500">
          Pagina {pageNumber}
        </p>
        {renderError && (
          <p className="text-[10px] font-bold text-red-600">
            Errore rendering
          </p>
        )}
      </div>

      {renderError ? (
        <div className="p-4 text-sm font-bold leading-6 text-red-700">
          {renderError}
        </div>
      ) : (
        <div className="overflow-x-auto bg-slate-100 p-2">
          <canvas
            ref={setCanvasNode}
            className="mx-auto block max-w-none bg-white"
          />
        </div>
      )}
    </div>
  );
}

function DietPdfPagesViewer({ url, mode = "inline" }) {
  const [pdfState, setPdfState] = useState({
    loading: false,
    error: "",
    pdf: null,
    pageCount: 0
  });

  useEffect(() => {
    let cancelled = false;
    let loadingTask = null;

    async function loadPdf() {
      if (!url) {
        setPdfState({ loading: false, error: "", pdf: null, pageCount: 0 });
        return;
      }

      setPdfState({ loading: true, error: "", pdf: null, pageCount: 0 });

      try {
        const pdfjsLib = await loadPdfJsForDietExtraction();
        loadingTask = pdfjsLib.getDocument({
          url,
          withCredentials: false,
          disableAutoFetch: false,
          disableStream: false
        });
        const pdf = await loadingTask.promise;

        if (cancelled) return;

        setPdfState({
          loading: false,
          error: "",
          pdf,
          pageCount: pdf.numPages || 0
        });
      } catch (error) {
        if (!cancelled) {
          setPdfState({
            loading: false,
            error:
              error?.message ||
              "Non riesco a leggere il PDF dentro l’app. Usa Scarica PDF come fallback.",
            pdf: null,
            pageCount: 0
          });
        }
      }
    }

    loadPdf();

    return () => {
      cancelled = true;
      if (loadingTask) {
        try {
          loadingTask.destroy();
        } catch {
          // pdf loading already completed
        }
      }
    };
  }, [url]);

  if (pdfState.loading) {
    return (
      <div className="grid min-h-[360px] place-items-center rounded-[1.5rem] border border-slate-200 bg-slate-50 p-6 text-center">
        <div>
          <FileText className="mx-auto text-teal-700" size={32} />
          <p className="mt-3 font-black text-slate-950">
            Rendering PDF in corso...
          </p>
          <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
            Sto caricando tutte le pagine, non solo la prima.
          </p>
        </div>
      </div>
    );
  }

  if (pdfState.error) {
    return (
      <div className="rounded-[1.5rem] border border-amber-200 bg-amber-50 p-4 text-sm font-bold leading-6 text-amber-900">
        {pdfState.error}
      </div>
    );
  }

  if (!pdfState.pdf || pdfState.pageCount === 0) {
    return (
      <div className="rounded-[1.5rem] border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
        <FileText className="mx-auto text-slate-400" />
        <p className="mt-3 font-black text-slate-950">
          PDF non ancora caricato.
        </p>
      </div>
    );
  }

  return (
    <div className={mode === "fullscreen" ? "space-y-4 pb-4" : "space-y-4"}>
      <div className="rounded-2xl border border-teal-100 bg-teal-50 px-4 py-3">
        <p className="text-xs font-black text-teal-900">
          PDF renderizzato dentro TMFIT · {pdfState.pageCount} pagine
        </p>
        <p className="mt-1 text-[11px] font-bold leading-5 text-teal-800">
          Scorri verticalmente: ogni pagina viene disegnata nell’app per migliorare la lettura mobile.
        </p>
      </div>

      {Array.from({ length: pdfState.pageCount }, (_, index) => (
        <DietPdfPageCanvas
          key={`${url}-${index + 1}`}
          pdf={pdfState.pdf}
          pageNumber={index + 1}
          mode={mode}
        />
      ))}
    </div>
  );
}

function DietPdfInlineViewer({ url, title = "PDF dieta", onOpenFull, onOpenExternal }) {
  return (
    <div className="overflow-hidden rounded-[1.6rem] border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-teal-700">
            Lettura integrata
          </p>
          <p className="mt-1 truncate text-sm font-black text-slate-950">
            {title}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
          <button
            type="button"
            onClick={onOpenFull}
            className="rounded-xl bg-[#07111f] px-3 py-2 text-xs font-black text-white active:scale-[.98]"
          >
            Schermo interno
          </button>

          <button
            type="button"
            onClick={onOpenExternal}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-black text-slate-700 active:scale-[.98]"
          >
            Scarica PDF
          </button>
        </div>
      </div>

      <div className="block border-b border-slate-200 bg-teal-50 px-4 py-3 md:hidden">
        <p className="text-xs font-bold leading-5 text-teal-900">
          Su smartphone usa “Schermo interno” per leggere il PDF a pieno schermo dentro l’app.
        </p>
      </div>

      <div className="max-h-[72dvh] overflow-y-auto bg-slate-100 p-3 md:max-h-[82vh] md:p-4">
        <DietPdfPagesViewer url={url} mode="inline" />
      </div>
    </div>
  );
}

function DietPdfFullscreenModal({
  open,
  title = "Piano alimentare",
  fileName = "PDF dieta",
  preview,
  onClose,
  onOpenExternal
}) {
  useEffect(() => {
    if (!open || typeof document === "undefined") return undefined;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[140] flex h-[100dvh] flex-col bg-[#07111f] text-white">
      <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/10 bg-[#07111f] px-4 py-4 pt-[calc(1rem+env(safe-area-inset-top))] md:px-6">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.25em] text-teal-300">
            Modalità lettura
          </p>
          <h2 className="mt-1 truncate text-lg font-black leading-tight md:text-2xl">
            {title}
          </h2>
          <p className="mt-1 truncate text-xs font-semibold text-slate-400 md:text-sm">
            {fileName}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {preview?.url && (
            <button
              type="button"
              onClick={onOpenExternal}
              className="hidden rounded-2xl bg-white/10 px-4 py-3 text-xs font-black text-white md:inline-flex"
            >
              Scarica PDF
            </button>
          )}

          <button
            type="button"
            aria-label="Chiudi PDF"
            onClick={onClose}
            className="rounded-2xl bg-white/10 p-3 text-white active:scale-[.98]"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 bg-slate-950 p-2 md:p-4">
        {preview?.loading && (
          <div className="grid h-full place-items-center rounded-[1.5rem] border border-white/10 bg-white/5 text-sm font-black text-slate-300">
            Caricamento PDF...
          </div>
        )}

        {!preview?.loading && preview?.error && (
          <div className="m-3 rounded-2xl border border-red-300/30 bg-red-500/10 p-4 text-sm font-bold leading-6 text-red-100">
            {preview.error}
          </div>
        )}

        {!preview?.loading && preview?.url && (
          <div className="h-full overflow-y-auto rounded-[1.4rem] bg-slate-100 p-3 shadow-2xl md:p-4">
            <DietPdfPagesViewer url={preview.url} mode="fullscreen" />
          </div>
        )}

        {!preview?.loading && !preview?.url && !preview?.error && (
          <div className="grid h-full place-items-center rounded-[1.5rem] border border-white/10 bg-white/5 p-6 text-center">
            <div>
              <FileText className="mx-auto text-teal-300" size={34} />
              <p className="mt-3 font-black text-white">
                PDF non ancora caricato nel viewer.
              </p>
              <p className="mt-1 text-sm font-semibold leading-6 text-slate-400">
                Chiudi e riapri la modalità lettura dalla card dieta.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-white/10 bg-[#07111f] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden">
        <button
          type="button"
          onClick={onOpenExternal}
          disabled={!preview?.url}
          className="rounded-2xl bg-white/10 px-3 py-3 text-xs font-black text-white disabled:opacity-40"
        >
          Scarica PDF
        </button>

        <button
          type="button"
          onClick={onClose}
          className="rounded-2xl bg-teal-300 px-3 py-3 text-xs font-black text-slate-950"
        >
          Chiudi
        </button>
      </div>
    </div>
  );
}

function workoutLegalAccepted(profile) {
  return profile?.terms_version === LEGAL_VERSION &&
    profile.privacy_version === LEGAL_VERSION &&
    profile.coaching_consent_version === LEGAL_VERSION &&
    profile.terms_accepted_at && profile.privacy_accepted_at && profile.coaching_consent_accepted_at;
}

export default function Home() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileState, setProfileState] = useState("loading");
  const [profileRetry, setProfileRetry] = useState(0);
  const [loadingSession, setLoadingSession] = useState(true);
  const [offlineAccount, setOfflineAccount] = useState(undefined);
  const [loginRequested, setLoginRequested] = useState(false);
  const [online, setOnline] = useState(true);
  const authUser = useRef(null);
  const logoutUser = useRef(null);
  const profileRef = useRef(null);
  const userId = session?.user?.id;
  const offlineLogoutKey = "tmfit_workout_offline_logout";

  useEffect(() => {
    let cancelled = false;
    readWorkoutAccount().then((account) => {
      const revoked = logoutUser.current || safeReadLocalJson(offlineLogoutKey);
      if (!cancelled) setOfflineAccount(revoked && revoked === account?.userId ? null : account || null);
    }).catch(() => { if (!cancelled) setOfflineAccount(null); });
    const onNetwork = () => setOnline(navigator.onLine !== false);
    onNetwork();
    window.addEventListener("online", onNetwork);
    window.addEventListener("offline", onNetwork);
    const unsubscribe = watchWorkoutStorage((change) => {
      if (change?.type !== "logout") return;
      if (authUser.current === change.userId) {
        logoutUser.current = change.userId;
        authUser.current = null;
        setSession(null);
        setProfile(null);
      }
      setOfflineAccount((current) => current?.userId === change.userId ? null : current);
    });
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js").catch((error) => {
        console.warn("TMFIT service worker non registrato", error?.message || error);
      });
    }
    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener("online", onNetwork);
      window.removeEventListener("offline", onNetwork);
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    const applySession = (currentSession) => {
      if (cancelled) return;
      const id = currentSession?.user?.id;
      if (id && id === (logoutUser.current || safeReadLocalJson(offlineLogoutKey))) {
        setLoadingSession(false);
        return;
      }
      authUser.current = id || null;
      setSession(currentSession || null);
      setLoadingSession(false);
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      applySession(currentSession);
    });
    supabase.auth.getSession().then(({ data }) => applySession(data?.session)).catch(() => applySession(null));
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId || !offlineAccount || offlineAccount.userId === userId) return;
    void forgetWorkoutAccount(offlineAccount.userId, false).catch(() => {});
    setOfflineAccount(null);
  }, [userId, offlineAccount]);

  useEffect(() => {
    if (!userId || !supabase) return;
    let disposed = false;
    setProfileState("loading");
    workoutRequest(supabase.from("profiles").select("*").eq("id", userId).maybeSingle())
      .then(({ data, error }) => {
        if (disposed || authUser.current !== userId) return;
        if (error) {
          setProfileState("error");
          return;
        }
        profileRef.current = data;
        setProfile(data);
        setProfileState(data ? "ready" : "missing");
        if (!data || data.role === "professional" || !workoutLegalAccepted(data)) {
          void forgetWorkoutAccount(userId, false).catch(() => {});
          setOfflineAccount((current) => current?.userId === userId ? null : current);
        }
      }).catch(() => { if (!disposed) setProfileState("error"); });
    return () => { disposed = true; };
  }, [userId, profileRetry]);

  useEffect(() => {
    if (!userId || profileState !== "error") return;
    const retry = () => setProfileRetry((value) => value + 1);
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
    };
  }, [userId, profileState]);

  async function cacheWorkoutAccess(client, plans) {
    const id = authUser.current;
    const currentProfile = profileRef.current;
    if (!id || id === safeReadLocalJson(offlineLogoutKey) || id !== client.user_id || id !== currentProfile?.id ||
      currentProfile.role === "professional" || !workoutLegalAccepted(currentProfile)) return false;
    const account = {
      userId: id,
      legalVersion: LEGAL_VERSION,
      client: { id: client.id, first_name: client.first_name, last_name: client.last_name, service_type: client.service_type },
      plans
    };
    await saveWorkoutAccount(account);
    if (authUser.current !== id) {
      await forgetWorkoutAccount(id, false);
      return false;
    }
    setOfflineAccount(account);
    return true;
  }

  async function handleLogout() {
    const id = authUser.current || offlineAccount?.userId;
    logoutUser.current = id;
    if (id) safeWriteLocalJson(offlineLogoutKey, id);
    authUser.current = null;
    profileRef.current = null;
    setOfflineAccount(null);
    setSession(null);
    setProfile(null);
    setLoginRequested(true);
    const key = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;
    const forget = id ? forgetWorkoutAccount(id).catch(() => {}) : Promise.resolve();
    // Remove the device session even if the server cannot revoke it right now.
    if (navigator.onLine === false) {
      safeRemoveLocal(key);
    } else {
      try { await supabase.auth.signOut(); }
      finally { safeRemoveLocal(key); }
    }
    await forget;
  }

  if (!supabase) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#07111f] p-6 text-white">
        <Card className="max-w-xl p-8 text-center text-slate-950">
          <h1 className="text-2xl font-black">Supabase non configurato</h1>
          <p className="mt-3 text-sm font-semibold text-slate-500">
            Controlla NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.
          </p>
        </Card>
      </div>
    );
  }

  const deviceAccount = offlineAccount?.legalVersion === LEGAL_VERSION &&
    (!userId || userId === offlineAccount.userId) && logoutUser.current !== offlineAccount.userId
    ? offlineAccount : null;
  const liveProfile = userId && profile?.id === userId ? profile : null;
  function onSignedIn() {
    logoutUser.current = null;
    safeRemoveLocal(offlineLogoutKey);
    setProfileRetry((value) => value + 1);
    supabase.auth.getSession().then(({ data }) => {
      authUser.current = data?.session?.user?.id || null;
      setSession(data?.session || null);
      setLoginRequested(false);
    }).catch(() => setLoginRequested(false));
  }

  if (loginRequested) return <LoginScreen onSignedIn={onSignedIn}
    onCancel={deviceAccount ? () => setLoginRequested(false) : undefined} />;

  if (liveProfile && workoutLegalAccepted(liveProfile)) {
    if (liveProfile.role === "professional") {
      return <ProfessionalDashboard key={userId} session={session} userProfile={liveProfile} onLogout={handleLogout} />;
    }
  } else if (liveProfile) {
    return <LegalAcceptanceScreen session={session} onAccepted={(updated) => {
      profileRef.current = updated;
      setProfile(updated);
    }} onLogout={handleLogout} />;
  }

  if (liveProfile || (deviceAccount && profileState !== "missing")) {
    const dashboardUser = userId || deviceAccount.userId;
    return <ClientDashboard
      key={dashboardUser}
      session={session || { user: { id: dashboardUser } }}
      userProfile={liveProfile}
      onLogout={handleLogout}
      onReauthenticate={() => setLoginRequested(true)}
      online={online}
      canSync={Boolean(liveProfile && session)}
      offlineAccount={deviceAccount}
      cacheWorkoutAccess={cacheWorkoutAccess}
    />;
  }

  if ((loadingSession || offlineAccount === undefined || (session && profileState === "loading")) && online) {
    return <div className="grid min-h-screen place-items-center bg-[#07111f] text-white">Caricamento TMFIT...</div>;
  }
  if (!online || (session && profileState === "error")) {
    return <div className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <Card className="max-w-xl p-8 text-center">
        <h1 className="text-xl font-black">Scheda da scaricare</h1>
        <p className="mt-2 text-sm text-slate-600">Collegati a Internet e apri Allenamento per preparare la scheda su questo dispositivo.</p>
        <Button onClick={() => window.location.reload()} className="mt-5 bg-[#07111f] text-white">Riprova</Button>
      </Card>
    </div>;
  }
  if (!session) return <LoginScreen onSignedIn={onSignedIn} />;

  return <div className="grid min-h-screen place-items-center bg-slate-50 p-6">
    <Card className="max-w-xl p-8 text-center">
      <h1 className="text-2xl font-black">Profilo non configurato</h1>
      <p className="mt-3 text-sm font-semibold leading-6 text-slate-500">
        L’utente esiste in Supabase Auth, ma manca la riga nella tabella profiles.
      </p>
      <Button onClick={handleLogout} className="mt-5 bg-[#07111f] text-white">Esci</Button>
    </Card>
  </div>;
}
function ProfessionalDashboard({ session, userProfile, onLogout }) {
  const [desktopReportAllowed,setDesktopReportAllowed]=useState(false);
  const [desktopReportViewport,setDesktopReportViewport]=useState(false);
  useEffect(()=>{const media=window.matchMedia("(min-width: 768px)");const update=()=>setDesktopReportViewport(media.matches);update();media.addEventListener("change",update);return()=>media.removeEventListener("change",update);},[]);
  useEffect(()=>{let cancelled=false;setDesktopReportAllowed(false);if(!desktopReportViewport||!session.access_token)return;fetch("/api/coach-workouts/matteo?admin_access=1",{cache:"no-store",headers:{Authorization:"Bearer "+session.access_token}}).then(async r=>r.ok&&Boolean((await r.json()).allowed)).then(allowed=>{if(!cancelled)setDesktopReportAllowed(Boolean(allowed));}).catch(()=>{});return()=>{cancelled=true;};},[desktopReportViewport,session.access_token]);
  const [activeTab, setActiveTab] = usePersistedState("tmfit_pro_tab", "dashboard");
  useEffect(()=>{if(activeTab==="coach_reports"&&!window.matchMedia("(min-width: 768px)").matches)setActiveTab("dashboard");},[activeTab,desktopReportViewport]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = usePersistedState(
    "tmfit_selected_client",
    ""
  );
  const [clientPanel, setClientPanel] = usePersistedState(
    "tmfit_clients_panel",
    "overview"
  );
  const [programPanel, setProgramPanel] = usePersistedState(
    "tmfit_programs_panel",
    "builder"
  );
  const [builderStep, setBuilderStep] = usePersistedState(
    "tmfit_builder_step",
    "setup"
  );

  const [clients, setClients] = useState([]);
  const [query, setQuery] = useState("");
  const [serviceFilter, setServiceFilter] = usePersistedState(
    "tmfit_client_service_filter",
    "ALL"
  );
  const [loading, setLoading] = useState(false);
const [coachControlLoading, setCoachControlLoading] = useState(false);
const [coachControlData, setCoachControlData] = useState({
  plans: [],
  diets: [],
  checkins: [],
  photos: [],
  sessions: []
});
  const [liveWorkoutNotice, setLiveWorkoutNotice] = useState(null);
  const [pendingWorkoutSummarySessionId, setPendingWorkoutSummarySessionId] = useState("");
  const lastWorkoutNoticeIdRef = useRef("");
  const coachReadActivityStorageKey = `tmfit_prof_read_activity_${session?.user?.id || "coach"}`;
  const [coachReadActivityIds, setCoachReadActivityIds] = useState(() => {
    const saved = safeReadLocalJson(
      `tmfit_prof_read_activity_${session?.user?.id || "coach"}`,
      []
    );
    return Array.isArray(saved) ? saved : [];
  });

  useEffect(() => {
    const saved = safeReadLocalJson(coachReadActivityStorageKey, []);
    setCoachReadActivityIds(Array.isArray(saved) ? saved : []);
  }, [coachReadActivityStorageKey]);

  function coachActivityKey(type, id) {
    return `${String(type || "activity")}:${String(id || "")}`;
  }

  function isCoachActivityRead(type, id) {
    if (!id) return false;
    return coachReadActivityIds.includes(coachActivityKey(type, id));
  }

  function markCoachActivityRead(type, id) {
    if (!id) return;

    const key = coachActivityKey(type, id);
    setCoachReadActivityIds((current) => {
      if (current.includes(key)) return current;
      const next = [...current, key].slice(-1000);
      safeWriteLocalJson(coachReadActivityStorageKey, next);
      return next;
    });
  }
  const [plans, setPlans] = useState([]);
  const [logs, setLogs] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [diets, setDiets] = useState([]);
  const [checkins, setCheckins] = useState([]);
  const [measurements, setMeasurements] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [loadHistory, setLoadHistory] = useState([]);
  const [privateNotes, setPrivateNotes] = useState([]);
  const [posts, setPosts] = useState([]);
  const [exerciseMedia, setExerciseMedia] = useState([]);
  const [templates, setTemplates] = useState([]);
const [savingTemplate, setSavingTemplate] = useState(false);
const [deletingTemplateId, setDeletingTemplateId] = useState("");

  const [credentials, setCredentials] = useState(null);
  const [clientAccessCredentials, setClientAccessCredentials] = useState({
    clientId: "",
    email: "",
    password: "",
    available: false,
    loading: false,
    error: ""
  });
  const [clientCredentialPasswordVisible, setClientCredentialPasswordVisible] = useState(false);
  const [clientCredentialCopyStatus, setClientCredentialCopyStatus] = useState("");
  const [resettingClientPassword, setResettingClientPassword] = useState(false);
  const selectedClientIdRef = useRef("");
  const [creatingClient, setCreatingClient] = useState(false);
  const [clientError, setClientError] = useState("");
  const [deletingClient, setDeletingClient] = useState(false);
  const [deletingProgramId, setDeletingProgramId] = useState("");
  const [updatingProgramId, setUpdatingProgramId] = useState("");
const [editingProgramId, setEditingProgramId] = useState("");
const [editingProgramTitle, setEditingProgramTitle] = useState("");
  const [newClient, setNewClient] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    gender: "uomo",
    birth_date: "",
    height_cm: "",
    goal: "",
    service_type: "NA",
    notes: ""
  });

  const [builder, setBuilder] = useState(createSmartBuilder());
  const [savingPlan, setSavingPlan] = useState(false);
  const [workoutPdfFile, setWorkoutPdfFile] = useState(null);
  const [workoutExcelFile, setWorkoutExcelFile] = useState(null);
  const [importingWorkoutPdf, setImportingWorkoutPdf] = useState(false);
  const [importingWorkoutExcel, setImportingWorkoutExcel] = useState(false);
  const [workoutImportSummary, setWorkoutImportSummary] = useState(null);
  const [programPreviewModal, setProgramPreviewModal] = useState({
    open: false,
    builder: null,
    statusText: "",
    sourceLabel: ""
  });
  const [programDraftStatus, setProgramDraftStatus] = useState("");

  const [dietForm, setDietForm] = useState({
    title: "",
    diet_type: "daily_pdf",
    calorie_target: "",
    summary: "",
    start_date: "",
    end_date: "",
    notes: ""
  });
  const [dietFile, setDietFile] = useState(null);
  const [extractingDietPdf, setExtractingDietPdf] = useState(false);
  const [analyzingDietId, setAnalyzingDietId] = useState("");
  const [updatingDietId, setUpdatingDietId] = useState("");
  const [deletingDietId, setDeletingDietId] = useState("");
  const [dietPreview, setDietPreview] = useState({
    dietId: "",
    url: "",
    loading: false,
    error: ""
  });
  const [dietFullscreenOpen, setDietFullscreenOpen] = useState(false);
  const [editingDietCardsId, setEditingDietCardsId] = useState("");
  const [editingDietCardsDraft, setEditingDietCardsDraft] = useState(null);
  const [savingDietCards, setSavingDietCards] = useState(false);

  const [supplementLibrary, setSupplementLibrary] = useState([]);
  const [clientSupplements, setClientSupplements] = useState([]);
  const [supplementLibraryOpen, setSupplementLibraryOpen] = useState(false);
  const [supplementSearch, setSupplementSearch] = useState("");
  const [supplementAssignmentOpen, setSupplementAssignmentOpen] = useState(false);
  const [supplementEditingId, setSupplementEditingId] = useState("");
  const [supplementAssignmentSource, setSupplementAssignmentSource] = useState(null);
  const [savingSupplementAssignment, setSavingSupplementAssignment] = useState(false);
  const [supplementAssignmentForm, setSupplementAssignmentForm] = useState({
    dose: "",
    units: "",
    frequency: "",
    timing: "",
    meal_relation: "",
    workout_relation: "",
    duration: "",
    client_benefit: "",
    client_instruction: "",
    professional_note: "",
    reminder_enabled: true,
    start_date: today(),
    end_date: ""
  });

  const [measurementForm, setMeasurementForm] = useState({
    measurement_date: today(),
    weight_kg: "",
    body_fat_percentage: "",
    lean_mass_kg: "",
    waist_cm: "",
    hips_cm: "",
    chest_cm: "",
    abdomen_cm: "",
    right_arm_cm: "",
    left_arm_cm: "",
    right_thigh_cm: "",
    left_thigh_cm: "",
    notes: ""
  });
const [privateNoteText, setPrivateNoteText] = useState("");
const [savingPrivateNote, setSavingPrivateNote] = useState(false);
  const [postForm, setPostForm] = useState({
    title: "",
    body: "",
    client_scope: "selected",
    is_pinned: false
  });

  const selectedClient =
    clients.find((client) => String(client.id) === String(selectedClientId)) ||
    null;
  const coachRealtimeClientKey = clients
    .map((client) => String(client.id))
    .sort()
    .join("|");

  const programBuilderDraftKey = professionalProgramDraftKey(
    session?.user?.id,
    selectedClient?.id
  );

  const publishedDietsForSelectedClient = diets.filter(isDietPublished);
  const draftDietsForSelectedClient = diets.filter(isDietDraft);
  const publishedDietForSelectedClient = publishedDietsForSelectedClient[0] || null;
  const draftDietForSelectedClient = draftDietsForSelectedClient[0] || null;
  const activeDietForSelectedClient = draftDietForSelectedClient || publishedDietForSelectedClient || null;

  const previewDietForModal =
    diets.find((diet) => String(diet.id) === String(dietPreview.dietId)) ||
    activeDietForSelectedClient ||
    null;

  const filteredClients = useMemo(() => {
    return clients.filter((client) => {
      const text = `${fullName(client)} ${client.email || ""} ${
        client.goal || ""
      }`.toLowerCase();
      const matchesQuery = text.includes(query.toLowerCase());
      const matchesService =
        serviceFilter === "ALL" ||
        normalizeClientServiceType(client) === serviceFilter;

      return matchesQuery && matchesService;
    });
  }, [clients, query, serviceFilter]);

  const filteredSupplementLibrary = useMemo(() => {
    const search = String(supplementSearch || "").trim().toLowerCase();
    if (!search) return supplementLibrary;

    return supplementLibrary.filter((item) => {
      const product = preferredSupplementProduct(item);
      const haystack = [item.name, item.category, item.status, product?.name]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(search);
    });
  }, [supplementLibrary, supplementSearch]);

  const activeSupplementLibraryItem = supplementAssignmentSource?.supplement?.id
    ? supplementLibrary.find(
        (item) => String(item.id) === String(supplementAssignmentSource.supplement.id)
      ) || supplementAssignmentSource.supplement
    : null;
  const activeSupplementProduct =
    preferredSupplementProduct(activeSupplementLibraryItem) ||
    supplementAssignmentSource?.product ||
    null;

  const mediaById = useMemo(() => {
    const map = new Map();
    exerciseMedia.forEach((item) => map.set(item.id, item));
    return map;
  }, [exerciseMedia]);

  const professionalTabs = [
    { id: "dashboard", label: "Centro operativo", icon: <Activity size={17} /> },
    ...(desktopReportAllowed&&desktopReportViewport?[{id:"coach_reports",label:"REPORT UTENTI",icon:<ClipboardCheck size={17}/>}]:[]),
    { id: "clients", label: "Clienti", icon: <Users size={17} /> },
    { id: "programs", label: "Programmi", icon: <Dumbbell size={17} /> },
    { id: "update", label: "Update", icon: <ClipboardCheck size={17} /> },
    { id: "diets", label: "Nutrizione", icon: <FileText size={17} /> },
    { id: "posts", label: "Bacheca", icon: <Megaphone size={17} /> }
  ];

  useEffect(() => {
  loadClients();
  loadPosts();
  loadExerciseMedia();
  loadTemplates();
  loadSupplementLibrary();
}, []);

  useEffect(() => {
    selectedClientIdRef.current = selectedClientId || "";
  }, [selectedClientId]);

  useEffect(() => {
    if (selectedClient) {
      loadClientBundle(selectedClient.id);
    }
  }, [selectedClientId, clients.length]);

  useEffect(() => {
    setClientCredentialPasswordVisible(false);
    setClientCredentialCopyStatus("");

    if (!selectedClient?.id) {
      setClientAccessCredentials({
        clientId: "",
        email: "",
        password: "",
        available: false,
        loading: false,
        error: ""
      });
      return;
    }

    loadClientAccessCredentials(selectedClient.id);
  }, [selectedClient?.id]);

  useEffect(() => {
    if (activeTab !== "update" || !selectedClient?.id || typeof window === "undefined") {
      return undefined;
    }

    let active = true;
    const refreshMonitor = () => {
      if (active) refreshSelectedClientMonitor(selectedClient.id);
    };

    refreshMonitor();
    const interval = window.setInterval(refreshMonitor, 30000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [activeTab, selectedClient?.id]);

  useEffect(() => {
    if (!supabase || !session?.user?.id || !coachRealtimeClientKey) {
      return undefined;
    }

    const clientIdSet = new Set(coachRealtimeClientKey.split("|").filter(Boolean));
    const channel = supabase
      .channel(`tmfit-coach-workout-completions-${session.user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "workout_sessions"
        },
        (payload) => {
          const row = payload?.new || null;
          if (!row?.id || !clientIdSet.has(String(row.client_id))) return;

          const completed =
            String(row.status || "").toLowerCase() === "completed" &&
            (Number(row.duration_seconds) > 0 ||
              Number(row.completed_sets) > 0 ||
              Boolean(row.completed_at));

          if (!completed) return;
          if (lastWorkoutNoticeIdRef.current === String(row.id)) return;

          lastWorkoutNoticeIdRef.current = String(row.id);
          const client = clients.find(
            (item) => String(item.id) === String(row.client_id)
          );

          setCoachControlData((current) => ({
            ...current,
            sessions: [
              row,
              ...(current.sessions || []).filter(
                (item) => String(item.id) !== String(row.id)
              )
            ]
          }));
          setLiveWorkoutNotice({ session: row, client: client || null });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id, coachRealtimeClientKey]);

  useEffect(() => {
    if (!programBuilderDraftKey) return;

    const saved = safeReadLocalJson(programBuilderDraftKey, null);

    if (!saved?.builder) {
      setBuilder(createSmartBuilder());
      setEditingProgramId("");
      setEditingProgramTitle("");
      setWorkoutImportSummary(null);
      setProgramDraftStatus("");
      return;
    }

    setBuilder(saved.builder);
    setEditingProgramId(saved.editingProgramId || "");
    setEditingProgramTitle(saved.editingProgramTitle || "");
    if (saved.builderStep) setBuilderStep(saved.builderStep);
    setWorkoutImportSummary(saved.workoutImportSummary || null);

    const savedAt = saved.updatedAt
      ? new Date(saved.updatedAt).toLocaleTimeString("it-IT", {
          hour: "2-digit",
          minute: "2-digit"
        })
      : "";

    setProgramDraftStatus(
      savedAt ? `Bozza locale recuperata · ${savedAt}` : "Bozza locale recuperata"
    );
  }, [programBuilderDraftKey]);

  useEffect(() => {
    if (!programBuilderDraftKey) return;

    safeWriteLocalJson(programBuilderDraftKey, {
      builder,
      editingProgramId,
      editingProgramTitle,
      builderStep,
      workoutImportSummary,
      updatedAt: new Date().toISOString()
    });

    setProgramDraftStatus("Bozza locale salvata automaticamente");
  }, [
    programBuilderDraftKey,
    builder,
    editingProgramId,
    editingProgramTitle,
    builderStep,
    workoutImportSummary
  ]);

  async function loadClients() {
    setLoading(true);

    const { data, error } = await supabase
      .from("clients")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) console.warn(error.message);

    const rows = data || [];
    setClients(rows);

   if (rows.length && !selectedClientId) {
  setSelectedClientId(String(rows[0].id));
}

await loadCoachControlCenter(rows);

setLoading(false);
  }
async function loadCoachControlCenter(rows = clients) {
  const clientIds = rows
    .map((client) => Number(client.id))
    .filter((id) => !Number.isNaN(id));
  const recentDate = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  if (clientIds.length === 0) {
    setCoachControlData({
      plans: [],
      diets: [],
      checkins: [],
      photos: [],
      sessions: []
    });
    return;
  }

  setCoachControlLoading(true);

  try {
    const [
      plansResult,
      dietsResult,
      checkinsResult,
      photosResult,
      sessionsResult
    ] = await Promise.all([
      supabase
        .from("workout_plans")
        .select("*")
        .in("client_id", clientIds)
        .in("status", ["active", "published", "draft"])
        .order("created_at", { ascending: false }),

      supabase
        .from("diets")
        .select("*")
        .in("client_id", clientIds)
        .in("status", ["active", "published", "draft"])
        .order("created_at", { ascending: false }),

      supabase
        .from("client_checkins")
        .select("*")
        .in("client_id", clientIds)
        .gte("checkin_date", recentDate)
        .order("checkin_date", { ascending: false })
        .limit(1200),

      supabase
        .from("progress_photos")
        .select("*")
        .in("client_id", clientIds)
        .gte("photo_date", recentDate)
        .order("photo_date", { ascending: false })
        .limit(1200),

      supabase
        .from("workout_sessions")
        .select("*")
        .in("client_id", clientIds)
        .gte("session_date", recentDate)
        .order("session_date", { ascending: false })
        .limit(2000)
    ]);

    if (plansResult.error) console.warn(plansResult.error.message);
    if (dietsResult.error) console.warn(dietsResult.error.message);
    if (checkinsResult.error) console.warn(checkinsResult.error.message);
    if (photosResult.error) console.warn(photosResult.error.message);
    if (sessionsResult.error) console.warn(sessionsResult.error.message);

    setCoachControlData({
      plans: plansResult.data || [],
      diets: dietsResult.data || [],
      checkins: checkinsResult.data || [],
      photos: photosResult.data || [],
      sessions: sessionsResult.data || []
    });
  } finally {
    setCoachControlLoading(false);
  }
}
  async function loadSupplementLibrary() {
    const { data, error } = await supabase
      .from("supplement_library")
      .select("*, supplement_products(*)")
      .eq("is_active", true)
      .order("name", { ascending: true });

    if (error) {
      console.warn("TMFIT libreria integratori:", error.message);
      return;
    }

    setSupplementLibrary(data || []);
  }

  async function loadExerciseMedia() {
    const { data, error } = await supabase
      .from("exercise_media_library")
      .select("*")
      .order("name", { ascending: true });

    if (error) {
      console.warn(error.message);
      return;
    }

    setExerciseMedia(data || []);
  }
async function loadTemplates() {
  const { data, error } = await supabase
    .from("workout_program_templates")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    console.warn(error.message);
    return;
  }

  setTemplates(data || []);
}
  async function loadClientBundle(clientId) {
    const numericClientId = Number(clientId);

    const { data: planData, error: planError } = await supabase
      .from("workout_plans")
      .select(
        `
        *,
        workout_weeks (
          *,
          workout_days (
            *,
            workout_blocks (
              *,
              workout_exercises (
                *,
                exercise_media_library (*),
                workout_exercise_sets (*),
                workout_exercise_progressions (*)
              )
            )
          )
        )
      `
      )
      .eq("client_id", numericClientId)
      .order("created_at", { ascending: false });

    if (planError) console.warn(planError.message);
    setPlans(normalizePlans(planData || []));

    const { data: sessionData } = await supabase
      .from("workout_sessions")
      .select("*")
      .eq("client_id", numericClientId)
      .order("created_at", { ascending: false })
      .limit(60);

    setSessions(sessionData || []);

    const { data: logData } = await supabase
      .from("workout_set_logs")
      .select(
        "*, workout_exercises(exercise_name), workout_sessions!inner(client_id, session_date)"
      )
      .eq("workout_sessions.client_id", numericClientId)
      .order("created_at", { ascending: false })
      .limit(500);

    setLogs(logData || []);

    const { data: dietData } = await supabase
      .from("diets")
      .select("*")
      .eq("client_id", numericClientId)
      .order("created_at", { ascending: false });

    setDiets(dietData || []);

    const { data: checkinData } = await supabase
      .from("client_checkins")
      .select("*")
      .eq("client_id", numericClientId)
      .order("checkin_date", { ascending: false })
      .limit(30);

    setCheckins(checkinData || []);

    const { data: measurementData } = await supabase
      .from("client_measurements")
      .select("*")
      .eq("client_id", numericClientId)
      .order("measurement_date", { ascending: false });

    setMeasurements(measurementData || []);

    const { data: photoData } = await supabase
      .from("progress_photos")
      .select("*")
      .eq("client_id", numericClientId)
      .order("photo_date", { ascending: false });

    setPhotos(photoData || []);
    const { data: historyData, error: historyError } = await supabase
  .from("workout_set_logs")
  .select(
    "*, workout_exercises(exercise_name), workout_sessions!inner(client_id, session_date)"
  )
  .eq("workout_sessions.client_id", numericClientId)
  .order("created_at", { ascending: false })
  .limit(500);

if (historyError) {
  console.warn(historyError.message);
} else {
  setLoadHistory(historyData || []);
}

    const { data: noteData } = await supabase
      .from("client_private_notes")
      .select("*")
      .eq("client_id", numericClientId)
      .order("created_at", { ascending: false });

    setPrivateNotes(noteData || []);

    const { data: supplementData, error: supplementError } = await supabase
      .from("client_supplement_assignments")
      .select("*")
      .eq("client_id", numericClientId)
      .order("created_at", { ascending: false });

    if (supplementError) {
      console.warn("TMFIT integrazione cliente:", supplementError.message);
      setClientSupplements([]);
    } else {
      setClientSupplements(supplementData || []);
    }
  }

  function openSupplementAssignment(supplement) {
    if (!selectedClient?.id || !supplement?.id) return;

    if (String(supplement.status || "").toUpperCase() === "CLINICO") {
      const confirmed = window.confirm(
        "INTEGRATORE CLINICO — NON ASSEGNARE COME DEFAULT. Verifica indicazione, esami e possibili interazioni prima di procedere. Vuoi continuare?"
      );
      if (!confirmed) return;
    }

    const product = preferredSupplementProduct(supplement);
    const units = supplement.default_units || "";
    const timing = supplement.default_timing || "";

    setSupplementEditingId("");
    setSupplementAssignmentSource({ supplement, product });
    setSupplementAssignmentForm({
      dose: supplement.default_dose || "",
      units,
      frequency: supplement.default_frequency || "Secondo protocollo",
      timing,
      meal_relation: supplement.meal_relation || "",
      workout_relation: supplement.workout_relation || "",
      duration: supplement.duration || "",
      client_benefit: supplement.client_benefit || "",
      client_instruction: buildSupplementClientInstruction(units, timing),
      professional_note: "",
      reminder_enabled: defaultSupplementReminderEnabled(supplement),
      start_date: today(),
      end_date: ""
    });
    setSupplementLibraryOpen(false);
    setSupplementAssignmentOpen(true);
  }

  function editSupplementAssignment(assignment) {
    if (!assignment?.id) return;

    setSupplementEditingId(String(assignment.id));
    setSupplementAssignmentSource({
      supplement: {
        id: assignment.supplement_id,
        name: assignment.supplement_name,
        status: assignment.library_status || "TARGET"
      },
      product: assignment.product_id
        ? {
            id: assignment.product_id,
            name: assignment.product_name,
            amazon_url: assignment.amazon_url
          }
        : null
    });
    setSupplementAssignmentForm({
      dose: assignment.dose || "",
      units: assignment.units || "",
      frequency: assignment.frequency || "",
      timing: assignment.timing || "",
      meal_relation: assignment.meal_relation || "",
      workout_relation: assignment.workout_relation || "",
      duration: assignment.duration || "",
      client_benefit: assignment.client_benefit || "",
      client_instruction: assignment.client_instruction || "",
      professional_note: assignment.professional_note || "",
      reminder_enabled: assignment.reminder_enabled !== false,
      start_date: assignment.start_date || today(),
      end_date: assignment.end_date || ""
    });
    setSupplementAssignmentOpen(true);
  }

  async function saveSupplementAssignment() {
    if (!selectedClient?.id || !supplementAssignmentSource?.supplement?.id) return;

    const supplement = supplementAssignmentSource.supplement;
    const product = supplementAssignmentSource.product;
    const fullLibraryItem = supplementLibrary.find(
      (item) => String(item.id) === String(supplement.id)
    );

    const payload = {
      client_id: Number(selectedClient.id),
      professional_id: session.user.id,
      supplement_id: supplement.id,
      product_id: product?.id || null,
      supplement_name: supplement.name || fullLibraryItem?.name || "Integratore",
      library_status: fullLibraryItem?.status || supplement.status || "TARGET",
      product_name: product?.name || null,
      amazon_url: product?.amazon_url || null,
      form: fullLibraryItem?.active_ingredient || product?.form || null,
      dose: supplementAssignmentForm.dose || null,
      units: supplementAssignmentForm.units || null,
      frequency: supplementAssignmentForm.frequency || null,
      timing: supplementAssignmentForm.timing || null,
      meal_relation: supplementAssignmentForm.meal_relation || null,
      workout_relation: supplementAssignmentForm.workout_relation || null,
      duration: supplementAssignmentForm.duration || null,
      client_benefit: supplementAssignmentForm.client_benefit || null,
      client_instruction:
        supplementAssignmentForm.client_instruction ||
        buildSupplementClientInstruction(
          supplementAssignmentForm.units,
          supplementAssignmentForm.timing
        ),
      professional_note: supplementAssignmentForm.professional_note || null,
      reminder_enabled: supplementAssignmentForm.reminder_enabled !== false,
      start_date: supplementAssignmentForm.start_date || null,
      end_date: supplementAssignmentForm.end_date || null,
      status: supplementEditingId
        ? clientSupplements.find((item) => String(item.id) === String(supplementEditingId))?.status || "active"
        : "active",
      updated_at: new Date().toISOString()
    };

    setSavingSupplementAssignment(true);

    try {
      const request = supplementEditingId
        ? supabase
            .from("client_supplement_assignments")
            .update(payload)
            .eq("id", supplementEditingId)
            .eq("client_id", Number(selectedClient.id))
        : supabase.from("client_supplement_assignments").insert(payload);

      const { error } = await request;
      if (error) {
        alert(error.message);
        return;
      }

      setSupplementAssignmentOpen(false);
      setSupplementEditingId("");
      setSupplementAssignmentSource(null);
      await loadClientBundle(selectedClient.id);
    } finally {
      setSavingSupplementAssignment(false);
    }
  }

  async function setClientSupplementStatus(assignment, nextStatus) {
    if (!assignment?.id || !selectedClient?.id) return;

    if (nextStatus === "removed") {
      const confirmed = window.confirm(
        `Vuoi rimuovere ${assignment.supplement_name || "questo integratore"} dal protocollo del cliente? Rimarrà nello storico professionista.`
      );
      if (!confirmed) return;
    }

    const { error } = await supabase
      .from("client_supplement_assignments")
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq("id", assignment.id)
      .eq("client_id", Number(selectedClient.id));

    if (error) {
      alert(error.message);
      return;
    }

    await loadClientBundle(selectedClient.id);
  }

  async function refreshSelectedClientMonitor(clientId) {
    const numericClientId = Number(clientId);
    if (!numericClientId) return;

    const [sessionResult, logResult, checkinResult, photoResult] = await Promise.all([
      supabase
        .from("workout_sessions")
        .select("*")
        .eq("client_id", numericClientId)
        .order("created_at", { ascending: false })
        .limit(60),
      supabase
        .from("workout_set_logs")
        .select(
          "*, workout_exercises(exercise_name), workout_sessions!inner(client_id, session_date)"
        )
        .eq("workout_sessions.client_id", numericClientId)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("client_checkins")
        .select("*")
        .eq("client_id", numericClientId)
        .order("checkin_date", { ascending: false })
        .limit(30),
      supabase
        .from("progress_photos")
        .select("*")
        .eq("client_id", numericClientId)
        .order("photo_date", { ascending: false })
    ]);

    if (sessionResult.error) console.warn(sessionResult.error.message);
    if (logResult.error) console.warn(logResult.error.message);
    if (checkinResult.error) console.warn(checkinResult.error.message);
    if (photoResult.error) console.warn(photoResult.error.message);

    if (!sessionResult.error) setSessions(sessionResult.data || []);
    if (!logResult.error) setLogs(logResult.data || []);
    if (!checkinResult.error) setCheckins(checkinResult.data || []);
    if (!photoResult.error) setPhotos(photoResult.data || []);
  }

  async function loadPosts() {
    const { data } = await supabase
      .from("coach_posts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    setPosts(data || []);
  }

  function normalizeName(value) {
    return String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "");
  }

  function findMediaForExercise(name) {
    const normalized = normalizeName(name);

    if (!normalized) return null;

    const exact = exerciseMedia.find((item) => normalizeName(item.name) === normalized);
    if (exact) return exact;

    return (
      exerciseMedia.find((item) => {
        const mediaName = normalizeName(item.name);
        return mediaName.includes(normalized) || normalized.includes(mediaName);
      }) || null
    );
  }
function getBuilderStats() {
  const totalDays = builder.days.length;

  const totalExercises = builder.days.reduce((sum, day) => {
    return sum + day.exercises.filter((exercise) => exercise.exercise_name.trim()).length;
  }, 0);

  const totalProgressions = builder.days.reduce((sum, day) => {
    return (
      sum +
      day.exercises.filter(
        (exercise) =>
          exercise.exercise_name.trim() && exercise.has_weekly_progression
      ).length
    );
  }, 0);

  const estimatedMinutes = builder.days.reduce((sum, day) => {
    return sum + (Number(day.estimated_minutes) || 0);
  }, 0);

  return {
    totalDays,
    totalExercises,
    totalProgressions,
    estimatedMinutes
  };
}

function getBuilderQualityReport() {
  const warnings = [];
  const suggestions = [];
  const days = Array.isArray(builder.days) ? builder.days : [];

  const filledExercises = days.flatMap((day) =>
    (day.exercises || []).filter((exercise) =>
      String(exercise.exercise_name || "").trim()
    )
  );

  const daysWithoutExercises = days.filter((day) =>
    !(day.exercises || []).some((exercise) =>
      String(exercise.exercise_name || "").trim()
    )
  );

  const exercisesWithoutBasics = filledExercises.filter(
    (exercise) => !String(exercise.sets || "").trim() || !String(exercise.reps || "").trim()
  );

  const exercisesWithoutRecovery = filledExercises.filter(
    (exercise) => !Number(exercise.recovery_seconds)
  );

  const progressionExercises = filledExercises.filter(
    (exercise) => exercise.has_weekly_progression
  );

  const longDays = days.filter((day) => Number(day.estimated_minutes) > 90);
  const shortDays = days.filter((day) => Number(day.estimated_minutes) && Number(day.estimated_minutes) < 35);

  if (!selectedClient) {
    warnings.push("Seleziona un cliente prima di salvare il programma.");
  }

  if (!String(builder.title || "").trim()) {
    warnings.push("Manca il titolo del programma.");
  }

  if (filledExercises.length === 0) {
    warnings.push("Inserisci almeno un esercizio prima di salvare.");
  }

  if (daysWithoutExercises.length > 0) {
    warnings.push(
      `${daysWithoutExercises.length} allenamento/i non hanno ancora esercizi compilati.`
    );
  }

  if (exercisesWithoutBasics.length > 0) {
    warnings.push(
      `${exercisesWithoutBasics.length} esercizio/i hanno serie o ripetizioni mancanti.`
    );
  }

  if (!String(builder.goal || "").trim()) {
    suggestions.push("Aggiungi un obiettivo chiaro: ipertrofia, forza, ricomposizione, dimagrimento.");
  }

  if (exercisesWithoutRecovery.length > 0) {
    suggestions.push("Completa i recuperi: aiutano il cliente nella modalità Allenati.");
  }

  if (Number(builder.duration_weeks) >= 4 && progressionExercises.length === 0) {
    suggestions.push("Valuta una progressione settimanale per i multiarticolari principali.");
  }

  if (longDays.length > 0) {
    suggestions.push("Alcuni allenamenti superano 90 minuti: valuta se snellire volume o recuperi.");
  }

  if (shortDays.length > 0) {
    suggestions.push("Alcuni allenamenti sono molto brevi: controlla che volume e focus siano sufficienti.");
  }

  const baseScore = 100;
  const score = Math.max(
    0,
    baseScore - warnings.length * 18 - suggestions.length * 7
  );

  let statusLabel = "Pronto";
  let statusText = "La scheda è ordinata e pronta per essere assegnata.";
  let statusClass = "bg-teal-300 text-slate-950";

  if (warnings.length > 0) {
    statusLabel = "Da completare";
    statusText = "Sistema gli elementi obbligatori prima di salvare.";
    statusClass = "bg-amber-300 text-slate-950";
  } else if (suggestions.length > 0) {
    statusLabel = "Buono, da rifinire";
    statusText = "La scheda può essere salvata, ma ci sono ottimizzazioni consigliate.";
    statusClass = "bg-sky-100 text-sky-700";
  }

  return {
    score,
    statusLabel,
    statusText,
    statusClass,
    warnings,
    suggestions,
    checks: [
      {
        label: "Cliente",
        done: Boolean(selectedClient),
        helper: selectedClient ? fullName(selectedClient) : "Non selezionato"
      },
      {
        label: "Setup",
        done: Boolean(String(builder.title || "").trim()),
        helper: builder.title || "Titolo mancante"
      },
      {
        label: "Esercizi",
        done: filledExercises.length > 0,
        helper: `${filledExercises.length} compilati`
      },
      {
        label: "Progressioni",
        done: progressionExercises.length > 0,
        helper: `${progressionExercises.length} attive`
      }
    ]
  };
}
  function updateBuilder(mutator) {
    setBuilder((prev) => {
      const next = clone(prev);
      mutator(next);
      return next;
    });
  }

  function clearProgramBuilderLocalDraft() {
    safeRemoveLocal(programBuilderDraftKey);
    setProgramDraftStatus("");
  }

  function updateDurationWeeks(value) {
    const weeks = Number(value) || 1;

    updateBuilder((next) => {
      next.duration_weeks = weeks;

      next.days.forEach((day) => {
        day.exercises.forEach((exercise) => {
          const current = exercise.progressions || [];
          const updated = [];

          for (let index = 1; index <= weeks; index += 1) {
            const existing = current.find(
              (item) => Number(item.week_number) === index
            );

            updated.push(
              existing || {
                temp_id: uid(),
                week_number: index,
                target_sets: "",
                target_reps: "",
                target_load_text: "",
                target_load_kg: "",
                target_rpe: "",
                target_rir: "",
                recovery_seconds: "",
                notes: ""
              }
            );
          }

          exercise.progressions = updated;
        });
      });
    });
  }

  async function importWorkoutPdfIntoBuilder() {
    if (!workoutPdfFile) {
      alert("Seleziona un PDF scheda da importare.");
      return;
    }

    if (!workoutPdfFile.type?.includes("pdf") && !workoutPdfFile.name?.toLowerCase().endsWith(".pdf")) {
      alert("Carica un file PDF della scheda allenamento.");
      return;
    }

    const hasExistingExercises = builder.days.some((day) =>
      day.exercises.some((exercise) => String(exercise.exercise_name || "").trim())
    );

    if (hasExistingExercises) {
      const confirmed = window.confirm(
        "L’importazione sostituirà la bozza attuale nel builder. Vuoi continuare?"
      );

      if (!confirmed) return;
    }

    setImportingWorkoutPdf(true);
    setWorkoutImportSummary(null);

    try {
      const extracted = await extractWorkoutPdfForBuilder(workoutPdfFile);
      const importedBuilder = extracted.builder;
      const summary = extracted.summary;

      if (!summary.exercises) {
        alert(
          "PDF letto, ma non ho riconosciuto esercizi sufficienti. Verifica che il PDF sia esportato come testo e non come immagine."
        );
        setWorkoutImportSummary(summary);
        return;
      }

      setEditingProgramId("");
      setEditingProgramTitle("");
      setBuilder(importedBuilder);
      setBuilderStep("setup");
      setProgramPanel("builder");
      setWorkoutImportSummary(summary);
      setWorkoutPdfFile(null);

      setTimeout(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }, 100);
    } catch (error) {
      alert(error.message || "Errore durante l’importazione della scheda PDF.");
    } finally {
      setImportingWorkoutPdf(false);
    }
  }

  async function importWorkoutExcelIntoBuilder() {
    if (!workoutExcelFile) {
      alert("Seleziona un file Excel scheda da importare.");
      return;
    }

    const fileName = workoutExcelFile.name?.toLowerCase() || "";

    if (!fileName.endsWith(".xlsx") && !fileName.endsWith(".xls")) {
      alert("Carica un file Excel .xlsx o .xls della scheda allenamento.");
      return;
    }

    const hasExistingExercises = builder.days.some((day) =>
      day.exercises.some((exercise) => String(exercise.exercise_name || "").trim())
    );

    if (hasExistingExercises) {
      const confirmed = window.confirm(
        "L’importazione Excel sostituirà la bozza attuale nel builder. Vuoi continuare?"
      );

      if (!confirmed) return;
    }

    setImportingWorkoutExcel(true);
    setWorkoutImportSummary(null);

    try {
      const extracted = await extractWorkoutExcelForBuilder(workoutExcelFile);
      const importedBuilder = extracted.builder;
      const summary = extracted.summary;

      if (!summary.exercises) {
        alert(
          "Excel letto, ma non ho riconosciuto esercizi. Verifica che siano presenti le intestazioni Esercizio e Settimana 1-12."
        );
        setWorkoutImportSummary(summary);
        return;
      }

      setEditingProgramId("");
      setEditingProgramTitle("");
      setBuilder(importedBuilder);
      setBuilderStep("setup");
      setProgramPanel("builder");
      setWorkoutImportSummary(summary);
      setWorkoutExcelFile(null);

      setTimeout(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }, 100);
    } catch (error) {
      alert(error.message || "Errore durante l’importazione della scheda Excel.");
    } finally {
      setImportingWorkoutExcel(false);
    }
  }

  function addWorkoutDay() {
    updateBuilder((next) => {
      const letter = String.fromCharCode(65 + next.days.length);
      next.days.push(defaultWorkoutDay(letter));
    });
  }

  function removeWorkoutDay(dayIndex) {
    updateBuilder((next) => {
      if (next.days.length > 1) {
        next.days.splice(dayIndex, 1);
      }
    });
  }
  function duplicateWorkoutDay(dayIndex) {
  updateBuilder((next) => {
    const sourceDay = next.days[dayIndex];
    const copy = clone(sourceDay);

    copy.temp_id = uid();
    copy.title = `${sourceDay.title || `Allenamento ${dayIndex + 1}`} copia`;

    copy.exercises = copy.exercises.map((exercise) => ({
      ...exercise,
      temp_id: uid(),
      progressions: (exercise.progressions || []).map((progression) => ({
        ...progression,
        temp_id: uid()
      }))
    }));

    next.days.splice(dayIndex + 1, 0, copy);
  });
}

function moveWorkoutDay(dayIndex, direction) {
  updateBuilder((next) => {
    const targetIndex = dayIndex + direction;

    if (targetIndex < 0 || targetIndex >= next.days.length) return;

    const [removedDay] = next.days.splice(dayIndex, 1);
    next.days.splice(targetIndex, 0, removedDay);
  });
}

function moveExerciseRow(dayIndex, exerciseIndex, direction) {
  updateBuilder((next) => {
    const exercises = next.days[dayIndex].exercises;
    const targetIndex = exerciseIndex + direction;

    if (targetIndex < 0 || targetIndex >= exercises.length) return;

    const [removedExercise] = exercises.splice(exerciseIndex, 1);
    exercises.splice(targetIndex, 0, removedExercise);
  });
}

  function addExerciseRow(dayIndex) {
    updateBuilder((next) => {
      next.days[dayIndex].exercises.push(defaultExerciseRow());
    });
  }

  function duplicateExerciseRow(dayIndex, exerciseIndex) {
    updateBuilder((next) => {
      const copy = clone(next.days[dayIndex].exercises[exerciseIndex]);
      copy.temp_id = uid();
      copy.exercise_name = `${copy.exercise_name} copia`;
      copy.progressions = copy.progressions.map((progression) => ({
        ...progression,
        temp_id: uid()
      }));
      next.days[dayIndex].exercises.splice(exerciseIndex + 1, 0, copy);
    });
  }

  function removeExerciseRow(dayIndex, exerciseIndex) {
    updateBuilder((next) => {
      if (next.days[dayIndex].exercises.length > 1) {
        next.days[dayIndex].exercises.splice(exerciseIndex, 1);
      }
    });
  }

  function toggleExerciseProgression(dayIndex, exerciseIndex, checked) {
    updateBuilder((next) => {
      const exercise = next.days[dayIndex].exercises[exerciseIndex];
      exercise.has_weekly_progression = checked;

      if (!exercise.progressions || exercise.progressions.length === 0) {
        exercise.progressions = defaultProgressions();
      }

      const weeks = Number(next.duration_weeks) || 4;

      while (exercise.progressions.length < weeks) {
        exercise.progressions.push({
          temp_id: uid(),
          week_number: exercise.progressions.length + 1,
          target_sets: "",
          target_reps: "",
          target_load_text: "",
          target_load_kg: "",
          target_rpe: "",
          target_rir: "",
          recovery_seconds: "",
          notes: ""
        });
      }

      exercise.progressions = exercise.progressions.slice(0, weeks);
    });
  }
function updateExerciseField(dayIndex, exerciseIndex, field, value) {
  updateBuilder((next) => {
    const exercise = next.days[dayIndex].exercises[exerciseIndex];
    exercise[field] = value;
  });
}

function updateProgressionField(
  dayIndex,
  exerciseIndex,
  progressionIndex,
  field,
  value
) {
  updateBuilder((next) => {
    next.days[dayIndex].exercises[exerciseIndex].progressions[
      progressionIndex
    ][field] = value;
  });
}

function updateProgressionLoad(dayIndex, exerciseIndex, progressionIndex, value) {
  updateBuilder((next) => {
    const progression = next.days[dayIndex].exercises[exerciseIndex].progressions[progressionIndex];
    progression.target_load_text = value;
    progression.target_load_kg = "";
  });
}

function updateExercisePrescription(dayIndex, exerciseIndex, value) {
  const raw = String(value || "").trim();
  const parsed = parseWorkoutExcelSetsReps(raw);

  updateBuilder((next) => {
    const exercise = next.days[dayIndex].exercises[exerciseIndex];
    exercise.sets = parsed.sets || "";
    exercise.reps = parsed.reps || raw;
    if (parsed.target_rpe) exercise.target_rpe = parsed.target_rpe;
    if (parsed.target_rir) exercise.target_rir = parsed.target_rir;
  });
}

function updateProgressionPrescription(dayIndex, exerciseIndex, progressionIndex, value) {
  const raw = String(value || "").trim();
  const parsed = parseWorkoutExcelSetsReps(raw);

  updateBuilder((next) => {
    const progression = next.days[dayIndex].exercises[exerciseIndex].progressions[progressionIndex];
    progression.target_sets = parsed.sets || "";
    progression.target_reps = parsed.reps || raw;
    if (parsed.target_rpe) progression.target_rpe = parsed.target_rpe;
    if (parsed.target_rir) progression.target_rir = parsed.target_rir;
  });
}

  async function requestClientCredentials(payload) {
    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError || !sessionData.session?.access_token) {
      throw new Error(
        "Sessione non valida. Esci e rientra con il login professionista."
      );
    }

    const response = await fetch("/api/client-credentials", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionData.session.access_token}`
      },
      body: JSON.stringify(payload)
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error(
        result.error || "Errore durante la gestione delle credenziali cliente."
      );
      error.code = result.code || "";
      error.status = response.status;
      throw error;
    }

    return result;
  }

  async function loadClientAccessCredentials(clientId) {
    const safeClientId = String(clientId || "");
    if (!safeClientId) return;

    setClientAccessCredentials({
      clientId: safeClientId,
      email: "",
      password: "",
      available: false,
      loading: true,
      error: ""
    });

    try {
      const result = await requestClientCredentials({
        action: "read",
        client_id: clientId
      });

      if (String(selectedClientIdRef.current) !== safeClientId) return;

      setClientAccessCredentials({
        clientId: safeClientId,
        email: result.login_email || "",
        password: result.password || "",
        available: Boolean(result.password),
        loading: false,
        error: ""
      });
    } catch (error) {
      if (String(selectedClientIdRef.current) !== safeClientId) return;

      const missingStoredCredentials =
        error?.code === "CREDENTIALS_NOT_STORED" || error?.status === 404;

      setClientAccessCredentials({
        clientId: safeClientId,
        email: selectedClient?.email || "",
        password: "",
        available: false,
        loading: false,
        error: missingStoredCredentials
          ? "La password iniziale di questo cliente non era stata archiviata. Puoi generarne una nuova in sicurezza."
          : error.message || "Credenziali non disponibili."
      });
    }
  }

  async function storeCreatedClientCredentials(client, createdCredentials) {
    if (!client?.id || !createdCredentials?.password) return;

    await requestClientCredentials({
      action: "store",
      client_id: client.id,
      login_email: createdCredentials.email,
      password: createdCredentials.password
    });
  }

  async function resetSelectedClientPassword() {
    if (!selectedClient?.id || resettingClientPassword) return;

    const confirmed = window.confirm(
      `Vuoi generare una nuova password temporanea per ${fullName(
        selectedClient
      )}? La password precedente smetterà immediatamente di funzionare.`
    );

    if (!confirmed) return;

    setResettingClientPassword(true);
    setClientCredentialCopyStatus("");

    try {
      const result = await requestClientCredentials({
        action: "reset",
        client_id: selectedClient.id
      });

      setClientAccessCredentials({
        clientId: String(selectedClient.id),
        email: result.login_email || selectedClient.email || "",
        password: result.password || "",
        available: Boolean(result.password),
        loading: false,
        error: ""
      });
      setClientCredentialPasswordVisible(true);
      setCredentials({
        email: result.login_email || selectedClient.email || "",
        password: result.password || ""
      });
    } catch (error) {
      setClientAccessCredentials((current) => ({
        ...current,
        loading: false,
        error: error.message || "Impossibile generare la nuova password."
      }));
    } finally {
      setResettingClientPassword(false);
    }
  }

  async function copyClientCredential(value, field) {
    if (!value || typeof window === "undefined") return;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        textarea.remove();
      }

      setClientCredentialCopyStatus(field);
      window.setTimeout(() => {
        setClientCredentialCopyStatus((current) =>
          current === field ? "" : current
        );
      }, 1800);
    } catch (error) {
      console.warn("TMFIT copia credenziale non disponibile", error?.message || error);
      setClientCredentialCopyStatus("");
    }
  }

  async function createClient(event) {
    event.preventDefault();

    setClientError("");
    setCredentials(null);
    setCreatingClient(true);

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError || !sessionData.session?.access_token) {
        setClientError(
          "Sessione non valida. Esci e rientra con il login professionista."
        );
        return;
      }

      const response = await fetch("/api/create-client", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`
        },
        body: JSON.stringify(newClient)
      });

      const result = await response.json();

      if (!response.ok) {
        setClientError(result.error || "Errore creazione cliente.");
        return;
      }

      const createdCredentials = {
        email: result.login_email,
        password: result.temporary_password
      };

      setCredentials(createdCredentials);

      let credentialArchiveError = "";

      try {
        await storeCreatedClientCredentials(result.client, createdCredentials);
      } catch (error) {
        credentialArchiveError =
          error.message || "Credenziali create, ma non archiviate.";
        console.warn("TMFIT archivio credenziali:", credentialArchiveError);
      }

      let createdClient = result.client;
      const desiredServiceType = normalizeClientServiceType(newClient.service_type);

      const { data: serviceTaggedClient, error: serviceTagError } = await supabase
        .from("clients")
        .update({ service_type: desiredServiceType })
        .eq("id", Number(result.client.id))
        .select("*")
        .maybeSingle();

      if (serviceTagError) {
        console.warn("TMFIT etichetta percorso:", serviceTagError.message);
        createdClient = { ...createdClient, service_type: desiredServiceType };
      } else if (serviceTaggedClient) {
        createdClient = serviceTaggedClient;
      }

      setClients((prev) => [createdClient, ...prev]);
      setSelectedClientId(String(createdClient.id));
      setClientAccessCredentials({
        clientId: String(createdClient.id),
        email: createdCredentials.email || "",
        password: createdCredentials.password || "",
        available: Boolean(createdCredentials.password),
        loading: false,
        error: credentialArchiveError
      });

      setNewClient({
        first_name: "",
        last_name: "",
        email: "",
        phone: "",
        gender: "uomo",
        birth_date: "",
        height_cm: "",
        goal: "",
        service_type: "NA",
        notes: ""
      });
    } catch (error) {
      setClientError(
        error.message || "Errore imprevisto durante la creazione cliente."
      );
    } finally {
      setCreatingClient(false);
    }
  }

  async function updateSelectedClientServiceType(nextType) {
    if (!selectedClient?.id) return;

    const serviceType = normalizeClientServiceType(nextType);
    const { data, error } = await supabase
      .from("clients")
      .update({ service_type: serviceType })
      .eq("id", Number(selectedClient.id))
      .select("*")
      .single();

    if (error) {
      alert(error.message || "Non è stato possibile aggiornare il percorso.");
      return;
    }

    setClients((current) =>
      current.map((client) =>
        String(client.id) === String(data.id) ? data : client
      )
    );
    await loadCoachControlCenter(
      clients.map((client) =>
        String(client.id) === String(data.id) ? data : client
      )
    );
  }

  async function deleteSelectedClient() {
    if (!selectedClient) return;

    const confirmed = window.confirm(
      `Vuoi davvero eliminare ${fullName(
        selectedClient
      )}? Verranno eliminati login, schede, log, diete, check-in, foto e misurazioni.`
    );

    if (!confirmed) return;

    setDeletingClient(true);

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError || !sessionData.session?.access_token) {
        alert("Sessione non valida. Esci e rientra.");
        return;
      }

      const response = await fetch("/api/delete-client", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`
        },
        body: JSON.stringify({ client_id: selectedClient.id })
      });

      const result = await response.json();

      if (!response.ok) {
        alert(result.error || "Errore eliminazione cliente.");
        return;
      }

      const remainingClients = clients.filter(
        (client) => String(client.id) !== String(selectedClient.id)
      );

      setClients(remainingClients);
      setSelectedClientId(
        remainingClients[0]?.id ? String(remainingClients[0].id) : ""
      );
      setPlans([]);
      setLogs([]);
      setSessions([]);
      setDiets([]);
      setCheckins([]);
      setMeasurements([]);
      setPhotos([]);
      setPrivateNotes([]);
    } catch (error) {
      alert(error.message || "Errore imprevisto durante eliminazione cliente.");
    } finally {
      setDeletingClient(false);
    }
  }

  async function deleteProgram(program) {
    if (!program) return;

    const confirmed = window.confirm(
      `Vuoi davvero eliminare il programma "${program.title}"?`
    );

    if (!confirmed) return;

    setDeletingProgramId(program.id);

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError || !sessionData.session?.access_token) {
        alert("Sessione non valida. Esci e rientra.");
        return;
      }

      const response = await fetch("/api/delete-program", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`
        },
        body: JSON.stringify({ program_id: program.id })
      });

      const result = await response.json();

      if (!response.ok) {
        alert(result.error || "Errore eliminazione programma.");
        return;
      }

      setPlans((prev) => prev.filter((item) => item.id !== program.id));

      if (selectedClient) {
        await loadClientBundle(selectedClient.id);
      }
    } catch (error) {
      alert(error.message || "Errore imprevisto durante eliminazione programma.");
    } finally {
      setDeletingProgramId("");
    }
  }
async function updateProgramStatus(program, status) {
  if (!program) return;

  const actionLabel =
    status === "active"
      ? "pubblicare questa scheda e renderla visibile al cliente"
      : status === "draft"
      ? "riportare questa scheda in bozza"
      : "rimuovere questa scheda dalla vista cliente";

  const confirmed = window.confirm(
    `Vuoi davvero ${actionLabel}?`
  );

  if (!confirmed) return;

  setUpdatingProgramId(program.id);

  try {
    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError || !sessionData.session?.access_token) {
      alert("Sessione non valida. Esci e rientra.");
      return;
    }

    const response = await fetch("/api/update-program-status", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionData.session.access_token}`
      },
      body: JSON.stringify({
        program_id: program.id,
        status
      })
    });

    const result = await response.json();

    if (!response.ok) {
      alert(result.error || "Errore aggiornamento programma.");
      return;
    }

    if (status === "active") {
      const clientId = Number(program.client_id || selectedClient?.id);

      if (clientId) {
        const { error: archiveError } = await supabase
          .from("workout_plans")
          .update({ status: "archived" })
          .eq("client_id", clientId)
          .eq("status", "active")
          .neq("id", program.id);

        if (archiveError) {
          console.warn(archiveError.message);
        }
      }
    }

    if (selectedClient) {
      await loadClientBundle(selectedClient.id);
    }

    if (status === "active") {
      alert("Scheda pubblicata. Il cliente ora vede solo questa scheda attiva.");
    } else if (status === "draft") {
      alert("Scheda riportata in bozza. Il cliente non la vede.");
    } else {
      alert("Scheda rimossa dalla vista cliente.");
    }
  } catch (error) {
    alert(error.message || "Errore imprevisto durante aggiornamento programma.");
  } finally {
    setUpdatingProgramId("");
  }
}

function buildProgressionsFromExercise(exercise, weeks) {
  const existing = exercise.workout_exercise_progressions || [];

  return Array.from({ length: weeks }).map((_, index) => {
    const weekNumber = index + 1;

    const found = existing.find(
      (item) => Number(item.week_number) === weekNumber
    );

    return {
      temp_id: uid(),
      week_number: weekNumber,
      target_sets: found?.target_sets || "",
      target_reps: found?.target_reps || "",
      target_load_text: found?.target_load_text || "",
      target_load_kg: found?.target_load_kg || "",
      target_rpe: found?.target_rpe || "",
      target_rir: found?.target_rir || "",
      recovery_seconds: found?.recovery_seconds || "",
      notes: cleanStoredWorkoutProgressionNotes(found?.notes || ""),
      _excel_source_value: storedWorkoutProgressionPrescription(found?.notes || "")
    };
  });
}

function programToBuilderSnapshot(program, options = {}) {
  const weeks = Number(program?.duration_weeks) || 4;
  const titleSuffix = options.copyTitleSuffix || "";

  const days =
    program?.workout_weeks
      ?.flatMap((week) => week.workout_days || [])
      ?.map((day, dayIndex) => {
        const exercises =
          day.workout_blocks
            ?.flatMap((block) => block.workout_exercises || [])
            ?.map((exercise) => ({
              temp_id: uid(),
              exercise_name: exercise.exercise_name || "",
              exercise_media_id:
                exercise.exercise_media_id ||
                exercise.exercise_media_library?.id ||
                "",
              sets: exercise.sets || "3",
              reps: exercise.reps || "8-10",
              recovery_seconds: exercise.recovery_seconds || 90,
              target_rpe: exercise.target_rpe || "",
              target_rir: exercise.target_rir || "",
              video_url: exercise.video_url || "",
              image_url: exercise.image_url || "",
              notes: workoutExerciseExecutionText(exercise),
              group_type: workoutGroupMetaForExercise(exercise).type,
              group_label: workoutGroupMetaForExercise(exercise).label,
              has_weekly_progression: !!exercise.has_weekly_progression,
              progressions: buildProgressionsFromExercise(exercise, weeks)
            })) || [];

        return {
          temp_id: uid(),
          title: day.title || `Allenamento ${String.fromCharCode(65 + dayIndex)}`,
          estimated_minutes: day.estimated_minutes || 60,
          notes: day.notes || "",
          exercises: exercises.length ? exercises : [defaultExerciseRow()]
        };
      }) || [];

  return {
    title: `${program?.title || "Programma allenamento"}${titleSuffix}`,
    goal: program?.goal || "",
    start_date: program?.start_date || today(),
    end_date: program?.end_date || "",
    duration_weeks: weeks,
    level: program?.level || "intermedio",
    location: program?.location || "palestra",
    notes: program?.notes || "",
    days: days.length ? days : [defaultWorkoutDay("A")]
  };
}

function openBuilderClientPreview() {
  setProgramPreviewModal({
    open: true,
    builder: clone(builder),
    statusText: editingProgramId
      ? "Bozza in modifica · Cliente: no"
      : "Bozza non salvata · Cliente: no",
    sourceLabel: "Builder"
  });
}

function openSavedProgramClientPreview(program) {
  if (!program) return;

  const isPublished = isProgramPublished(program);

  setProgramPreviewModal({
    open: true,
    builder: programToBuilderSnapshot(program),
    statusText: isPublished
      ? "Pubblicata · Cliente: sì"
      : isProgramDraft(program)
      ? "Bozza · Cliente: no"
      : "Non visibile · Cliente: no",
    sourceLabel: isPublished ? "Scheda pubblicata" : "Archivio professionista"
  });
}

function closeProgramClientPreview() {
  setProgramPreviewModal({
    open: false,
    builder: null,
    statusText: "",
    sourceLabel: ""
  });
}

function duplicateProgramToBuilder(program) {
  if (!program) return;

  const weeks = Number(program.duration_weeks) || 4;

  const days =
    program.workout_weeks
      ?.flatMap((week) => week.workout_days || [])
      ?.map((day, dayIndex) => {
        const exercises =
          day.workout_blocks
            ?.flatMap((block) => block.workout_exercises || [])
            ?.map((exercise) => ({
              temp_id: uid(),
              exercise_name: exercise.exercise_name || "",
              exercise_media_id:
                exercise.exercise_media_id ||
                exercise.exercise_media_library?.id ||
                "",
              sets: exercise.sets || "3",
              reps: exercise.reps || "8-10",
              recovery_seconds: exercise.recovery_seconds || 90,
              target_rpe: exercise.target_rpe || "",
              target_rir: exercise.target_rir || "",
              video_url: exercise.video_url || "",
              image_url: exercise.image_url || "",
              notes: workoutExerciseExecutionText(exercise),
              group_type: workoutGroupMetaForExercise(exercise).type,
              group_label: workoutGroupMetaForExercise(exercise).label,
              has_weekly_progression: !!exercise.has_weekly_progression,
              progressions: buildProgressionsFromExercise(exercise, weeks)
            })) || [];

        return {
          temp_id: uid(),
          title: day.title || `Allenamento ${String.fromCharCode(65 + dayIndex)}`,
          estimated_minutes: day.estimated_minutes || 60,
          notes: day.notes || "",
          exercises: exercises.length ? exercises : [defaultExerciseRow()]
        };
      }) || [];

  setBuilder({
    title: `${program.title || "Programma"} copia`,
    goal: program.goal || "",
    start_date: today(),
    end_date: "",
    duration_weeks: weeks,
    level: program.level || "intermedio",
    location: program.location || "palestra",
    notes: program.notes || "",
    days: days.length ? days : [defaultWorkoutDay("A")]
  });

  setActiveTab("programs");
  setProgramPanel("builder");

  setTimeout(() => {
    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }, 100);

  alert("Programma copiato nel builder. Modificalo e poi salvalo come nuovo programma.");
}
  function editProgramInBuilder(program) {
  if (!program) return;

  const weeks = Number(program.duration_weeks) || 4;

  const days =
    program.workout_weeks
      ?.flatMap((week) => week.workout_days || [])
      ?.map((day, dayIndex) => {
        const exercises =
          day.workout_blocks
            ?.flatMap((block) => block.workout_exercises || [])
            ?.map((exercise) => ({
              temp_id: uid(),
              exercise_name: exercise.exercise_name || "",
              exercise_media_id:
                exercise.exercise_media_id ||
                exercise.exercise_media_library?.id ||
                "",
              sets: exercise.sets || "3",
              reps: exercise.reps || "8-10",
              recovery_seconds: exercise.recovery_seconds || 90,
              target_rpe: exercise.target_rpe || "",
              target_rir: exercise.target_rir || "",
              video_url: exercise.video_url || "",
              image_url: exercise.image_url || "",
              notes: workoutExerciseExecutionText(exercise),
              group_type: workoutGroupMetaForExercise(exercise).type,
              group_label: workoutGroupMetaForExercise(exercise).label,
              has_weekly_progression: !!exercise.has_weekly_progression,
              progressions: buildProgressionsFromExercise(exercise, weeks)
            })) || [];

        return {
          temp_id: uid(),
          title: day.title || `Allenamento ${String.fromCharCode(65 + dayIndex)}`,
          estimated_minutes: day.estimated_minutes || 60,
          notes: day.notes || "",
          exercises: exercises.length ? exercises : [defaultExerciseRow()]
        };
      }) || [];

  setBuilder({
    title: program.title || "Programma allenamento",
    goal: program.goal || "",
    start_date: program.start_date || today(),
    end_date: program.end_date || "",
    duration_weeks: weeks,
    level: program.level || "intermedio",
    location: program.location || "palestra",
    notes: program.notes || "",
    days: days.length ? days : [defaultWorkoutDay("A")]
  });

  setEditingProgramId(program.id);
  setEditingProgramTitle(program.title || "Programma");
  setActiveTab("programs");
  setProgramPanel("builder");

  setTimeout(() => {
    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }, 100);

  alert("Programma caricato nel builder. Modificalo e poi premi Aggiorna programma.");
}

function cancelProgramEditing() {
  clearProgramBuilderLocalDraft();
  setEditingProgramId("");
  setEditingProgramTitle("");
  setWorkoutImportSummary(null);
  setBuilder(createSmartBuilder());
}
  async function replaceExistingProgram() {
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError || !sessionData.session?.access_token) {
    throw new Error("Sessione non valida. Esci e rientra.");
  }

  const response = await fetch("/api/replace-program", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${sessionData.session.access_token}`
    },
    body: JSON.stringify({
      program_id: editingProgramId,
      builder: builderWithWorkoutGroupMarkers(builder)
    })
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || "Errore aggiornamento programma.");
  }

  clearProgramBuilderLocalDraft();
  setEditingProgramId("");
  setEditingProgramTitle("");
  setWorkoutImportSummary(null);
  setBuilder(createSmartBuilder());

  if (selectedClient) {
    await loadClientBundle(selectedClient.id);
  }

  alert("Programma aggiornato.");
}
  function hydrateBuilderFromTemplate(templateData) {
  const data = templateData || createSmartBuilder();
  const weeks = Number(data.duration_weeks) || 4;

  const days =
    Array.isArray(data.days) && data.days.length > 0
      ? data.days.map((day, dayIndex) => ({
          temp_id: uid(),
          title: day.title || `Allenamento ${String.fromCharCode(65 + dayIndex)}`,
          estimated_minutes: day.estimated_minutes || 60,
          notes: day.notes || "",
          exercises:
            Array.isArray(day.exercises) && day.exercises.length > 0
              ? day.exercises.map((exercise) => ({
                  temp_id: uid(),
                  exercise_name: exercise.exercise_name || "",
                  exercise_media_id: exercise.exercise_media_id || "",
                  sets: exercise.sets || "3",
                  reps: exercise.reps || "8-10",
                  recovery_seconds: exercise.recovery_seconds || 90,
                  target_rpe: exercise.target_rpe || "",
                  target_rir: exercise.target_rir || "",
                  video_url: exercise.video_url || "",
                  image_url: exercise.image_url || "",
                  notes: workoutExerciseExecutionText(exercise),
                  group_type: workoutGroupMetaForExercise(exercise).type || normalizeWorkoutGroupType(exercise.group_type),
                  group_label: workoutGroupMetaForExercise(exercise).label || exercise.group_label || "",
                  has_weekly_progression: !!exercise.has_weekly_progression,
                  progressions: Array.from({ length: weeks }).map((_, index) => {
                    const weekNumber = index + 1;
                    const found = (exercise.progressions || []).find(
                      (item) => Number(item.week_number) === weekNumber
                    );

                    return {
                      temp_id: uid(),
                      week_number: weekNumber,
                      target_sets: found?.target_sets || "",
                      target_reps: found?.target_reps || "",
                      target_load_text: found?.target_load_text || "",
                      target_load_kg: found?.target_load_kg || "",
                      target_rpe: found?.target_rpe || "",
                      target_rir: found?.target_rir || "",
                      recovery_seconds: found?.recovery_seconds || "",
                      notes: found?.notes || ""
                    };
                  })
                }))
              : [defaultExerciseRow()]
        }))
      : [defaultWorkoutDay("A")];

  return {
    title: data.title || "Programma allenamento",
    goal: data.goal || "",
    start_date: today(),
    end_date: "",
    duration_weeks: weeks,
    level: data.level || "intermedio",
    location: data.location || "palestra",
    notes: data.notes || "",
    days
  };
}

async function saveBuilderAsTemplate() {
  const hasExercise = builder.days.some((day) =>
    day.exercises.some((exercise) => exercise.exercise_name.trim())
  );

  if (!hasExercise) {
    alert("Inserisci almeno un esercizio prima di salvare il template.");
    return;
  }

  const title = window.prompt(
    "Nome del template",
    builder.title || "Template allenamento"
  );

  if (!title) return;

  setSavingTemplate(true);

  try {
    const templateData = clone(builder);
    templateData.title = title;
    templateData.start_date = "";
    templateData.end_date = "";

    const { error } = await supabase.from("workout_program_templates").insert({
      professional_id: session.user.id,
      title,
      description: builder.notes || null,
      goal: builder.goal || null,
      level: builder.level || null,
      location: builder.location || null,
      duration_weeks: Number(builder.duration_weeks) || 4,
      template_data: templateData,
      is_global: false,
      is_active: true
    });

    if (error) {
      alert(error.message);
      return;
    }

    await loadTemplates();
    alert("Template salvato.");
  } finally {
    setSavingTemplate(false);
  }
}

function useTemplateInBuilder(template) {
  if (!template?.template_data) return;

  const confirmed = window.confirm(
    `Vuoi caricare il template "${template.title}" nel builder? I dati attuali del builder verranno sostituiti.`
  );

  if (!confirmed) return;

  setEditingProgramId("");
  setEditingProgramTitle("");
  setBuilder(hydrateBuilderFromTemplate(template.template_data));

  setActiveTab("programs");
  setProgramPanel("builder");

  setTimeout(() => {
    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }, 100);
}

async function deleteTemplate(template) {
  if (!template) return;

  const confirmed = window.confirm(
    `Vuoi davvero eliminare il template "${template.title}"?`
  );

  if (!confirmed) return;

  setDeletingTemplateId(template.id);

  try {
    const { error } = await supabase
      .from("workout_program_templates")
      .delete()
      .eq("id", template.id);

    if (error) {
      alert(error.message);
      return;
    }

    await loadTemplates();
  } finally {
    setDeletingTemplateId("");
  }
}
  async function saveWorkoutPlan(event) {
    event.preventDefault();

    if (!selectedClient) {
      alert("Seleziona un cliente.");
      return;
    }

    const hasExercise = builder.days.some((day) =>
      day.exercises.some((exercise) => exercise.exercise_name.trim())
    );

    if (!hasExercise) {
      alert("Inserisci almeno un esercizio.");
      return;
    }

    setSavingPlan(true);

try {
  if (editingProgramId) {
    await replaceExistingProgram();
    return;
  }

  const { data: plan, error: planError } = await supabase
        .from("workout_plans")
        .insert({
          client_id: Number(selectedClient.id),
          professional_id: session.user.id,
          title: builder.title || "Programma allenamento",
          goal: builder.goal || null,
          notes: builder.notes || null,
          start_date: builder.start_date || null,
          end_date: builder.end_date || null,
          duration_weeks: Number(builder.duration_weeks) || 4,
          level: builder.level || null,
          location: builder.location || null,
          status: "draft"
        })
        .select()
        .single();

      if (planError) throw planError;

      const { data: weekRow, error: weekError } = await supabase
        .from("workout_weeks")
        .insert({
          plan_id: plan.id,
          week_number: 1,
          title: "Programma base",
          goal: builder.goal || null,
          notes: "Settimana tecnica usata per organizzare la scheda.",
          sort_order: 1
        })
        .select()
        .single();

      if (weekError) throw weekError;

      for (let dayIndex = 0; dayIndex < builder.days.length; dayIndex += 1) {
        const day = builder.days[dayIndex];

        const { data: dayRow, error: dayError } = await supabase
          .from("workout_days")
          .insert({
            plan_id: plan.id,
            week_id: weekRow.id,
            title: day.title || `Allenamento ${dayIndex + 1}`,
            day_type: "training",
            estimated_minutes: numberOrNull(day.estimated_minutes),
            notes: day.notes || null,
            sort_order: dayIndex + 1
          })
          .select()
          .single();

        if (dayError) throw dayError;

        const { data: blockRow, error: blockError } = await supabase
          .from("workout_blocks")
          .insert({
            day_id: dayRow.id,
            title: "Esercizi",
            block_type: "normal",
            instructions: null,
            sort_order: 1
          })
          .select()
          .single();

        if (blockError) throw blockError;

        for (
          let exerciseIndex = 0;
          exerciseIndex < day.exercises.length;
          exerciseIndex += 1
        ) {
          const exercise = day.exercises[exerciseIndex];

          if (!exercise.exercise_name.trim()) continue;

          const matchedMedia = exercise.exercise_media_id
            ? mediaById.get(exercise.exercise_media_id)
            : findMediaForExercise(exercise.exercise_name);

          const mediaId =
            exercise.exercise_media_id || matchedMedia?.id || null;
          const exerciseGroupType = normalizeWorkoutGroupType(exercise.group_type);
          const exerciseGroupLabel = String(exercise.group_label || "").trim();
          const exerciseInstructions = workoutExerciseExecutionText(exercise);
           const storedExerciseNotes = encodeWorkoutNotes(
             exerciseInstructions,
             exerciseGroupType,
             exerciseGroupLabel
           );

          const { data: exerciseRow, error: exerciseError } = await supabase
            .from("workout_exercises")
            .insert({
              day_id: dayRow.id,
              block_id: blockRow.id,
              exercise_media_id: mediaId,
              exercise_name: exercise.exercise_name.trim(),
              sets: exercise.sets || null,
              reps: exercise.reps || null,
              recovery_seconds: Number(exercise.recovery_seconds) || 90,
              execution_mode: exerciseInstructions || null,
              target_rpe: exercise.target_rpe || null,
              target_rir: exercise.target_rir || null,
              video_url: exercise.video_url || null,
              image_url: exercise.image_url || matchedMedia?.image_url || null,
              notes: storedExerciseNotes || null,
              smart_notes: storedExerciseNotes || null,
              sort_order: exerciseIndex + 1,
              exercise_type: "normal",
              tracking_type: "load_reps",
              has_weekly_progression: !!exercise.has_weekly_progression,
              progression_mode: exercise.has_weekly_progression
                ? "weekly"
                : "none",
              is_active: true
            })
            .select()
            .single();

          if (exerciseError) throw exerciseError;

          const setsCount = Number(exercise.sets) || 1;

          const setRows = Array.from({ length: setsCount }).map((_, index) => ({
            workout_exercise_id: exerciseRow.id,
            set_number: index + 1,
            target_reps:
              workoutTargetRepsForSet(exercise.reps, index) || exercise.reps || null,
            target_load_kg: null,
            target_rpe: numberOrNull(exercise.target_rpe),
            target_rir: numberOrNull(exercise.target_rir),
            rest_seconds: Number(exercise.recovery_seconds) || 90,
            notes: null
          }));

          const { error: setsError } = await supabase
            .from("workout_exercise_sets")
            .insert(setRows);

          if (setsError) throw setsError;

          if (exercise.has_weekly_progression) {
            const progressionRows = (exercise.progressions || [])
              .filter((progression) =>
                [
                  progression?._excel_source_value,
                  progression?.target_sets,
                  progression?.target_reps,
                  progression?.target_load_text,
                  progression?.target_load_kg,
                  progression?.target_rpe,
                  progression?.target_rir,
                  progression?.recovery_seconds,
                  cleanStoredWorkoutProgressionNotes(progression?.notes || "")
                ].some((value) => String(value ?? "").trim() !== "")
              )
              .map((progression, index) => ({
                workout_exercise_id: exerciseRow.id,
                week_number: Number(progression.week_number) || index + 1,
                target_sets: progression.target_sets || null,
                target_reps: progression.target_reps || null,
                target_load_text: progression.target_load_text || null,
                target_load_kg: numberOrNull(progression.target_load_kg),
                target_rpe: progression.target_rpe || null,
                target_rir: progression.target_rir || null,
                recovery_seconds: numberOrNull(progression.recovery_seconds),
                notes: workoutProgressionNotesForStorage(progression),
                sort_order: Number(progression.week_number) || index + 1
              }));

            if (progressionRows.length > 0) {
              const { error: progressionError } = await supabase
                .from("workout_exercise_progressions")
                .insert(progressionRows);

              if (progressionError) throw progressionError;
            }
          }
        }
      }

      clearProgramBuilderLocalDraft();
      setWorkoutImportSummary(null);
      setBuilder(createSmartBuilder());
      await loadClientBundle(selectedClient.id);
      alert("Programma salvato come bozza. Controllalo e poi pubblicalo al cliente dalla sezione Salvati.");
    } catch (error) {
      alert(error.message || "Errore salvataggio programma.");
    } finally {
      setSavingPlan(false);
    }
  }
    async function saveMeasurement(event) {
    event.preventDefault();

    if (!selectedClient) return;

    const payload = {
      client_id: Number(selectedClient.id),
      professional_id: session.user.id,
      measurement_date: measurementForm.measurement_date || today(),
      weight_kg: numberOrNull(measurementForm.weight_kg),
      body_fat_percentage: numberOrNull(measurementForm.body_fat_percentage),
      lean_mass_kg: numberOrNull(measurementForm.lean_mass_kg),
      waist_cm: numberOrNull(measurementForm.waist_cm),
      hips_cm: numberOrNull(measurementForm.hips_cm),
      chest_cm: numberOrNull(measurementForm.chest_cm),
      abdomen_cm: numberOrNull(measurementForm.abdomen_cm),
      right_arm_cm: numberOrNull(measurementForm.right_arm_cm),
      left_arm_cm: numberOrNull(measurementForm.left_arm_cm),
      right_thigh_cm: numberOrNull(measurementForm.right_thigh_cm),
      left_thigh_cm: numberOrNull(measurementForm.left_thigh_cm),
      notes: measurementForm.notes || null
    };

    const { error } = await supabase.from("client_measurements").insert(payload);

    if (error) {
      alert(error.message);
      return;
    }

    setMeasurementForm({
      measurement_date: today(),
      weight_kg: "",
      body_fat_percentage: "",
      lean_mass_kg: "",
      waist_cm: "",
      hips_cm: "",
      chest_cm: "",
      abdomen_cm: "",
      right_arm_cm: "",
      left_arm_cm: "",
      right_thigh_cm: "",
      left_thigh_cm: "",
      notes: ""
    });

    await loadClientBundle(selectedClient.id);
  }

  async function uploadDiet(event) {
    event.preventDefault();

    if (!selectedClient || !dietFile) {
      alert("Seleziona cliente e file dieta.");
      return;
    }

    if (!String(dietFile.name || "").toLowerCase().endsWith(".pdf")) {
      alert("Carica un file PDF generato da SIFA Dieta.");
      return;
    }

    let extractedDiet = null;

    setExtractingDietPdf(true);

    try {
      extractedDiet = await extractDietPdfForApp(
        dietFile,
        dietForm.diet_type || "daily_pdf"
      );
    } catch (error) {
      console.warn("TMFIT dieta: estrazione automatica non completata", error?.message || error);
      alert(error?.message || "Lettura dieta non riuscita: controlla il PDF prima di caricarlo.");
      return;
    } finally {
      setExtractingDietPdf(false);
    }

    if (!extractionHasCards(extractedDiet)) {
      alert("Nessun pasto valido estratto: il piano non è stato salvato con card incomplete.");
      return;
    }

    const safeName = dietFile.name.replaceAll(" ", "-");
    const path = `${selectedClient.id}/${Date.now()}-${safeName}`;

    const { error: uploadError } = await supabase.storage
      .from("diets")
      .upload(path, dietFile);

    if (uploadError) {
      alert(uploadError.message);
      return;
    }

    const extractBlock = dietExtractToNotesBlock(extractedDiet);

    const richNotes = [
      dietForm.calorie_target ? `Target kcal: ${dietForm.calorie_target}` : null,
      dietForm.summary ? `Riepilogo: ${dietForm.summary}` : null,
      dietForm.notes ? `Note coach: ${dietForm.notes}` : null,
      extractBlock
    ]
      .filter(Boolean)
      .join("\n\n");

    const { data: insertedDiet, error } = await supabase
      .from("diets")
      .insert({
        client_id: Number(selectedClient.id),
        professional_id: session.user.id,
        title: dietForm.title || dietFile.name,
        file_name: dietFile.name,
        file_path: path,
        start_date: dietForm.start_date || null,
        end_date: dietForm.end_date || null,
        notes: richNotes || null,
        status: "draft",
        diet_type: dietForm.diet_type || "file"
      })
      .select("*")
      .single();

    if (error) {
      alert(error.message);
      return;
    }

    setDietForm({
      title: "",
      diet_type: "daily_pdf",
      calorie_target: "",
      summary: "",
      start_date: "",
      end_date: "",
      notes: ""
    });

    setDietFile(null);

    await loadClientBundle(selectedClient.id);
    alert("Dieta caricata come bozza. Controlla anteprima e card, poi pubblicala al cliente.");
  }

  async function analyzeDietPdfToCards(diet) {
    if (!canCoachAccessDietFile(diet, selectedClient)) {
      alert("PDF dieta non disponibile per il cliente selezionato.");
      return;
    }

    setAnalyzingDietId(String(diet.id));

    try {
      const { data, error } = await supabase.storage
        .from("diets")
        .createSignedUrl(diet.file_path, 600);

      if (error) {
        alert(error.message);
        return;
      }

      const extractedDiet = await extractDietPdfFromUrlForApp(
        data.signedUrl,
        diet.file_name || diet.title || "dieta.pdf",
        diet.diet_type || "daily_pdf"
      );
      const extractBlock = dietExtractToNotesBlock(extractedDiet);

      if (!extractBlock) {
        alert(
          "PDF letto, ma non ho trovato abbastanza dati per creare card pasti. Il PDF resta consultabile come documento completo."
        );
        return;
      }

      const cleanNotes = stripDietExtractBlock(diet.notes || "");
      const nextNotes = [cleanNotes, extractBlock].filter(Boolean).join("\n\n");

      const { error: updateError } = await supabase
        .from("diets")
        .update({ notes: nextNotes || null })
        .eq("id", diet.id);

      if (updateError) {
        alert(updateError.message);
        return;
      }

      await loadClientBundle(selectedClient.id);

      alert("Card pasti generate e salvate. Controlla l’anteprima e pubblica la dieta quando è pronta.");
    } catch (error) {
      alert(error.message || "Errore durante l’analisi del PDF dieta.");
    } finally {
      setAnalyzingDietId("");
    }
  }

  async function activateDietPlan(diet) {
    if (!selectedClient || !diet?.id || String(diet.client_id) !== String(selectedClient.id)) return;

    const hasCards = Boolean(dietExtractedInfo(diet));
    const confirmed = window.confirm(
      hasCards
        ? "Vuoi pubblicare questo piano al cliente? Diventerà l’unica dieta visibile nella sua area Nutrizione."
        : "Questa dieta non ha ancora card Pasti generate. Il cliente vedrà riepilogo e PDF. Vuoi pubblicarla comunque?"
    );

    if (!confirmed) return;

    setUpdatingDietId(String(diet.id));

    try {
      // V5.3: pubblicazione atomica lato database.
      // Evita due update separati e impedisce che restino due diete attive.
      const { data: publishResult, error: publishError } = await supabase.rpc(
        "tmfit_publish_diet",
        {
          p_client_id: Number(selectedClient.id),
          p_diet_id: String(diet.id)
        }
      );

      if (publishError) {
        alert(
          `Pubblicazione non completata. Nessuna dieta è stata cambiata.\n\n${publishError.message}\n\nVerifica di aver eseguito la migration TMFIT v5.3.`
        );
        return;
      }

      const { data: activeRows, error: verifyError } = await supabase
        .from("diets")
        .select("id, client_id, status, published_at, publication_revision")
        .eq("client_id", Number(selectedClient.id))
        .eq("status", "active")
        .order("published_at", { ascending: false, nullsFirst: false });

      if (verifyError) {
        alert(`Dieta aggiornata, ma verifica finale non riuscita: ${verifyError.message}`);
        await loadClientBundle(selectedClient.id);
        return;
      }

      const activeId = activeRows?.[0]?.id ? String(activeRows[0].id) : "";
      if (activeRows?.length !== 1 || activeId !== String(diet.id)) {
        console.error("TMFIT verifica dieta attiva fallita", { publishResult, activeRows });
        alert(
          "ATTENZIONE: il controllo finale non conferma in modo univoco la dieta appena pubblicata. Non considerare conclusa la pubblicazione e contatta l'assistenza tecnica."
        );
        await loadClientBundle(selectedClient.id);
        return;
      }

      await Promise.all([
        loadClientBundle(selectedClient.id),
        loadCoachControlCenter(clients)
      ]);
      alert("Dieta pubblicata e verificata. È l’unica dieta attiva del cliente.");
    } catch (error) {
      console.error("TMFIT pubblicazione dieta", error);
      alert(error?.message || "Errore durante la pubblicazione della dieta.");
    } finally {
      setUpdatingDietId("");
    }
  }

  async function removeDietPlan(diet) {
    if (!selectedClient || !diet?.id || String(diet.client_id) !== String(selectedClient.id)) return;

    const confirmed = window.confirm(
      "Vuoi rimuovere questo piano dalla sezione Dieta del cliente? Il PDF resterà nello storico coach, ma non sarà più visibile come dieta attiva."
    );

    if (!confirmed) return;

    setUpdatingDietId(String(diet.id));

    try {
      const { error } = await supabase
        .from("diets")
        .update({ status: "inactive" })
        .eq("id", diet.id);

      if (error) {
        alert(error.message);
        return;
      }

      if (dietPreview.dietId === String(diet.id)) {
        setDietPreview({ dietId: "", url: "", loading: false, error: "" });
      }

      await loadClientBundle(selectedClient.id);
    } finally {
      setUpdatingDietId("");
    }
  }

  async function deleteDietFromHistory(diet) {
    if (!selectedClient || !diet?.id || String(diet.client_id) !== String(selectedClient.id)) return;

    if (isDietPublished(diet)) {
      alert(
        "Per sicurezza non puoi eliminare definitivamente la dieta attiva. Pubblica prima un altro piano oppure rendi questo piano non visibile."
      );
      return;
    }

    const confirmed = window.confirm(
      "Vuoi eliminare definitivamente questa dieta dallo storico? Verranno rimossi il record della dieta e, se possibile, anche il PDF collegato. Questa azione non può essere annullata."
    );

    if (!confirmed) return;

    setDeletingDietId(String(diet.id));

    try {
      const { error } = await supabase
        .from("diets")
        .delete()
        .eq("id", diet.id)
        .eq("client_id", Number(selectedClient.id));

      if (error) {
        alert(error.message);
        return;
      }

      if (canCoachAccessDietFile(diet, selectedClient)) {
        const { error: storageError } = await supabase.storage
          .from("diets")
          .remove([diet.file_path]);

        if (storageError) {
          console.warn("PDF dieta non rimosso dallo storage", storageError.message);
        }
      }

      if (dietPreview.dietId === String(diet.id)) {
        setDietPreview({ dietId: "", url: "", loading: false, error: "" });
      }

      if (editingDietCardsId === String(diet.id)) {
        cancelDietCardsEditor();
      }

      await loadClientBundle(selectedClient.id);
    } finally {
      setDeletingDietId("");
    }
  }

  function openDietCardsEditor(diet) {
    const extracted = dietExtractedInfo(diet);

    if (!extracted) {
      alert("Prima genera le card dalla dieta, poi potrai correggerle manualmente.");
      return;
    }

    setEditingDietCardsId(String(diet.id));
    setEditingDietCardsDraft(clone(extracted));
  }

  function cancelDietCardsEditor() {
    setEditingDietCardsId("");
    setEditingDietCardsDraft(null);
  }

  async function saveDietCardsEditor(diet) {
    if (!selectedClient || !diet?.id || String(diet.client_id) !== String(selectedClient.id) || !editingDietCardsDraft) return;

    const cleanedExtract = sanitizeExtractedDietForMeals({
      ...editingDietCardsDraft,
      editedByCoach: true,
      editedAt: new Date().toISOString(),
      warnings: []
    });

    if (!dietExtractHasVisibleCards(cleanedExtract)) {
      alert("Non ci sono card pasti valide da salvare. Aggiungi almeno un pasto/opzione con alimenti.");
      return;
    }

    setSavingDietCards(true);

    try {
      const cleanNotes = stripDietExtractBlock(diet.notes || "");
      const extractBlock = dietExtractToNotesBlock(cleanedExtract);
      const nextNotes = [cleanNotes, extractBlock].filter(Boolean).join("\n\n");

      const { error } = await supabase
        .from("diets")
        .update({ notes: nextNotes || null })
        .eq("id", diet.id);

      if (error) {
        alert(error.message);
        return;
      }

      cancelDietCardsEditor();
      await loadClientBundle(selectedClient.id);
      alert("Card pasti salvate. La visualizzazione cliente è stata aggiornata.");
    } finally {
      setSavingDietCards(false);
    }
  }
async function savePrivateNote(event) {
  event.preventDefault();

  if (!selectedClient) {
    alert("Seleziona un cliente.");
    return;
  }

  if (!privateNoteText.trim()) {
    alert("Scrivi una nota.");
    return;
  }

  setSavingPrivateNote(true);

  try {
    const { error } = await supabase.from("client_private_notes").insert({
      client_id: Number(selectedClient.id),
      professional_id: session.user.id,
      note: privateNoteText.trim()
    });

    if (error) {
      alert(error.message);
      return;
    }

    setPrivateNoteText("");
    await loadClientBundle(selectedClient.id);
  } finally {
    setSavingPrivateNote(false);
  }
}
  async function deletePrivateNote(note) {
  if (!note) return;

  const confirmed = window.confirm("Vuoi eliminare questa nota privata?");
  if (!confirmed) return;

  const { error } = await supabase
    .from("client_private_notes")
    .delete()
    .eq("id", note.id);

  if (error) {
    alert(error.message);
    return;
  }

  if (selectedClient) {
    await loadClientBundle(selectedClient.id);
  }
}
  async function savePost(event) {
    event.preventDefault();

    const clientId =
      postForm.client_scope === "selected" && selectedClient
        ? Number(selectedClient.id)
        : null;

    const { error } = await supabase.from("coach_posts").insert({
      professional_id: session.user.id,
      client_id: clientId,
      title: postForm.title,
      body: postForm.body || null,
      post_type: "message",
      is_pinned: postForm.is_pinned,
      published: true
    });

    if (error) {
      alert(error.message);
      return;
    }

    setPostForm({
      title: "",
      body: "",
      client_scope: "selected",
      is_pinned: false
    });

    await loadPosts();
  }

  async function openStorageFile(bucket, path) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, 120);

    if (error) {
      alert(error.message);
      return;
    }

    window.open(data.signedUrl, "_blank");
  }

  async function downloadStorageFile(bucket, path, fileName = "TMFIT-piano-alimentare.pdf") {
    if (!path) return;

    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, 120);

    if (error) {
      alert(error.message);
      return;
    }

    try {
      const response = await fetch(data.signedUrl);

      if (!response.ok) throw new Error("Download non riuscito.");

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = objectUrl;
      link.download = safePdfDownloadName(fileName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (downloadError) {
      console.warn("Download PDF non riuscito", downloadError?.message || downloadError);
      window.open(data.signedUrl, "_blank");
    }
  }

  async function downloadDietPdf(diet) {
    if (!canCoachAccessDietFile(diet, selectedClient)) {
      alert("PDF dieta non disponibile per il cliente selezionato.");
      return;
    }

    await downloadStorageFile(
      "diets",
      diet.file_path,
      diet.file_name || dietDisplayTitle(diet)
    );
  }

  async function previewDietInApp(diet) {
    if (!canCoachAccessDietFile(diet, selectedClient)) {
      setDietPreview({
        dietId: diet?.id ? String(diet.id) : "",
        url: "",
        loading: false,
        error: "PDF dieta non disponibile per il cliente selezionato."
      });
      return;
    }

    setDietPreview({
      dietId: String(diet.id),
      url: "",
      loading: true,
      error: ""
    });

    const { data, error } = await supabase.storage
      .from("diets")
      .createSignedUrl(diet.file_path, 300);

    if (error) {
      setDietPreview({
        dietId: String(diet.id),
        url: "",
        loading: false,
        error: error.message
      });
      return;
    }

    setDietPreview({
      dietId: String(diet.id),
      url: data.signedUrl,
      loading: false,
      error: ""
    });
  }

  function openDietFullscreen(diet) {
    if (!canCoachAccessDietFile(diet, selectedClient)) {
      alert("PDF dieta non disponibile per il cliente selezionato.");
      return;
    }

    setDietFullscreenOpen(true);

    if (dietPreview.dietId === String(diet.id) && dietPreview.url) return;

    previewDietInApp(diet);
  }

  function CoachTodayDashboard() {
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    function toDate(value) {
      if (!value) return null;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date;
    }

    function formatShortDate(value) {
      const date = toDate(value);
      if (!date) return "Data non disponibile";
      return date.toLocaleDateString("it-IT", {
        day: "2-digit",
        month: "2-digit"
      });
    }

    function isRecent(value) {
      const date = toDate(value);
      if (!date) return false;
      return now - date.getTime() <= sevenDaysMs;
    }

    function isActiveRecord(item) {
      const status = String(item?.status || "active").toLowerCase();
      return !["archived", "deleted", "inactive"].includes(status);
    }

    function clientNameFromId(clientId) {
      const found = clients.find(
        (client) => String(client.id) === String(clientId)
      );
      return found ? fullName(found) : "Cliente";
    }

    function openClient(clientId, tab = "clients", panel = "overview") {
      setSelectedClientId(String(clientId));
      setActiveTab(tab);

      if (tab === "clients") setClientPanel(panel);
      if (tab === "programs") setProgramPanel("builder");
    }

    const activePlans = coachControlData.plans.filter(isProgramPublished);
    const activeDiets = coachControlData.diets.filter(isDietPublished);

    const activePlanClientIds = new Set(
      activePlans.map((plan) => String(plan.client_id))
    );

    const activeDietClientIds = new Set(
      activeDiets.map((diet) => String(diet.client_id))
    );

    const recentCheckins = coachControlData.checkins
      .filter((checkin) => isRecent(checkin.checkin_date || checkin.created_at))
      .slice(0, 6);

    function criticalCheckinReason(checkin) {
      const reasons = [];

      if (Number(checkin.energy_level) > 0 && Number(checkin.energy_level) <= 4) {
        reasons.push(`energia ${checkin.energy_level}/10`);
      }

      if (Number(checkin.sleep_quality) > 0 && Number(checkin.sleep_quality) <= 4) {
        reasons.push(`sonno ${checkin.sleep_quality}/10`);
      }

      if (Number(checkin.stress_level) >= 8) {
        reasons.push(`stress ${checkin.stress_level}/10`);
      }

      if (Number(checkin.diet_adherence) > 0 && Number(checkin.diet_adherence) <= 5) {
        reasons.push(`aderenza dieta ${checkin.diet_adherence}/10`);
      }

      if (Number(checkin.training_adherence) > 0 && Number(checkin.training_adherence) <= 5) {
        reasons.push(`aderenza allenamento ${checkin.training_adherence}/10`);
      }

      return reasons.join(" · ");
    }

    const criticalCheckins = coachControlData.checkins
      .map((checkin) => ({
        ...checkin,
        criticalReason: criticalCheckinReason(checkin)
      }))
      .filter((checkin) => checkin.criticalReason)
      .slice(0, 6);

    const recentSessions = coachControlData.sessions
      .filter((sessionItem) => {
        const completed =
          String(sessionItem?.status || "").toLowerCase() === "completed" ||
          Boolean(sessionItem?.completed_at);
        return completed && isRecent(sessionItem.session_date || sessionItem.created_at);
      })
      .slice(0, 6);

    const unreadRecentCheckins = recentCheckins.filter(
      (checkin) => !isCoachActivityRead("checkin", checkin.id)
    );
    const unreadRecentSessions = recentSessions.filter(
      (sessionItem) => !isCoachActivityRead("session", sessionItem.id)
    );

    const recentPhotos = coachControlData.photos
      .filter((photo) => isRecent(photo.photo_date || photo.created_at))
      .slice(0, 6);

    const lastSessionByClient = new Map();

    coachControlData.sessions.forEach((sessionItem) => {
      const date = toDate(sessionItem.session_date || sessionItem.created_at);
      const clientId = String(sessionItem.client_id || "");

      if (!date || !clientId) return;

      const current = lastSessionByClient.get(clientId);

      if (!current || date.getTime() > current.getTime()) {
        lastSessionByClient.set(clientId, date);
      }
    });

    const clientsWithoutActivePlan = clients
      .filter(
        (client) =>
          clientNeedsTraining(client) &&
          !activePlanClientIds.has(String(client.id))
      )
      .slice(0, 5);

    const clientsWithoutDiet = clients
      .filter(
        (client) =>
          clientNeedsNutrition(client) &&
          !activeDietClientIds.has(String(client.id))
      )
      .slice(0, 5);

    const inactiveClients = clients
      .filter((client) => {
        if (!clientNeedsTraining(client)) return false;
        const lastSession = lastSessionByClient.get(String(client.id));
        if (!lastSession) return true;
        return now - lastSession.getTime() > sevenDaysMs;
      })
      .slice(0, 5);

    const reminderItems = [
      ...clientsWithoutActivePlan.map((client) => ({
        id: `reminder-plan-${client.id}`,
        dismissType: "reminder",
        dismissId: `reminder-plan-${client.id}`,
        priority: "Alta",
        title: `${fullName(client)} senza programma`,
        text: "Crea una scheda attiva per avviare o proseguire il percorso.",
        actionLabel: "Crea programma",
        tone: "red",
        onAction: () => openClient(client.id, "programs")
      })),
      ...clientsWithoutDiet.map((client) => ({
        id: `reminder-diet-${client.id}`,
        dismissType: "reminder",
        dismissId: `reminder-diet-${client.id}`,
        priority: "Media",
        title: `${fullName(client)} senza dieta`,
        text: "Carica il piano alimentare o aggiorna quello attuale.",
        actionLabel: "Vai a diete",
        tone: "amber",
        onAction: () => openClient(client.id, "diets")
      })),
      ...inactiveClients.map((client) => {
        const lastSession = lastSessionByClient.get(String(client.id));

        return {
          id: `reminder-inactive-${client.id}`,
          dismissType: "reminder",
          dismissId: `reminder-inactive-${client.id}`,
          priority: "Alta",
          title: `${fullName(client)} poco attivo`,
          text: lastSession
            ? `Ultimo allenamento registrato: ${lastSession.toLocaleDateString("it-IT")}.`
            : "Nessun allenamento ancora registrato.",
          actionLabel: "Apri cliente",
          tone: "red",
          onAction: () => openClient(client.id, "clients", "overview")
        };
      }),
      ...criticalCheckins.map((checkin) => ({
        id: `reminder-critical-checkin-${checkin.id}`,
        dismissType: "reminder",
        dismissId: `reminder-critical-checkin-${checkin.id}`,
        priority: "Critico",
        title: `${clientNameFromId(checkin.client_id)} da attenzionare`,
        text: `Check-in critico: ${checkin.criticalReason}. Valuta scarico, recupero o modifica del percorso.`,
        actionLabel: "Apri monitor",
        tone: "red",
        onAction: () => openClient(checkin.client_id, "update")
      })),
      ...unreadRecentCheckins.slice(0, 3).map((checkin) => ({
        id: `reminder-checkin-${checkin.id}`,
        dismissType: "checkin",
        dismissId: checkin.id,
        priority: "Nuovo",
        title: `${clientNameFromId(checkin.client_id)} ha inviato un check-in`,
        text: `Ricevuto ${formatShortDate(checkin.checkin_date || checkin.created_at)}. Valutalo e aggiorna il percorso se serve.`,
        actionLabel: "Leggi",
        tone: "teal",
        onAction: () => {
          markCoachActivityRead("checkin", checkin.id);
          openClient(checkin.client_id, "update");
        }
      })),
      ...unreadRecentSessions.slice(0, 3).map((sessionItem) => ({
        id: `reminder-session-${sessionItem.id}`,
        dismissType: "session",
        dismissId: sessionItem.id,
        priority: "Nuovo",
        title: `${clientNameFromId(sessionItem.client_id)} ha completato un allenamento`,
        text: `Completato ${formatShortDate(sessionItem.session_date || sessionItem.created_at)}. Apri il riepilogo della seduta.`,
        actionLabel: "Riepilogo",
        tone: "teal",
        onAction: () => {
          markCoachActivityRead("session", sessionItem.id);
          setSelectedClientId(String(sessionItem.client_id));
          setPendingWorkoutSummarySessionId(String(sessionItem.id));
          setActiveTab("update");
        }
      }))
    ]
      .filter(
        (item) =>
          !isCoachActivityRead(
            item.dismissType || "reminder",
            item.dismissId || item.id
          )
      )
      .slice(0, 8);

    const urgentReminderCount = reminderItems.filter((item) =>
      ["Alta", "Nuovo"].includes(item.priority)
    ).length;

    function MetricCard({ title, value, text, icon, tone = "slate" }) {
      const toneClass =
        tone === "teal"
          ? "bg-teal-50 text-teal-700"
          : tone === "red"
          ? "bg-red-50 text-red-700"
          : tone === "amber"
          ? "bg-amber-50 text-amber-700"
          : "bg-slate-100 text-slate-700";

      return (
        <Card className="p-4 md:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-400">
                {title}
              </p>

              <p className="mt-2 text-3xl font-black leading-none text-slate-950 md:text-4xl">
                {value}
              </p>

              <p className="mt-2 text-sm font-semibold leading-5 text-slate-500">
                {text}
              </p>
            </div>

            <div className={`shrink-0 rounded-2xl p-3 ${toneClass}`}>{icon}</div>
          </div>
        </Card>
      );
    }

    function ActionRow({ clientId, title, text, tag, actionLabel, onAction }) {
      return (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-teal-200 hover:shadow-sm md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate font-black text-slate-950">{title}</p>
              <Pill className="bg-amber-100 text-amber-700">{tag}</Pill>
            </div>

            <p className="mt-1 text-sm font-semibold leading-5 text-slate-500">{text}</p>
          </div>

          <Button
            onClick={onAction || (() => openClient(clientId))}
            className="w-full shrink-0 bg-[#07111f] text-white md:w-auto"
          >
            {actionLabel || "Apri cliente"}
          </Button>
        </div>
      );
    }

    function ReminderItem({ item }) {
      const toneClass =
        item.tone === "red"
          ? "bg-red-50 text-red-700"
          : item.tone === "amber"
          ? "bg-amber-50 text-amber-700"
          : item.tone === "teal"
          ? "bg-teal-50 text-teal-700"
          : "bg-slate-100 text-slate-700";

      return (
        <div className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-200 hover:shadow-md md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] ${toneClass}`}>
                {item.priority}
              </span>

              <p className="font-black text-slate-950">{item.title}</p>
            </div>

            <p className="mt-2 text-sm font-semibold leading-6 text-slate-500">
              {item.text}
            </p>
          </div>

          <div className="flex w-full shrink-0 items-center gap-2 md:w-auto">
            <Button
              onClick={item.onAction}
              className="min-w-0 flex-1 bg-[#07111f] text-white md:flex-none"
            >
              {item.actionLabel}
            </Button>

            <button
              type="button"
              onClick={() =>
                markCoachActivityRead(
                  item.dismissType || "reminder",
                  item.dismissId || item.id
                )
              }
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600 active:scale-[.96]"
              aria-label={`Rimuovi ${item.title} dal Centro operativo`}
              title="Rimuovi dal Centro operativo"
            >
              <X size={17} />
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <Card className="overflow-hidden border-none bg-[#07111f] text-white shadow-xl">
          <div className="p-5 md:p-7">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.35em] text-teal-300">
                  Dashboard professionista
                </p>

                <h2 className="mt-3 text-3xl font-black leading-tight md:text-5xl">
                  Centro operativo
                </h2>

                <p className="mt-3 max-w-2xl text-sm font-semibold leading-6 text-slate-300 md:text-base">
                  La tua regia quotidiana: priorità reali, update ricevuti e
                  allenamenti completati, filtrati in base al percorso N / A / N+A.
                </p>

                <div className="mt-5 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3">
                    <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
                      Clienti
                    </p>
                    <p className="mt-1 text-2xl font-black text-white">{clients.length}</p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3">
                    <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
                      Da fare
                    </p>
                    <p className="mt-1 text-2xl font-black text-teal-300">{reminderItems.length}</p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-white/10 px-4 py-3">
                    <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
                      Urgenti
                    </p>
                    <p className="mt-1 text-2xl font-black text-red-200">{urgentReminderCount}</p>
                  </div>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 lg:min-w-[330px]">
                <Button
                  onClick={() => {
                    setActiveTab("clients");
                    setClientPanel("new");
                  }}
                  className="bg-teal-300 text-slate-950 hover:bg-teal-200"
                >
                  <UserPlus size={17} className="mr-2" />
                  Nuovo cliente
                </Button>

                <Button
                  onClick={() => loadCoachControlCenter(clients)}
                  disabled={coachControlLoading}
                  className="border border-white/10 bg-white/10 text-white"
                >
                  {coachControlLoading ? "Aggiorno..." : "Aggiorna dati"}
                </Button>
              </div>
            </div>
          </div>
        </Card>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            title="Clienti"
            value={clients.length}
            text="totali gestiti"
            icon={<Users size={20} />}
            tone="teal"
          />

          <MetricCard
            title="Programmi attivi"
            value={activePlans.length}
            text={`${clientsWithoutActivePlan.length} da programmare`}
            icon={<Dumbbell size={20} />}
          />

          <MetricCard
            title="Check-in recenti"
            value={recentCheckins.length}
            text="ultimi 7 giorni"
            icon={<ClipboardCheck size={20} />}
            tone="amber"
          />

          <MetricCard
            title="Allenamenti"
            value={recentSessions.length}
            text="completati ultimi 7 giorni"
            icon={<Activity size={20} />}
          />
        </div>

        <Card className="overflow-hidden border-none shadow-lg">
          <div className="bg-white p-5 md:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-600">
                  Centro promemoria
                </p>

                <h3 className="mt-2 text-2xl font-black text-slate-950">
                  Cose da fare adesso
                </h3>

                <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-slate-500">
                  Le priorità rispettano il servizio assegnato al cliente. Puoi aprire
                  l’azione oppure rimuovere manualmente una notifica con la X.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <div className="rounded-2xl bg-red-50 px-4 py-3 text-center">
                  <p className="text-2xl font-black text-red-700">{urgentReminderCount}</p>
                  <p className="text-[11px] font-black uppercase tracking-[0.18em] text-red-500">
                    urgenti
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-100 px-4 py-3 text-center">
                  <p className="text-2xl font-black text-slate-950">{reminderItems.length}</p>
                  <p className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">
                    totali
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              {reminderItems.map((item) => (
                <ReminderItem key={item.id} item={item} />
              ))}

              {reminderItems.length === 0 && (
                <Empty
                  title="Nessun promemoria operativo"
                  text="Programmi, nutrizione, update e aderenza risultano sotto controllo."
                />
              )}
            </div>
          </div>
        </Card>

        <div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
          <Card className="p-5">
            <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div>
                <h3 className="text-xl font-black">Richiede attenzione</h3>
                <p className="text-sm font-semibold text-slate-500">
                  Le azioni più importanti da fare prima.
                </p>
              </div>

              <Pill className="bg-slate-100 text-slate-700">
                {clientsWithoutActivePlan.length + inactiveClients.length} alert
              </Pill>
            </div>

            <div className="space-y-3">
              {clientsWithoutActivePlan.map((client) => (
                <ActionRow
                  key={`no-plan-${client.id}`}
                  clientId={client.id}
                  title={fullName(client)}
                  text="Cliente senza programma attivo: crea o assegna una scheda."
                  tag="programma mancante"
                  actionLabel="Crea programma"
                  onAction={() => openClient(client.id, "programs")}
                />
              ))}

              {inactiveClients.map((client) => {
                const lastSession = lastSessionByClient.get(String(client.id));

                return (
                  <ActionRow
                    key={`inactive-${client.id}`}
                    clientId={client.id}
                    title={fullName(client)}
                    text={
                      lastSession
                        ? `Ultimo allenamento: ${lastSession.toLocaleDateString("it-IT")}`
                        : "Nessun allenamento registrato nello storico."
                    }
                    tag="aderenza da controllare"
                    actionLabel="Apri cliente"
                    onAction={() => openClient(client.id, "clients", "overview")}
                  />
                );
              })}

              {clientsWithoutActivePlan.length === 0 && inactiveClients.length === 0 && (
                <Empty
                  title="Tutto sotto controllo"
                  text="Non ci sono clienti senza programma o inattivi negli ultimi 7 giorni."
                />
              )}
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-black">Setup percorso</h3>
                <p className="text-sm font-semibold text-slate-500">
                  Clienti con elementi ancora mancanti.
                </p>
              </div>

              <Pill className="bg-teal-100 text-teal-700">Focus</Pill>
            </div>

            <div className="space-y-3">
              {clientsWithoutDiet.map((client) => (
                <ActionRow
                  key={`no-diet-${client.id}`}
                  clientId={client.id}
                  title={fullName(client)}
                  text="Nessuna dieta attiva caricata per questo cliente."
                  tag="dieta mancante"
                  actionLabel="Vai a diete"
                  onAction={() => openClient(client.id, "diets")}
                />
              ))}

              {clientsWithoutDiet.length === 0 && (
                <Empty
                  title="Percorsi configurati"
                  text="Tutti i clienti risultano coperti da una dieta attiva."
                />
              )}
            </div>
          </Card>
        </div>

        <div className="grid gap-5 xl:grid-cols-3">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-black">Check-in da leggere</h3>
                <p className="text-xs font-bold text-slate-400">Scompaiono dal Centro operativo dopo la lettura</p>
              </div>
              <ClipboardCheck size={18} className="text-teal-600" />
            </div>

            <div className="space-y-3">
              {unreadRecentCheckins.map((checkin) => (
                <button
                  key={checkin.id}
                  type="button"
                  onClick={() => {
                    markCoachActivityRead("checkin", checkin.id);
                    openClient(checkin.client_id, "update");
                  }}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:bg-white"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-black text-slate-950">
                        {clientNameFromId(checkin.client_id)}
                      </p>
                      <p className="mt-1 text-xs font-bold text-slate-400">
                        {formatShortDate(checkin.checkin_date || checkin.created_at)}
                      </p>
                    </div>
                    <Pill className="shrink-0 bg-teal-100 text-teal-700">Leggi</Pill>
                  </div>
                </button>
              ))}

              {unreadRecentCheckins.length === 0 && (
                <Empty title="Nessun check-in da leggere" text="Tutto letto." />
              )}
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-black">Allenamenti da vedere</h3>
                <p className="text-xs font-bold text-slate-400">Scompaiono dal Centro operativo dopo il riepilogo</p>
              </div>
              <Dumbbell size={18} className="text-teal-600" />
            </div>

            <div className="space-y-3">
              {unreadRecentSessions.map((sessionItem) => (
                <button
                  key={sessionItem.id}
                  type="button"
                  onClick={() => {
                    markCoachActivityRead("session", sessionItem.id);
                    setSelectedClientId(String(sessionItem.client_id));
                    setPendingWorkoutSummarySessionId(String(sessionItem.id));
                    setActiveTab("update");
                  }}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:bg-white"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-black text-slate-950">
                        {clientNameFromId(sessionItem.client_id)}
                      </p>
                      <p className="mt-1 text-xs font-bold text-slate-400">
                        {formatShortDate(sessionItem.session_date || sessionItem.created_at)}
                      </p>
                    </div>
                    <Pill className="shrink-0 bg-teal-100 text-teal-700">Riepilogo</Pill>
                  </div>
                </button>
              ))}

              {unreadRecentSessions.length === 0 && (
                <Empty title="Nessun allenamento da vedere" text="Tutto letto." />
              )}
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-black">Foto progressi</h3>
                <p className="text-xs font-bold text-slate-400">Materiale recente</p>
              </div>
              <Camera size={18} className="text-teal-600" />
            </div>

            <div className="space-y-3">
              {recentPhotos.map((photo) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => openClient(photo.client_id, "measurements")}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:bg-white"
                >
                  <p className="font-black text-slate-950">
                    {clientNameFromId(photo.client_id)}
                  </p>
                  <p className="mt-1 text-xs font-bold text-slate-400">
                    {formatShortDate(photo.photo_date || photo.created_at)}
                  </p>
                </button>
              ))}

              {recentPhotos.length === 0 && (
                <Empty title="Nessuna foto recente" text="Ultimi 7 giorni." />
              )}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  function SelectedClientHero() {
  if (!selectedClient) return null;
    return (
      <Card className="overflow-hidden">
        <div className="bg-[#07111f] p-5 text-white md:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-300">
                Cliente selezionato
              </p>

              <h2 className="mt-2 text-3xl font-black md:text-4xl">
                {fullName(selectedClient)}
              </h2>

              <div className="mt-3 flex flex-wrap gap-2">
                <Pill className="bg-teal-300 text-slate-950">
                  {selectedClient.status || "active"}
                </Pill>

                <Pill className="bg-white/10 text-white">
                  {clientServiceShortLabel(selectedClient)} · {clientServiceLongLabel(selectedClient)}
                </Pill>

                <Pill className="bg-white/10 text-white">
                  {selectedClient.goal || "Obiettivo non impostato"}
                </Pill>
              </div>
            </div>

            <Button
              disabled={deletingClient}
              onClick={deleteSelectedClient}
              className="border border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
            >
              <Trash2 size={17} className="mr-2" />
              {deletingClient ? "Eliminazione..." : "Elimina cliente"}
            </Button>
          </div>
        </div>
      </Card>
    );
  }
function SelectedClientCompactBar() {
  if (!selectedClient) return null;

  return (
    <Card className="p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-black uppercase tracking-[0.25em] text-slate-400">
            Cliente selezionato
          </p>

          <h2 className="truncate text-lg font-black text-slate-950">
            {fullName(selectedClient)}
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
  <Pill className={clientServicePillClass(selectedClient)}>
    {clientServiceShortLabel(selectedClient)}
  </Pill>

  <Pill className="bg-teal-100 text-teal-700">
    {selectedClient.status || "active"}
  </Pill>

  <Pill className="bg-slate-100 text-slate-700">
    {selectedClient.goal || "Obiettivo non impostato"}
  </Pill>

  <Button
    onClick={() => setActiveTab("clients")}
    className="border border-slate-200 bg-white text-slate-700"
  >
    Cambia cliente
  </Button>
</div>
      </div>
    </Card>
  );
}
function openWorkoutNoticeSummary(notice = liveWorkoutNotice) {
  const workoutSession = notice?.session;
  if (!workoutSession?.id || !workoutSession?.client_id) return;

  markCoachActivityRead("session", workoutSession.id);
  setSelectedClientId(String(workoutSession.client_id));
  setPendingWorkoutSummarySessionId(String(workoutSession.id));
  setActiveTab("update");
  setLiveWorkoutNotice(null);
}

function formatWorkoutNoticeDuration(value) {
  const seconds = Math.max(0, Number(value) || 0);
  if (!seconds) return "Durata non disponibile";
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `${minutes} min`;
}

const builderStats = getBuilderStats();
const builderQuality = getBuilderQualityReport();
const inactiveDietCount = diets.filter((diet) => !isRecordActive(diet)).length;
  if(activeTab==="coach_reports"&&desktopReportAllowed&&desktopReportViewport)return <CoachMobile database={supabase} session={session} userProfile={userProfile} desktop onBack={()=>setActiveTab("dashboard")}/>;
  return (
  <div className="min-h-screen bg-[#f5f7fb] text-slate-950">
  <header className="sticky top-0 z-30 bg-[#07111f] px-4 py-4 text-white shadow-xl md:relative md:px-6 md:py-5">
    <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
         <div className="flex items-center gap-3">
  <button
  type="button"
  onClick={() => setDrawerOpen(true)}
  className="tmfit-tap flex shrink-0 flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-white shadow-lg transition hover:bg-white/15 active:scale-[.96]"
  aria-label="Apri menu"
>
  <span className="block h-0.5 w-6 rounded bg-white" />
  <span className="mt-1.5 block h-0.5 w-6 rounded bg-white" />
  <span className="mt-1.5 block h-0.5 w-6 rounded bg-white" />
</button>

  <div>
    <h1 className="text-2xl font-black tracking-tight">TM FIT</h1>
    <p className="text-sm font-bold text-slate-300">
      Area professionista · Smart Builder V4
    </p>
  </div>
</div>

          <Button
            onClick={onLogout}
            className="border border-white/10 bg-white/10 text-white"
          >
            <LogOut size={17} className="mr-2" />
            Esci
          </Button>
        </div>
      </header>

      <TopTabs tabs={professionalTabs} active={activeTab} onChange={setActiveTab} />
<SideDrawer
  open={drawerOpen}
  onClose={() => setDrawerOpen(false)}
  tabs={professionalTabs}
  active={activeTab}
  onChange={setActiveTab}
  role="coach"
  onLogout={onLogout}
  userProfile={userProfile}
/>
<ProgramClientPreviewModal
  open={programPreviewModal.open}
  onClose={closeProgramClientPreview}
  builder={programPreviewModal.builder}
  selectedClient={selectedClient}
  statusText={programPreviewModal.statusText}
  sourceLabel={programPreviewModal.sourceLabel}
/>
{liveWorkoutNotice && (
  <div className="fixed right-3 top-24 z-[140] w-[calc(100%-1.5rem)] max-w-md rounded-[1.7rem] border border-teal-200 bg-white p-4 shadow-[0_22px_65px_rgba(15,23,42,0.22)] md:right-6 md:top-6">
    <div className="flex items-start gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-100 text-teal-700">
        <Dumbbell size={19} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-black uppercase tracking-[0.22em] text-teal-700">
          Allenamento completato
        </p>
        <h3 className="mt-1 truncate text-lg font-black text-slate-950">
          {liveWorkoutNotice.client
            ? fullName(liveWorkoutNotice.client)
            : "Cliente TMFIT"}
        </h3>
        <p className="mt-1 text-sm font-bold text-slate-500">
          {formatWorkoutNoticeDuration(liveWorkoutNotice.session?.duration_seconds)}
          {Number(liveWorkoutNotice.session?.completed_sets) > 0
            ? ` · ${liveWorkoutNotice.session.completed_sets} serie completate`
            : ""}
        </p>
      </div>
      <button
        type="button"
        aria-label="Chiudi notifica"
        onClick={() => setLiveWorkoutNotice(null)}
        className="rounded-xl bg-slate-100 p-2 text-slate-500 transition hover:bg-slate-200"
      >
        <X size={16} />
      </button>
    </div>

    <div className="mt-4 grid grid-cols-2 gap-2">
      <Button
        type="button"
        onClick={() => setLiveWorkoutNotice(null)}
        className="border border-slate-200 bg-white text-slate-700"
      >
        Più tardi
      </Button>
      <Button
        type="button"
        onClick={() => openWorkoutNoticeSummary()}
        className="bg-[#07111f] text-white"
      >
        Riepilogo
      </Button>
    </div>
  </div>
)}
    <main
  className={`mx-auto grid gap-4 p-3 pb-28 md:p-5 ${
    activeTab === "programs" || activeTab === "dashboard"
      ? "max-w-[1800px] xl:grid-cols-1"
      : "max-w-7xl xl:grid-cols-[260px_minmax(0,1fr)]"
  }`}
>
        <aside
  className={`min-w-0 space-y-3 xl:sticky xl:top-24 xl:self-start ${
    activeTab === "programs" || activeTab === "dashboard" ? "hidden" : ""
  }`}
>
          <Card className="p-3">
            <div className="mb-2 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2">
              <Search size={17} className="text-slate-400" />

              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cerca"
                className="w-full bg-transparent text-sm font-bold outline-none"
              />
            </div>

            <div className="mb-2 grid grid-cols-4 gap-1">
              {[
                ["ALL", "Tutti"],
                ["N", "N"],
                ["A", "A"],
                ["NA", "N+A"]
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setServiceFilter(value)}
                  className={`rounded-xl px-2 py-2 text-[10px] font-black transition ${
                    serviceFilter === value
                      ? "bg-[#07111f] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
  className={`space-y-1.5 overflow-y-auto pr-1 ${
    activeTab === "programs" ? "max-h-[300px]" : "max-h-[420px]"
  }`}
>
              {filteredClients.map((client) => (
                <button
                  key={client.id}
                  onClick={() => setSelectedClientId(String(client.id))}
                  className={`w-full rounded-xl border p-2.5 text-left transition ${
                    String(selectedClientId) === String(client.id)
                      ? "border-teal-300 bg-teal-50"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-black">{fullName(client)}</p>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black ${clientServicePillClass(client)}`}>
                      {clientServiceShortLabel(client)}
                    </span>
                  </div>

                  {activeTab !== "programs" && (
  <p className="mt-0.5 truncate text-[11px] font-bold text-slate-500">
    {client.email || "—"}
  </p>
)}
                </button>
              ))}

              {!loading && filteredClients.length === 0 && (
                <Empty title="Nessun cliente" text="Crea il primo cliente." />
              )}
            </div>
          </Card>
        </aside>

        <section className="min-w-0 space-y-5">
          {activeTab === "programs" ? (
  <SelectedClientCompactBar />
) : activeTab === "dashboard" || activeTab === "clients" ? null : (
  <SelectedClientHero />
)}
          {activeTab === "dashboard" && <CoachTodayDashboard />}

          {activeTab === "clients" && (
            <div className="space-y-5">
              <Card className="overflow-hidden border border-slate-300 bg-white shadow-[0_18px_55px_rgba(15,23,42,0.05)]">
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-4 md:px-5">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">
                          Area clienti
                        </p>

                        <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-black text-slate-500">
                          CRM professionista
                        </span>
                      </div>

                      <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950">
                        Gestione clienti
                      </h2>

                      <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-slate-500">
                        Tieni sotto controllo profilo, percorso, note interne e azioni principali senza appesantire la schermata.
                      </p>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-3 xl:w-[520px]">
                      <div className="rounded-2xl border border-slate-200 bg-white px-3 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                          Clienti
                        </p>
                        <p className="mt-1 text-lg font-black text-slate-950">{clients.length}</p>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-white px-3 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                          Selezionato
                        </p>
                        <p className="mt-1 truncate text-sm font-black text-slate-950">
                          {selectedClient ? fullName(selectedClient) : "Nessuno"}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-slate-200 bg-white px-3 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                          Note
                        </p>
                        <p className="mt-1 text-lg font-black text-slate-950">{privateNotes.length}</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
                  {[
                    { id: "overview", label: "Panoramica", helper: "Stato e azioni" },
                    { id: "integration", label: "Integrazione", helper: "Protocollo cliente" },
                    { id: "new", label: "Nuovo", helper: "Crea accesso" },
                    { id: "notes", label: "Note", helper: "Solo coach" }
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setClientPanel(item.id)}
                      className={`rounded-2xl border px-2 py-3 text-center transition ${
                        clientPanel === item.id
                          ? "border-[#07111f] bg-[#07111f] text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-500 hover:border-teal-200 hover:bg-teal-50"
                      }`}
                    >
                      <span className="block text-xs font-black">{item.label}</span>
                      <span
                        className={`mt-0.5 hidden text-[10px] font-bold sm:block ${
                          clientPanel === item.id ? "text-slate-300" : "text-slate-400"
                        }`}
                      >
                        {item.helper}
                      </span>
                    </button>
                  ))}
                </div>
              </Card>

              {clientPanel === "overview" && selectedClient?.id && String(selectedClient.professional_id) === String(session.user.id) && (
                <HistoryImport key={session.user.id+":"+selectedClient.id} client={selectedClient} professionalId={session.user.id} supabase={supabase} loadExcel={loadWorkoutExcelLibrary}/>
              )}

              {clientPanel === "overview" && (
                <CoachClientSnapshot
                  selectedClient={selectedClient}
                  plans={plans}
                  checkins={checkins}
                  measurements={measurements}
                  sessions={sessions}
                  diets={diets}
                  photos={photos}
                  logs={logs}
                  privateNotes={privateNotes}
                  deletingClient={deletingClient}
                  accessCredentials={clientAccessCredentials}
                  credentialPasswordVisible={clientCredentialPasswordVisible}
                  credentialCopyStatus={clientCredentialCopyStatus}
                  resettingClientPassword={resettingClientPassword}
                  onToggleCredentialPassword={() =>
                    setClientCredentialPasswordVisible((current) => !current)
                  }
                  onCopyCredential={copyClientCredential}
                  onReloadCredentials={() =>
                    selectedClient?.id && loadClientAccessCredentials(selectedClient.id)
                  }
                  onResetClientPassword={resetSelectedClientPassword}
                  onCreateClient={() => setClientPanel("new")}
                  onCreateProgram={() => {
                    setActiveTab("programs");
                    setProgramPanel("builder");
                  }}
                  onOpenDiets={() => setActiveTab("diets")}
                  onOpenMeasurements={() => setActiveTab("update")}
                  onOpenMonitor={() => setActiveTab("update")}
                  onChangeServiceType={updateSelectedClientServiceType}
                  onAddNote={() => setClientPanel("notes")}
                  onDeleteClient={deleteSelectedClient}
                />
              )}

              {clientPanel === "integration" && (
                <div className="space-y-5">
                  <Card className="overflow-hidden">
                    <div className="bg-[#07111f] p-5 text-white md:p-6">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                          <p className="text-[11px] font-black uppercase tracking-[0.28em] text-teal-300">
                            Integrazione
                          </p>
                          <h2 className="mt-1 text-2xl font-black">
                            {selectedClient ? fullName(selectedClient) : "Seleziona un cliente"}
                          </h2>
                          <p className="mt-2 text-sm font-semibold leading-6 text-slate-300">
                            Assegna e personalizza gli integratori che il cliente vedrà nella propria app.
                          </p>
                        </div>

                        <Button
                          type="button"
                          onClick={() => {
                            if (!selectedClient?.id) return;
                            setSupplementSearch("");
                            setSupplementLibraryOpen(true);
                          }}
                          disabled={!selectedClient?.id}
                          className="bg-teal-300 text-slate-950"
                        >
                          <Plus size={17} className="mr-2" />
                          Assegna integratore
                        </Button>
                      </div>
                    </div>
                  </Card>

                  <Card className="overflow-hidden">
                    <div className="border-b border-slate-200 bg-white p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-[11px] font-black uppercase tracking-[0.24em] text-teal-700">
                            Protocollo
                          </p>
                          <h3 className="mt-1 text-xl font-black text-slate-950">Integratori assegnati</h3>
                        </div>
                        <Pill className="bg-slate-100 text-slate-700">
                          {clientSupplements.filter((item) => item.status !== "removed").length} assegnati
                        </Pill>
                      </div>
                    </div>

                    <div className="space-y-3 p-5">
                      {clientSupplements
                        .filter((item) => item.status !== "removed")
                        .map((item) => (
                          <div key={item.id} className="rounded-[1.35rem] border border-slate-200 bg-white p-4">
                            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="text-base font-black text-slate-950">{item.supplement_name}</h4>
                                  <Pill className={supplementStatusClass(item.library_status)}>
                                    {item.library_status || "TARGET"}
                                  </Pill>
                                  <Pill className={item.status === "active" ? "bg-teal-100 text-teal-800" : "bg-amber-100 text-amber-800"}>
                                    {item.status === "active" ? "Attivo" : "Sospeso"}
                                  </Pill>
                                </div>
                                <p className="mt-2 text-sm font-black text-slate-800">
                                  {[item.dose, item.units].filter(Boolean).join(" · ")}
                                </p>
                                <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                                  {item.client_instruction || item.timing || "Istruzioni non inserite"}
                                </p>
                                {item.product_name && (
                                  <p className="mt-2 text-xs font-bold text-slate-400">{item.product_name}</p>
                                )}
                              </div>

                              <div className="grid shrink-0 grid-cols-3 gap-2 xl:min-w-[330px]">
                                <Button
                                  onClick={() => editSupplementAssignment(item)}
                                  className="border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
                                >
                                  Modifica
                                </Button>
                                <Button
                                  onClick={() => setClientSupplementStatus(item, item.status === "active" ? "paused" : "active")}
                                  className="bg-amber-100 px-3 py-2 text-xs text-amber-900"
                                >
                                  {item.status === "active" ? "Sospendi" : "Riattiva"}
                                </Button>
                                <Button
                                  onClick={() => setClientSupplementStatus(item, "removed")}
                                  className="bg-slate-100 px-3 py-2 text-xs text-slate-700"
                                >
                                  Rimuovi
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))}

                      {clientSupplements.filter((item) => item.status !== "removed").length === 0 && (
                        <Empty
                          title="Nessun integratore assegnato"
                          text="Apri la libreria TMFIT e assegna il primo integratore al cliente selezionato."
                        />
                      )}
                    </div>
                  </Card>

                  {clientSupplements.some((item) => item.status === "removed") && (
                    <Card className="overflow-hidden">
                      <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
                        <p className="text-[11px] font-black uppercase tracking-[0.24em] text-slate-400">Storico integrazione</p>
                        <h3 className="mt-1 text-lg font-black text-slate-950">Rimossi dal protocollo</h3>
                      </div>
                      <div className="space-y-2 p-5">
                        {clientSupplements
                          .filter((item) => item.status === "removed")
                          .map((item) => (
                            <div key={item.id} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-3">
                              <div>
                                <p className="text-sm font-black text-slate-800">{item.supplement_name}</p>
                                <p className="mt-0.5 text-xs font-bold text-slate-400">{item.dose || "Dose non indicata"}</p>
                              </div>
                              <Button
                                onClick={() => setClientSupplementStatus(item, "active")}
                                className="bg-white px-3 py-2 text-xs text-slate-800"
                              >
                                Ripristina
                              </Button>
                            </div>
                          ))}
                      </div>
                    </Card>
                  )}

                  {supplementLibraryOpen && (
                    <div className="fixed inset-0 z-[150] flex items-end justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:items-center sm:p-6">
                      <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-[1.8rem] bg-white shadow-2xl">
                        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#07111f] p-5 text-white">
                          <div>
                            <p className="text-[11px] font-black uppercase tracking-[0.26em] text-teal-300">Libreria TMFIT</p>
                            <h3 className="mt-1 text-2xl font-black">Assegna integratore</h3>
                            <p className="mt-1 text-xs font-semibold text-slate-300">Lista unica · nessun filtro</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSupplementLibraryOpen(false)}
                            className="rounded-2xl bg-white/10 p-3"
                            aria-label="Chiudi libreria integratori"
                          >
                            <X size={18} />
                          </button>
                        </div>

                        <div className="border-b border-slate-200 p-4">
                          <div className="relative">
                            <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                            <Input
                              value={supplementSearch}
                              onChange={(event) => setSupplementSearch(event.target.value)}
                              placeholder="Cerca integratore..."
                              className="pl-11"
                            />
                          </div>
                        </div>

                        <div className="flex-1 space-y-2 overflow-y-auto p-4">
                          {filteredSupplementLibrary.map((item) => {
                            const product = preferredSupplementProduct(item);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => openSupplementAssignment(item)}
                                className="w-full rounded-[1.25rem] border border-slate-200 bg-white p-4 text-left transition hover:border-teal-300 hover:bg-teal-50"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="font-black text-slate-950">{item.name}</p>
                                      <Pill className={supplementStatusClass(item.status)}>{item.status}</Pill>
                                    </div>
                                    <p className="mt-1 text-xs font-bold text-slate-400">{item.category}</p>
                                    <p className="mt-2 text-sm font-semibold text-slate-600">{item.default_dose || "Dose da personalizzare"}</p>
                                    {product?.name && (
                                      <p className="mt-1 truncate text-xs font-bold text-slate-500">{product.name}</p>
                                    )}
                                  </div>
                                  <span className="rounded-xl bg-[#07111f] px-3 py-2 text-xs font-black text-white">Apri</span>
                                </div>
                              </button>
                            );
                          })}

                          {filteredSupplementLibrary.length === 0 && (
                            <Empty title="Nessun risultato" text="Prova a cercare un altro integratore." />
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {supplementAssignmentOpen && supplementAssignmentSource && (
                    <div className="fixed inset-0 z-[160] flex items-end justify-center bg-slate-950/65 p-3 backdrop-blur-sm sm:items-center sm:p-6">
                      <div className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-[1.8rem] bg-white shadow-2xl">
                        <div className="flex items-start justify-between gap-4 bg-[#07111f] p-5 text-white">
                          <div>
                            <p className="text-[11px] font-black uppercase tracking-[0.26em] text-teal-300">
                              {supplementEditingId ? "Modifica assegnazione" : "Nuova assegnazione"}
                            </p>
                            <h3 className="mt-1 text-2xl font-black">{supplementAssignmentSource.supplement?.name}</h3>
                            {supplementAssignmentSource.product?.name && (
                              <p className="mt-1 text-xs font-semibold text-slate-300">{supplementAssignmentSource.product.name}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSupplementAssignmentOpen(false)}
                            className="rounded-2xl bg-white/10 p-3"
                            aria-label="Chiudi assegnazione"
                          >
                            <X size={18} />
                          </button>
                        </div>

                        <div className="border-b border-slate-200 bg-slate-50 p-5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Pill className={supplementStatusClass(activeSupplementLibraryItem?.status)}>
                              {activeSupplementLibraryItem?.status || "TARGET"}
                            </Pill>
                            {activeSupplementLibraryItem?.evidence_level && (
                              <Pill className="bg-white text-slate-700 ring-1 ring-slate-200">
                                Evidenza: {activeSupplementLibraryItem.evidence_level}
                              </Pill>
                            )}
                          </div>

                          {activeSupplementLibraryItem?.professional_indications && (
                            <div className="mt-4 rounded-2xl bg-white p-4">
                              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Indicazioni professionista</p>
                              <p className="mt-1 text-sm font-semibold leading-6 text-slate-700">
                                {activeSupplementLibraryItem.professional_indications}
                              </p>
                            </div>
                          )}

                          {(activeSupplementLibraryItem?.precautions || activeSupplementLibraryItem?.interactions) && (
                            <div className={`mt-3 rounded-2xl border p-4 ${
                              String(activeSupplementLibraryItem?.status || "").toUpperCase() === "CLINICO"
                                ? "border-red-200 bg-red-50"
                                : "border-amber-200 bg-amber-50"
                            }`}>
                              <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">Precauzioni / interazioni</p>
                              {activeSupplementLibraryItem?.precautions && (
                                <p className="mt-1 text-sm font-semibold leading-6 text-slate-700">{activeSupplementLibraryItem.precautions}</p>
                              )}
                              {activeSupplementLibraryItem?.interactions && (
                                <p className="mt-2 text-xs font-bold leading-5 text-slate-600">{activeSupplementLibraryItem.interactions}</p>
                              )}
                            </div>
                          )}

                          {activeSupplementProduct && (
                            <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-4">
                              <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Prodotto TMFIT</p>
                              <p className="mt-1 text-sm font-black text-slate-950">{activeSupplementProduct.name}</p>
                              <div className="mt-2 flex flex-wrap gap-2 text-xs font-bold text-slate-500">
                                {activeSupplementProduct.price_eur !== null && activeSupplementProduct.price_eur !== undefined && (
                                  <span>€ {Number(activeSupplementProduct.price_eur).toFixed(2)}</span>
                                )}
                                {activeSupplementProduct.servings !== null && activeSupplementProduct.servings !== undefined && (
                                  <span>· {activeSupplementProduct.servings} dosi</span>
                                )}
                                {activeSupplementProduct.cost_per_serving !== null && activeSupplementProduct.cost_per_serving !== undefined && (
                                  <span>· € {Number(activeSupplementProduct.cost_per_serving).toFixed(2)}/dose</span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="grid gap-4 p-5 md:grid-cols-2">
                          {[
                            ["Dose", "dose"],
                            ["Unità da assumere", "units"],
                            ["Frequenza", "frequency"],
                            ["Timing preciso", "timing"],
                            ["Relazione con pasti", "meal_relation"],
                            ["Relazione con allenamento", "workout_relation"],
                            ["Durata / ciclicità", "duration"]
                          ].map(([label, field]) => {
                            const longField = ["timing", "meal_relation", "workout_relation", "duration"].includes(field);
                            return (
                              <Label key={field} title={label} className={longField ? "md:col-span-2" : ""}>
                                {longField ? (
                                  <Textarea
                                    value={supplementAssignmentForm[field] || ""}
                                    onChange={(event) => setSupplementAssignmentForm((current) => ({ ...current, [field]: event.target.value }))}
                                  />
                                ) : (
                                  <Input
                                    value={supplementAssignmentForm[field] || ""}
                                    onChange={(event) => setSupplementAssignmentForm((current) => ({ ...current, [field]: event.target.value }))}
                                  />
                                )}
                              </Label>
                            );
                          })}

                          <Label title="Beneficio breve cliente" className="md:col-span-2">
                            <Textarea
                              value={supplementAssignmentForm.client_benefit || ""}
                              onChange={(event) => setSupplementAssignmentForm((current) => ({ ...current, client_benefit: event.target.value }))}
                            />
                          </Label>

                          <Label title="Modalità di assunzione mostrata al cliente" className="md:col-span-2">
                            <Textarea
                              value={supplementAssignmentForm.client_instruction || ""}
                              onChange={(event) => setSupplementAssignmentForm((current) => ({ ...current, client_instruction: event.target.value }))}
                            />
                            <p className="mt-2 text-xs font-semibold leading-5 text-slate-500">
                              Questo è l’unico testo operativo mostrato nella scheda Integrazione del cliente. Se cambia tra giorno di allenamento e riposo, scrivilo direttamente qui.
                            </p>
                          </Label>

                          <div className="md:col-span-2 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                            <label className="flex cursor-pointer items-start justify-between gap-4">
                              <div>
                                <p className="text-sm font-black text-slate-950">Promemoria giornaliero in Home</p>
                                <p className="mt-1 text-xs font-semibold leading-5 text-slate-500">
                                  Mostra al cliente una spunta giornaliera per confermare l’assunzione. Disattivalo per prodotti al bisogno o legati solo a sessioni specifiche.
                                </p>
                              </div>
                              <input
                                type="checkbox"
                                checked={supplementAssignmentForm.reminder_enabled !== false}
                                onChange={(event) =>
                                  setSupplementAssignmentForm((current) => ({
                                    ...current,
                                    reminder_enabled: event.target.checked
                                  }))
                                }
                                className="mt-1 h-5 w-5 shrink-0 accent-[#14b8a6]"
                              />
                            </label>
                          </div>

                          <Label title="Nota privata professionista" className="md:col-span-2">
                            <Textarea
                              value={supplementAssignmentForm.professional_note || ""}
                              onChange={(event) => setSupplementAssignmentForm((current) => ({ ...current, professional_note: event.target.value }))}
                            />
                          </Label>

                          <Label title="Data inizio">
                            <Input
                              type="date"
                              value={supplementAssignmentForm.start_date || ""}
                              onChange={(event) => setSupplementAssignmentForm((current) => ({ ...current, start_date: event.target.value }))}
                            />
                          </Label>

                          <Label title="Data fine (opzionale)">
                            <Input
                              type="date"
                              value={supplementAssignmentForm.end_date || ""}
                              onChange={(event) => setSupplementAssignmentForm((current) => ({ ...current, end_date: event.target.value }))}
                            />
                          </Label>
                        </div>

                        <div className="grid grid-cols-2 gap-3 border-t border-slate-200 p-5">
                          <Button
                            type="button"
                            onClick={() => setSupplementAssignmentOpen(false)}
                            className="border border-slate-200 bg-white text-slate-800"
                          >
                            Annulla
                          </Button>
                          <Button
                            type="button"
                            onClick={saveSupplementAssignment}
                            disabled={savingSupplementAssignment}
                            className="bg-teal-300 text-slate-950"
                          >
                            {savingSupplementAssignment ? "Salvataggio..." : supplementEditingId ? "Salva modifiche" : "Assegna al cliente"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {clientPanel === "new" && (
                <Card className="overflow-hidden border border-slate-300 bg-white shadow-sm">
                  <div className="border-b border-slate-200 bg-slate-50 px-5 py-5">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                            <UserPlus size={20} />
                          </div>

                          <div>
                            <p className="text-xs font-black uppercase tracking-[0.22em] text-teal-700">
                              Nuovo profilo
                            </p>
                            <h2 className="mt-0.5 text-xl font-black text-slate-950">
                              Crea cliente
                            </h2>
                          </div>
                        </div>

                        <p className="mt-3 max-w-2xl text-sm font-semibold leading-6 text-slate-500">
                          Inserisci solo i dati essenziali. Le credenziali cliente vengono generate dopo il salvataggio.
                        </p>
                      </div>

                      <Pill className="bg-[#07111f] text-white">
                        Login automatico
                      </Pill>
                    </div>
                  </div>

                  <div className="p-5">
                    {clientError && (
                      <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">
                        {clientError}
                      </div>
                    )}

                    {credentials && (
                      <div className="mb-4 rounded-3xl border border-teal-200 bg-teal-50 p-4">
                        <div className="flex items-start gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-teal-300 text-slate-950">
                            <Check size={18} />
                          </div>

                          <div className="min-w-0">
                            <p className="text-sm font-black text-teal-800">
                              Credenziali create
                            </p>

                            <div className="mt-3 space-y-2">
                              <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/70 px-3 py-2">
                                <p className="min-w-0 break-all text-sm font-bold text-slate-800">
                                  Email: {credentials.email}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyClientCredential(credentials.email, "created-email")
                                  }
                                  className="shrink-0 rounded-lg bg-white p-2 text-slate-600"
                                  aria-label="Copia email creata"
                                >
                                  {clientCredentialCopyStatus === "created-email" ? (
                                    <Check size={15} />
                                  ) : (
                                    <Copy size={15} />
                                  )}
                                </button>
                              </div>

                              <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/70 px-3 py-2">
                                <p className="min-w-0 break-all font-mono text-sm font-bold text-slate-800">
                                  Password: {credentials.password}
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyClientCredential(credentials.password, "created-password")
                                  }
                                  className="shrink-0 rounded-lg bg-white p-2 text-slate-600"
                                  aria-label="Copia password creata"
                                >
                                  {clientCredentialCopyStatus === "created-password" ? (
                                    <Check size={15} />
                                  ) : (
                                    <Copy size={15} />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <form onSubmit={createClient} className="space-y-4">
                      <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                        <p className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-slate-400">
                          Anagrafica
                        </p>

                        <div className="grid gap-3 md:grid-cols-2">
                          <Label title="Nome" labelClassName="text-slate-500">
                            <Input
                              required
                              placeholder="Nome"
                              value={newClient.first_name}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  first_name: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Cognome" labelClassName="text-slate-500">
                            <Input
                              required
                              placeholder="Cognome"
                              value={newClient.last_name}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  last_name: event.target.value
                                })
                              }
                            />
                          </Label>
                        </div>
                      </div>

                      <div className="rounded-3xl border border-slate-200 bg-white p-4">
                        <p className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-slate-400">
                          Contatti e dati base
                        </p>

                        <div className="grid gap-3 md:grid-cols-2">
                          <Label title="Email" labelClassName="text-slate-500">
                            <Input
                              type="email"
                              placeholder="Email cliente opzionale"
                              value={newClient.email}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  email: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Telefono" labelClassName="text-slate-500">
                            <Input
                              placeholder="Telefono"
                              value={newClient.phone}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  phone: event.target.value
                                })
                              }
                            />
                          </Label>
                        </div>

                        <div className="mt-3 grid gap-3 md:grid-cols-3">
                          <Label title="Genere" labelClassName="text-slate-500">
                            <Select
                              value={newClient.gender}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  gender: event.target.value
                                })
                              }
                            >
                              <option value="uomo">Uomo</option>
                              <option value="donna">Donna</option>
                              <option value="altro">Altro</option>
                            </Select>
                          </Label>

                          <Label title="Data nascita" labelClassName="text-slate-500">
                            <Input
                              type="date"
                              value={newClient.birth_date}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  birth_date: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Altezza" labelClassName="text-slate-500">
                            <Input
                              type="number"
                              placeholder="cm"
                              value={newClient.height_cm}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  height_cm: event.target.value
                                })
                              }
                            />
                          </Label>
                        </div>
                      </div>

                      <div className="rounded-3xl border border-slate-200 bg-white p-4">
                        <p className="mb-3 text-xs font-black uppercase tracking-[0.22em] text-slate-400">
                          Percorso
                        </p>

                        <div className="grid gap-3">
                          <Label title="Servizio attivo" labelClassName="text-slate-500">
                            <Select
                              value={newClient.service_type || "NA"}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  service_type: event.target.value
                                })
                              }
                            >
                              <option value="N">N · Solo nutrizione</option>
                              <option value="A">A · Solo allenamento</option>
                              <option value="NA">N+A · Nutrizione + allenamento</option>
                            </Select>
                          </Label>

                          <Label title="Obiettivo" labelClassName="text-slate-500">
                            <Input
                              placeholder="Esempio: ricomposizione, dimagrimento, forza..."
                              value={newClient.goal}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  goal: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Note interne" labelClassName="text-slate-500">
                            <Textarea
                              placeholder="Note interne visibili solo al professionista"
                              value={newClient.notes}
                              onChange={(event) =>
                                setNewClient({
                                  ...newClient,
                                  notes: event.target.value
                                })
                              }
                            />
                          </Label>
                        </div>
                      </div>

                      <div className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-slate-50 p-4 md:flex-row md:items-center md:justify-between">
                        <p className="text-xs font-bold leading-5 text-slate-500">
                          Dopo la creazione, copia le credenziali generate e consegnale al cliente.
                        </p>

                        <Button
                          type="submit"
                          disabled={creatingClient}
                          className="w-full bg-[#07111f] text-white md:w-auto"
                        >
                          {creatingClient ? "Creazione..." : "Crea cliente e login"}
                        </Button>
                      </div>
                    </form>
                  </div>
                </Card>
              )}

              {clientPanel === "notes" && (
                <Card className="overflow-hidden border border-slate-300 bg-white shadow-sm">
                  <div className="border-b border-slate-200 bg-slate-50 px-5 py-5">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <div className="min-w-0">
                        <p className="text-xs font-black uppercase tracking-[0.22em] text-teal-700">
                          Area riservata coach
                        </p>

                        <h2 className="mt-2 text-xl font-black text-slate-950">
                          Note private
                        </h2>

                        <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-slate-500">
                          Appunti interni sul cliente: preferenze, feedback, criticità o promemoria. Il cliente non le vede.
                        </p>
                      </div>

                      <Pill className="bg-slate-100 text-slate-700">
                        {privateNotes.length} note
                      </Pill>
                    </div>
                  </div>

                  <div className="p-5">
                    <form
                      onSubmit={savePrivateNote}
                      className="rounded-3xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <Label title="Nuova nota" labelClassName="text-slate-500">
                        <Textarea
                          placeholder="Esempio: preferenze allenamento, fastidi, feedback visita, note anamnestiche..."
                          value={privateNoteText}
                          onChange={(event) => setPrivateNoteText(event.target.value)}
                          className="bg-white"
                        />
                      </Label>

                      <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <p className="text-xs font-bold leading-5 text-slate-500">
                          Usa note brevi e operative, così restano facili da consultare durante i check.
                        </p>

                        <Button
                          type="submit"
                          disabled={savingPrivateNote}
                          className="w-full bg-[#07111f] text-white md:w-auto"
                        >
                          <Save size={17} className="mr-2" />
                          {savingPrivateNote ? "Salvataggio..." : "Salva nota"}
                        </Button>
                      </div>
                    </form>

                    <div className="mt-5 space-y-3">
                      {privateNotes.map((note) => (
                        <div
                          key={note.id}
                          className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold leading-6 text-slate-700">
                                {note.note}
                              </p>

                              <p className="mt-3 text-xs font-bold text-slate-400">
                                {new Date(note.created_at).toLocaleString("it-IT")}
                              </p>
                            </div>

                            <Button
                              onClick={() => deletePrivateNote(note)}
                              className="shrink-0 border border-red-200 bg-red-50 px-3 py-2 text-red-700 hover:bg-red-100"
                            >
                              <Trash2 size={15} />
                            </Button>
                          </div>
                        </div>
                      ))}

                      {privateNotes.length === 0 && (
                        <Empty
                          title="Nessuna nota privata"
                          text="Aggiungi appunti interni sul cliente selezionato."
                        />
                      )}
                    </div>
                  </div>
                </Card>
              )}
            </div>
          )}

          {activeTab === "programs" && (
            <div className="space-y-4 pb-6">
              <Card className="overflow-hidden border border-slate-300 bg-white shadow-[0_18px_55px_rgba(15,23,42,0.06)]">
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-4">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">
                          Programmi
                        </p>

                        <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-black text-slate-500">
                          Area professionista
                        </span>
                      </div>

                      <h2 className="mt-2 text-2xl font-black tracking-tight text-slate-950">
                        Builder schede
                      </h2>

                      <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-slate-500">
                        Crea, assegna e riutilizza programmi senza appesantire la schermata.
                        I pannelli restano separati per lavorare più velocemente.
                      </p>
                    </div>

                    <div className="w-full rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm lg:w-[360px]">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <p className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-400">
                          Cliente attivo
                        </p>

                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-black text-slate-500">
                          {clients.length} clienti
                        </span>
                      </div>

                      <Select
                        value={selectedClientId || ""}
                        onChange={(event) => setSelectedClientId(event.target.value)}
                        className="border-slate-300 bg-white text-slate-950"
                      >
                        <option value="">Seleziona cliente</option>
                        {clients.map((client) => (
                          <option key={client.id} value={String(client.id)}>
                            {fullName(client)}
                          </option>
                        ))}
                      </Select>

                      <div className="mt-2 flex flex-wrap gap-2">
                        <Pill className="bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                          {selectedClient?.status || "nessun cliente"}
                        </Pill>

                        <Pill className="max-w-full bg-slate-100 text-slate-600">
                          {selectedClient?.goal || "Obiettivo non impostato"}
                        </Pill>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid gap-2.5 p-3 md:grid-cols-3">
                  {[
                    {
                      id: "builder",
                      label: "Crea",
                      meta: "Compila scheda",
                      count: builderStats.totalExercises
                    },
                    {
                      id: "saved",
                      label: "Salvati",
                      meta: "Schede cliente",
                      count: plans.length
                    },
                    {
                      id: "templates",
                      label: "Template",
                      meta: "Modelli rapidi",
                      count: templates.length
                    }
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProgramPanel(item.id)}
                      className={`flex min-h-[74px] items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition active:scale-[.99] ${
                        programPanel === item.id
                          ? "border-[#07111f] bg-[#07111f] text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-black">
                          {item.label}
                        </span>
                        <span
                          className={`mt-0.5 block truncate text-[11px] font-bold ${
                            programPanel === item.id ? "text-slate-300" : "text-slate-400"
                          }`}
                        >
                          {item.meta}
                        </span>
                      </span>

                      <span
                        className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-xl px-2 text-xs font-black ${
                          programPanel === item.id
                            ? "bg-teal-300 text-slate-950"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {item.count}
                      </span>
                    </button>
                  ))}
                </div>
              </Card>

              {!selectedClient && programPanel === "builder" && (
                <Card className="overflow-hidden border border-slate-300 bg-white shadow-sm">
                  <div className="border-b border-slate-200 bg-slate-50 px-4 py-4">
                    <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">
                      Prima azione
                    </p>
                    <h3 className="mt-1 text-xl font-black text-slate-950">
                      {clients.length === 0
                        ? "Crea prima un cliente"
                        : "Seleziona un cliente per iniziare"}
                    </h3>
                    <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                      {clients.length === 0
                        ? "Per assegnare una scheda serve almeno un cliente registrato nella piattaforma."
                        : "Il builder è pronto: scegli il cliente e poi compila dati base, giorni ed esercizi."}
                    </p>
                  </div>

                  <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,.6fr)]">
                    <div className="rounded-[1.4rem] border border-slate-200 bg-slate-50 p-4">
                      <p className="text-sm font-black text-slate-950">
                        {clients.length === 0 ? "Nessun cliente disponibile" : "Cliente da assegnare"}
                      </p>

                      <p className="mt-1 text-xs font-bold leading-5 text-slate-500">
                        {clients.length === 0
                          ? "Vai nella sezione Clienti, crea il profilo e poi torna qui per costruire la scheda."
                          : "Puoi cambiare cliente anche dal box in alto senza uscire dalla sezione Programmi."}
                      </p>

                      {clients.length > 0 && (
                        <div className="mt-3">
                          <Select
                            value={selectedClientId || ""}
                            onChange={(event) => setSelectedClientId(event.target.value)}
                            className="border-slate-300 bg-white text-slate-950"
                          >
                            <option value="">Seleziona cliente</option>
                            {clients.map((client) => (
                              <option key={client.id} value={String(client.id)}>
                                {fullName(client)}
                              </option>
                            ))}
                          </Select>
                        </div>
                      )}
                    </div>

                    <div className="rounded-[1.4rem] border border-teal-100 bg-teal-50 p-4">
                      <p className="text-sm font-black text-teal-900">
                        Flusso consigliato
                      </p>

                      <div className="mt-3 space-y-2 text-xs font-bold text-teal-800">
                        <p>1. Seleziona cliente.</p>
                        <p>2. Inserisci dati base e durata.</p>
                        <p>3. Compila giorni, esercizi e recuperi.</p>
                      </div>
                    </div>
                  </div>
                </Card>
              )}

              {selectedClient && programPanel === "builder" && (
                <form onSubmit={saveWorkoutPlan} className="space-y-4 pb-20 md:pb-6">
                  <Card className="border border-slate-300 bg-white p-3 shadow-sm sm:p-4">
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                      <div className="min-w-0">
                        <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">
                          Scheda cliente
                        </p>
                        <h2 className="mt-1 truncate text-2xl font-black text-slate-950">
                          {editingProgramId
                            ? `Modifica: ${editingProgramTitle}`
                            : builder.title || "Nuovo programma"}
                        </h2>
                        <p className="mt-1 text-sm font-semibold text-slate-500">
                          {builderStats.totalDays} giorni · {builderStats.totalExercises} esercizi · {builder.duration_weeks || 4} settimane
                        </p>
                        {programDraftStatus && (
                          <p className="mt-2 inline-flex rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-teal-800">
                            {programDraftStatus}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end [&_button]:min-h-11">
                        {editingProgramId && (
                          <Button
                            type="button"
                            onClick={cancelProgramEditing}
                            className="w-full border border-amber-200 bg-amber-50 text-amber-700 sm:w-auto"
                          >
                            <X size={16} className="mr-2" />
                            Annulla
                          </Button>
                        )}

                        <Button
                          type="button"
                          onClick={addWorkoutDay}
                          className="w-full border border-slate-200 bg-white text-slate-900 sm:w-auto"
                        >
                          <Plus size={16} className="mr-2" />
                          Giorno
                        </Button>

                        <Button
                          type="button"
                          onClick={saveBuilderAsTemplate}
                          disabled={savingTemplate}
                          className="w-full border border-teal-200 bg-teal-50 text-teal-700 sm:w-auto"
                        >
                          <Save size={16} className="mr-2" />
                          {savingTemplate ? "Salvataggio..." : "Template"}
                        </Button>

                        <Button
                          type="button"
                          onClick={openBuilderClientPreview}
                          className="w-full border border-slate-300 bg-white text-slate-900 sm:w-auto"
                        >
                          Anteprima
                        </Button>

                        <Button
                          type="submit"
                          disabled={savingPlan || builderQuality.warnings.length > 0}
                          className="w-full bg-[#07111f] text-white sm:w-auto"
                        >
                          {savingPlan
                            ? "Salvataggio..."
                            : editingProgramId
                            ? "Aggiorna"
                            : "Salva"}
                        </Button>
                      </div>
                    </div>

                    {builderQuality.warnings.length > 0 && (
                      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-800">
                        {builderQuality.warnings[0]}
                        {builderQuality.warnings.length > 1 ? ` +${builderQuality.warnings.length - 1} avvisi` : ""}
                      </div>
                    )}

                    {builderStats.totalExercises === 0 && (
                      <div className="mt-3 grid gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:grid-cols-3">
                        {[
                          ["1", "Dati base", "Titolo, obiettivo, durata"],
                          ["2", "Giorni", "Aggiungi sedute ordinate"],
                          ["3", "Esercizi", "Serie, reps, recuperi"]
                        ].map(([step, title, text]) => (
                          <div
                            key={step}
                            className="flex items-start gap-2 rounded-xl bg-slate-50 p-3"
                          >
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#07111f] text-[11px] font-black text-white">
                              {step}
                            </span>

                            <span>
                              <span className="block text-xs font-black text-slate-950">
                                {title}
                              </span>
                              <span className="mt-0.5 block text-[11px] font-bold leading-4 text-slate-500">
                                {text}
                              </span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>

                  <Card className="border border-teal-200 bg-teal-50/60 p-3 shadow-sm sm:p-4">
                    <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:items-start">
                      <div>
                        <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                          Importa scheda
                        </p>
                        <h3 className="mt-1 text-lg font-black text-slate-950">
                          Excel consigliato, PDF come fallback
                        </h3>
                        <p className="mt-1 text-xs font-bold leading-5 text-slate-500">
                          L’importazione Excel riconosce automaticamente il foglio della scheda, le intestazioni, i giorni di allenamento e le progressioni Settimana 1-12. Controlla sempre l’anteprima prima della pubblicazione.
                        </p>
                      </div>

                      <div className="grid gap-3">
                        <div className="rounded-2xl border border-teal-200 bg-white p-3">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <p className="text-xs font-black text-slate-950">Excel scheda</p>
                            <Pill className="bg-teal-300 text-slate-950">Consigliato</Pill>
                          </div>

                          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                            <input
                              type="file"
                              accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                              onChange={(event) => setWorkoutExcelFile(event.target.files?.[0] || null)}
                              className="w-full rounded-2xl border border-teal-200 bg-white px-3 py-3 text-xs font-black text-slate-700 file:mr-3 file:rounded-xl file:border-0 file:bg-teal-300 file:px-3 file:py-2 file:text-xs file:font-black file:text-slate-950"
                            />

                            <Button
                              type="button"
                              onClick={importWorkoutExcelIntoBuilder}
                              disabled={!workoutExcelFile || importingWorkoutExcel}
                              className="bg-[#07111f] text-white"
                            >
                              <Upload size={16} className="mr-2" />
                              {importingWorkoutExcel ? "Importo..." : "Importa Excel"}
                            </Button>
                          </div>

                          <p className="mt-2 text-[11px] font-bold leading-4 text-slate-500">
                            Riconosce intestazioni anche spostate, più fogli, righe continuate, recuperi, superserie/triset e progressioni Settimana 1-12.
                          </p>
                        </div>

                        <details className="rounded-2xl border border-teal-200 bg-white p-3">
                          <summary className="cursor-pointer text-xs font-black text-slate-700">
                            Import PDF meno preciso
                          </summary>

                          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                            <input
                              type="file"
                              accept="application/pdf,.pdf"
                              onChange={(event) => setWorkoutPdfFile(event.target.files?.[0] || null)}
                              className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-3 text-xs font-black text-slate-700 file:mr-3 file:rounded-xl file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-black file:text-slate-700"
                            />

                            <Button
                              type="button"
                              onClick={importWorkoutPdfIntoBuilder}
                              disabled={!workoutPdfFile || importingWorkoutPdf}
                              className="bg-white text-slate-950 ring-1 ring-slate-200"
                            >
                              <Upload size={16} className="mr-2" />
                              {importingWorkoutPdf ? "Importo..." : "Importa PDF"}
                            </Button>
                          </div>
                        </details>
                      </div>
                    </div>

                    {workoutImportSummary && (
                      <div className="mt-3 rounded-2xl border border-teal-200 bg-white p-3">
                        <div className="flex flex-wrap gap-2">
                          <Pill className="bg-teal-300 text-slate-950">
                            {workoutImportSummary.days || 0} sedute
                          </Pill>
                          <Pill className="bg-slate-100 text-slate-700">
                            {workoutImportSummary.exercises || 0}
                            {workoutImportSummary.expectedExercises ? `/${workoutImportSummary.expectedExercises}` : ""} esercizi
                          </Pill>
                          <Pill className="bg-slate-100 text-slate-700">
                            {workoutImportSummary.groups || 0} gruppi SS
                          </Pill>
                          <Pill className="bg-slate-100 text-slate-700">
                            {workoutImportSummary.durationWeeks || 4} settimane
                          </Pill>
                          {workoutImportSummary.parserMode?.startsWith("excel") && (
                            <Pill className="bg-emerald-100 text-emerald-700">
                              Excel · {workoutImportSummary.sheetName || "SCHEDA"}
                            </Pill>
                          )}
                        </div>

                        {workoutImportSummary.warnings?.length > 0 && (
                          <p className="mt-2 text-xs font-bold leading-5 text-amber-700">
                            {workoutImportSummary.warnings.join(" ")}
                          </p>
                        )}
                      </div>
                    )}
                  </Card>

                  <Card className="overflow-hidden border border-slate-300 bg-white shadow-sm">
                    <div className="border-b border-slate-200 bg-slate-50 p-3 sm:p-4">
                      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div>
                          <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                            Setup programma
                          </p>
                          <h3 className="mt-1 text-lg font-black text-slate-950">
                            Dati base
                          </h3>
                          <p className="mt-1 text-sm font-semibold text-slate-500">
                            Compila le informazioni essenziali prima di costruire i giorni di allenamento.
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Pill className="bg-white text-slate-700 ring-1 ring-slate-200">
                            {builder.duration_weeks || 4} settimane
                          </Pill>
                          <Pill className="bg-[#07111f] text-white">
                            {builderStats.totalDays} giorni
                          </Pill>
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-3 p-3 sm:p-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,.85fr)]">
                      <div className="rounded-[1.4rem] border border-slate-200 bg-white p-4">
                        <div className="grid gap-3 md:grid-cols-2">
                          <Label title="Titolo programma">
                            <Input
                              value={builder.title}
                              onChange={(event) =>
                                setBuilder({
                                  ...builder,
                                  title: event.target.value
                                })
                              }
                              placeholder="Programma allenamento"
                            />
                          </Label>

                          <Label title="Obiettivo">
                            <Input
                              value={builder.goal}
                              onChange={(event) =>
                                setBuilder({
                                  ...builder,
                                  goal: event.target.value
                                })
                              }
                              placeholder="Ipertrofia, forza, ricomposizione..."
                            />
                          </Label>

                          <Label title="Note generali" className="md:col-span-2">
                            <Input
                              value={builder.notes}
                              onChange={(event) =>
                                setBuilder({
                                  ...builder,
                                  notes: event.target.value
                                })
                              }
                              placeholder="Indicazioni generali, gestione carichi, focus tecnico..."
                            />
                          </Label>
                        </div>
                      </div>

                      <div className="rounded-[1.4rem] border border-slate-900 bg-[#07111f] p-4 text-white shadow-sm">
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-300">
                              Parametri
                            </p>
                            <p className="mt-1 text-xs font-bold text-slate-400">
                              Durata, livello, luogo e date.
                            </p>
                          </div>
                          <Pill className="bg-teal-300 text-slate-950">
                            Setup
                          </Pill>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <Label
                            title="Settimane"
                            labelClassName="text-slate-300"
                          >
                            <Input
                              type="number"
                              min="1"
                              max="12"
                              value={builder.duration_weeks}
                              onChange={(event) => updateDurationWeeks(event.target.value)}
                              className="border-white/10 bg-white text-slate-950"
                            />
                          </Label>

                          <Label
                            title="Livello"
                            labelClassName="text-slate-300"
                          >
                            <Select
                              value={builder.level}
                              onChange={(event) =>
                                setBuilder({
                                  ...builder,
                                  level: event.target.value
                                })
                              }
                              className="border-white/10 bg-white text-slate-950"
                            >
                              <option value="principiante">Principiante</option>
                              <option value="intermedio">Intermedio</option>
                              <option value="avanzato">Avanzato</option>
                            </Select>
                          </Label>

                          <Label
                            title="Luogo"
                            labelClassName="text-slate-300"
                          >
                            <Select
                              value={builder.location}
                              onChange={(event) =>
                                setBuilder({
                                  ...builder,
                                  location: event.target.value
                                })
                              }
                              className="border-white/10 bg-white text-slate-950"
                            >
                              <option value="palestra">Palestra</option>
                              <option value="casa">Casa</option>
                              <option value="ibrido">Ibrido</option>
                            </Select>
                          </Label>

                          <Label
                            title="Inizio"
                            labelClassName="text-slate-300"
                          >
                            <Input
                              type="date"
                              value={builder.start_date}
                              onChange={(event) =>
                                setBuilder({
                                  ...builder,
                                  start_date: event.target.value
                                })
                              }
                              className="border-white/10 bg-white text-slate-950"
                            />
                          </Label>

                          <Label
                            title="Fine"
                            className="sm:col-span-2"
                            labelClassName="text-slate-300"
                          >
                            <Input
                              type="date"
                              value={builder.end_date}
                              onChange={(event) =>
                                setBuilder({
                                  ...builder,
                                  end_date: event.target.value
                                })
                              }
                              className="border-white/10 bg-white text-slate-950"
                            />
                          </Label>
                        </div>
                      </div>
                    </div>
                  </Card>

                  <div className="space-y-4">
                    {builder.days.map((day, dayIndex) => (
                      <Card
                        key={day.temp_id}
                        className="overflow-hidden border border-slate-300 bg-white shadow-sm"
                      >
                        <div className="border-b border-slate-200 bg-[#07111f] p-4 text-white">
                          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                            <div className="grid flex-1 gap-3 md:grid-cols-[minmax(0,1.5fr)_120px_minmax(0,1fr)]">
                              <Label title="Giorno" className="text-white [&_span]:text-slate-300">
                                <Input
                                  value={day.title}
                                  onChange={(event) =>
                                    updateBuilder((next) => {
                                      next.days[dayIndex].title = event.target.value;
                                    })
                                  }
                                  className="border-white/10 bg-white text-slate-950"
                                />
                              </Label>

                              <Label title="Minuti" className="text-white [&_span]:text-slate-300">
                                <Input
                                  type="number"
                                  value={day.estimated_minutes}
                                  onChange={(event) =>
                                    updateBuilder((next) => {
                                      next.days[dayIndex].estimated_minutes = event.target.value;
                                    })
                                  }
                                  className="border-white/10 bg-white text-slate-950"
                                />
                              </Label>

                              <Label title="Note giorno" className="text-white [&_span]:text-slate-300">
                                <Input
                                  value={day.notes}
                                  onChange={(event) =>
                                    updateBuilder((next) => {
                                      next.days[dayIndex].notes = event.target.value;
                                    })
                                  }
                                  placeholder="Upper, lower, push..."
                                  className="border-white/10 bg-white text-slate-950"
                                />
                              </Label>
                            </div>

                            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
                              <Button
                                type="button"
                                onClick={() => moveWorkoutDay(dayIndex, -1)}
                                disabled={dayIndex === 0}
                                className="w-full border border-white/10 bg-white/10 px-3 text-white sm:w-auto"
                              >
                                ↑
                              </Button>
                              <Button
                                type="button"
                                onClick={() => moveWorkoutDay(dayIndex, 1)}
                                disabled={dayIndex === builder.days.length - 1}
                                className="w-full border border-white/10 bg-white/10 px-3 text-white sm:w-auto"
                              >
                                ↓
                              </Button>
                              <Button
                                type="button"
                                onClick={() => duplicateWorkoutDay(dayIndex)}
                                className="w-full border border-white/10 bg-white/10 text-white sm:w-auto"
                              >
                                Duplica
                              </Button>
                              <Button
                                type="button"
                                onClick={() => addExerciseRow(dayIndex)}
                                className="w-full bg-teal-300 text-slate-950 sm:w-auto"
                              >
                                <Plus size={16} className="mr-2" />
                                Esercizio
                              </Button>
                              <Button
                                type="button"
                                onClick={() => removeWorkoutDay(dayIndex)}
                                className="w-full border border-red-300 bg-white text-red-600 sm:w-auto"
                              >
                                <X size={16} />
                              </Button>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-3 bg-slate-50 p-3">
                          <div className="flex flex-col gap-2 rounded-[1.25rem] border border-slate-200 bg-white px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="text-sm font-black text-slate-950">
                                Esercizi del giorno
                              </p>
                              <p className="mt-0.5 text-xs font-bold text-slate-500">
                                Mantieni ordinati volume, recuperi e progressioni.
                              </p>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              <Pill className="bg-slate-100 text-slate-600">
                                {day.exercises.length} esercizi
                              </Pill>
                              <Pill className="bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                                {day.estimated_minutes || 0} min
                              </Pill>
                            </div>
                          </div>

                          {day.exercises.map((exercise, exerciseIndex) => (
                            <div
                              key={exercise.temp_id}
                              className="overflow-hidden rounded-[1.15rem] border border-slate-200 bg-white shadow-sm"
                            >
                              <div className="border-b border-slate-200 bg-slate-950 px-3 py-2.5 text-white">
                                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Pill className="bg-teal-300 text-slate-950">
                                        Esercizio {exerciseIndex + 1}
                                      </Pill>
                                      {exercise.has_weekly_progression && (
                                        <Pill className="bg-white/10 text-teal-300">
                                          Progressione attiva
                                        </Pill>
                                      )}
                                    </div>

                                    <p className="mt-1 truncate text-sm font-black text-white">
                                      {exercise.exercise_name?.trim() || "Nuovo esercizio"}
                                    </p>
                                    {workoutGroupLabel(exercise) && (
                                      <p className="mt-1 inline-flex rounded-full bg-teal-300/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-teal-300">
                                        {workoutGroupLabel(exercise)}
                                      </p>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-[36px_36px_minmax(0,1fr)_36px] gap-1.5 sm:flex sm:flex-wrap sm:justify-end">
                                    <Button
                                      type="button"
                                      onClick={() => moveExerciseRow(dayIndex, exerciseIndex, -1)}
                                      disabled={exerciseIndex === 0}
                                      className="w-full border border-white/10 bg-white/10 px-2 py-1.5 text-xs text-white sm:w-auto"
                                    >
                                      ↑
                                    </Button>
                                    <Button
                                      type="button"
                                      onClick={() => moveExerciseRow(dayIndex, exerciseIndex, 1)}
                                      disabled={exerciseIndex === day.exercises.length - 1}
                                      className="w-full border border-white/10 bg-white/10 px-2 py-1.5 text-xs text-white sm:w-auto"
                                    >
                                      ↓
                                    </Button>
                                    <Button
                                      type="button"
                                      onClick={() => duplicateExerciseRow(dayIndex, exerciseIndex)}
                                      className="w-full border border-white/10 bg-white/10 px-2.5 py-1.5 text-xs text-white sm:w-auto"
                                    >
                                      Duplica
                                    </Button>
                                    <Button
                                      type="button"
                                      onClick={() => removeExerciseRow(dayIndex, exerciseIndex)}
                                      className="w-full border border-red-200 bg-white px-2.5 py-1.5 text-xs text-red-600 sm:w-auto"
                                    >
                                      <X size={14} />
                                    </Button>
                                  </div>
                                </div>
                              </div>

                              <div className="p-3">
                                <div className="rounded-[1.1rem] border border-slate-200 bg-slate-50/90 p-2.5 ring-1 ring-white">
                                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-12">
                                    <Label title="Nome esercizio" className="sm:col-span-2 lg:col-span-4">
                                      <Input
                                        placeholder="Panca piana, Squat, Lat machine..."
                                        value={exercise.exercise_name}
                                        onChange={(event) =>
                                          updateExerciseField(
                                            dayIndex,
                                            exerciseIndex,
                                            "exercise_name",
                                            event.currentTarget.value
                                          )
                                        }
                                        className="h-10 bg-white py-2 text-sm"
                                      />
                                    </Label>

                                    <Label title="Prescrizione" className="lg:col-span-3">
                                      <Input
                                        value={workoutSetsRepsDisplay(exercise.sets, exercise.reps, "")}
                                        onChange={(event) =>
                                          updateExercisePrescription(dayIndex, exerciseIndex, event.target.value)
                                        }
                                        placeholder="3x8-10 oppure 1x5 + 3x8"
                                        className="h-10 bg-white py-2 text-center text-sm"
                                      />
                                    </Label>

                                    <Label title="Rec." className="lg:col-span-2">
                                      <Input
                                        value={exercise.recovery_seconds || ""}
                                        onChange={(event) =>
                                          updateExerciseField(
                                            dayIndex,
                                            exerciseIndex,
                                            "recovery_seconds",
                                            event.target.value
                                          )
                                        }
                                        placeholder="90"
                                        className="h-10 bg-white py-2 text-center text-sm"
                                      />
                                    </Label>

                                    <Label title="Tipo" className="lg:col-span-1">
                                      <Select
                                        value={exercise.group_type || ""}
                                        onChange={(event) => {
                                          const nextType = event.target.value;
                                          updateExerciseField(dayIndex, exerciseIndex, "group_type", nextType);
                                          if (!nextType) {
                                            updateExerciseField(dayIndex, exerciseIndex, "group_label", "");
                                          }
                                        }}
                                        className="h-10 rounded-xl px-2 py-2 text-xs"
                                      >
                                        <option value="">Singolo</option>
                                        <option value="superserie">Superset</option>
                                        <option value="triset">Triset</option>
                                      </Select>
                                    </Label>

                                    <Label title="Gruppo" className="lg:col-span-2">
                                      <Input
                                        value={exercise.group_label || ""}
                                        onChange={(event) =>
                                          updateExerciseField(dayIndex, exerciseIndex, "group_label", event.target.value.toUpperCase())
                                        }
                                        placeholder={exercise.group_type ? "A" : "—"}
                                        disabled={!exercise.group_type}
                                        className="h-10 bg-white py-2 text-center text-sm disabled:bg-slate-100"
                                      />
                                    </Label>
                                  </div>
                                </div>

                                <div className="mt-2 rounded-[1.1rem] border border-slate-200 bg-white p-3 shadow-sm">
                                  <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(205px,auto)] lg:items-end">
                                    <Label title="Note esecuzione" className="min-w-0">
                                      <Textarea
                                        rows={2}
                                        className="min-h-[72px] resize-y rounded-xl"
                                        value={exercise.notes || ""}
                                        onChange={(event) =>
                                          updateExerciseField(dayIndex, exerciseIndex, "notes", event.target.value)
                                        }
                                        placeholder="Indicazioni da mostrare al cliente"
                                      />
                                    </Label>
                                    <label className="flex min-h-[72px] items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 px-3 text-sm font-black text-teal-800">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(exercise.has_weekly_progression)}
                                        onChange={(event) =>
                                          toggleExerciseProgression(
                                            dayIndex,
                                            exerciseIndex,
                                            event.target.checked
                                          )
                                        }
                                      />
                                      Progressione settimanale
                                    </label>
                                  </div>

                                  {exercise.has_weekly_progression && (
                                    <div className="mt-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-3">
                                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-sm font-black text-slate-900">
                                          Progressione settimanale
                                        </p>
                                        <p className="text-xs font-bold text-slate-500">
                                          Serie/reps e carico target (es. 75% 1RM)
                                        </p>
                                      </div>
                                      <div className="flex gap-2 overflow-x-auto pb-2">
                                        {(exercise.progressions || []).map((progression, progressionIndex) => (
                                          <Label
                                            key={progression.temp_id || progressionIndex}
                                            title={`W${progression.week_number || progressionIndex + 1}`}
                                            className="min-w-[142px] flex-1"
                                          >
                                            <Input
                                              value={workoutSetsRepsDisplay(
                                                progression.target_sets,
                                                progression.target_reps,
                                                ""
                                              )}
                                              onChange={(event) =>
                                                updateProgressionPrescription(
                                                  dayIndex,
                                                  exerciseIndex,
                                                  progressionIndex,
                                                  event.target.value
                                                )
                                              }
                                              placeholder="3x10"
                                              className="h-11 rounded-xl px-3 py-2 text-center text-sm"
                                            />
                                            <Input
                                              aria-label={`Carico target W${progression.week_number || progressionIndex + 1}`}
                                              value={progression.target_load_text || workoutTargetLoadLabel("", progression.target_load_kg)}
                                              onChange={(event) => updateProgressionLoad(dayIndex, exerciseIndex, progressionIndex, event.target.value)}
                                              placeholder="Carico % o kg"
                                              className="mt-1 h-9 rounded-xl px-2 py-1 text-center text-xs"
                                            />
                                          </Label>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}

                          <div className="rounded-[1.4rem] border border-dashed border-slate-300 bg-white p-3">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0">
                                <p className="text-sm font-black text-slate-950">
                                  Aggiungi un altro esercizio
                                </p>
                                <p className="mt-0.5 text-xs font-bold text-slate-500">
                                  Rimani nello stesso giorno senza tornare all’header della seduta.
                                </p>
                              </div>

                              <Button
                                type="button"
                                onClick={() => addExerciseRow(dayIndex)}
                                className="w-full bg-[#07111f] px-4 py-2.5 text-white sm:w-auto"
                              >
                                <Plus size={15} className="mr-2" />
                                Esercizio
                              </Button>
                            </div>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>

                  <div className="grid gap-3 xl:grid-cols-2">
                    <details className="group rounded-[1.5rem] border border-slate-300 bg-white p-4 shadow-sm transition open:shadow-md">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-black text-slate-950">
                            Anteprima cliente
                          </p>
                          <p className="mt-1 text-xs font-bold text-slate-500">
                            Controlla come verrà letta la scheda lato cliente.
                          </p>
                        </div>

                        <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black text-slate-600 group-open:bg-[#07111f] group-open:text-white">
                          Apri
                        </span>
                      </summary>

                      <div className="mt-4 border-t border-slate-100 pt-4">
                        <ClientProgramPreviewPanel
                          builder={builder}
                          selectedClient={selectedClient}
                          editingProgramId={editingProgramId}
                        />
                      </div>
                    </details>

                    <details className="group rounded-[1.5rem] border border-slate-300 bg-white p-4 shadow-sm transition open:shadow-md">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-black text-slate-950">
                            Controllo qualità
                          </p>
                          <p className="mt-1 text-xs font-bold text-slate-500">
                            {builderQuality.warnings.length > 0
                              ? `${builderQuality.warnings.length} avviso/i da sistemare prima del salvataggio.`
                              : builderQuality.suggestions.length > 0
                              ? `${builderQuality.suggestions.length} consiglio/i di rifinitura.`
                              : "Scheda pronta per il salvataggio."}
                          </p>
                        </div>

                        <Pill className={builderQuality.statusClass}>
                          {builderQuality.statusLabel}
                        </Pill>
                      </summary>

                      <div className="mt-4 border-t border-slate-100 pt-4">
                        <BuilderQualityPanel
                          builder={builder}
                          quality={builderQuality}
                          selectedClient={selectedClient}
                          stats={builderStats}
                          savingPlan={savingPlan}
                          editingProgramId={editingProgramId}
                        />
                      </div>
                    </details>
                  </div>

                  <Card className="sticky bottom-[5.35rem] z-20 border border-slate-300 bg-white/95 p-3 shadow-[0_-18px_45px_rgba(15,23,42,0.14)] backdrop-blur md:bottom-3">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
                            builderQuality.warnings.length > 0
                              ? "bg-amber-100 text-amber-700"
                              : "bg-teal-100 text-teal-700"
                          }`}
                        >
                          {builderQuality.warnings.length > 0 ? "!" : <Check size={18} />}
                        </span>

                        <div className="min-w-0">
                          <p className="truncate text-sm font-black text-slate-950">
                            {builderStats.totalDays} giorni · {builderStats.totalExercises} esercizi · {builder.duration_weeks || 4} settimane
                          </p>
                          <p className="mt-0.5 text-xs font-bold text-slate-500">
                            {builderQuality.warnings.length > 0
                              ? builderQuality.warnings[0]
                              : builderQuality.statusText}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                        <Button
                          type="button"
                          onClick={addWorkoutDay}
                          className="w-full border border-slate-200 bg-white px-4 py-2.5 text-slate-900 sm:w-auto"
                        >
                          <Plus size={15} className="mr-2" />
                          Giorno
                        </Button>

                        <Button
                          type="button"
                          onClick={openBuilderClientPreview}
                          className="w-full border border-slate-300 bg-white px-4 py-2.5 text-slate-900 sm:w-auto"
                        >
                          Anteprima
                        </Button>

                        <Button
                          type="submit"
                          disabled={savingPlan || builderQuality.warnings.length > 0}
                          className="w-full bg-[#07111f] px-5 py-2.5 text-white sm:w-auto"
                        >
                          {savingPlan
                            ? "Salvataggio..."
                            : editingProgramId
                            ? "Aggiorna programma"
                            : "Salva bozza"}
                        </Button>
                      </div>
                    </div>
                  </Card>
                </form>
              )}

              {programPanel === "templates" && (
                <TemplatesPanel
                  templates={templates}
                  savingTemplate={savingTemplate}
                  deletingTemplateId={deletingTemplateId}
                  onSaveTemplate={saveBuilderAsTemplate}
                  onUseTemplate={useTemplateInBuilder}
                  onDeleteTemplate={deleteTemplate}
                />
              )}

              {programPanel === "saved" && (
                <PlansList
                  plans={plans}
                  selectedClient={selectedClient}
                  onDeleteProgram={deleteProgram}
                  deletingProgramId={deletingProgramId}
                  onUpdateProgramStatus={updateProgramStatus}
                  updatingProgramId={updatingProgramId}
                  onDuplicateProgram={duplicateProgramToBuilder}
                  onEditProgram={editProgramInBuilder}
                  onPreviewProgram={openSavedProgramClientPreview}
                />
              )}
            </div>
          )}
          {activeTab === "update" && (
            <CoachMonitorPanel
              selectedClient={selectedClient}
              checkins={checkins}
              sessions={sessions}
              logs={logs}
              plans={plans}
              photos={photos}
              openStorageFile={openStorageFile}
              openWorkoutSessionId={pendingWorkoutSummarySessionId}
              onWorkoutSessionOpened={() => setPendingWorkoutSummarySessionId("")}
            />
          )}

          {activeTab === "update" && (
            <div className="space-y-5">
              <div className="grid gap-3 md:grid-cols-3">
                <Card className="p-4">
                  <p className="text-[11px] font-black uppercase tracking-[0.25em] text-slate-400">
                    Cliente attivo
                  </p>
                  <p className="mt-2 truncate text-xl font-black text-slate-950">
                    {selectedClient ? fullName(selectedClient) : "Nessun cliente"}
                  </p>
                  <p className="mt-1 text-xs font-bold text-slate-500">
                    Misure visibili solo lato professionista.
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-[11px] font-black uppercase tracking-[0.25em] text-slate-400">
                    Storico
                  </p>
                  <p className="mt-2 text-xl font-black text-slate-950">
                    {measurements.length}
                  </p>
                  <p className="mt-1 text-xs font-bold text-slate-500">
                    misurazioni registrate
                  </p>
                </Card>

                <Card className="p-4">
                  <p className="text-[11px] font-black uppercase tracking-[0.25em] text-slate-400">
                    Ultimo peso
                  </p>
                  <p className="mt-2 text-xl font-black text-slate-950">
                    {measurements[0]?.weight_kg ? `${measurements[0].weight_kg} kg` : "—"}
                  </p>
                  <p className="mt-1 text-xs font-bold text-slate-500">
                    {measurements[0]?.measurement_date || "Nessun dato recente"}
                  </p>
                </Card>
              </div>

              <div className="grid gap-5 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
                <Card className="overflow-hidden">
                  <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
                    <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                      Nuova misurazione
                    </p>
                    <h2 className="mt-1 text-xl font-black text-slate-950">
                      Dati corporei e circonferenze
                    </h2>
                    <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                      Compila solo i valori disponibili. I campi vuoti vengono salvati come non presenti.
                    </p>
                  </div>

                  {!selectedClient ? (
                    <div className="p-5">
                      <Empty
                        title="Seleziona un cliente"
                        text="Prima scegli un cliente dalla sidebar o dalla sezione Clienti."
                      />
                    </div>
                  ) : (
                    <form onSubmit={saveMeasurement} className="grid gap-5 p-5">
                      <div className="rounded-[1.4rem] border border-slate-200 bg-white p-4">
                        <div className="mb-4 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-black text-slate-950">
                              Composizione
                            </p>
                            <p className="mt-1 text-xs font-bold text-slate-500">
                              Data, peso, massa grassa e massa magra.
                            </p>
                          </div>
                          <Pill className="bg-teal-50 text-teal-700">
                            Base
                          </Pill>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <Label title="Data misurazione">
                            <Input
                              type="date"
                              value={measurementForm.measurement_date}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  measurement_date: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Peso kg">
                            <Input
                              type="number"
                              value={measurementForm.weight_kg}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  weight_kg: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Body fat %">
                            <Input
                              type="number"
                              value={measurementForm.body_fat_percentage}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  body_fat_percentage: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Massa magra kg">
                            <Input
                              type="number"
                              value={measurementForm.lean_mass_kg}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  lean_mass_kg: event.target.value
                                })
                              }
                            />
                          </Label>
                        </div>
                      </div>

                      <div className="rounded-[1.4rem] border border-slate-200 bg-slate-50 p-4">
                        <div className="mb-4 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-black text-slate-950">
                              Circonferenze
                            </p>
                            <p className="mt-1 text-xs font-bold text-slate-500">
                              Vita, fianchi, arti e distretti principali.
                            </p>
                          </div>
                          <Pill className="bg-white text-slate-700">
                            cm
                          </Pill>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                          <Label title="Vita cm">
                            <Input
                              type="number"
                              value={measurementForm.waist_cm}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  waist_cm: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Fianchi cm">
                            <Input
                              type="number"
                              value={measurementForm.hips_cm}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  hips_cm: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Petto cm">
                            <Input
                              type="number"
                              value={measurementForm.chest_cm}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  chest_cm: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Addome cm">
                            <Input
                              type="number"
                              value={measurementForm.abdomen_cm}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  abdomen_cm: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Braccio dx cm">
                            <Input
                              type="number"
                              value={measurementForm.right_arm_cm}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  right_arm_cm: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Braccio sx cm">
                            <Input
                              type="number"
                              value={measurementForm.left_arm_cm}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  left_arm_cm: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Coscia dx cm">
                            <Input
                              type="number"
                              value={measurementForm.right_thigh_cm}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  right_thigh_cm: event.target.value
                                })
                              }
                            />
                          </Label>

                          <Label title="Coscia sx cm">
                            <Input
                              type="number"
                              value={measurementForm.left_thigh_cm}
                              onChange={(event) =>
                                setMeasurementForm({
                                  ...measurementForm,
                                  left_thigh_cm: event.target.value
                                })
                              }
                            />
                          </Label>
                        </div>
                      </div>

                      <Label title="Note misurazione">
                        <Textarea
                          placeholder="Es. condizioni del check, orario, ciclo, ritenzione, percezione visiva, indicazioni per il prossimo controllo..."
                          value={measurementForm.notes}
                          onChange={(event) =>
                            setMeasurementForm({
                              ...measurementForm,
                              notes: event.target.value
                            })
                          }
                        />
                      </Label>

                      <Button type="submit" className="w-full bg-[#07111f] text-white">
                        <Save size={16} className="mr-2" />
                        Salva misurazione
                      </Button>
                    </form>
                  )}
                </Card>

                <Card className="overflow-hidden">
                  <div className="border-b border-slate-200 bg-white px-5 py-4">
                    <p className="text-[11px] font-black uppercase tracking-[0.25em] text-slate-400">
                      Storico misure
                    </p>
                    <h2 className="mt-1 text-xl font-black text-slate-950">
                      Progressi registrati
                    </h2>
                    <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                      Ultime misurazioni salvate per il cliente selezionato.
                    </p>
                  </div>

                  <div className="space-y-3 p-5">
                    {measurements.length > 0 && (
                      <div className="rounded-[1.4rem] border border-teal-100 bg-teal-50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-[11px] font-black uppercase tracking-[0.22em] text-teal-700">
                              Ultima rilevazione
                            </p>
                            <p className="mt-1 text-lg font-black text-slate-950">
                              {measurements[0].measurement_date}
                            </p>
                          </div>
                          <Pill className="bg-white text-teal-700">
                            {measurements[0].weight_kg ? `${measurements[0].weight_kg} kg` : "Peso —"}
                          </Pill>
                        </div>

                        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-2xl bg-white p-3">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              BF
                            </p>
                            <p className="mt-1 text-sm font-black text-slate-950">
                              {measurements[0].body_fat_percentage || "—"}%
                            </p>
                          </div>
                          <div className="rounded-2xl bg-white p-3">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Magra
                            </p>
                            <p className="mt-1 text-sm font-black text-slate-950">
                              {measurements[0].lean_mass_kg || "—"} kg
                            </p>
                          </div>
                          <div className="rounded-2xl bg-white p-3">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Vita
                            </p>
                            <p className="mt-1 text-sm font-black text-slate-950">
                              {measurements[0].waist_cm || "—"} cm
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {measurements.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-[1.4rem] border border-slate-200 bg-white p-4 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-black text-slate-950">
                              {item.measurement_date}
                            </p>
                            <p className="mt-1 text-xs font-bold text-slate-500">
                              Peso {item.weight_kg || "—"} kg · BF {item.body_fat_percentage || "—"}% · Massa magra {item.lean_mass_kg || "—"} kg
                            </p>
                          </div>
                          <Pill className="bg-slate-100 text-slate-700">
                            Check misure
                          </Pill>
                        </div>

                        <div className="mt-3 grid gap-2 text-xs font-bold text-slate-600 sm:grid-cols-2">
                          <p className="rounded-2xl bg-slate-50 px-3 py-2">
                            Vita {item.waist_cm || "—"} cm · Fianchi {item.hips_cm || "—"} cm
                          </p>
                          <p className="rounded-2xl bg-slate-50 px-3 py-2">
                            Petto {item.chest_cm || "—"} cm · Addome {item.abdomen_cm || "—"} cm
                          </p>
                          <p className="rounded-2xl bg-slate-50 px-3 py-2">
                            Braccia dx/sx {item.right_arm_cm || "—"}/{item.left_arm_cm || "—"} cm
                          </p>
                          <p className="rounded-2xl bg-slate-50 px-3 py-2">
                            Cosce dx/sx {item.right_thigh_cm || "—"}/{item.left_thigh_cm || "—"} cm
                          </p>
                        </div>

                        {item.notes && (
                          <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-xs font-bold leading-5 text-amber-800">
                            {item.notes}
                          </p>
                        )}
                      </div>
                    ))}

                    {measurements.length === 0 && (
                      <Empty
                        title="Nessuna misurazione"
                        text="Inserisci la prima misurazione del cliente selezionato."
                      />
                    )}
                  </div>
                </Card>
              </div>
            </div>
          )}

          {activeTab === "diets" && (
            <div className="space-y-5">
              <DietPdfFullscreenModal
                open={dietFullscreenOpen}
                title={dietDisplayTitle(previewDietForModal)}
                fileName={previewDietForModal?.file_name || "PDF dieta"}
                preview={dietPreview}
                onClose={() => setDietFullscreenOpen(false)}
                onOpenExternal={() => {
                  if (previewDietForModal?.file_path) {
                    downloadDietPdf(previewDietForModal);
                  }
                }}
              />

              <Card className="overflow-hidden border-slate-200">
                <div className="bg-[#07111f] p-5 text-white md:p-6">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-300">
                        Diete PDF
                      </p>
                      <h2 className="mt-2 text-2xl font-black tracking-tight md:text-3xl">
                        Piano alimentare cliente
                      </h2>
                      <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-slate-300">
                        Gestisci il piano alimentare attivo: carica, controlla, pubblica o rimuovi.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center sm:min-w-[420px]">
                      <div className="rounded-2xl bg-white/10 p-3">
                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                          Cliente
                        </p>
                        <p className="mt-1 truncate text-sm font-black text-white">
                          {selectedClient ? fullName(selectedClient) : "—"}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white/10 p-3">
                        <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                          Diete
                        </p>
                        <p className="mt-1 text-sm font-black text-white">
                          {diets.length}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-teal-300 p-3 text-slate-950">
                        <p className="text-[10px] font-black uppercase tracking-wider opacity-70">
                          Pubblicata
                        </p>
                        <p className="mt-1 truncate text-sm font-black">
                          {publishedDietForSelectedClient ? dietTypeLabel(publishedDietForSelectedClient.diet_type) : "Nessuna"}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>

              <TmfitPdfComposer
                client={selectedClient}
                supabase={supabase}
                professionalId={session?.user?.id}
                supplements={clientSupplements}
                latestMeasurement={measurements[0] || null}
                onGeneratedFile={(file, settings) => {
                  setDietFile(file);
                  setDietForm((current) => ({
                    ...current,
                    title: `PAP ${fullName(selectedClient)}`,
                    diet_type: "daily_pdf",
                    calorie_target: settings?.calorie_target || "",
                    summary: [
                      settings?.meals_count ? `${settings.meals_count} pasti` : "",
                      settings?.objective || ""
                    ]
                      .filter(Boolean)
                      .join(" · "),
                    notes: "PDF completo generato dal compositore TMFIT."
                  }));
                }}
              />

              <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                <Card className="overflow-hidden">
                  <div className="border-b border-slate-200 bg-white px-5 py-4">
                    <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                      Pubblicazione in app
                    </p>
                    <h3 className="mt-1 text-xl font-black text-slate-950">
                      PDF finale del cliente
                    </h3>
                    <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                      Dopo “Genera PDF completo” il file viene già selezionato qui. Puoi caricarlo come bozza e pubblicarlo nell’app solo quando vuoi. In alternativa puoi scegliere manualmente un PDF già pronto.
                    </p>
                  </div>

                  <form onSubmit={uploadDiet} className="space-y-3 p-5">
                    {!selectedClient && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-bold leading-6 text-amber-800">
                        Seleziona un cliente prima di caricare una dieta.
                      </div>
                    )}

                    <Label title="Titolo piano">
                      <Input
                        placeholder="Es. Piano alimentare 5 settimane"
                        value={dietForm.title}
                        onChange={(event) =>
                          setDietForm({
                            ...dietForm,
                            title: event.target.value
                          })
                        }
                      />
                    </Label>

                    <div className="grid gap-3 md:grid-cols-2">
                      <Label title="Formato dieta">
                        <Select
                          value={dietForm.diet_type}
                          onChange={(event) =>
                            setDietForm({
                              ...dietForm,
                              diet_type: event.target.value
                            })
                          }
                        >
                          {DIET_TYPE_OPTIONS.filter((item) => item.value !== "file").map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                            </option>
                          ))}
                        </Select>

                      </Label>

                      <Label title="Target kcal / nota calorie">
                        <Input
                          placeholder="Es. 2200 ON / 1950 OFF"
                          value={dietForm.calorie_target}
                          onChange={(event) =>
                            setDietForm({
                              ...dietForm,
                              calorie_target: event.target.value
                            })
                          }
                        />
                      </Label>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <Label title="Data inizio">
                        <Input
                          type="date"
                          value={dietForm.start_date}
                          onChange={(event) =>
                            setDietForm({
                              ...dietForm,
                              start_date: event.target.value
                            })
                          }
                        />
                      </Label>

                      <Label title="Data fine">
                        <Input
                          type="date"
                          value={dietForm.end_date}
                          onChange={(event) =>
                            setDietForm({
                              ...dietForm,
                              end_date: event.target.value
                            })
                          }
                        />
                      </Label>
                    </div>

                    <Label title="Riepilogo visibile in app">
                      <Textarea
                        placeholder="Es. 4 pasti giornalieri, ricomposizione corporea, pasto libero 1 volta a settimana."
                        value={dietForm.summary}
                        onChange={(event) =>
                          setDietForm({
                            ...dietForm,
                            summary: event.target.value
                          })
                        }
                      />
                    </Label>

                    <Label title="PDF dieta">
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        onChange={(event) =>
                          setDietFile(event.target.files?.[0] || null)
                        }
                        className="w-full rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-sm font-black text-slate-700 file:mr-4 file:rounded-xl file:border-0 file:bg-[#07111f] file:px-4 file:py-2 file:text-xs file:font-black file:text-white"
                      />
                    </Label>

                    {dietFile && (
                      <div className="rounded-2xl border border-teal-100 bg-teal-50 p-4">
                        <p className="text-xs font-black uppercase tracking-[0.2em] text-teal-700">
                          File selezionato
                        </p>
                        <p className="mt-1 truncate text-sm font-black text-slate-950">
                          {dietFile.name}
                        </p>

                      </div>
                    )}


                    <Label title="Note coach">
                      <Textarea
                        placeholder="Indicazioni aggiuntive, integrazione, sostituzioni o messaggi per il cliente."
                        value={dietForm.notes}
                        onChange={(event) =>
                          setDietForm({
                            ...dietForm,
                            notes: event.target.value
                          })
                        }
                      />
                    </Label>

                    <Button
                      type="submit"
                      disabled={!selectedClient || !dietFile || extractingDietPdf}
                      className="w-full bg-[#07111f] text-white hover:bg-slate-800"
                    >
                      <Upload size={17} className="mr-2" />
                      {extractingDietPdf ? "Lettura PDF in corso..." : "Carica bozza dieta"}
                    </Button>
                  </form>
                </Card>

                <div className="space-y-5">
                  <Card className="overflow-hidden">
                    <div className="border-b border-slate-200 bg-white px-5 py-4">
                      <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                        Controllo dieta
                      </p>
                      <h3 className="mt-1 text-xl font-black text-slate-950">
                        Bozza e pubblicazione
                      </h3>
                    </div>

                    <div className="p-5">
                      {activeDietForSelectedClient ? (
                        <div className="rounded-[1.6rem] border border-[#07111f] bg-slate-50 p-5">
                          <div className="flex flex-col gap-5">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <Pill className={dietStatusPillClass(activeDietForSelectedClient)}>
                                  {dietStatusLabel(activeDietForSelectedClient)}
                                </Pill>
                                <Pill className="bg-teal-100 text-teal-700">
                                  {dietTypeLabel(activeDietForSelectedClient.diet_type)}
                                </Pill>
                                {dietIsPdf(activeDietForSelectedClient) && (
                                  <Pill className="bg-white text-slate-700">PDF</Pill>
                                )}
                              </div>

                              <h4 className="mt-3 text-2xl font-black leading-tight text-slate-950">
                                {dietDisplayTitle(activeDietForSelectedClient)}
                              </h4>
                              <p className="mt-1 text-sm font-bold text-slate-500">
                                {dietPeriodLabel(activeDietForSelectedClient)}
                              </p>

                              <p className="mt-3 text-sm font-bold leading-6 text-slate-500">
                                {isDietPublished(activeDietForSelectedClient)
                                  ? "Piano pubblicato e visibile al cliente."
                                  : "Bozza non visibile al cliente."}
                              </p>

                              <div className="mt-4 overflow-hidden rounded-[1.6rem] border border-slate-200 bg-white">
                                <div className="border-b border-slate-200 px-4 py-3">
                                  <p className="text-[10px] font-black uppercase tracking-[0.22em] text-teal-700">
                                    Anteprima cliente
                                  </p>
                                  <p className="mt-1 text-sm font-black text-slate-950">
                                    Pasti in app
                                  </p>
                                </div>
                                <div className="p-3">
                                  <DietExtractedPlan diet={activeDietForSelectedClient} />
                                </div>
                              </div>
                            </div>

                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                              <Button
                                onClick={() => previewDietInApp(activeDietForSelectedClient)}
                                className="bg-teal-300 text-slate-950 hover:bg-teal-200"
                              >
                                Anteprima PDF
                              </Button>
                              <Button
                                onClick={() => openDietFullscreen(activeDietForSelectedClient)}
                                className="bg-[#07111f] text-white"
                              >
Apri PDF
                              </Button>
                              <Button
                                onClick={() => analyzeDietPdfToCards(activeDietForSelectedClient)}
                                disabled={analyzingDietId === String(activeDietForSelectedClient.id)}
                                className="border border-teal-200 bg-white text-teal-700"
                              >
                                {analyzingDietId === String(activeDietForSelectedClient.id)
                                  ? "Analisi..."
                                  : dietExtractedInfo(activeDietForSelectedClient)
                                  ? "Rigenera card"
                                  : "Genera card"}
                              </Button>
                              <Button
                                onClick={() => openDietCardsEditor(activeDietForSelectedClient)}
                                disabled={!dietExtractedInfo(activeDietForSelectedClient)}
                                className="border border-slate-200 bg-white text-slate-950"
                              >
                                Modifica card
                              </Button>
                              <Button
                                onClick={() =>
                                  downloadDietPdf(activeDietForSelectedClient)
                                }
                                className="border border-slate-200 bg-white text-slate-950"
                              >
                                Scarica PDF
                              </Button>
                              {!isDietPublished(activeDietForSelectedClient) && (
                                <Button
                                  onClick={() => activateDietPlan(activeDietForSelectedClient)}
                                  disabled={updatingDietId === String(activeDietForSelectedClient.id)}
                                  className="bg-[#07111f] text-white"
                                >
                                  {updatingDietId === String(activeDietForSelectedClient.id)
                                    ? "Pubblicazione..."
                                    : "Pubblica"}
                                </Button>
                              )}
                              <Button
                                onClick={() => removeDietPlan(activeDietForSelectedClient)}
                                disabled={updatingDietId === String(activeDietForSelectedClient.id)}
                                className="border border-red-200 bg-red-50 text-red-700"
                              >
                                {updatingDietId === String(activeDietForSelectedClient.id) ? "Rimozione..." : "Rimuovi piano"}
                              </Button>
                            </div>

                            {editingDietCardsId === String(activeDietForSelectedClient.id) && (
                              <DietManualCardsEditor
                                draft={editingDietCardsDraft}
                                onChange={setEditingDietCardsDraft}
                                onSave={() => saveDietCardsEditor(activeDietForSelectedClient)}
                                onCancel={cancelDietCardsEditor}
                                saving={savingDietCards}
                              />
                            )}
                          </div>
                        </div>
                      ) : (
                        <Empty
                          title="Nessuna dieta in lavorazione"
                          text={diets.length > 0 ? "Hai diete nello storico, ma nessuna bozza o dieta pubblicata per questo cliente." : "Carica un PDF SIFA: resterà in bozza finché non lo pubblichi al cliente."}
                        />
                      )}
                    </div>
                  </Card>

                  <Card className="overflow-hidden">
                    <div className="border-b border-slate-200 bg-white px-5 py-4">
                      <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                        Viewer integrato
                      </p>
                      <h3 className="mt-1 text-xl font-black text-slate-950">
                        PDF dentro TMFIT
                      </h3>
                    </div>

                    <div className="p-5">
                      {dietPreview.loading && (
                        <div className="grid min-h-[280px] place-items-center rounded-[1.6rem] border border-slate-200 bg-slate-50 text-sm font-black text-slate-500">
                          Preparazione anteprima PDF...
                        </div>
                      )}

                      {!dietPreview.loading && dietPreview.error && (
                        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
                          {dietPreview.error}
                        </div>
                      )}

                      {!dietPreview.loading && dietPreview.url && (
                        <DietPdfInlineViewer
                          url={dietPreview.url}
                          title={previewDietForModal?.file_name || "Anteprima PDF dieta"}
                          onOpenFull={() => setDietFullscreenOpen(true)}
                          onOpenExternal={() => {
                            if (previewDietForModal?.file_path) {
                              downloadDietPdf(previewDietForModal);
                            }
                          }}
                        />
                      )}

                      {!dietPreview.loading && !dietPreview.url && !dietPreview.error && (
                        <div className="rounded-[1.6rem] border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                          <FileText className="mx-auto text-slate-400" />
                          <p className="mt-3 font-black text-slate-950">
                            Seleziona “Visualizza in app” su una dieta.
                          </p>
                          <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                            Il PDF verrà aperto qui, senza uscire dalla piattaforma.
                          </p>
                        </div>
                      )}
                    </div>
                  </Card>
                </div>
              </div>

              <Card className="overflow-hidden">
                <div className="border-b border-slate-200 bg-white px-5 py-4">
                  <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                    Storico
                  </p>
                  <h3 className="mt-1 text-xl font-black text-slate-950">
                    Diete caricate
                  </h3>
                  <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                    Gestisci bozze, piani pubblicati e vecchi PDF caricati.
                  </p>
                </div>

                <div className="grid gap-3 p-4">
                  {diets.map((diet, index) => (
                    <div
                      key={diet.id}
                      className={`rounded-[1.25rem] border p-3 shadow-sm ${
                        isDietPublished(diet)
                          ? "border-teal-200 bg-teal-50"
                          : isDietDraft(diet)
                          ? "border-amber-200 bg-amber-50"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="flex flex-col gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-black text-slate-950">
                              {dietDisplayTitle(diet)}
                            </p>
                            <Pill className={dietStatusPillClass(diet)}>
                              {dietStatusLabel(diet)}
                            </Pill>
                          </div>
                          <p className="mt-1 truncate text-sm font-semibold text-slate-500">
                            {diet.file_name || "PDF dieta"}
                          </p>
                          <p className="mt-1 text-xs font-black uppercase tracking-[0.12em] text-slate-400">
                            Caricata il {formatAdminUploadDate(diet.created_at)}
                          </p>
                          <p className="mt-1 text-xs font-bold text-slate-400">
                            {dietTypeLabel(diet.diet_type)} · {dietStructuredInfo(diet).calorieTarget || dietPeriodLabel(diet)}
                          </p>
                        </div>

                        <div className="flex w-full flex-wrap gap-2 [&_button]:min-h-9 [&_button]:px-3 [&_button]:py-2 [&_button]:text-xs">
                          <Button
                            onClick={() => previewDietInApp(diet)}
                            className="bg-teal-300 px-3 py-2 text-xs text-slate-950"
                          >
PDF
                          </Button>
                          <Button
                            onClick={() => analyzeDietPdfToCards(diet)}
                            disabled={analyzingDietId === String(diet.id)}
                            className="border border-teal-200 bg-white px-3 py-2 text-xs text-teal-700"
                          >
                            {analyzingDietId === String(diet.id)
                              ? "Analisi"
                              : dietExtractedInfo(diet)
                              ? "Rigenera"
                              : "Card"}
                          </Button>
                          <Button
                            onClick={() => openDietCardsEditor(diet)}
                            disabled={!dietExtractedInfo(diet)}
                            className="border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
                          >
                            Modifica
                          </Button>
                          <Button
                            onClick={() =>
                              downloadDietPdf(diet)
                            }
                            className="bg-[#07111f] px-3 py-2 text-xs text-white"
                          >
                            Scarica
                          </Button>
                          {isDietPublished(diet) ? (
                            <Button
                              onClick={() => removeDietPlan(diet)}
                              disabled={updatingDietId === String(diet.id)}
                              className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                            >
                              {updatingDietId === String(diet.id) ? "..." : "Rimuovi"}
                            </Button>
                          ) : (
                            <Button
                              onClick={() => activateDietPlan(diet)}
                              disabled={updatingDietId === String(diet.id)}
                              className="border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-700"
                            >
                              {updatingDietId === String(diet.id) ? "..." : "Pubblica"}
                            </Button>
                          )}
                          <Button
                            onClick={() => deleteDietFromHistory(diet)}
                            disabled={deletingDietId === String(diet.id)}
                            className="border border-red-200 bg-white px-3 py-2 text-xs text-red-700"
                          >
                            <Trash2 size={13} className="mr-1" />
                            {deletingDietId === String(diet.id) ? "..." : "Elimina"}
                          </Button>
                        </div>
                      </div>

                      {editingDietCardsId === String(diet.id) && (
                        <div className="mt-4">
                          <DietManualCardsEditor
                            draft={editingDietCardsDraft}
                            onChange={setEditingDietCardsDraft}
                            onSave={() => saveDietCardsEditor(diet)}
                            onCancel={cancelDietCardsEditor}
                            saving={savingDietCards}
                          />
                        </div>
                      )}
                    </div>
                  ))}

                  {diets.length === 0 && (
                    <div className="lg:col-span-2">
                      <Empty
                        title="Nessuna dieta"
                        text="Carica il primo PDF dieta per il cliente selezionato."
                      />
                    </div>
                  )}
                </div>
              </Card>
            </div>
          )}

        {activeTab === "posts" && (
            <div className="space-y-5">
              <div className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-sm">
                <div className="bg-[#07111f] p-5 text-white md:p-6">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div>
                      <p className="text-[11px] font-black uppercase tracking-[0.28em] text-teal-300">
                        Comunicazioni
                      </p>

                      <h2 className="mt-2 text-2xl font-black tracking-tight md:text-3xl">
                        Bacheca coach
                      </h2>

                      <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-slate-300">
                        Pubblica aggiornamenti, promemoria o comunicazioni per tutti i clienti oppure solo per il cliente selezionato.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center sm:min-w-[360px]">
                      <div className="rounded-2xl bg-white/10 px-3 py-3">
                        <p className="text-lg font-black text-white">{posts.length}</p>
                        <p className="mt-1 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                          Totali
                        </p>
                      </div>

                      <div className="rounded-2xl bg-white/10 px-3 py-3">
                        <p className="text-lg font-black text-white">
                          {posts.filter((post) => post.is_pinned).length}
                        </p>
                        <p className="mt-1 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                          Fissati
                        </p>
                      </div>

                      <div className="rounded-2xl bg-teal-300 px-3 py-3 text-slate-950">
                        <p className="text-lg font-black">
                          {posts.filter((post) => !post.client_id).length}
                        </p>
                        <p className="mt-1 text-[10px] font-black uppercase tracking-[0.18em]">
                          Globali
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-5 xl:grid-cols-[0.92fr_1.08fr]">
                <Card className="overflow-hidden">
                  <div className="border-b border-slate-200 bg-slate-50 p-5">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-[11px] font-black uppercase tracking-[0.24em] text-slate-400">
                          Nuovo post
                        </p>

                        <h3 className="mt-1 text-xl font-black text-slate-950">
                          Nuovo messaggio bacheca
                        </h3>

                        <p className="mt-2 text-sm font-semibold leading-6 text-slate-500">
                          Scrivi un messaggio breve, chiaro e leggibile anche da mobile.
                        </p>
                      </div>

                      <div className="hidden rounded-2xl bg-white px-3 py-2 text-center shadow-sm sm:block">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                          Target
                        </p>
                        <p className="mt-1 text-xs font-black text-slate-800">
                          {postForm.client_scope === "all" ? "Tutti" : selectedClient ? fullName(selectedClient) : "Cliente"}
                        </p>
                      </div>
                    </div>
                  </div>

                  <form onSubmit={savePost} className="space-y-4 p-5">
                    <Label title="Titolo comunicazione">
                      <Input
                        required
                        placeholder="Es. Aggiornamento dieta, check-in, promemoria"
                        value={postForm.title}
                        onChange={(event) =>
                          setPostForm({
                            ...postForm,
                            title: event.target.value
                          })
                        }
                      />
                    </Label>

                    <div className="grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
                      <Label title="Destinatari">
                        <Select
                          value={postForm.client_scope}
                          onChange={(event) =>
                            setPostForm({
                              ...postForm,
                              client_scope: event.target.value
                            })
                          }
                        >
                          <option value="selected">Solo cliente selezionato</option>
                          <option value="all">Tutti i clienti</option>
                        </Select>
                      </Label>

                      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                          Cliente selezionato
                        </p>
                        <p className="mt-1 max-w-[220px] truncate text-sm font-black text-slate-800">
                          {selectedClient ? fullName(selectedClient) : "Nessun cliente"}
                        </p>
                      </div>
                    </div>

                    <Label title="Testo messaggio">
                      <Textarea
                        placeholder="Scrivi il messaggio che il cliente vedrà nella sua area Bacheca."
                        value={postForm.body}
                        onChange={(event) =>
                          setPostForm({
                            ...postForm,
                            body: event.target.value
                          })
                        }
                        className="min-h-40"
                      />
                    </Label>

                    <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <input
                        type="checkbox"
                        checked={postForm.is_pinned}
                        onChange={(event) =>
                          setPostForm({
                            ...postForm,
                            is_pinned: event.target.checked
                          })
                        }
                        className="mt-1"
                      />
                      <span>
                        <span className="block text-sm font-black text-slate-800">
                          Messaggio fissato
                        </span>
                        <span className="mt-1 block text-xs font-semibold leading-5 text-slate-500">
                          Utile per comunicazioni importanti che devono restare in evidenza nella bacheca cliente.
                        </span>
                      </span>
                    </label>

                    <Button type="submit" className="w-full bg-[#07111f] text-white hover:bg-slate-800">
                      <Megaphone size={17} className="mr-2" />
                      Pubblica messaggio
                    </Button>
                  </form>
                </Card>

                <Card className="overflow-hidden">
                  <div className="border-b border-slate-200 bg-white p-5">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-[11px] font-black uppercase tracking-[0.24em] text-slate-400">
                          Storico
                        </p>

                        <h3 className="mt-1 text-xl font-black text-slate-950">
                          Messaggi pubblicati
                        </h3>
                      </div>

                      <Pill className="bg-slate-100 text-slate-700">
                        {posts.length} messaggi
                      </Pill>
                    </div>
                  </div>

                  <div className="space-y-3 p-5">
                    {posts.map((post) => (
                      <article
                        key={post.id}
                        className={`rounded-[1.35rem] border p-4 transition ${
                          post.is_pinned
                            ? "border-teal-200 bg-teal-50"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-base font-black text-slate-950">
                                {post.title}
                              </h4>

                              {post.is_pinned && (
                                <Pill className="bg-teal-300 text-slate-950">
                                  Fissato
                                </Pill>
                              )}
                            </div>

                            <p className="mt-2 whitespace-pre-line text-sm font-semibold leading-6 text-slate-600">
                              {post.body || "Nessun testo inserito."}
                            </p>
                          </div>

                          <div className="shrink-0 rounded-2xl bg-slate-100 px-3 py-2 text-left sm:text-right">
                            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                              Visibilità
                            </p>
                            <p className="mt-1 text-xs font-black text-slate-700">
                              {post.client_id ? "Cliente specifico" : "Tutti i clienti"}
                            </p>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-400">
                          <span>
                            {post.created_at
                              ? new Intl.DateTimeFormat("it-IT", {
                                  day: "2-digit",
                                  month: "2-digit",
                                  year: "numeric"
                                }).format(new Date(post.created_at))
                              : "Data non disponibile"}
                          </span>
                          <span>•</span>
                          <span>{post.client_id ? "Messaggio mirato" : "Messaggio globale"}</span>
                        </div>
                      </article>
                    ))}

                    {posts.length === 0 && (
                      <Empty
                        title="Nessun messaggio"
                        text="Pubblica il primo messaggio per iniziare a usare la bacheca clienti."
                      />
                    )}
                  </div>
                </Card>
              </div>
            </div>
          )}

        </section>
            </main>

      <AppFooter role="coach" />
    </div>
  );
}
function CoachControlCenter({
  clients,
  coachData,
  loading,
  onOpenClient,
  onRefresh
}) {
  const plans = coachData?.plans || [];
  const diets = coachData?.diets || [];
  const checkins = coachData?.checkins || [];
  const photos = coachData?.photos || [];
  const sessions = coachData?.sessions || [];

  function sameClient(row, client) {
    return String(row.client_id) === String(client.id);
  }

  function latestForClient(rows, client, dateKeys = ["created_at"]) {
    const filtered = rows.filter((row) => sameClient(row, client));

    return filtered.sort((a, b) => {
      const left = getDateValue(a, dateKeys);
      const right = getDateValue(b, dateKeys);

      return new Date(right || 0).getTime() - new Date(left || 0).getTime();
    })[0];
  }

  function getDateValue(row, keys) {
    for (const key of keys) {
      if (row?.[key]) return row[key];
    }

    return null;
  }

  function daysSince(value) {
    if (!value) return null;

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;

    const diff = Date.now() - date.getTime();
    return Math.floor(diff / (1000 * 60 * 60 * 24));
  }

  function isActivePlan(plan) {
    return isProgramPublished(plan);
  }

  const activePlanClientIds = new Set(
    plans.filter(isActivePlan).map((plan) => String(plan.client_id))
  );

  const dietClientIds = new Set(diets.map((diet) => String(diet.client_id)));

  const clientsWithoutPlan = clients.filter(
    (client) => !activePlanClientIds.has(String(client.id))
  );

  const clientsWithoutDiet = clients.filter(
    (client) => !dietClientIds.has(String(client.id))
  );

  const staleCheckinClients = clients.filter((client) => {
    const latest = latestForClient(checkins, client, [
      "checkin_date",
      "created_at"
    ]);
    const days = daysSince(getDateValue(latest, ["checkin_date", "created_at"]));

    return days === null || days >= 7;
  });

  const stalePhotoClients = clients.filter((client) => {
    const latest = latestForClient(photos, client, ["photo_date", "created_at"]);
    const days = daysSince(getDateValue(latest, ["photo_date", "created_at"]));

    return days === null || days >= 30;
  });

  const inactiveWorkoutClients = clients.filter((client) => {
    const latest = latestForClient(sessions, client, [
      "session_date",
      "created_at"
    ]);
    const days = daysSince(getDateValue(latest, ["session_date", "created_at"]));

    return days === null || days >= 7;
  });

  const priorityItems = clients
    .flatMap((client) => {
      const items = [];

      const latestCheckin = latestForClient(checkins, client, [
        "checkin_date",
        "created_at"
      ]);
      const latestPhoto = latestForClient(photos, client, [
        "photo_date",
        "created_at"
      ]);
      const latestSession = latestForClient(sessions, client, [
        "session_date",
        "created_at"
      ]);

      const checkinDays = daysSince(
        getDateValue(latestCheckin, ["checkin_date", "created_at"])
      );
      const photoDays = daysSince(
        getDateValue(latestPhoto, ["photo_date", "created_at"])
      );
      const sessionDays = daysSince(
        getDateValue(latestSession, ["session_date", "created_at"])
      );

      if (!activePlanClientIds.has(String(client.id))) {
        items.push({
          client,
          level: "Alta",
          title: "Manca programma attivo",
          text: "Crea o assegna una scheda allenamento.",
          tab: "programs",
          score: 100
        });
      }

      if (!dietClientIds.has(String(client.id))) {
        items.push({
          client,
          level: "Media",
          title: "Manca dieta",
          text: "Carica o aggiorna il piano alimentare.",
          tab: "diets",
          score: 80
        });
      }

      if (checkinDays === null || checkinDays >= 7) {
        items.push({
          client,
          level: "Media",
          title:
            checkinDays === null
              ? "Nessun check-in"
              : `Check-in fermo da ${checkinDays} giorni`,
          text: "Da ricontattare o stimolare al check-in.",
          tab: "monitor",
          score: 70
        });
      }

      if (sessionDays === null || sessionDays >= 7) {
        items.push({
          client,
          level: "Media",
          title:
            sessionDays === null
              ? "Nessun allenamento registrato"
              : `Nessun allenamento da ${sessionDays} giorni`,
          text: "Controlla aderenza e completamento scheda.",
          tab: "programs",
          score: 60
        });
      }

      if (photoDays === null || photoDays >= 30) {
        items.push({
          client,
          level: "Bassa",
          title:
            photoDays === null
              ? "Nessuna foto progressi"
              : `Foto progressi ferma da ${photoDays} giorni`,
          text: "Utile per valutare il percorso visivamente.",
          tab: "monitor",
          score: 40
        });
      }

      return items;
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  const kpis = [
    {
      label: "Clienti",
      value: clients.length,
      icon: <Users size={18} />
    },
    {
      label: "Senza programma",
      value: clientsWithoutPlan.length,
      icon: <Dumbbell size={18} />
    },
    {
      label: "Senza dieta",
      value: clientsWithoutDiet.length,
      icon: <FileText size={18} />
    },
    {
      label: "Check-in da sollecitare",
      value: staleCheckinClients.length,
      icon: <ClipboardCheck size={18} />
    },
    {
      label: "Foto da aggiornare",
      value: stalePhotoClients.length,
      icon: <Camera size={18} />
    },
    {
      label: "Allenamenti fermi",
      value: inactiveWorkoutClients.length,
      icon: <Activity size={18} />
    }
  ];

  return (
    <Card className="overflow-hidden p-0">
      <div className="border-b border-slate-100 bg-[#07111f] p-5 text-white">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-300">
              Coach Control Center
            </p>

            <h2 className="mt-2 text-2xl font-black">
              Priorità operative
            </h2>

            <p className="mt-1 text-sm font-semibold text-slate-300">
              Una panoramica rapida per capire chi seguire, cosa manca e dove
              intervenire.
            </p>
          </div>

          <Button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="bg-white text-slate-950"
          >
            {loading ? "Aggiornamento..." : "Aggiorna dati"}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 p-4 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="rounded-3xl border border-slate-200 bg-slate-50 p-4"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-teal-700 shadow-sm">
              {item.icon}
            </div>

            <p className="text-3xl font-black text-slate-950">
              {item.value}
            </p>

            <p className="mt-1 text-[11px] font-black uppercase tracking-wide text-slate-400">
              {item.label}
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 border-t border-slate-100 p-4 lg:grid-cols-[1.2fr_.8fr]">
        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-lg font-black">Da fare oggi</h3>

            <Pill className="bg-teal-100 text-teal-700">
              {priorityItems.length} priorità
            </Pill>
          </div>

          <div className="space-y-2">
            {priorityItems.map((item, index) => (
              <div
                key={`${item.client.id}-${item.title}-${index}`}
                className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-black text-slate-950">
                      {fullName(item.client)}
                    </p>

                    <span
                      className={`rounded-full px-2 py-1 text-[10px] font-black uppercase ${
                        item.level === "Alta"
                          ? "bg-red-100 text-red-700"
                          : item.level === "Media"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {item.level}
                    </span>
                  </div>

                  <p className="mt-1 text-sm font-black text-slate-800">
                    {item.title}
                  </p>

                  <p className="mt-1 text-xs font-bold text-slate-500">
                    {item.text}
                  </p>
                </div>

                <Button
                  type="button"
                  onClick={() => onOpenClient(item.client.id, item.tab)}
                  className="shrink-0 bg-[#07111f] text-white"
                >
                  Apri
                </Button>
              </div>
            ))}

            {priorityItems.length === 0 && (
              <Empty
                title="Tutto sotto controllo"
                text="Non ci sono priorità operative evidenti sui clienti."
              />
            )}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
          <h3 className="text-lg font-black">Sistema coaching</h3>

          <div className="mt-4 space-y-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-teal-300 text-xs font-black text-slate-950">
                1
              </span>

              <div>
                <p className="text-sm font-black">Prima crea copertura</p>
                <p className="text-xs font-bold leading-5 text-slate-500">
                  Ogni cliente dovrebbe avere programma attivo, dieta o nota
                  alimentare e check-in periodico.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-teal-300 text-xs font-black text-slate-950">
                2
              </span>

              <div>
                <p className="text-sm font-black">Poi controlla aderenza</p>
                <p className="text-xs font-bold leading-5 text-slate-500">
                  Se non ci sono sessioni o check-in recenti, il cliente va
                  richiamato prima che molli.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-teal-300 text-xs font-black text-slate-950">
                3
              </span>

              <div>
                <p className="text-sm font-black">Infine monitora progressi</p>
                <p className="text-xs font-bold leading-5 text-slate-500">
                  Foto, misure, carichi e check-in sono quello che rende il
                  percorso professionale e dimostrabile.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
function BuilderWorkflowNav({ activeStep, onChange, quality }) {
  const steps = [
    {
      id: "setup",
      label: "Setup",
      text: "Titolo, obiettivo, durata"
    },
    {
      id: "workouts",
      label: "Allenamenti",
      text: "Giorni, esercizi, recuperi"
    },
    {
      id: "progressions",
      label: "Progressioni",
      text: "Solo dove serve"
    },
    {
      id: "summary",
      label: "Riepilogo",
      text: "Controllo qualità"
    }
  ];

  return (
    <Card className="p-4">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-700">
            Percorso guidato
          </p>
          <h3 className="mt-1 text-xl font-black text-slate-950">
            Crea la scheda senza effetto Excel
          </h3>
          <p className="mt-1 text-sm font-semibold text-slate-500">
            Segui gli step, controlla gli avvisi e salva solo quando la scheda è completa.
          </p>
        </div>

        <div className="rounded-3xl bg-slate-50 p-3 text-center">
          <p className="text-2xl font-black text-slate-950">{quality.score}/100</p>
          <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
            Qualità scheda
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-2 md:grid-cols-4">
        {steps.map((step, index) => (
          <button
            key={step.id}
            type="button"
            onClick={() => onChange(step.id)}
            className={`rounded-2xl border p-3 text-left transition ${
              activeStep === step.id
                ? "border-teal-300 bg-teal-50 shadow-sm"
                : "border-slate-200 bg-white hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${
                  activeStep === step.id
                    ? "bg-teal-300 text-slate-950"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {index + 1}
              </span>
              <p className="font-black text-slate-950">{step.label}</p>
            </div>
            <p className="mt-2 text-xs font-bold leading-5 text-slate-500">
              {step.text}
            </p>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-3 rounded-3xl bg-[#07111f] p-4 text-white md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-sm font-black">{quality.statusLabel}</p>
          <p className="mt-1 text-xs font-semibold text-slate-300">
            {quality.statusText}
          </p>
        </div>
        <Pill className={quality.statusClass}>{quality.statusLabel}</Pill>
      </div>
    </Card>
  );
}


function ClientProgramPreviewPanel({
  builder,
  selectedClient,
  editingProgramId = "",
  previewStatusText = "",
  previewContextText = ""
}) {
  const days = (builder.days || [])
    .map((day, dayIndex) => ({
      ...day,
      previewIndex: dayIndex,
      exercises: (day.exercises || []).filter((exercise) =>
        String(exercise.exercise_name || "").trim()
      )
    }))
    .filter((day) => day.exercises.length > 0);

  const totalExercises = days.reduce((sum, day) => sum + day.exercises.length, 0);
  const groupLabels = new Set(
    days.flatMap((day) =>
      day.exercises
        .map((exercise) => workoutGroupLabel(exercise))
        .filter(Boolean)
    )
  );
  const statusLabel = previewStatusText || (editingProgramId ? "Bozza in modifica · Cliente: no" : "Bozza non salvata · Cliente: no");

  function previewRecovery(value) {
    const text = String(value ?? "").trim();
    if (!text) return "—";
    if (/sec|second|\"/i.test(text)) return text;
    return `${text} sec`;
  }

  function previewSetsReps(exercise) {
    const sets = String(exercise?.sets || "").trim();
    const reps = String(exercise?.reps || "").trim();
    return workoutSetsRepsDisplay(sets, reps, "Serie/reps da completare");
  }

  function meaningfulProgressions(exercise) {
    return (exercise.progressions || []).filter((progression) =>
      [
        progression.target_load_text,
        progression.target_sets,
        progression.target_reps,
        progression.target_rpe,
        progression.target_rir,
        progression.recovery_seconds,
        progression.notes
      ].some((value) => String(value || "").trim())
    );
  }

  function progressionMainText(progression) {
    const sets = String(progression.target_sets || "").trim();
    const reps = String(progression.target_reps || "").trim();
    const loadText = String(progression.target_load_text || "").trim();
    const loadKg = String(progression.target_load_kg || "").trim();
    const notes = String(progression.notes || "").trim();
    const parts = [];

    const loadContainsPrescription = /\d+\s*[x×]\s*/i.test(loadText);
    if (loadContainsPrescription) {
      parts.push(loadText);
    } else {
      if (sets || reps) parts.push(workoutSetsRepsDisplay(sets, reps));
      if (loadText) parts.push(loadText);
      else if (loadKg) parts.push(`${loadKg} kg`);
    }

    if (progression.target_rir) parts.push(`RIR ${progression.target_rir}`);
    if (progression.target_rpe) parts.push(`RPE ${progression.target_rpe}`);
    if (notes) parts.push(notes);

    return Array.from(new Set(parts.filter(Boolean))).join(" · ") || "—";
  }

  return (
    <Card className="overflow-hidden border-2 border-[#07111f]/10 bg-white shadow-md">
      <div className="bg-[#07111f] p-4 text-white md:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-300">
              Anteprima cliente
            </p>
            <h3 className="mt-2 text-2xl font-black tracking-tight">
              {builder.title || "Programma allenamento"}
            </h3>
            <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-slate-300">
              {previewContextText || "Questa è la vista di controllo lato professionista: ti mostra la scheda esattamente come sarà organizzata nell’app del cliente."}
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:min-w-[340px]">
            <div className="rounded-2xl border border-white/10 bg-white/10 p-3">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                Scheda associata a
              </p>
              <p className="mt-1 truncate text-sm font-black text-white">
                {selectedClient ? fullName(selectedClient) : "Cliente non selezionato"}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/10 p-3">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                Stato visibilità
              </p>
              <p className="mt-1 truncate text-sm font-black text-white">
                {statusLabel}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="border-b border-slate-200 bg-slate-50 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Allenamenti
            </p>
            <p className="mt-1 text-xl font-black text-slate-950">{days.length}</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Esercizi
            </p>
            <p className="mt-1 text-xl font-black text-slate-950">{totalExercises}</p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Durata
            </p>
            <p className="mt-1 text-xl font-black text-slate-950">
              {builder.duration_weeks || 4} sett.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Superset/Triset
            </p>
            <p className="mt-1 text-xl font-black text-slate-950">{groupLabels.size}</p>
          </div>
        </div>

        <div className="mt-3 rounded-2xl border border-teal-100 bg-teal-50 p-3">
          <p className="text-xs font-bold leading-5 text-teal-800">
            Quando salvi, la scheda rimane in bozza. Il cliente selezionato la vedrà solo dopo la pubblicazione e solo se il client_id corrisponde al suo profilo.
          </p>
        </div>
      </div>

      <div className="bg-white p-4 md:p-5">
        {days.length === 0 ? (
          <Empty
            title="Anteprima vuota"
            text="Importa un Excel o inserisci almeno un esercizio nel builder per vedere la preview cliente."
          />
        ) : (
          <div className="space-y-5">
            {days.map((day, dayIndex) => (
              <div
                key={day.temp_id || dayIndex}
                className="overflow-hidden rounded-[1.6rem] border border-slate-200 bg-slate-50"
              >
                <div className="flex flex-col gap-3 border-b border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                      Allenamento {dayIndex + 1}
                    </p>
                    <h4 className="mt-1 truncate text-xl font-black text-slate-950">
                      {day.title || `Allenamento ${dayIndex + 1}`}
                    </h4>
                    <p className="mt-1 text-sm font-bold text-slate-500">
                      {day.exercises.length} esercizi · {day.estimated_minutes || 60} min
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#07111f] px-4 py-3 text-center text-sm font-black text-white">
                    Inizia allenamento
                  </div>
                </div>

                <div className="space-y-3 p-3 md:p-4">
                  {day.exercises.map((exercise, exerciseIndex) => {
                    const groupLabel = workoutGroupLabel(exercise);
                    const progressions = meaningfulProgressions(exercise);
                    const executionText = workoutExerciseExecutionText(exercise);

                    return (
                      <div
                        key={exercise.temp_id || exerciseIndex}
                        className="rounded-[1.35rem] border border-slate-200 bg-white p-3 shadow-sm md:p-4"
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-xs font-black text-slate-600">
                            {exerciseIndex + 1}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h5 className="break-words text-base font-black text-slate-950">
                                {exercise.exercise_name}
                              </h5>

                              {groupLabel && (
                                <Pill className="bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                                  {groupLabel}
                                </Pill>
                              )}
                            </div>

                            <div className="mt-3 grid gap-2 sm:grid-cols-3">
                              <div className="rounded-2xl bg-slate-50 p-3">
                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                  Serie/Rip
                                </p>
                                <p className="mt-1 text-sm font-black text-slate-950">
                                  {previewSetsReps(exercise)}
                                </p>
                              </div>

                              <div className="rounded-2xl bg-slate-50 p-3">
                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                  Recupero
                                </p>
                                <p className="mt-1 text-sm font-black text-slate-950">
                                  {previewRecovery(exercise.recovery_seconds)}
                                </p>
                              </div>

                              <div className="rounded-2xl bg-slate-50 p-3">
                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                  Intensità
                                </p>
                                <p className="mt-1 text-sm font-black text-slate-950">
                                  {exercise.target_rir ? `RIR ${exercise.target_rir}` : exercise.target_rpe ? `RPE ${exercise.target_rpe}` : "—"}
                                </p>
                              </div>
                            </div>

                            {executionText && (
                              <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3">
                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                  Modalità esecuzione
                                </p>
                                <p className="mt-1 text-sm font-semibold leading-6 text-slate-700">
                                  {executionText}
                                </p>
                              </div>
                            )}

                            {progressions.length > 0 && (
                              <div className="mt-3 rounded-2xl border border-teal-100 bg-teal-50/60 p-3">
                                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-[10px] font-black uppercase tracking-wider text-teal-700">
                                    Progressione settimanale
                                  </p>
                                  <Pill className="bg-white text-teal-700 ring-1 ring-teal-100">
                                    {progressions.length} sett.
                                  </Pill>
                                </div>

                                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                                  {progressions.map((progression) => (
                                    <div
                                      key={progression.temp_id || progression.week_number}
                                      className="min-w-[150px] shrink-0 rounded-2xl bg-white p-3"
                                    >
                                      <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                                        Sett. {progression.week_number}
                                      </p>
                                      <p className="mt-1 text-xs font-black leading-5 text-slate-800">
                                        {progressionMainText(progression)}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

function ProgramClientPreviewModal({
  open,
  onClose,
  builder,
  selectedClient,
  statusText = "",
  sourceLabel = ""
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[90] bg-slate-950/75 p-3 backdrop-blur-sm md:p-6">
      <div className="mx-auto flex h-full max-w-6xl flex-col overflow-hidden rounded-[2rem] bg-slate-100 shadow-2xl">
        <div className="flex flex-col gap-3 border-b border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.28em] text-teal-700">
              Anteprima app cliente
            </p>
            <h2 className="mt-1 text-xl font-black text-slate-950 md:text-2xl">
              Visualizzazione scheda
            </h2>
            <p className="mt-1 text-xs font-bold leading-5 text-slate-500">
              {sourceLabel || "Controllo professionista"} · questa finestra simula la vista cliente senza modificare lo stato della scheda.
            </p>
          </div>

          <Button
            type="button"
            onClick={onClose}
            className="border border-slate-200 bg-white text-slate-900"
          >
            <X size={16} className="mr-2" />
            Chiudi
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3 md:p-5">
          <ClientProgramPreviewPanel
            builder={builder || createSmartBuilder()}
            selectedClient={selectedClient}
            previewStatusText={statusText}
            previewContextText="Questa è l’anteprima reale della scheda come verrà mostrata nella sezione cliente. Puoi aprirla sia prima della pubblicazione sia dopo la pubblicazione."
          />
        </div>
      </div>
    </div>
  );
}

function BuilderQualityPanel({
  builder,
  quality,
  selectedClient,
  stats,
  savingPlan,
  editingProgramId
}) {
  const hasWarnings = quality.warnings.length > 0;
  const hasSuggestions = quality.suggestions.length > 0;

  return (
    <Card className="overflow-hidden border border-slate-300 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-slate-50 p-4 md:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">
              Riepilogo finale
            </p>
            <h3 className="mt-1 truncate text-xl font-black text-slate-950">
              {builder.title || "Programma allenamento"}
            </h3>
            <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
              {selectedClient ? fullName(selectedClient) : "Cliente non selezionato"} · {stats.totalDays} allenamenti · {stats.totalExercises} esercizi · {builder.duration_weeks || 4} settimane
            </p>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <div className="text-right">
              <p className="text-2xl font-black text-slate-950">{quality.score}/100</p>
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                qualità
              </p>
            </div>
            <Pill className={quality.statusClass}>{quality.statusLabel}</Pill>
          </div>
        </div>
      </div>

      <div className="grid gap-4 p-4 lg:grid-cols-[0.9fr_1.1fr] md:p-5">
        <div className="space-y-2">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h4 className="font-black text-slate-950">Checklist</h4>
            <span className="text-xs font-black text-slate-400">
              {quality.checks.filter((check) => check.done).length}/{quality.checks.length}
            </span>
          </div>

          {quality.checks.map((check) => (
            <div
              key={check.label}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5"
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                  check.done ? "bg-teal-300 text-slate-950" : "bg-amber-100 text-amber-700"
                }`}
              >
                {check.done ? <Check size={15} /> : "!"}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-black text-slate-950">{check.label}</p>
                <p className="truncate text-xs font-bold text-slate-500">
                  {check.helper}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <div className="rounded-3xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="font-black text-slate-950">Avvisi scheda</h4>
                <p className="mt-1 text-xs font-bold text-slate-500">
                  Mostra solo ciò che serve prima di salvare.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black text-slate-600">
                {hasWarnings ? `${quality.warnings.length} avvisi` : hasSuggestions ? `${quality.suggestions.length} consigli` : "OK"}
              </span>
            </div>

            <div className="mt-4 space-y-2">
              {hasWarnings &&
                quality.warnings.map((item) => (
                  <div
                    key={item}
                    className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm font-bold leading-6 text-amber-800"
                  >
                    {item}
                  </div>
                ))}

              {!hasWarnings && hasSuggestions &&
                quality.suggestions.map((item) => (
                  <div
                    key={item}
                    className="rounded-2xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-sm font-bold leading-6 text-sky-800"
                  >
                    {item}
                  </div>
                ))}

              {!hasWarnings && !hasSuggestions && (
                <div className="rounded-2xl border border-teal-200 bg-teal-50 px-3 py-2.5">
                  <p className="text-sm font-black text-teal-800">
                    Scheda completa e ordinata.
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-teal-700">
                    Puoi salvarla e assegnarla al cliente.
                  </p>
                </div>
              )}
            </div>
          </div>

          <Button
            type="submit"
            disabled={savingPlan || hasWarnings}
            className="w-full bg-[#07111f] text-white"
          >
            {savingPlan
              ? "Salvataggio..."
              : editingProgramId
              ? "Aggiorna programma"
              : "Salva bozza"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

function SmartBuilderOverview({
  builder,
  editingProgramId,
  editingProgramTitle,
  stats,
  savingPlan,
  savingTemplate,
  onSaveTemplate,
  onCancelEditing
}) {
  return (
    <div className="rounded-[1.6rem] border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-600">
            {editingProgramId ? "Modalità modifica" : "Smart Builder"}
          </p>

          <h3 className="mt-1 text-2xl font-black text-slate-950">
            {editingProgramId
              ? editingProgramTitle || "Modifica programma"
              : builder.title || "Nuovo programma"}
          </h3>

          <p className="mt-1 text-sm font-semibold text-slate-500">
            {builder.goal || "Obiettivo non impostato"} ·{" "}
            {builder.duration_weeks || 4} settimane · {builder.location}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <div className="rounded-2xl bg-slate-50 px-4 py-3">
            <p className="text-2xl font-black">{stats.totalDays}</p>
            <p className="text-[11px] font-black uppercase text-slate-400">
              Allenamenti
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 px-4 py-3">
            <p className="text-2xl font-black">{stats.totalExercises}</p>
            <p className="text-[11px] font-black uppercase text-slate-400">
              Esercizi
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 px-4 py-3">
            <p className="text-2xl font-black">{stats.totalProgressions}</p>
            <p className="text-[11px] font-black uppercase text-slate-400">
              Progressioni
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 px-4 py-3">
            <p className="text-2xl font-black">{stats.estimatedMinutes}</p>
            <p className="text-[11px] font-black uppercase text-slate-400">
              Min totali
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        <Button
          type="button"
          onClick={onSaveTemplate}
          disabled={savingTemplate}
          className="border border-slate-200 bg-slate-50 text-slate-900"
        >
          <Save size={16} className="mr-2" />
          {savingTemplate ? "Salvataggio template..." : "Salva come template"}
        </Button>

        {editingProgramId && (
          <Button
            type="button"
            onClick={onCancelEditing}
            className="border border-amber-200 bg-amber-50 text-amber-700"
          >
            <X size={16} className="mr-2" />
            Annulla modifica
          </Button>
        )}

        <div className="ml-auto hidden items-center rounded-2xl bg-teal-50 px-4 py-3 text-xs font-black uppercase tracking-wider text-teal-700 md:flex">
          {editingProgramId
            ? "Stai aggiornando una scheda esistente"
            : "Stai creando una nuova scheda"}
        </div>
      </div>
    </div>
  );
}
function CoachClientCredentialsCard({
  selectedClient,
  credentials,
  passwordVisible,
  copyStatus,
  resettingPassword,
  onTogglePassword,
  onCopy,
  onReload,
  onResetPassword
}) {
  const loginEmail = credentials?.email || selectedClient?.email || "";
  const password = credentials?.password || "";

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 ring-1 ring-teal-100">
            <KeyRound size={19} />
          </div>

          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-teal-700">
              Accesso cliente
            </p>
            <h4 className="mt-1 text-base font-black text-slate-950">
              Credenziali della piattaforma
            </h4>
            <p className="mt-1 text-xs font-semibold leading-5 text-slate-500">
              Visibili esclusivamente nell’area professionista.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onReload}
          disabled={credentials?.loading}
          className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
        >
          <RefreshCw
            size={14}
            className={`mr-2 ${credentials?.loading ? "animate-spin" : ""}`}
          />
          Aggiorna
        </button>
      </div>

      {credentials?.loading ? (
        <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm font-bold text-slate-500">
          Recupero credenziali…
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                  Email di accesso
                </p>
                <p className="mt-1 break-all text-sm font-black text-slate-950">
                  {loginEmail || "Non disponibile"}
                </p>
              </div>

              {loginEmail && (
                <button
                  type="button"
                  onClick={() => onCopy(loginEmail, "email")}
                  className="shrink-0 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 transition hover:border-teal-300 hover:text-teal-700"
                  aria-label="Copia email cliente"
                >
                  {copyStatus === "email" ? <Check size={16} /> : <Copy size={16} />}
                </button>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
                  Password temporanea
                </p>
                <p className="mt-1 break-all font-mono text-sm font-black tracking-wide text-slate-950">
                  {password
                    ? passwordVisible
                      ? password
                      : "••••••••••••"
                    : "Non archiviata"}
                </p>
              </div>

              {password && (
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={onTogglePassword}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 transition hover:border-teal-300 hover:text-teal-700"
                    aria-label={passwordVisible ? "Nascondi password" : "Mostra password"}
                  >
                    {passwordVisible ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => onCopy(password, "password")}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 transition hover:border-teal-300 hover:text-teal-700"
                    aria-label="Copia password cliente"
                  >
                    {copyStatus === "password" ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                </div>
              )}
            </div>
          </div>

          {credentials?.error && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold leading-5 text-amber-800">
              {credentials.error}
            </div>
          )}

          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs font-semibold leading-5 text-slate-500">
              Generando una nuova password, quella precedente viene disattivata immediatamente.
            </p>

            <Button
              type="button"
              onClick={onResetPassword}
              disabled={resettingPassword}
              className="shrink-0 border border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
            >
              <RefreshCw
                size={15}
                className={`mr-2 ${resettingPassword ? "animate-spin" : ""}`}
              />
              {resettingPassword ? "Generazione…" : "Nuova password"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function CoachClientSnapshot({
  selectedClient,
  plans,
  checkins,
  measurements,
  sessions,
  diets,
  photos,
  logs,
  privateNotes,
  deletingClient = false,
  accessCredentials,
  credentialPasswordVisible = false,
  credentialCopyStatus = "",
  resettingClientPassword = false,
  onToggleCredentialPassword,
  onCopyCredential,
  onReloadCredentials,
  onResetClientPassword,
  onCreateClient,
  onCreateProgram,
  onOpenDiets,
  onOpenMeasurements,
  onOpenMonitor,
  onChangeServiceType,
  onAddNote,
  onDeleteClient
}) {
  const activePlans = plans.filter(isProgramPublished);

  const activeDiets = diets.filter(isDietPublished);

  const latestCheckin = checkins[0];
  const latestMeasurement = measurements[0];
  const latestSession = sessions[0];
  const latestLog = logs[0];
  const latestPhoto = photos[0];
  const latestPrivateNote = privateNotes[0];
  const activePlan = activePlans[0];
  const activeDiet = activeDiets[0] || null;

  function toDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatDate(value) {
    const date = toDate(value);
    if (!date) return "—";

    return date.toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });
  }

  function daysSince(value) {
    const date = toDate(value);
    if (!date) return null;

    const diff = Date.now() - date.getTime();
    return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
  }

  function recencyText(value, empty = "Mai registrato") {
    const days = daysSince(value);

    if (days === null) return empty;
    if (days === 0) return "Oggi";
    if (days === 1) return "Ieri";
    return `${days} giorni fa`;
  }

  const lastWorkoutDate = latestSession?.session_date || latestSession?.created_at;
  const lastCheckinDate = latestCheckin?.checkin_date || latestCheckin?.created_at;
  const lastMeasurementDate =
    latestMeasurement?.measurement_date || latestMeasurement?.created_at;
  const lastPhotoDate = latestPhoto?.photo_date || latestPhoto?.created_at;
  const lastWorkoutDays = daysSince(lastWorkoutDate);
  const lastCheckinDays = daysSince(lastCheckinDate);

  const needsTraining = clientNeedsTraining(selectedClient);
  const needsNutrition = clientNeedsNutrition(selectedClient);

  let clientStatus = {
    label: "In ordine",
    text: "Il percorso assegnato è configurato e sotto controllo.",
    className: "bg-teal-300 text-slate-950"
  };

  if (needsTraining && activePlans.length === 0) {
    clientStatus = {
      label: "Da configurare",
      text: "Il percorso include allenamento, ma manca una scheda attiva.",
      className: "bg-amber-300 text-slate-950"
    };
  } else if (needsNutrition && activeDiets.length === 0) {
    clientStatus = {
      label: "Da configurare",
      text: "Il percorso include nutrizione, ma manca un piano alimentare attivo.",
      className: "bg-amber-300 text-slate-950"
    };
  } else if (needsTraining && lastWorkoutDays === null) {
    clientStatus = {
      label: "Da avviare",
      text: "Scheda presente, ma nessun allenamento ancora registrato.",
      className: "bg-sky-300 text-slate-950"
    };
  } else if (needsTraining && lastWorkoutDays > 10) {
    clientStatus = {
      label: "A rischio drop",
      text: `Nessun allenamento registrato da ${lastWorkoutDays} giorni.`,
      className: "bg-red-100 text-red-700"
    };
  } else if (lastCheckinDays !== null && lastCheckinDays <= 3) {
    clientStatus = {
      label: "Da seguire",
      text: "Update recente da valutare e trasformare in feedback.",
      className: "bg-violet-100 text-violet-700"
    };
  }

  const quickStats = [
    {
      label: "Servizio",
      value: clientServiceShortLabel(selectedClient),
      helper: clientServiceLongLabel(selectedClient)
    },
    {
      label: "Peso",
      value: latestMeasurement?.weight_kg
        ? `${latestMeasurement.weight_kg} kg`
        : latestCheckin?.weight_kg
        ? `${latestCheckin.weight_kg} kg`
        : "—",
      helper: recencyText(lastMeasurementDate || lastCheckinDate, "Nessun dato")
    },
    {
      label: "Nutrizione",
      value: needsNutrition
        ? activeDiet?.title || "Piano da preparare"
        : "Non prevista",
      helper: needsNutrition
        ? activeDiet?.created_at
          ? `Aggiornata ${formatDate(activeDiet.created_at)}`
          : "Apri il compositore PDF"
        : "Nessun alert dieta"
    },
    {
      label: "Allenamento",
      value: needsTraining
        ? activePlan?.title || "Scheda da preparare"
        : "Non previsto",
      helper: needsTraining
        ? recencyText(lastWorkoutDate, "Nessuna sessione")
        : "Nessun alert programma"
    }
  ];

  const timelineItems = [
    {
      title: "Ultima misurazione",
      value: latestMeasurement?.weight_kg
        ? `${latestMeasurement.weight_kg} kg`
        : "Nessun dato",
      helper: recencyText(lastMeasurementDate, "Non registrata"),
      extra: latestMeasurement
        ? `Vita ${latestMeasurement.waist_cm || "—"} cm · BF ${
            latestMeasurement.body_fat_percentage || "—"
          }%`
        : ""
    },
    {
      title: "Ultima serie registrata",
      value: latestLog?.workout_exercises?.exercise_name || "Nessuna serie",
      helper: latestLog
        ? `${latestLog.load_kg || "—"} kg x ${latestLog.reps_done || "—"} · RPE ${
            latestLog.rpe || "—"
          }`
        : "In attesa dati cliente",
      extra: latestLog?.created_at ? formatDate(latestLog.created_at) : ""
    },
    {
      title: "Foto progressi",
      value: photos.length ? `${photos.length} foto caricate` : "Nessuna foto",
      helper: recencyText(lastPhotoDate, "Non caricata"),
      extra: latestPhoto?.label || latestPhoto?.notes || ""
    },
    {
      title: "Note private",
      value: privateNotes.length ? `${privateNotes.length} note coach` : "Nessuna nota",
      helper: latestPrivateNote?.created_at
        ? formatDate(latestPrivateNote.created_at)
        : "Solo area professionista",
      extra: latestPrivateNote?.note_text || latestPrivateNote?.content || ""
    }
  ];

  if (!selectedClient) {
    return (
      <Card className="p-5">
        <Empty
          title="Seleziona un cliente"
          text="La scheda CRM comparirà qui con stato percorso, azioni rapide e segnali operativi."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden">
        <div className="bg-[#07111f] p-5 text-white md:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-300">
                CRM Cliente
              </p>

              <h2 className="mt-2 text-3xl font-black md:text-4xl">
                {fullName(selectedClient)}
              </h2>

              <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-slate-300">
                {selectedClient.goal || "Obiettivo non impostato"}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                <Pill className={clientStatus.className}>{clientStatus.label}</Pill>

                <Pill className="bg-white/10 text-white">
                  {clientServiceShortLabel(selectedClient)} · {clientServiceLongLabel(selectedClient)}
                </Pill>

                <Pill className="bg-white/10 text-white">
                  {selectedClient.email || "Email non inserita"}
                </Pill>

                <Pill className="bg-white/10 text-white">
                  {selectedClient.phone || "Telefono non inserito"}
                </Pill>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/10 p-4 lg:w-80">
              <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-300">
                Stato operativo
              </p>

              <p className="mt-2 text-lg font-black">{clientStatus.label}</p>

              <p className="mt-1 text-sm font-semibold leading-6 text-slate-300">
                {clientStatus.text}
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-3 p-5 md:grid-cols-2 xl:grid-cols-4">
          {quickStats.map((item) => (
            <div key={item.label} className="rounded-3xl bg-slate-50 p-4">
              <p className="text-xs font-black uppercase tracking-wider text-slate-400">
                {item.label}
              </p>

              <p className="mt-2 line-clamp-2 text-lg font-black text-slate-950">
                {item.value}
              </p>

              <p className="mt-1 text-xs font-bold text-slate-500">
                {item.helper}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
        <Card className="p-5">
          <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-xl font-black">Azioni rapide</h3>
              <p className="text-sm font-semibold text-slate-500">
                Le azioni principali del cliente in un solo punto.
              </p>
            </div>

            <Pill className="bg-slate-100 text-slate-700">
              {activePlans.length > 0 ? "Percorso avviato" : "Setup da completare"}
            </Pill>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <button
              type="button"
              onClick={onCreateProgram}
              className="rounded-3xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-300 hover:bg-teal-50"
            >
              <Dumbbell size={20} className="text-teal-600" />
              <p className="mt-3 font-black">Crea programma</p>
              <p className="mt-1 text-xs font-bold text-slate-500">
                Apri builder scheda.
              </p>
            </button>

            <button
              type="button"
              onClick={onOpenDiets}
              className="rounded-3xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-300 hover:bg-teal-50"
            >
              <FileText size={20} className="text-teal-600" />
              <p className="mt-3 font-black">Piano PDF</p>
              <p className="mt-1 text-xs font-bold text-slate-500">
                Apri il compositore nutrizione.
              </p>
            </button>

            <button
              type="button"
              onClick={onOpenMeasurements}
              className="rounded-3xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-300 hover:bg-teal-50"
            >
              <Scale size={20} className="text-teal-600" />
              <p className="mt-3 font-black">Registra update</p>
              <p className="mt-1 text-xs font-bold text-slate-500">
                Misure, foto e andamento.
              </p>
            </button>

            <button
              type="button"
              onClick={onOpenMonitor}
              className="rounded-3xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-300 hover:bg-teal-50"
            >
              <ClipboardCheck size={20} className="text-teal-600" />
              <p className="mt-3 font-black">Apri update</p>
              <p className="mt-1 text-xs font-bold text-slate-500">
                Check-in, progressi e feedback.
              </p>
            </button>

            <button
              type="button"
              onClick={onAddNote}
              className="rounded-3xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-300 hover:bg-teal-50"
            >
              <Plus size={20} className="text-teal-600" />
              <p className="mt-3 font-black">Aggiungi nota</p>
              <p className="mt-1 text-xs font-bold text-slate-500">
                Promemoria privato coach.
              </p>
            </button>

            <button
              type="button"
              onClick={onCreateClient}
              className="rounded-3xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-300 hover:bg-teal-50"
            >
              <UserPlus size={20} className="text-teal-600" />
              <p className="mt-3 font-black">Nuovo cliente</p>
              <p className="mt-1 text-xs font-bold text-slate-500">
                Crea un altro profilo.
              </p>
            </button>
          </div>
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-xl font-black">Accesso cliente</h3>
              <p className="text-sm font-semibold text-slate-500">
                Qui restano solo credenziali e gestione dell’account.
              </p>
            </div>

            <Button
              disabled={deletingClient}
              onClick={onDeleteClient}
              className="border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
            >
              <Trash2 size={17} className="mr-2" />
              {deletingClient ? "Eliminazione..." : "Elimina"}
            </Button>
          </div>

          <div className="space-y-3">
            <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-slate-400">
                Etichetta percorso
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  ["N", "N", "Nutrizione"],
                  ["A", "A", "Allenamento"],
                  ["NA", "N+A", "Completo"]
                ].map(([value, short, label]) => {
                  const active = normalizeClientServiceType(selectedClient) === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => onChangeServiceType?.(value)}
                      className={`rounded-2xl border px-2 py-3 text-center transition ${
                        active
                          ? "border-[#07111f] bg-[#07111f] text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-teal-300"
                      }`}
                    >
                      <span className="block text-sm font-black">{short}</span>
                      <span className={`mt-1 block text-[9px] font-bold ${active ? "text-slate-300" : "text-slate-400"}`}>
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-xs font-semibold leading-5 text-slate-500">
                Questa etichetta decide quali alert sono realmente dovuti. Le sezioni non assegnate restano comunque visibili al cliente come anteprima del servizio.
              </p>
            </div>

            <CoachClientCredentialsCard
              selectedClient={selectedClient}
              credentials={accessCredentials}
              passwordVisible={credentialPasswordVisible}
              copyStatus={credentialCopyStatus}
              resettingPassword={resettingClientPassword}
              onTogglePassword={onToggleCredentialPassword}
              onCopy={onCopyCredential}
              onReload={onReloadCredentials}
              onResetPassword={onResetClientPassword}
            />
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-xl font-black">Timeline operativa</h3>
            <p className="text-sm font-semibold text-slate-500">
              Ultimi segnali utili per decidere cosa fare con il cliente.
            </p>
          </div>

          <Pill className="bg-teal-100 text-teal-700">
            {checkins.length + measurements.length + sessions.length + photos.length} eventi
          </Pill>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {timelineItems.map((item) => (
            <div key={item.title} className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-black uppercase tracking-wider text-slate-400">
                {item.title}
              </p>

              <p className="mt-2 line-clamp-2 font-black text-slate-950">
                {item.value}
              </p>

              <p className="mt-1 text-xs font-bold text-slate-500">
                {item.helper}
              </p>

              {item.extra && (
                <p className="mt-2 line-clamp-2 text-xs font-bold text-slate-400">
                  {item.extra}
                </p>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
function TemplatesPanel({
  templates,
  savingTemplate,
  deletingTemplateId,
  onSaveTemplate,
  onUseTemplate,
  onDeleteTemplate
}) {
  const [search, setSearch] = useState("");

  const filteredTemplates = templates.filter((template) => {
    const text = `${template.title || ""} ${template.goal || ""} ${
      template.level || ""
    } ${template.location || ""}`.toLowerCase();

    return text.includes(search.toLowerCase());
  });

  return (
    <Card className="border border-slate-300 bg-white p-4 shadow-sm md:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">
            Archivio template
          </p>
          <h2 className="mt-1 text-xl font-black text-slate-950">
            Template schede
          </h2>
          <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
            Strutture riutilizzabili da caricare nel builder senza ricominciare da zero.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Pill className="bg-slate-100 text-slate-700">
            {templates.length} template
          </Pill>

          <Button
            onClick={onSaveTemplate}
            disabled={savingTemplate}
            className="bg-[#07111f] text-white"
          >
            <Save size={17} className="mr-2" />
            {savingTemplate ? "Salvataggio..." : "Salva builder"}
          </Button>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-3 py-2 shadow-inner">
        <Search size={17} className="shrink-0 text-slate-400" />

        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cerca per titolo, obiettivo, livello o luogo"
          className="w-full min-w-0 bg-transparent text-sm font-bold text-slate-900 outline-none placeholder:text-slate-400"
        />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {filteredTemplates.map((template) => (
          <div
            key={template.id}
            className="rounded-[1.5rem] border border-slate-300 bg-slate-50 p-4 shadow-sm"
          >
            <div className="flex min-w-0 flex-col gap-3">
              <div className="min-w-0">
                <h3 className="break-words text-base font-black text-slate-950">
                  {template.title || "Template senza titolo"}
                </h3>

                <p className="mt-1 line-clamp-2 text-sm font-semibold leading-6 text-slate-600">
                  {template.goal || "Nessun obiettivo inserito"}
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Pill className="bg-teal-100 text-teal-800">
                    {template.duration_weeks || 4} settimane
                  </Pill>

                  {template.level && (
                    <Pill className="bg-white text-slate-700">
                      {template.level}
                    </Pill>
                  )}

                  {template.location && (
                    <Pill className="bg-white text-slate-700">
                      {template.location}
                    </Pill>
                  )}
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <Button
                  onClick={() => onUseTemplate(template)}
                  className="bg-[#07111f] text-white"
                >
                  Usa nel builder
                </Button>

                <Button
                  onClick={() => onDeleteTemplate(template)}
                  disabled={deletingTemplateId === template.id}
                  className="border border-red-200 bg-white text-red-700 hover:bg-red-50"
                >
                  <Trash2 size={16} className="mr-2" />
                  {deletingTemplateId === template.id
                    ? "Eliminazione..."
                    : "Elimina"}
                </Button>
              </div>
            </div>
          </div>
        ))}

        {filteredTemplates.length === 0 && (
          <Empty
            title="Nessun template trovato"
            text="Salva il builder come template oppure modifica la ricerca."
          />
        )}
      </div>
    </Card>
  );
}
function SavedProgramCompactPreview({
  plan,
  selectedClient,
  onOpenFullPreview
}) {
  const weekNumbers = tmfitWorkoutConfiguredWeekNumbers(plan);
  const [currentWeek, setCurrentWeek] = useState(weekNumbers[0] || 1);
  const weeks = sortByOrder(plan?.workout_weeks || [], "week_number");
  const baseWeek = weeks[0] || null;
  const days = sortByOrder(baseWeek?.workout_days || []);

  useEffect(() => {
    setCurrentWeek(tmfitWorkoutConfiguredWeekNumbers(plan)[0] || 1);
  }, [plan?.id]);

  return (
    <div className="rounded-[1.6rem] border border-slate-200 bg-slate-50 p-3 md:p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-black uppercase tracking-[0.24em] text-teal-700">
            Vista compatta cliente
          </p>
          <h4 className="mt-1 text-lg font-black text-slate-950">
            {selectedClient ? fullName(selectedClient) : "Cliente"} · {plan?.title || "Scheda allenamento"}
          </h4>
          <p className="mt-1 text-xs font-bold leading-5 text-slate-500">
            Stessa lettura rapida disponibile nell’area cliente, senza avviare alcun allenamento.
          </p>
        </div>

        <Pill className="bg-white text-teal-700 ring-1 ring-teal-100">
          Settimana {currentWeek}
        </Pill>
      </div>

      {weekNumbers.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {weekNumbers.map((weekNumber) => (
            <button
              key={weekNumber}
              type="button"
              onClick={() => setCurrentWeek(weekNumber)}
              className={`min-w-10 rounded-xl border px-3 py-2 text-xs font-black transition ${
                Number(currentWeek) === Number(weekNumber)
                  ? "border-[#07111f] bg-[#07111f] text-white"
                  : "border-slate-200 bg-white text-slate-700"
              }`}
            >
              {weekNumber}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        {days.map((day, dayIndex) => (
          <CompactWorkoutDayCard
            key={day?.id || `${plan?.id || "plan"}-${dayIndex}`}
            week={baseWeek}
            day={day}
            dayIndex={dayIndex}
            currentWeek={currentWeek}
            onOpen={() => onOpenFullPreview?.(plan)}
            onStart={() => {}}
            showStart={false}
            openLabel="Apri anteprima completa"
          />
        ))}
      </div>

      {days.length === 0 && (
        <Empty
          title="Scheda compatta non disponibile"
          text="Il programma salvato non contiene allenamenti leggibili."
        />
      )}
    </div>
  );
}

function PlansList({
  plans,
  selectedClient,
  onDeleteProgram,
  deletingProgramId,
  onUpdateProgramStatus,
  updatingProgramId,
  onDuplicateProgram,
  onEditProgram,
  onPreviewProgram
}) {
  const publishedCount = plans.filter(isProgramPublished).length;
  const draftCount = plans.filter(isProgramDraft).length;
  const hiddenCount = plans.filter(isProgramRemoved).length;
  const [compactProgramId, setCompactProgramId] = useState("");
  const [exportingProgramId, setExportingProgramId] = useState("");

  async function exportProgramExcel(plan) {
    if (!plan) return;
    setExportingProgramId(String(plan.id));
    try {
      await downloadSavedProgramExcel(
        plan,
        selectedClient ? fullName(selectedClient) : "Cliente"
      );
    } catch (error) {
      alert(error?.message || "Impossibile compilare il modello Excel della scheda.");
    } finally {
      setExportingProgramId("");
    }
  }

  return (
    <Card className="border border-slate-300 bg-white p-4 shadow-sm md:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">
            Archivio cliente
          </p>
          <h2 className="mt-1 text-xl font-black text-slate-950">
            Programmi salvati
          </h2>
          <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
            Le schede restano in bozza finché non le pubblichi. Il cliente vede solo una scheda pubblicata alla volta.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Pill className="bg-teal-100 text-teal-800">
            {publishedCount} pubblicate
          </Pill>
          <Pill className="bg-amber-100 text-amber-800">
            {draftCount} bozze
          </Pill>
          <Pill className="bg-slate-100 text-slate-700">
            {hiddenCount} non visibili
          </Pill>
        </div>
      </div>

      <div className="mt-4 rounded-[1.35rem] border border-teal-100 bg-teal-50 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-[0.22em] text-teal-700">
              Associazione cliente
            </p>
            <p className="mt-1 text-sm font-black text-slate-950">
              Schede filtrate su: {selectedClient ? fullName(selectedClient) : "nessun cliente selezionato"}
            </p>
            <p className="mt-1 text-xs font-bold leading-5 text-teal-800">
              Il cliente vede solo la scheda con il suo client_id e stato Pubblicata/Attiva. Bozze e schede rimosse restano visibili solo qui lato professionista.
            </p>
          </div>
          <Pill className="bg-white text-teal-700 ring-1 ring-teal-100">
            client_id: {selectedClient?.id || "—"}
          </Pill>
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {plans.map((plan) => {
          const isPublished = isProgramPublished(plan);
          const isDraft = isProgramDraft(plan);

          return (
            <div
              key={plan.id}
              className={`rounded-[1.5rem] border p-4 shadow-sm ${
                isPublished
                  ? "border-teal-300 bg-teal-50/40"
                  : isDraft
                  ? "border-amber-200 bg-amber-50/40"
                  : "border-slate-200 bg-slate-50 opacity-95"
              }`}
            >
              <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill className={programStatusPillClass(plan)}>
                      {programStatusLabel(plan)}
                    </Pill>

                    {plan.duration_weeks && (
                      <Pill className="bg-white text-slate-700">
                        {plan.duration_weeks} settimane
                      </Pill>
                    )}
                  </div>

                  <h3 className="mt-3 break-words text-lg font-black text-slate-950">
                    {plan.title || "Programma senza titolo"}
                  </h3>

                  <p className="mt-1 text-xs font-black uppercase tracking-[0.12em] text-slate-400">
                    Caricata il {formatAdminUploadDate(plan.created_at)}
                  </p>

                  <p className="mt-1 line-clamp-2 text-sm font-semibold leading-6 text-slate-600">
                    {plan.goal || "Nessun obiettivo inserito"}
                  </p>

                  <p className="mt-2 text-xs font-bold text-slate-500">
                    {isPublished
                      ? "Visibile nella sezione Scheda del cliente."
                      : isDraft
                      ? "Bozza visibile solo al professionista."
                      : "Rimossa dalla vista cliente, resta nello storico coach."}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Pill className="bg-white text-slate-700 ring-1 ring-slate-200">
                      Associata a: {selectedClient ? fullName(selectedClient) : "cliente selezionato"}
                    </Pill>
                    <Pill className={isPublished ? "bg-teal-100 text-teal-800" : "bg-slate-100 text-slate-600"}>
                      Cliente la vede: {isPublished ? "Sì" : "No"}
                    </Pill>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 xl:min-w-[820px] xl:grid-cols-8">
                  <Button
                    onClick={() => onPreviewProgram(plan)}
                    className="border border-slate-300 bg-white text-slate-900"
                  >
                    Anteprima
                  </Button>

                  <Button
                    onClick={() =>
                      setCompactProgramId((current) =>
                        String(current) === String(plan.id) ? "" : String(plan.id)
                      )
                    }
                    className={
                      String(compactProgramId) === String(plan.id)
                        ? "border border-teal-300 bg-teal-50 text-teal-800"
                        : "border border-slate-300 bg-white text-slate-900"
                    }
                  >
                    {String(compactProgramId) === String(plan.id) ? "Chiudi" : "Compatta"}
                  </Button>

                  <Button
                    onClick={() => exportProgramExcel(plan)}
                    disabled={String(exportingProgramId) === String(plan.id)}
                    title="Esporta la scheda compilata del cliente nel modello Excel TMFIT"
                    className="border border-emerald-200 bg-emerald-50 text-emerald-800"
                  >
                    {String(exportingProgramId) === String(plan.id) ? "Compilazione..." : "Excel"}
                  </Button>

                  <Button
                    onClick={() => onEditProgram(plan)}
                    className="bg-[#07111f] text-white"
                  >
                    Modifica
                  </Button>

                  <Button
                    onClick={() => onDuplicateProgram(plan)}
                    className="border border-slate-300 bg-white text-slate-900"
                  >
                    Duplica
                  </Button>

                  {!isPublished ? (
                    <Button
                      onClick={() => onUpdateProgramStatus(plan, "active")}
                      disabled={updatingProgramId === plan.id}
                      className="border border-teal-200 bg-teal-50 text-teal-700"
                    >
                      {updatingProgramId === plan.id
                        ? "Pubblicazione..."
                        : "Pubblica"}
                    </Button>
                  ) : (
                    <Button
                      onClick={() => onUpdateProgramStatus(plan, "archived")}
                      disabled={updatingProgramId === plan.id}
                      className="border border-amber-200 bg-amber-50 text-amber-700"
                    >
                      {updatingProgramId === plan.id
                        ? "Rimozione..."
                        : "Rimuovi"}
                    </Button>
                  )}

                  {!isDraft && !isPublished ? (
                    <Button
                      onClick={() => onUpdateProgramStatus(plan, "draft")}
                      disabled={updatingProgramId === plan.id}
                      className="border border-slate-300 bg-white text-slate-700"
                    >
                      Bozza
                    </Button>
                  ) : (
                    <Button
                      onClick={() => onUpdateProgramStatus(plan, "archived")}
                      disabled={updatingProgramId === plan.id || !isDraft}
                      className="border border-slate-200 bg-white text-slate-500"
                    >
                      Nascondi
                    </Button>
                  )}

                  <Button
                    onClick={() => onDeleteProgram(plan)}
                    disabled={deletingProgramId === plan.id}
                    className="border border-red-200 bg-white text-red-700 hover:bg-red-50"
                  >
                    <Trash2 size={16} className="mr-2" />

                    {deletingProgramId === plan.id
                      ? "Eliminazione..."
                      : "Elimina"}
                  </Button>
                </div>
              </div>

              {String(compactProgramId) === String(plan.id) && (
                <div className="mt-4">
                  <SavedProgramCompactPreview
                    plan={plan}
                    selectedClient={selectedClient}
                    onOpenFullPreview={onPreviewProgram}
                  />
                </div>
              )}

              <div className="mt-4 space-y-3">
                {plan.workout_weeks?.map((week) => (
                  <details
                    key={week.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3"
                  >
                    <summary className="cursor-pointer text-sm font-black text-slate-900">
                      {week.title || `Settimana ${week.week_number}`}
                    </summary>

                    <div className="mt-3 space-y-3">
                      {week.workout_days?.map((day) => (
                        <div
                          key={day.id}
                          className="rounded-2xl border border-slate-200 bg-slate-50 p-3"
                        >
                          <p className="text-sm font-black text-teal-700">
                            {day.title}
                          </p>

                          <div className="mt-2 space-y-2">
                            {day.workout_blocks?.map((block) => (
                              <div key={block.id} className="space-y-2">
                                {block.workout_exercises?.map((exercise) => (
                                  <div
                                    key={exercise.id}
                                    className="rounded-xl border border-slate-100 bg-white p-3 text-sm"
                                  >
                                    <div className="flex min-w-0 items-start gap-3">
                                      <ExerciseMediaPreview
                                        media={exercise.exercise_media_library}
                                      />

                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <p className="break-words font-black text-slate-950">
                                            {exercise.exercise_name}
                                          </p>
                                          {workoutGroupLabel(exercise) && (
                                            <Pill className="bg-teal-50 text-teal-700 ring-1 ring-teal-100">
                                              {workoutGroupLabel(exercise)}
                                            </Pill>
                                          )}
                                        </div>

                                        <p className="mt-1 text-xs font-bold text-slate-500">
                                          {exercise.sets || "—"} serie · {exercise.reps || "—"} reps · {exercise.recovery_seconds || "—"} sec
                                        </p>
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </div>
          );
        })}

        {plans.length === 0 && (
          <Empty
            title="Nessun programma"
            text="Crea il primo programma completo dal builder. Verrà salvato come bozza e potrai pubblicarlo dopo il controllo."
          />
        )}
      </div>
    </Card>
  );
}

function ExerciseHistoryBox({ history = [] }) {
  const validHistory = history.filter((item) => item.load_kg || item.reps_done);

  function sessionDate(item) {
    const raw = item?.workout_sessions?.session_date || item?.created_at;
    if (!raw) return null;
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatHistoryDate(value) {
    const date = value instanceof Date ? value : sessionDate(value);
    if (!date) return "—";
    return date.toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit"
    });
  }

  function seriesText(item) {
    return `${item?.load_kg || "—"} kg x ${item?.reps_done || "—"}`;
  }

  if (validHistory.length === 0) {
    return (
      <div className="mt-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-3">
        <p className="text-xs font-black uppercase tracking-wider text-slate-400">
          Storico carichi
        </p>
        <p className="mt-1 text-sm font-semibold text-slate-500">
          Nessuna prestazione registrata per questo esercizio.
        </p>
      </div>
    );
  }

  const sortedHistory = [...validHistory].sort((a, b) => {
    const dateA = sessionDate(a)?.getTime() || 0;
    const dateB = sessionDate(b)?.getTime() || 0;
    return dateB - dateA;
  });

  const last = sortedHistory[0];

  const best = [...validHistory].sort((a, b) => {
    const loadDiff = (Number(b.load_kg) || 0) - (Number(a.load_kg) || 0);

    if (loadDiff !== 0) return loadDiff;

    return (Number(b.reps_done) || 0) - (Number(a.reps_done) || 0);
  })[0];

  const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const aroundThreeMonthsAgo = sortedHistory.find((item) => {
    const date = sessionDate(item);
    return date && date.getTime() <= ninetyDaysAgo;
  });

  const lastLoad = Number(last?.load_kg) || 0;
  const oldLoad = Number(aroundThreeMonthsAgo?.load_kg) || 0;

  let trendLabel = "Dati insufficienti";
  let trendClass = "bg-slate-100 text-slate-600";

  if (aroundThreeMonthsAgo && lastLoad > 0 && oldLoad > 0) {
    const diff = lastLoad - oldLoad;

    if (diff >= 2.5) {
      trendLabel = `In crescita +${diff.toFixed(diff % 1 === 0 ? 0 : 1)} kg`;
      trendClass = "bg-teal-100 text-teal-700";
    } else if (diff <= -2.5) {
      trendLabel = `Da monitorare ${diff.toFixed(diff % 1 === 0 ? 0 : 1)} kg`;
      trendClass = "bg-amber-100 text-amber-700";
    } else {
      trendLabel = "Stabile";
      trendClass = "bg-sky-100 text-sky-700";
    }
  }

  const recent = sortedHistory.slice(0, 5);

  return (
    <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-black uppercase tracking-wider text-slate-400">
          Storico carichi
        </p>
        <span className={`rounded-full px-3 py-1 text-[11px] font-black uppercase ${trendClass}`}>
          {trendLabel}
        </span>
      </div>

      <div className="mt-3 grid gap-2 md:grid-cols-3">
        <div className="rounded-2xl bg-white p-3">
          <p className="text-xs font-black text-slate-400">Ultima volta</p>
          <p className="mt-1 font-black text-slate-900">{seriesText(last)}</p>
          <p className="text-xs font-bold text-slate-500">
            {formatHistoryDate(last)}
          </p>
        </div>

        <div className="rounded-2xl bg-white p-3">
          <p className="text-xs font-black text-slate-400">Miglior serie</p>
          <p className="mt-1 font-black text-slate-900">{seriesText(best)}</p>
          <p className="text-xs font-bold text-slate-500">
            {formatHistoryDate(best)}
          </p>
        </div>

        <div className="rounded-2xl bg-white p-3">
          <p className="text-xs font-black text-slate-400">Circa 3 mesi fa</p>
          <p className="mt-1 font-black text-slate-900">
            {aroundThreeMonthsAgo ? seriesText(aroundThreeMonthsAgo) : "—"}
          </p>
          <p className="text-xs font-bold text-slate-500">
            {aroundThreeMonthsAgo ? formatHistoryDate(aroundThreeMonthsAgo) : "Non disponibile"}
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {recent.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 text-sm"
          >
            <span className="font-bold text-slate-500">
              {formatHistoryDate(item)}
            </span>

            <span className="font-black text-slate-900">
              {seriesText(item)}
            </span>

            <span className="text-xs font-bold text-slate-400">
              RPE {item.rpe || "—"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function WorkoutPlayerModal({ record, syncedRecord, syncError, activeUpload, onClose, onReload, onRepeat,
  onRetrySync, onReauthenticate, getExerciseHistory, offlineReady, online, canSync }) {
  const plan = record.plan;
  const day = record.day;
  const selectedWeek = record.selectedWeek;
  const userId = record.userId;
  const clientId = record.clientId;
  const open = true;
  const resume = record.progress;
  const [exerciseIndex, setExerciseIndex] = useState(resume.exerciseIndex);
  const [setIndex, setSetIndex] = useState(resume.setIndex);
  const [resting, setResting] = useState(resume.resting);
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(resume.finished);
  const [completedSetKeys, setCompletedSetKeys] = useState(resume.completedSetKeys);
  const [feedback, setFeedback] = useState(resume.feedback);
  const [drafts, setDrafts] = useState(resume.drafts);
  const [elapsedSeconds, setElapsedSeconds] = useState(() => Math.max(0, Math.floor((Date.now() - record.startedAt) / 1000)));
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [nextExercisePreviewOpen, setNextExercisePreviewOpen] = useState(false);
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [completingWorkout, setCompletingWorkout] = useState(false);
  const [validationError, setValidationError] = useState("");
  const seriesInFlight = useRef(false);
  const completionInFlight = useRef(false);
  const restTimerControllerRef = useRef(null);
  const latestDraftsRef = useRef(resume.drafts);
  const local = useWorkoutDraft(record);
  const latestSnapshot = useRef(resume);
  const storedSummary = local.saved.summary || syncedRecord?.summary;
  const synced = Boolean(syncedRecord?.receipt?.session?.completed_at || record.receipt?.session?.completed_at);
  const uploadState = {
    sessionId: record.sessionId,
    revision: Math.max(local.saved.revision, syncedRecord?.revision || 0),
    syncedRevision: syncedRecord?.syncedRevision ?? record.syncedRevision
  };
  const pending = uploadState.revision > uploadState.syncedRevision;
  const conflicting = local.error instanceof WorkoutChangedError;
  const sessionStartedAt = record.startedAt;

  useEffect(() => {
    if (storedSummary || synced) return;

    const interval = window.setInterval(() => {
      setElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - sessionStartedAt) / 1000))
      );
    }, 1000);

    return () => window.clearInterval(interval);
  }, [sessionStartedAt, storedSummary, synced]);

  useEffect(() => {
    setHistoryModalOpen(false);
    setNextExercisePreviewOpen(false);
  }, [exerciseIndex, open]);

  useEffect(() => {
    if (!open || typeof window === "undefined" || typeof document === "undefined") {
      return undefined;
    }

    const scrollY = window.scrollY;
    const body = document.body;
    const html = document.documentElement;
    const previousBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow
    };
    const previousHtmlStyles = {
      overflow: html.style.overflow,
      overscrollBehavior: html.style.overscrollBehavior
    };

    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";

    return () => {
      body.style.position = previousBodyStyles.position;
      body.style.top = previousBodyStyles.top;
      body.style.left = previousBodyStyles.left;
      body.style.right = previousBodyStyles.right;
      body.style.width = previousBodyStyles.width;
      body.style.overflow = previousBodyStyles.overflow;
      html.style.overflow = previousHtmlStyles.overflow;
      html.style.overscrollBehavior = previousHtmlStyles.overscrollBehavior;

      window.requestAnimationFrame(() => {
        window.scrollTo({ top: scrollY, left: 0, behavior: "auto" });
      });
    };
  }, [open]);

  function persistWorkoutStateNow(overrides, change) {
    latestSnapshot.current = { ...latestSnapshot.current, ...overrides };
    return local.save(latestSnapshot.current, change);
  }

  function updateFeedback(update) {
    if (completionInFlight.current || storedSummary) return;
    const value = update(latestSnapshot.current.feedback);
    setFeedback(value);
    void persistWorkoutStateNow({ feedback: value });
  }

  const exercises = useMemo(() => (day.workout_blocks || [])
    .flatMap((block) => block.workout_exercises || []).filter(Boolean), [day]);
  const setsByExercise = useMemo(() => new Map(exercises.map((exercise) => [
    exercise.id, tmfitPlannedSets(exercise, selectedWeek)
  ])), [exercises, selectedWeek]);

  const exercise = exercises[exerciseIndex] || null;
  const exerciseGroupMeta = exercise ? workoutGroupMetaForExercise(exercise) : { type: "", label: "" };
  const exerciseGroupText = workoutGroupLabel(exerciseGroupMeta);
  const exerciseExecutionNotes = workoutExerciseExecutionText(exercise);
  const plannedSets = exercise ? plannedSetsForExercise(exercise) : [];
  const currentSet = plannedSets[setIndex] || null;
  const totalPlannedSets = useMemo(() => Array.from(setsByExercise.values())
    .reduce((total, sets) => total + sets.length, 0), [setsByExercise]);

  const executionBlocks = useMemo(() => buildWorkoutExecutionBlocks(exercises), [exercises]);
  const executionSteps = useMemo(() => executionBlocks.flatMap((block) => {
    if (block.type === "single") {
      const itemIndex = block.exerciseIndexes[0];
      return plannedSetsForExercise(exercises[itemIndex]).map((_, itemSetIndex) => ({
        blockKey: block.key,
        grouped: false,
        groupType: "",
        groupLabel: "",
        groupSize: 1,
        groupPosition: 0,
        roundIndex: itemSetIndex,
        roundCount: plannedSetsForExercise(exercises[itemIndex]).length,
        exerciseIndex: itemIndex,
        setIndex: itemSetIndex
      }));
    }

    const roundCount = Math.max(
      0,
      ...block.exerciseIndexes.map((itemIndex) =>
        plannedSetsForExercise(exercises[itemIndex]).length
      )
    );
    const steps = [];

    for (let roundIndex = 0; roundIndex < roundCount; roundIndex += 1) {
      block.exerciseIndexes.forEach((itemIndex, groupPosition) => {
        if (plannedSetsForExercise(exercises[itemIndex])[roundIndex]) {
          steps.push({
            blockKey: block.key,
            grouped: true,
            groupType: block.type,
            groupLabel: block.label,
            groupSize: block.exerciseIndexes.length,
            groupPosition,
            roundIndex,
            roundCount,
            exerciseIndex: itemIndex,
            setIndex: roundIndex
          });
        }
      });
    }

    return steps;
  }), [executionBlocks, exercises, setsByExercise]);
  const currentExecutionStepIndex = executionSteps.findIndex(
    (step) => step.exerciseIndex === exerciseIndex && step.setIndex === setIndex
  );
  const currentExecutionStep =
    executionSteps[currentExecutionStepIndex >= 0 ? currentExecutionStepIndex : 0] || null;
  const previousExecutionStep =
    currentExecutionStepIndex > 0 ? executionSteps[currentExecutionStepIndex - 1] : null;
  const nextExecutionStep =
    currentExecutionStepIndex >= 0 && currentExecutionStepIndex < executionSteps.length - 1
      ? executionSteps[currentExecutionStepIndex + 1]
      : null;
  const currentExecutionBlock = currentExecutionStep
    ? executionBlocks.find((block) => block.key === currentExecutionStep.blockKey) || null
    : null;
  const currentGroupExercises = currentExecutionBlock?.exerciseIndexes?.map(
    (itemIndex) => exercises[itemIndex]
  ) || [];
  const nextExerciseStep =
    nextExecutionStep && nextExecutionStep.exerciseIndex !== exerciseIndex
      ? nextExecutionStep
      : null;
  const nextExercise = nextExerciseStep
    ? exercises[nextExerciseStep.exerciseIndex] || null
    : null;
  const nextExercisePlannedSets = nextExercise
    ? plannedSetsForExercise(nextExercise)
    : [];
  const nextExerciseSet = nextExerciseStep
    ? nextExercisePlannedSets[nextExerciseStep.setIndex] || null
    : null;
  const nextExerciseTargetReps =
    nextExerciseSet?.target_reps || nextExercise?.reps || "libere";
  const nextExerciseRecoverySeconds =
    nextExerciseSet?.recovery_seconds ||
    nextExercise?.recovery_seconds ||
    nextExercise?.rest_seconds ||
    90;
  const nextExerciseExecutionNotes = workoutExerciseExecutionText(nextExercise);
  const nextExerciseGroupText = nextExercise
    ? workoutGroupLabel(workoutGroupMetaForExercise(nextExercise))
    : "";

  const setToken =
    currentSet?.id || currentSet?.temp_id || `virtual-${currentSet?.set_number}`;
  const draftKey = exercise && currentSet ? `${exercise.id}-${setToken}` : "";
  const liveDrafts = latestDraftsRef.current || drafts || {};
  const draft = liveDrafts[draftKey] || drafts[draftKey] || {};

  function handleDraftChange(field, value) {
    if (!draftKey || seriesInFlight.current || conflicting) return;

    const baseDrafts = latestDraftsRef.current || drafts || {};
    const executionMarkers = {
      ...(field === "load_kg" ? { _loadTouched: true } : {}),
      ...(field === "reps_done" ? { _repsTouched: true } : {})
    };
    const patch = {
      [field]: value,
      ...executionMarkers
    };

    const nextDrafts = {
      ...baseDrafts,
      [draftKey]: {
        ...(baseDrafts[draftKey] || {}),
        ...patch
      }
    };

    latestDraftsRef.current = nextDrafts;
    setDrafts(nextDrafts);
    setValidationError("");

    if (completedSetKeys.includes(draftKey)) {
      const nextCompletedSetKeys = completedSetKeys.filter((key) => key !== draftKey);
      setCompletedSetKeys(nextCompletedSetKeys);
      persistWorkoutStateNow({
        drafts: nextDrafts,
        completedSetKeys: nextCompletedSetKeys
      });
      return;
    }

    persistWorkoutStateNow({ drafts: nextDrafts });
  }

  const completedCount = completedSetKeys.length;
  const progressPercentage = totalPlannedSets
    ? Math.round((completedCount / totalPlannedSets) * 100)
    : 0;

  const recoverySeconds =
    currentSet?.recovery_seconds ||
    exercise?.recovery_seconds ||
    exercise?.rest_seconds ||
    90;

  const targetReps = currentSet?.target_reps || exercise?.reps || "libere";
  const currentProgression = exercise ? progressionForModalExercise(exercise) : null;
  const currentPrescription = exercise
    ? workoutProgressionPrescriptionText(currentProgression, exercise)
    : "";
  const showRpe = hasValue(currentSet?.target_rpe) || hasValue(exercise?.target_rpe);
  const showRir = hasValue(currentSet?.target_rir) || hasValue(exercise?.target_rir);
  const videoUrl = exercise?.video_url || exercise?.image_url || "";
  const databaseHistory = exercise ? getExerciseHistory(exercise) : [];
  const localSavedHistory = exercise
    ? Object.entries(liveDrafts || {})
        .filter(
          ([key, value]) =>
            key.startsWith(`${exercise.id}-`) &&
            value &&
            (value._logId || value._savedAt) &&
            (hasValue(value.load_kg) || hasValue(value.reps_done))
        )
        .map(([key, value]) => ({
          id: value._logId || `local-${key}`,
          workout_exercise_id: exercise.id,
          load_kg: value.load_kg ?? null,
          reps_done: value.reps_done ?? null,
          rpe: value.rpe ?? null,
          rir: value.rir ?? null,
          created_at: value._savedAt || new Date().toISOString(),
          workout_exercises: {
            exercise_name: exercise.exercise_name || "Esercizio"
          },
          workout_sessions: {
            session_date: String(
              value._savedAt || new Date().toISOString()
            ).slice(0, 10)
          }
        }))
        .sort(
          (a, b) =>
            new Date(b.created_at || 0).getTime() -
            new Date(a.created_at || 0).getTime()
        )
    : [];
  const history = Array.from(
    new Map(
      [...databaseHistory, ...localSavedHistory].map((item, index) => [
        String(item?.id || item?._logId || `history-${index}`),
        item
      ])
    ).values()
  )
    .sort((a, b) => {
      const dateA = new Date(
        a?.workout_sessions?.session_date || a?.created_at || 0
      ).getTime();
      const dateB = new Date(
        b?.workout_sessions?.session_date || b?.created_at || 0
      ).getTime();
      return (Number.isNaN(dateB) ? 0 : dateB) -
        (Number.isNaN(dateA) ? 0 : dateA);
    })
    .slice(0, 12);
  const lastHistory = history[0] || null;
  const canGoPrevious = Boolean(previousExecutionStep);
  const currentSetSaved = Boolean(draftKey && completedSetKeys.includes(draftKey));
  const setHasRequiredExecutionData = hasRequiredSeriesInputs(draft, currentSetSaved);
  const executionLocked = currentSetSaved || resting;

  function hasValue(value) {
    return value !== null && value !== undefined && String(value).trim() !== "";
  }

  function hasRequiredSeriesInputs(draftValue = {}, alreadySaved = false) {
    if (alreadySaved) return true;

    return hasValue(draftValue.load_kg) && hasValue(draftValue.reps_done);
  }

  function currentWeekForPlan() {
    return selectedWeek;
  }

  function progressionForModalExercise(item) {
    const week = currentWeekForPlan();

    return tmfitWorkoutProgressionForWeek(item, week);
  }

  function plannedSetsForExercise(item) {
    return setsByExercise.get(item?.id) || [];
  }

  function setKeyFor(item, set) {
    const token = set?.id || set?.temp_id || `virtual-${set?.set_number}`;
    return `${item?.id}-${token}`;
  }

  function completedSetsForExercise(item) {
    return plannedSetsForExercise(item).filter((set) =>
      completedSetKeys.includes(setKeyFor(item, set))
    ).length;
  }

  function formatElapsed(value) {
    const seconds = Math.max(0, Number(value || 0));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    if (hours > 0) {
      return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }

    return `${minutes}:${String(secs).padStart(2, "0")}`;
  }

  function targetSummaryForSet(set) {
    const parts = [];
    if (hasValue(set?.target_reps || exercise?.reps)) {
      parts.push(`${set?.target_reps || exercise?.reps} reps`);
    }
    const loadLabel = workoutTargetLoadLabel(set?.target_load_text, set?.target_load_kg || exercise?.target_load);
    if (loadLabel) parts.push(loadLabel);
    if (hasValue(set?.recovery_seconds || exercise?.recovery_seconds)) {
      parts.push(`${set?.recovery_seconds || exercise?.recovery_seconds}" rec.`);
    }
    return parts.length ? parts.join(" · ") : "target libero";
  }

  function shouldStartRecoveryAfterCurrentSet() {
    if (!currentExecutionStep?.grouped) return true;

    // In superserie/triset il recupero parte soltanto dopo l'ultimo esercizio
    // del giro. Se il prossimo step appartiene allo stesso giro, si passa subito
    // al prossimo esercizio senza timer.
    if (
      nextExecutionStep &&
      nextExecutionStep.blockKey === currentExecutionStep.blockKey &&
      nextExecutionStep.roundIndex === currentExecutionStep.roundIndex
    ) {
      return false;
    }

    return true;
  }

  function stopActiveRestTimer() {
    void restTimerControllerRef.current?.stop();
  }

  function goPrevious() {
    if (!previousExecutionStep || seriesInFlight.current || conflicting) return;
    stopActiveRestTimer();
    setResting(false);
    persistWorkoutStateNow({
      resting: false, restingUntil: null,
      exerciseIndex: previousExecutionStep.exerciseIndex,
      setIndex: previousExecutionStep.setIndex
    });
    setExerciseIndex(previousExecutionStep.exerciseIndex);
    setSetIndex(previousExecutionStep.setIndex);
  }

  function goNext() {
    if (seriesInFlight.current || conflicting) return;
    stopActiveRestTimer();
    setResting(false);

    if (nextExecutionStep) {
      persistWorkoutStateNow({
        resting: false, restingUntil: null,
        exerciseIndex: nextExecutionStep.exerciseIndex,
        setIndex: nextExecutionStep.setIndex
      });
      setExerciseIndex(nextExecutionStep.exerciseIndex);
      setSetIndex(nextExecutionStep.setIndex);
      return;
    }

    persistWorkoutStateNow({ resting: false, restingUntil: null, finished: true });
    setFinished(true);
  }

  function nextActionLabel() {
    if (!nextExecutionStep) return "Riepilogo";
    if (nextExecutionStep.exerciseIndex === exerciseIndex) return "Prossima serie";
    return "Prossimo esercizio";
  }

  function primaryWorkoutActionLabel() {
    if (saving) return "Salvataggio...";
    return nextActionLabel();
  }

  async function handlePrimaryWorkoutAction() {
    if (seriesInFlight.current || conflicting) return;

    primeTmfitTimerAudio();

    if (!currentSetSaved) {
      if (!setHasRequiredExecutionData) {
        if (typeof window !== "undefined") {
          window.alert("Inserisci peso kg e ripetizioni prima di passare alla prossima serie.");
        }
        return;
      }

      await saveCurrentSet();
      return;
    }

    await goNext();
  }

  function applyLastSet() {
    if (!lastHistory || !draftKey) return;

    handleDraftChange("load_kg", lastHistory.load_kg ?? "");
    handleDraftChange("reps_done", lastHistory.reps_done ?? "");
    if (showRpe) handleDraftChange("rpe", lastHistory.rpe || "");
    if (showRir) handleDraftChange("rir", lastHistory.rir || "");
  }

  function applyTargetSet() {
    if (!currentSet || !draftKey) return;

    const targetKg = workoutTargetLoadKg(currentSet.target_load_text, currentSet.target_load_kg);
    if (targetKg !== "") handleDraftChange("load_kg", targetKg);
    handleDraftChange("reps_done", currentSet.target_reps || (draft.reps_done ?? ""));
    if (showRpe) handleDraftChange("rpe", currentSet.target_rpe || draft.rpe || "");
    if (showRir) handleDraftChange("rir", currentSet.target_rir || draft.rir || "");
  }

  async function saveCurrentSet() {
    if (!exercise || !currentSet || seriesInFlight.current) return;
    const entered = latestDraftsRef.current[draftKey] || {};
    const series = workoutSeries(exercise, currentSet, entered);
    if (!series) {
      setValidationError("Inserisci un peso valido e un numero intero di ripetizioni.");
      return;
    }
    seriesInFlight.current = true;
    setSaving(true);
    setValidationError("");
    try {
      const completed = [...new Set([...latestSnapshot.current.completedSetKeys, draftKey])];
      const nextDrafts = { ...latestDraftsRef.current, [draftKey]: { ...entered, _savedAt: new Date().toISOString() } };
      const startRecovery = shouldStartRecoveryAfterCurrentSet();
      const next = startRecovery ? null : nextExecutionStep;
      const changed = {
        completedSetKeys: completed,
        drafts: nextDrafts,
        resting: startRecovery,
        restingUntil: startRecovery ? Date.now() + Number(recoverySeconds) * 1000 : null,
        exerciseIndex: next?.exerciseIndex ?? exerciseIndex,
        setIndex: next?.setIndex ?? setIndex
      };
      const saved = await persistWorkoutStateNow(changed, { series: { ...series, draftKey } });
      if (!saved) return;
      latestDraftsRef.current = nextDrafts;
      setDrafts(nextDrafts);
      setCompletedSetKeys(completed);
      setResting(startRecovery);
      setExerciseIndex(changed.exerciseIndex);
      setSetIndex(changed.setIndex);
      if (startRecovery) window.setTimeout(() => {
        document.getElementById("tmfit-rest-timer")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    } finally {
      seriesInFlight.current = false;
      setSaving(false);
    }
  }

  async function requestCloseWorkout() {
    if (seriesInFlight.current || completionInFlight.current) return;
    if (!storedSummary && !synced && !conflicting) {
      if (!finished && Object.keys(latestDraftsRef.current).length &&
        !window.confirm("Vuoi uscire da Allenati? Potrai riprendere la seduta dalla scheda.")) return;
      const saved = await persistWorkoutStateNow({ resumeOnLaunch: false, resting: false, restingUntil: null });
      if (!saved) return;
    }
    stopActiveRestTimer();
    onClose();
  }

  function requestFinishWorkout() {
    if (!seriesInFlight.current && !conflicting) setFinishConfirmOpen(true);
  }

  function confirmFinishWorkout() {
    setFinishConfirmOpen(false);
    stopActiveRestTimer();
    void persistWorkoutStateNow({ finished: true, resting: false, restingUntil: null });
    setResting(false);
    setFinished(true);
  }

  async function closeCompletedWorkout() {
    if (completionInFlight.current || storedSummary || conflicting) return;
    const snapshot = latestSnapshot.current;
    const setKeys = new Set(snapshot.completedSetKeys);
    const series = Object.values(local.desired.current.series);
    if (!setKeys.size || series.some((item) => !setKeys.has(item.draftKey))) {
      setValidationError(setKeys.size
        ? "Conferma le serie che hai modificato prima di salvare il riepilogo."
        : "Registra almeno una serie prima di terminare la seduta.");
      return;
    }
    completionInFlight.current = true;
    setCompletingWorkout(true);
    setValidationError("");
    stopActiveRestTimer();
    try {
      await persistWorkoutStateNow({ resting: false, restingUntil: null, finished: true }, { summary: {
        completed_sets: setKeys.size,
        planned_sets: totalPlannedSets,
        duration_seconds: Math.max(0, Math.floor((Date.now() - sessionStartedAt) / 1000)),
        session_rpe: workoutNumber(snapshot.feedback.session_rpe),
        session_feeling: snapshot.feedback.feeling || null,
        client_notes: snapshot.feedback.notes || null
      } });
    } finally {
      completionInFlight.current = false;
      setCompletingWorkout(false);
    }
  }

  async function retryLocal() {
    if (await local.retry()) onReload();
  }

  function returnToSeries() {
    setValidationError("");
    setFinished(false);
    void persistWorkoutStateNow({ finished: false });
  }

  function openVideo() {
    if (!videoUrl || typeof window === "undefined") return;
    window.open(videoUrl, "_blank", "noopener,noreferrer");
  }

  function setStatusClass(index, set) {
    const selected = index === setIndex;
    const done = completedSetKeys.includes(setKeyFor(exercise, set));

    if (selected) return "bg-[#07111f] text-white border-[#07111f]";
    if (done) return "bg-teal-50 text-teal-800 border-teal-200";
    return "bg-white text-slate-500 border-slate-200";
  }

  return createPortal(
    (
      <div role="dialog" aria-modal="true" aria-label={day.title || "Allenamento"}
        className="tmfit-workout-screen fixed inset-0 z-[9999] h-[100dvh] w-screen overflow-hidden bg-[#07111f]">
      <div className="mx-auto flex h-[100dvh] w-full max-w-[480px] flex-col overflow-hidden bg-slate-50 shadow-2xl">
        <div className="shrink-0 bg-[#07111f] px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={requestCloseWorkout}
              className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10 text-white active:scale-[.96]"
              aria-label="Chiudi allenamento"
            >
              <X size={19} />
            </button>

            <div className="min-w-0 flex-1 text-center">
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-teal-300">
                Allenati · Settimana {currentWeekForPlan()}
              </p>
              <h2 className="mt-1 truncate text-base font-black leading-tight">
                {day.title || "Allenamento"}
              </h2>
            </div>

            <div className="rounded-2xl bg-teal-300 px-3 py-2 text-sm font-black text-slate-950">
              {progressPercentage}%
            </div>
          </div>

          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-300">
              <span>{completedCount}/{totalPlannedSets} serie</span>
              <span>{formatElapsed(storedSummary?.duration_seconds ?? elapsedSeconds)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-teal-300 transition-all"
                style={{ width: `${progressPercentage}%` }}
              />
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-4">
          <div className="mb-3 space-y-1 text-xs font-bold text-slate-600" aria-live="polite" role="status">
            {offlineReady && <p>Pronta offline</p>}
            {local.error ? (
              <p className="text-red-700">
                {conflicting ? "Seduta aggiornata in un’altra scheda." : "Salvataggio sul dispositivo non riuscito."}{" "}
                <button type="button" className="underline" onClick={conflicting ? onReload : retryLocal}>
                  {conflicting ? "Ricarica seduta" : "Riprova"}
                </button>
              </p>
            ) : local.writing ? <p>Salvataggio sul dispositivo…</p> : (!storedSummary && !synced && <p>Salvato sul dispositivo</p>)}
            {!local.error && (pending || synced || local.saved.revision > 0) && <p>{workoutUploadLabel(uploadState, activeUpload, online)}</p>}
            {pending && (syncError === "login" || (online && !canSync)) && <button className="underline" type="button" onClick={onReauthenticate}>Accedi per sincronizzare</button>}
            {pending && syncError === "changed" && <p>La scheda è cambiata. Le serie restano su questo dispositivo.</p>}
            {pending && syncError === "migration" && <p>Salvataggio online momentaneamente non disponibile.</p>}
            {pending && online && syncError && syncError !== "login" && <button className="underline" type="button" onClick={onRetrySync}>Riprova sincronizzazione</button>}
          </div>
          {validationError && <p role="alert" className="mb-3 text-sm font-bold text-red-700">{validationError}</p>}
          {storedSummary || synced ? (
            <Card className="space-y-3 p-4">
              <h3 className="text-lg font-black">{synced ? "Allenamento confermato" : "Seduta salvata sul telefono"}</h3>
              <p className="text-sm text-slate-600">{storedSummary?.completed_sets ?? syncedRecord?.receipt?.session?.completed_sets ?? record.receipt?.session?.completed_sets} serie registrate.</p>
              {pending && <ul className="space-y-2 text-sm text-slate-700">
                {Object.values((syncedRecord?.summary ? syncedRecord : local.saved).series).map((entry) => (
                  <li key={workoutSeriesKey(entry)}>
                    {exercises.find((item) => item.id === entry.workout_exercise_id)?.exercise_name || "Esercizio"}
                    {` · Serie ${entry.set_number} · ${entry.load_kg} kg · ${entry.reps_done} rip.`}
                  </li>
                ))}
              </ul>}
              <Button type="button" onClick={onClose} className="w-full bg-[#07111f] text-white">Torna all’allenamento</Button>
              {synced && <button type="button" onClick={onRepeat} className="w-full py-2 text-sm font-bold text-teal-800">Inizia una nuova seduta</button>}
            </Card>
          ) : finished ? (
            <WorkoutCompletionPanel
              completedCount={completedCount}
              totalPlannedSets={totalPlannedSets}
              exerciseCount={exercises.length}
              durationLabel={`${Math.max(1, Math.round(elapsedSeconds / 60))} min`}
              feedback={feedback}
              setFeedback={updateFeedback}
              onConfirm={closeCompletedWorkout}
              onBack={returnToSeries}
              busy={completingWorkout || conflicting}
            />
          ) : !exercise ? (
            <Empty title="Nessun esercizio" text="Questo allenamento non contiene esercizi." />
          ) : (
            <div className="space-y-4 pb-40">
              <Card className="overflow-hidden border-none shadow-md">
                <div className="bg-white p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-400">
                        Esercizio {exerciseIndex + 1}/{Math.max(exercises.length, 1)}
                      </p>
                      <h3 className="mt-2 text-2xl font-black leading-tight text-slate-950">
                        {exercise.exercise_name || "Esercizio"}
                      </h3>
                      {exerciseGroupText && (
                        <div className="mt-2 inline-flex rounded-full bg-teal-50 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-teal-700 ring-1 ring-teal-100">
                          {exerciseGroupText}
                        </div>
                      )}
                      {currentExecutionStep?.grouped && (
                        <div className="mt-3 rounded-2xl border border-teal-100 bg-teal-50 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-teal-700">
                              Sequenza {currentExecutionStep.groupType === "triset" ? "triset" : "superserie"}
                            </p>
                            <Pill className="bg-white text-teal-800">
                              Giro {currentExecutionStep.roundIndex + 1}/{currentExecutionStep.roundCount}
                            </Pill>
                          </div>
                          <p className="mt-2 text-xs font-bold leading-5 text-teal-900">
                            {currentGroupExercises
                              .map((item, index) => `${index + 1}. ${item?.exercise_name || "Esercizio"}`)
                              .join(" → ")}
                          </p>
                          <p className="mt-1 text-[11px] font-semibold text-teal-700">
                            Il recupero parte solo dopo l’ultimo esercizio del giro.
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="rounded-2xl bg-teal-50 px-3 py-2 text-center text-teal-800">
                      <p className="text-base font-black">
                        {completedSetsForExercise(exercise)}/{plannedSets.length}
                      </p>
                      <p className="text-[9px] font-black uppercase tracking-wider">Serie</p>
                    </div>
                  </div>

                  {currentPrescription && currentPrescription !== "—" && (
                    <div className="mt-4 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3">
                      <p className="text-[10px] font-black uppercase tracking-[0.18em] text-teal-700">
                        Prescrizione settimana {currentWeekForPlan()}
                      </p>
                      <p className="mt-1 text-lg font-black text-slate-950">
                        {currentPrescription}
                      </p>
                    </div>
                  )}

                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <div className="rounded-2xl bg-slate-50 p-3 text-center">
                      <p className="text-xl font-black text-slate-950">
                        {Math.min(setIndex + 1, plannedSets.length)}/{plannedSets.length}
                      </p>
                      <p className="text-[10px] font-black uppercase text-slate-400">Serie corrente</p>
                    </div>
                    <div className="rounded-2xl bg-slate-50 p-3 text-center">
                      <p className="truncate text-xl font-black text-slate-950">{targetReps}</p>
                      <p className="text-[10px] font-black uppercase text-slate-400">Reps target</p>
                    </div>
                    <div className="rounded-2xl bg-slate-50 p-3 text-center">
                      <p className="text-xl font-black text-slate-950">{recoverySeconds}"</p>
                      <p className="text-[10px] font-black uppercase text-slate-400">Rec.</p>
                    </div>
                  </div>

                  {nextExercise && (
                    <button
                      type="button"
                      onClick={() => setNextExercisePreviewOpen(true)}
                      className="mt-4 w-full rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-left active:scale-[.99]"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700">
                            Vedi prossimo esercizio
                          </p>
                          <p className="mt-1 truncate text-sm font-black text-slate-950">
                            {nextExercise.exercise_name || "Esercizio successivo"}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-xl bg-white px-3 py-2 text-[10px] font-black uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-100">
                          Anteprima
                        </span>
                      </div>
                    </button>
                  )}

                  {(exerciseExecutionNotes || videoUrl) && (
                    <div className="mt-4 grid gap-2">
                      {exerciseExecutionNotes && (
                        <div className="rounded-2xl bg-amber-50 p-4 text-sm font-bold leading-6 text-amber-900">
                          <span className="font-black">Esecuzione: </span>
                          {exerciseExecutionNotes}
                        </div>
                      )}
                      {videoUrl && (
                        <button
                          type="button"
                          onClick={openVideo}
                          className="rounded-2xl bg-[#07111f] px-4 py-3 text-sm font-black text-white active:scale-[.97]"
                        >
                          Vedi esecuzione
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </Card>

              {resting && (
                <div>
                  <RestTimer
                    seconds={recoverySeconds}
                    autoStart
                    prominent
                    userId={userId}
                    clientId={clientId}
                    timerKey={`${plan?.id || "plan"}-${day?.id || "day"}-${
                      draftKey || `${exerciseIndex}-${setIndex}`
                    }`}
                    controllerRef={restTimerControllerRef}
                    offlineAlarmAt={resume.resting && resume.exerciseIndex === exerciseIndex && resume.setIndex === setIndex ? resume.restingUntil : null}
                    onAlarmAtChange={(alarmAt) => { void persistWorkoutStateNow({ restingUntil: alarmAt }); }}
                    exerciseName={
                      nextExecutionStep
                        ? exercises[nextExecutionStep.exerciseIndex]?.exercise_name ||
                          exercise?.exercise_name ||
                          ""
                        : exercise?.exercise_name || ""
                    }
                    currentSeries={
                      nextExecutionStep
                        ? nextExecutionStep.setIndex + 1
                        : Math.min(setIndex + 2, plannedSets.length)
                    }
                    totalSeries={
                      nextExecutionStep
                        ? plannedSetsForExercise(
                            exercises[nextExecutionStep.exerciseIndex]
                          ).length
                        : plannedSets.length
                    }
                    workoutName={
                      day?.day_name || day?.name || plan?.name || "Allenamento"
                    }
                  />
                </div>
              )}

              <Card className="p-4 shadow-md">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.22em] text-slate-400">
                      Serie attuale
                    </p>
                    <h4 className="mt-1 text-xl font-black text-slate-950">
                      Serie {setIndex + 1} di {plannedSets.length}
                    </h4>
                    {workoutTargetLoadLabel(currentSet?.target_load_text, currentSet?.target_load_kg) && (
                      <p className="mt-1 text-sm font-bold text-teal-700">
                        Carico target: {workoutTargetLoadLabel(currentSet?.target_load_text, currentSet?.target_load_kg)}
                      </p>
                    )}
                  </div>
                  <Pill
                    className={
                      completedSetKeys.includes(draftKey)
                        ? "bg-teal-300 text-slate-950"
                        : "bg-[#07111f] text-white"
                    }
                  >
                    {completedSetKeys.includes(draftKey) ? "Salvata" : "Da fare"}
                  </Pill>
                </div>

                <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
                  {plannedSets.map((set, index) => (
                    <button
                      key={set.id || set.temp_id || index}
                      type="button"
                      onClick={() => {
                        if (seriesInFlight.current || conflicting) return;
                        stopActiveRestTimer();
                        setSetIndex(index);
                        setResting(false);
                        void persistWorkoutStateNow({ setIndex: index, resting: false, restingUntil: null });
                      }}
                      className={`min-w-[84px] rounded-2xl border px-3 py-3 text-center text-xs font-black active:scale-[.97] ${setStatusClass(index, set)}`}
                    >
                      Serie {index + 1}
                      <span className="mt-1 block text-[10px] opacity-75">
                        {completedSetKeys.includes(setKeyFor(exercise, set))
                          ? "salvata"
                          : index === setIndex
                          ? "attuale"
                          : ""}
                      </span>
                    </button>
                  ))}
                </div>

                {executionLocked ? (
                  <div className="mt-5 rounded-[1.35rem] border border-teal-200 bg-teal-50 p-4">
                    <p className="text-[11px] font-black uppercase tracking-[0.22em] text-teal-700">
                      Serie salvata
                    </p>
                    <h5 className="mt-1 text-lg font-black text-slate-950">
                      Valori eseguiti bloccati
                    </h5>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-white p-4 text-center">
                        <p className="text-2xl font-black text-slate-950">
                          {draft.load_kg ?? "—"}
                        </p>
                        <p className="text-[10px] font-black uppercase text-slate-400">
                          Kg eseguiti
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white p-4 text-center">
                        <p className="text-2xl font-black text-slate-950">
                          {draft.reps_done ?? "—"}
                        </p>
                        <p className="text-[10px] font-black uppercase text-slate-400">
                          Reps eseguite
                        </p>
                      </div>
                    </div>

                    {(hasValue(draft.rpe) || hasValue(draft.rir)) && (
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        {hasValue(draft.rpe) && (
                          <div className="rounded-2xl bg-white px-4 py-3 text-center">
                            <p className="text-lg font-black text-slate-950">{draft.rpe}</p>
                            <p className="text-[10px] font-black uppercase text-slate-400">RPE</p>
                          </div>
                        )}
                        {hasValue(draft.rir) && (
                          <div className="rounded-2xl bg-white px-4 py-3 text-center">
                            <p className="text-lg font-black text-slate-950">{draft.rir}</p>
                            <p className="text-[10px] font-black uppercase text-slate-400">RIR</p>
                          </div>
                        )}
                      </div>
                    )}

                    <p className="mt-3 text-xs font-bold leading-5 text-teal-800">
                      Durante il recupero la serie non è modificabile. Per continuare usa il pulsante in basso.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <Label title="Peso kg *">
                        <Input
                          inputMode="decimal"
                          value={draft.load_kg ?? ""}
                          onChange={(event) => handleDraftChange("load_kg", event.target.value)}
                          placeholder="80"
                          className="h-14 text-center text-xl font-black"
                        />
                      </Label>

                      <Label title="Ripetizioni *">
                        <Input
                          inputMode="numeric"
                          value={draft.reps_done ?? ""}
                          onChange={(event) => handleDraftChange("reps_done", event.target.value)}
                          placeholder="10"
                          className="h-14 text-center text-xl font-black"
                        />
                      </Label>
                    </div>

                    {(showRpe || showRir) && (
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        {showRpe && (
                          <Label title={`RPE target ${currentSet?.target_rpe || exercise?.target_rpe || ""}`}>
                            <Input
                              inputMode="decimal"
                              value={draft.rpe || ""}
                              onChange={(event) => handleDraftChange("rpe", event.target.value)}
                              placeholder="8"
                              className="h-12 text-center text-base font-black"
                            />
                          </Label>
                        )}

                        {showRir && (
                          <Label title={`RIR target ${currentSet?.target_rir || exercise?.target_rir || ""}`}>
                            <Input
                              inputMode="decimal"
                              value={draft.rir || ""}
                              onChange={(event) => handleDraftChange("rir", event.target.value)}
                              placeholder="2"
                              className="h-12 text-center text-base font-black"
                            />
                          </Label>
                        )}
                      </div>
                    )}
                  </>
                )}

                {!executionLocked && (
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={applyLastSet}
                      disabled={!lastHistory}
                      className="rounded-2xl border border-slate-200 bg-white px-3 py-3 text-xs font-black text-slate-700 disabled:opacity-40"
                    >
                      Usa ultimo
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryModalOpen(true)}
                      disabled={history.length === 0}
                      className="rounded-2xl border border-slate-200 bg-white px-3 py-3 text-xs font-black text-slate-700 disabled:opacity-40"
                    >
                      Storico pesi
                    </button>
                    <button
                      type="button"
                      onClick={applyTargetSet}
                      disabled={!currentSet}
                      className="col-span-2 rounded-2xl border border-slate-200 bg-white px-3 py-3 text-xs font-black text-slate-700 disabled:opacity-40"
                    >
                      Usa target
                    </button>
                  </div>
                )}

                {lastHistory && (
                  <div className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-xs font-bold leading-5 text-slate-600">
                    Ultima volta: {lastHistory.load_kg || "—"} kg · {lastHistory.reps_done || "—"} reps
                    {hasValue(lastHistory.rpe) ? ` · RPE ${lastHistory.rpe}` : ""}
                    {hasValue(lastHistory.rir) ? ` · RIR ${lastHistory.rir}` : ""}
                  </div>
                )}

                <div
                  className={`mt-5 rounded-[1.35rem] px-4 py-3 text-center text-sm font-black ${
                    currentSetSaved
                      ? "bg-teal-50 text-teal-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {currentSetSaved
                    ? "Serie salvata. Peso e reps restano bloccati."
                    : setHasRequiredExecutionData
                    ? currentExecutionStep?.grouped && !shouldStartRecoveryAfterCurrentSet()
                      ? "Premi Prossimo esercizio: la serie viene salvata e passi subito al movimento successivo."
                      : nextExecutionStep?.exerciseIndex === exerciseIndex
                      ? "Premi Prossima serie: salvi i valori e parte il recupero."
                      : nextExecutionStep
                      ? "Premi Prossimo esercizio: salvi i valori e parte il recupero prima del cambio esercizio."
                      : "Premi Riepilogo per salvare l’ultima serie."
                    : "Compila peso kg e ripetizioni: senza questi dati non puoi proseguire."}
                </div>
              </Card>
            </div>
          )}
        </div>

        {historyModalOpen && exercise && (
          <div className="fixed inset-0 z-[160] flex items-end justify-center bg-slate-950/65 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-8 backdrop-blur-sm">
            <div className="max-h-[82dvh] w-full max-w-[440px] overflow-y-auto rounded-[1.8rem] bg-white p-4 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-black uppercase tracking-[0.24em] text-teal-700">
                    Storico pesi
                  </p>
                  <h3 className="mt-1 truncate text-xl font-black text-slate-950">
                    {exercise.exercise_name || "Esercizio"}
                  </h3>
                  <p className="mt-1 text-xs font-bold text-slate-500">
                    Ultimi carichi registrati per questo esercizio.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(false)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 active:scale-[.96]"
                  aria-label="Chiudi storico pesi"
                >
                  <X size={18} />
                </button>
              </div>

              <ExerciseHistoryBox history={history} />

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(false)}
                  className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-700"
                >
                  Chiudi
                </button>

                <button
                  type="button"
                  onClick={() => {
                    applyLastSet();
                    setHistoryModalOpen(false);
                  }}
                  disabled={!lastHistory}
                  className="rounded-2xl bg-teal-300 px-4 py-3 text-sm font-black text-slate-950 disabled:opacity-40"
                >
                  Usa ultimo
                </button>
              </div>
            </div>
          </div>
        )}

        {nextExercisePreviewOpen && nextExercise && (
          <div className="fixed inset-0 z-[170] flex items-end justify-center bg-slate-950/65 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-8 backdrop-blur-sm">
            <div className="max-h-[82dvh] w-full max-w-[440px] overflow-y-auto rounded-[1.8rem] bg-white p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-black uppercase tracking-[0.22em] text-emerald-700">
                    Prossimo esercizio
                  </p>
                  <h3 className="mt-1 text-2xl font-black leading-tight text-slate-950">
                    {nextExercise.exercise_name || "Esercizio"}
                  </h3>
                  {nextExerciseGroupText && (
                    <div className="mt-2 inline-flex rounded-full bg-emerald-50 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-100">
                      {nextExerciseGroupText}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setNextExercisePreviewOpen(false)}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 active:scale-[.96]"
                  aria-label="Chiudi anteprima prossimo esercizio"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-slate-50 p-3 text-center">
                  <p className="text-xl font-black text-slate-950">{nextExercisePlannedSets.length}</p>
                  <p className="text-[10px] font-black uppercase text-slate-400">Serie</p>
                </div>
                <div className="rounded-2xl bg-slate-50 p-3 text-center">
                  <p className="truncate text-xl font-black text-slate-950">{nextExerciseTargetReps}</p>
                  <p className="text-[10px] font-black uppercase text-slate-400">Reps</p>
                </div>
                <div className="rounded-2xl bg-slate-50 p-3 text-center">
                  <p className="text-xl font-black text-slate-950">{nextExerciseRecoverySeconds}"</p>
                  <p className="text-[10px] font-black uppercase text-slate-400">Rec.</p>
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700">
                  Quando ci arrivi
                </p>
                <p className="mt-1 text-sm font-bold leading-5 text-emerald-950">
                  Partirai dalla serie {nextExerciseStep.setIndex + 1} di {nextExercisePlannedSets.length}.
                </p>
              </div>

              {nextExerciseExecutionNotes && (
                <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm font-bold leading-6 text-amber-900">
                  <span className="font-black">Esecuzione: </span>
                  {nextExerciseExecutionNotes}
                </div>
              )}

              {(nextExercise.video_url || nextExercise.image_url) && (
                <button
                  type="button"
                  onClick={() => {
                    const url = nextExercise.video_url || nextExercise.image_url;
                    if (url && typeof window !== "undefined") {
                      window.open(url, "_blank", "noopener,noreferrer");
                    }
                  }}
                  className="mt-4 w-full rounded-2xl bg-[#07111f] px-4 py-3 text-sm font-black text-white active:scale-[.98]"
                >
                  Vedi esecuzione
                </button>
              )}

              <button
                type="button"
                onClick={() => setNextExercisePreviewOpen(false)}
                className="mt-3 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-700"
              >
                Chiudi anteprima
              </button>
            </div>
          </div>
        )}

        {finishConfirmOpen && (
          <div className="fixed inset-0 z-[180] flex items-center justify-center bg-slate-950/70 px-5 backdrop-blur-sm">
            <div className="w-full max-w-[400px] rounded-[1.8rem] bg-white p-5 text-center shadow-2xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-xl font-black text-red-600">
                !
              </div>
              <p className="mt-4 text-[11px] font-black uppercase tracking-[0.2em] text-red-600">
                Termina allenamento
              </p>
              <h3 className="mt-2 text-xl font-black text-slate-950">
                Sei sicuro di voler terminare?
              </h3>
              <p className="mt-2 text-sm font-semibold leading-6 text-slate-500">
                {completedCount < totalPlannedSets
                  ? `Hai salvato ${completedCount}/${totalPlannedSets} serie. Le serie mancanti resteranno non completate.`
                  : "Hai completato tutte le serie. Passerai al riepilogo finale dell’allenamento."}
              </p>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFinishConfirmOpen(false)}
                  className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-700"
                >
                  Continua
                </button>
                <button
                  type="button"
                  onClick={confirmFinishWorkout}
                  className="rounded-2xl bg-red-500 px-4 py-3 text-sm font-black text-white active:scale-[.98]"
                >
                  Sì, termina
                </button>
              </div>
            </div>
          </div>
        )}

        {!finished && !storedSummary && !synced && exercise && (
          <div className="shrink-0 bg-slate-50/95 px-4 pb-[calc(0.85rem+env(safe-area-inset-bottom))] pt-2">
            <div className="grid grid-cols-[0.82fr_0.72fr_1.46fr] gap-2 rounded-[1.35rem] border border-slate-200 bg-white/95 p-2 shadow-[0_-10px_30px_rgba(15,23,42,0.16)] backdrop-blur-xl">
              <button
                type="button"
                onClick={goPrevious}
                disabled={!canGoPrevious || saving}
                className="min-h-[48px] rounded-2xl border border-slate-200 bg-white px-2 py-3 text-xs font-black text-slate-700 disabled:opacity-40"
              >
                Indietro
              </button>
              <button
                type="button"
                onClick={requestFinishWorkout}
                disabled={saving}
                className="min-h-[48px] rounded-2xl bg-red-500 px-2 py-3 text-xs font-black text-white shadow-sm active:scale-[.98] disabled:opacity-40"
              >
                Fine
              </button>
              <button
                type="button"
                onClick={handlePrimaryWorkoutAction}
                disabled={saving || !currentSet || (!currentSetSaved && !setHasRequiredExecutionData)}
                className="min-h-[48px] rounded-2xl bg-emerald-500 px-3 py-3 text-xs font-black leading-tight text-white shadow-sm active:scale-[.98] disabled:opacity-50"
              >
                {primaryWorkoutActionLabel()}
              </button>
            </div>
          </div>
        )}

        </div>
      </div>
    ),
    document.body
  );
}

function CoachMonitorPanel({
  selectedClient,
  checkins = [],
  sessions = [],
  logs = [],
  plans = [],
  photos = [],
  openStorageFile,
  openWorkoutSessionId = "",
  onWorkoutSessionOpened
}) {
  const clientId = selectedClient?.id ? String(selectedClient.id) : null;
  const visibleCheckins = clientId
    ? checkins.filter((item) => String(item.client_id) === clientId)
    : checkins;
  const visibleSessions = clientId
    ? sessions.filter((item) => String(item.client_id) === clientId)
    : sessions;
  const visibleLogs = clientId
    ? logs.filter((item) =>
        String(item.workout_sessions?.client_id || item.client_id || clientId) === clientId
      )
    : logs;
  const visiblePhotos = clientId
    ? photos.filter((item) => String(item.client_id) === clientId)
    : photos;
  const [selectedCheckinDetail, setSelectedCheckinDetail] = useState(null);
  const [selectedWorkoutReport, setSelectedWorkoutReport] = useState(null);

  function formatDate(value, includeTime = false) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);

    return date.toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "2-digit",
      ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {})
    });
  }

  function daysFrom(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
  }

  function getCheckinAlerts(checkin) {
    if (!checkin) return [];
    const alerts = [];

    if (Number(checkin.energy_level) > 0 && Number(checkin.energy_level) <= 4) {
      alerts.push({ label: "Energia bassa", text: `${checkin.energy_level}/10`, tone: "red" });
    }
    if (Number(checkin.sleep_quality) > 0 && Number(checkin.sleep_quality) <= 4) {
      alerts.push({ label: "Sonno basso", text: `${checkin.sleep_quality}/10`, tone: "red" });
    }
    if (Number(checkin.stress_level) >= 8) {
      alerts.push({ label: "Stress alto", text: `${checkin.stress_level}/10`, tone: "red" });
    }
    if (Number(checkin.diet_adherence) > 0 && Number(checkin.diet_adherence) <= 5) {
      alerts.push({ label: "Aderenza dieta bassa", text: `${checkin.diet_adherence}/10`, tone: "amber" });
    }
    if (Number(checkin.training_adherence) > 0 && Number(checkin.training_adherence) <= 5) {
      alerts.push({ label: "Aderenza allenamento bassa", text: `${checkin.training_adherence}/10`, tone: "amber" });
    }
    if (checkin.diet_difficulty === "si") {
      alerts.push({ label: "Difficoltà con la dieta", text: checkin.diet_difficulty_notes || "Segnalata dal cliente", tone: "amber" });
    }
    if (checkin.training_difficulty === "si") {
      alerts.push({ label: "Difficoltà in allenamento", text: checkin.training_difficulty_notes || "Segnalata dal cliente", tone: "amber" });
    }

    return alerts;
  }

  const workoutDayById = new Map();
  const workoutPlanById = new Map();

  (plans || []).forEach((plan) => {
    workoutPlanById.set(String(plan.id), plan);
    (plan.workout_weeks || []).forEach((week) => {
      (week.workout_days || []).forEach((day) => {
        workoutDayById.set(String(day.id), { day, plan });
      });
    });
  });

  function plannedSetsForMonitorExercise(exercise) {
    const realSets = exercise?.workout_exercise_sets || [];
    if (realSets.length > 0) return realSets.length;
    return Math.max(1, Number(exercise?.sets || exercise?.series) || 1);
  }

  function plannedSetsForSession(sessionItem) {
    const linked = workoutDayById.get(String(sessionItem?.day_id || ""));
    const day = linked?.day;
    if (!day) return 0;

    return (day.workout_blocks || [])
      .flatMap((block) => block.workout_exercises || [])
      .reduce((sum, exercise) => sum + plannedSetsForMonitorExercise(exercise), 0);
  }

  const logsBySession = new Map();
  visibleLogs.forEach((log) => {
    const sessionId = String(log.session_id || "");
    if (!sessionId) return;
    if (!logsBySession.has(sessionId)) logsBySession.set(sessionId, []);
    logsBySession.get(sessionId).push(log);
  });

  const workoutReports = visibleSessions
    .map((sessionItem) => {
      const sessionLogs = [...(logsBySession.get(String(sessionItem.id)) || [])].sort(
        (left, right) => {
          const leftTime = new Date(left.created_at || 0).getTime();
          const rightTime = new Date(right.created_at || 0).getTime();
          return leftTime - rightTime;
        }
      );
      const linked = workoutDayById.get(String(sessionItem.day_id || ""));
      const linkedPlan = linked?.plan || workoutPlanById.get(String(sessionItem.plan_id || ""));
      const exerciseGroups = new Map();

      sessionLogs.forEach((log) => {
        const exerciseKey = String(
          log.workout_exercise_id || log.workout_exercises?.exercise_name || "exercise"
        );
        if (!exerciseGroups.has(exerciseKey)) {
          exerciseGroups.set(exerciseKey, {
            key: exerciseKey,
            name: log.workout_exercises?.exercise_name || "Esercizio",
            sets: []
          });
        }
        exerciseGroups.get(exerciseKey).sets.push(log);
      });

      const completedSets = sessionLogs.filter((log) => log.completed !== false).length;
      const plannedSets = plannedSetsForSession(sessionItem);
      const totalVolume = sessionLogs.reduce((sum, log) => {
        const load = Number(log.load_kg) || 0;
        const reps = Number(log.reps_done) || 0;
        return sum + load * reps;
      }, 0);
      const rpeValues = sessionLogs.map((log) => Number(log.rpe)).filter((value) => value > 0);
      const rirValues = sessionLogs.map((log) => Number(log.rir)).filter((value) => value >= 0 && Number.isFinite(value));
      const completion = plannedSets
        ? Math.min(100, Math.round((completedSets / plannedSets) * 100))
        : completedSets > 0
        ? 100
        : 0;

      return {
        session: sessionItem,
        date: sessionItem.created_at || sessionItem.session_date,
        title: linked?.day?.title || linkedPlan?.title || "Allenamento",
        planTitle: linkedPlan?.title || "Programma",
        completedSets,
        plannedSets,
        completion,
        totalVolume,
        averageRpe: rpeValues.length
          ? rpeValues.reduce((sum, value) => sum + value, 0) / rpeValues.length
          : null,
        averageRir: rirValues.length
          ? rirValues.reduce((sum, value) => sum + value, 0) / rirValues.length
          : null,
        durationSeconds: Number(sessionItem.duration_seconds) || 0,
        sessionRpe: Number(sessionItem.session_rpe) || null,
        sessionFeeling: sessionItem.session_feeling || "",
        clientNotes: sessionItem.client_notes || "",
        exerciseCount: exerciseGroups.size,
        exercises: Array.from(exerciseGroups.values())
      };
    })
    .filter((report) => report.completedSets > 0)
    .sort((left, right) => new Date(right.date || 0) - new Date(left.date || 0));

  useEffect(() => {
    if (!openWorkoutSessionId) return;

    const target = workoutReports.find(
      (report) => String(report.session?.id) === String(openWorkoutSessionId)
    );

    if (!target) return;

    setSelectedWorkoutReport(target);
    onWorkoutSessionOpened?.();
  }, [
    openWorkoutSessionId,
    visibleSessions.length,
    visibleLogs.length,
    plans.length
  ]);

  const latestCheckin = visibleCheckins[0] || null;
  const latestPhoto = visiblePhotos[0] || null;
  const latestWorkout = workoutReports[0] || null;
  const latestCheckinDays = daysFrom(latestCheckin?.checkin_date || latestCheckin?.created_at);
  const latestPhotoDays = daysFrom(latestPhoto?.photo_date || latestPhoto?.created_at);
  const latestWorkoutDays = daysFrom(latestWorkout?.date);
  const alerts = getCheckinAlerts(latestCheckin);

  const selectedCheckinMetrics = selectedCheckinDetail
    ? [
        ["Peso", selectedCheckinDetail.weight_kg ? `${selectedCheckinDetail.weight_kg} kg` : "—"],
        ["Energia", selectedCheckinDetail.energy_level ? `${selectedCheckinDetail.energy_level}/10` : "—"],
        ["Sonno", selectedCheckinDetail.sleep_quality ? `${selectedCheckinDetail.sleep_quality}/10` : "—"],
        ["Fame", selectedCheckinDetail.hunger_level ? `${selectedCheckinDetail.hunger_level}/10` : "—"],
        ["Stress", selectedCheckinDetail.stress_level ? `${selectedCheckinDetail.stress_level}/10` : "—"],
        ["Digestione", selectedCheckinDetail.digestion_level ? `${selectedCheckinDetail.digestion_level}/10` : "—"],
        ["Aderenza dieta", selectedCheckinDetail.diet_adherence ? `${selectedCheckinDetail.diet_adherence}/10` : "—"],
        ["Aderenza allenamento", selectedCheckinDetail.training_adherence ? `${selectedCheckinDetail.training_adherence}/10` : "—"],
        ["Acqua", selectedCheckinDetail.water_liters ? `${selectedCheckinDetail.water_liters} L` : "—"],
        ["Passi", selectedCheckinDetail.steps ? `${selectedCheckinDetail.steps}` : "—"]
      ]
    : [];

  const kpis = [
    {
      label: "Ultimo check-in",
      value: latestCheckinDays === null ? "—" : `${latestCheckinDays}g fa`,
      text: latestCheckin ? formatDate(latestCheckin.checkin_date || latestCheckin.created_at) : "Non presente"
    },
    {
      label: "Allenamenti",
      value: workoutReports.length,
      text: latestWorkoutDays === null ? "Nessun allenamento" : `Ultimo ${latestWorkoutDays}g fa`
    },
    {
      label: "Foto progressi",
      value: visiblePhotos.length,
      text: latestPhotoDays === null ? "Non presenti" : `Ultima ${latestPhotoDays}g fa`
    }
  ];

  function formatDecimal(value, digits = 1) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
    return Number(value).toLocaleString("it-IT", {
      maximumFractionDigits: digits,
      minimumFractionDigits: Number(value) % 1 === 0 ? 0 : digits
    });
  }

  return (
    <div className="space-y-4">
      <Card className="border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">Update cliente</p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">
              {selectedClient ? fullName(selectedClient) : "Monitor clienti"}
            </h2>
            <p className="mt-1 text-sm font-semibold text-slate-500">
              Check-in, resoconti allenamento e foto in un’unica schermata.
            </p>
          </div>

          <Pill className={alerts.length ? "bg-red-100 text-red-700" : "bg-teal-100 text-teal-700"}>
            {alerts.length ? `${alerts.length} alert` : "Tutto ok"}
          </Pill>
        </div>
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        {kpis.map((item) => (
          <Card key={item.label} className="border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">{item.label}</p>
            <p className="mt-2 text-3xl font-black text-slate-950">{item.value}</p>
            <p className="mt-1 text-sm font-bold text-slate-500">{item.text}</p>
          </Card>
        ))}
      </div>

      <Card className="border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-lg font-black text-slate-950">Resoconti allenamento</h3>
          <Pill className="bg-slate-100 text-slate-700">Aggiornamento automatico</Pill>
        </div>

        <div className="space-y-3">
          {workoutReports.slice(0, 12).map((report) => (
            <button
              key={report.session.id}
              type="button"
              onClick={() => setSelectedWorkoutReport(report)}
              className="w-full rounded-3xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:border-teal-200 hover:bg-teal-50/40 active:scale-[.99]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-lg font-black text-slate-950">{report.title}</p>
                  <p className="mt-1 text-xs font-bold text-slate-500">
                    {report.planTitle} · {formatDate(report.date, true)}
                  </p>
                </div>
                <Pill className={report.completion >= 100 ? "bg-teal-100 text-teal-800" : "bg-amber-100 text-amber-800"}>
                  {report.completion >= 100 ? "Completato" : `${report.completion}% svolto`}
                </Pill>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-2xl bg-white p-3">
                  <p className="text-xl font-black text-slate-950">{report.exerciseCount}</p>
                  <p className="text-[10px] font-black uppercase text-slate-400">Esercizi</p>
                </div>
                <div className="rounded-2xl bg-white p-3">
                  <p className="text-xl font-black text-slate-950">
                    {report.completedSets}/{report.plannedSets || report.completedSets}
                  </p>
                  <p className="text-[10px] font-black uppercase text-slate-400">Serie</p>
                </div>
                <div className="rounded-2xl bg-white p-3">
                  <p className="text-xl font-black text-slate-950">{formatDecimal(report.totalVolume, 0)}</p>
                  <p className="text-[10px] font-black uppercase text-slate-400">Volume kg</p>
                </div>
                <div className="rounded-2xl bg-white p-3">
                  <p className="text-xl font-black text-slate-950">{formatDecimal(report.averageRpe)}</p>
                  <p className="text-[10px] font-black uppercase text-slate-400">RPE medio</p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full rounded-full bg-teal-400" style={{ width: `${report.completion}%` }} />
                </div>
                <span className="rounded-full bg-[#07111f] px-3 py-1 text-[11px] font-black text-white">
                  Vedi resoconto
                </span>
              </div>
            </button>
          ))}

          {workoutReports.length === 0 && (
            <Empty title="Nessun allenamento" text="Quando il cliente salva le serie, il resoconto apparirà qui." />
          )}
        </div>
      </Card>

      <Card className="border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-lg font-black text-slate-950">Alert ultimo update</h3>
          <Pill className="bg-slate-100 text-slate-700">Ultimo update</Pill>
        </div>

        {alerts.length > 0 ? (
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {alerts.map((alert) => (
              <div
                key={`${alert.label}-${alert.text}`}
                className={`rounded-2xl border p-3 ${
                  alert.tone === "red"
                    ? "border-red-200 bg-red-50 text-red-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                <p className="text-sm font-black">{alert.label}</p>
                <p className="mt-1 text-xs font-bold">{alert.text}</p>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="Nessun alert critico" text="L’ultimo check-in non mostra segnali critici evidenti." />
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <Card className="border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-lg font-black text-slate-950">Update recenti</h3>
          <div className="mt-3 space-y-2">
            {visibleCheckins.slice(0, 6).map((checkin) => (
              <button
                key={checkin.id}
                type="button"
                onClick={() => setSelectedCheckinDetail(checkin)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 text-left transition hover:border-teal-200 hover:bg-teal-50/50 active:scale-[.99]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-black text-slate-950">{formatDate(checkin.checkin_date || checkin.created_at)}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill className="bg-white text-slate-700">Peso {checkin.weight_kg || "—"} kg</Pill>
                    <span className="rounded-full bg-[#07111f] px-3 py-1 text-[11px] font-black text-white">Vedi tutto</span>
                  </div>
                </div>
                <p className="mt-2 text-sm font-bold text-slate-600">
                  Energia {checkin.energy_level || "—"}/10 · Sonno {checkin.sleep_quality || "—"}/10 · Stress {checkin.stress_level || "—"}/10
                </p>
                <p className="mt-1 text-sm font-bold text-slate-500">
                  Dieta {checkin.diet_adherence || "—"}/10 · Allenamento {checkin.training_adherence || "—"}/10
                </p>
                {checkin.notes && (
                  <p className="mt-2 line-clamp-2 rounded-xl bg-white p-2 text-sm font-semibold text-slate-600">{checkin.notes}</p>
                )}
              </button>
            ))}

            {visibleCheckins.length === 0 && (
              <Empty title="Nessun update" text="Non ci sono update da visualizzare." />
            )}
          </div>
        </Card>

        <Card className="border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-lg font-black text-slate-950">Ultime serie registrate</h3>
          <div className="mt-3 space-y-2">
            {visibleLogs.slice(0, 8).map((log) => (
              <div key={log.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-black text-slate-950">{log.workout_exercises?.exercise_name || "Esercizio"}</p>
                  <Pill className="bg-white text-slate-700">{formatDate(log.created_at || log.session_date)}</Pill>
                </div>
                <p className="mt-2 text-sm font-bold text-slate-600">
                  {log.load_kg || "—"} kg · {log.reps_done || "—"} reps · RPE {log.rpe || "—"} · RIR {log.rir || "—"}
                </p>
              </div>
            ))}

            {visibleLogs.length === 0 && (
              <Empty title="Nessuna serie" text="Non ci sono serie registrate." />
            )}
          </div>
        </Card>
      </div>

      <Card className="border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-lg font-black text-slate-950">Foto progressi</h3>
          <Pill className="bg-slate-100 text-slate-700">{visiblePhotos.length} foto</Pill>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {visiblePhotos.slice(0, 8).map((photo) => (
            <div key={photo.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
              <p className="font-black text-slate-950">{formatDate(photo.photo_date || photo.created_at)}</p>
              <p className="mt-1 text-xs font-bold text-slate-500">{photo.photo_type || photo.file_name || "Foto progressi"}</p>
              {photo.file_path && (
                <Button
                  type="button"
                  onClick={() => openStorageFile("progress-photos", photo.file_path)}
                  className="mt-3 w-full border border-slate-200 bg-white text-slate-700"
                >
                  Apri
                </Button>
              )}
            </div>
          ))}

          {visiblePhotos.length === 0 && (
            <Empty title="Nessuna foto" text="Non ci sono foto progressi." />
          )}
        </div>
      </Card>

      {selectedWorkoutReport && (
        <div className="fixed inset-0 z-[125] flex items-end justify-center bg-slate-950/70 px-3 pb-4 pt-10 backdrop-blur-sm md:items-center md:px-6 md:py-8">
          <button
            type="button"
            aria-label="Chiudi resoconto allenamento"
            onClick={() => setSelectedWorkoutReport(null)}
            className="absolute inset-0"
          />

          <div className="relative z-[126] max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[2rem] bg-white p-5 shadow-2xl md:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div className="min-w-0">
                <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">Resoconto allenamento</p>
                <h3 className="mt-2 text-2xl font-black text-slate-950">{selectedWorkoutReport.title}</h3>
                <p className="mt-1 text-sm font-bold text-slate-500">
                  {selectedWorkoutReport.planTitle} · {formatDate(selectedWorkoutReport.date, true)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWorkoutReport(null)}
                className="rounded-2xl bg-slate-100 p-3 text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              {[
                ["Completamento", `${selectedWorkoutReport.completion}%`],
                ["Durata", selectedWorkoutReport.durationSeconds ? `${Math.max(1, Math.round(selectedWorkoutReport.durationSeconds / 60))} min` : "—"],
                ["Esercizi", selectedWorkoutReport.exerciseCount],
                ["Serie", `${selectedWorkoutReport.completedSets}/${selectedWorkoutReport.plannedSets || selectedWorkoutReport.completedSets}`],
                ["Volume", `${formatDecimal(selectedWorkoutReport.totalVolume, 0)} kg`],
                ["RPE sessione", selectedWorkoutReport.sessionRpe || "—"]
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{label}</p>
                  <p className="mt-2 text-xl font-black text-slate-950">{value}</p>
                </div>
              ))}
            </div>

            {(selectedWorkoutReport.sessionFeeling || selectedWorkoutReport.clientNotes) && (
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Sensazioni cliente</p>
                  <p className="mt-2 text-sm font-black capitalize text-slate-950">{selectedWorkoutReport.sessionFeeling || "—"}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">Note fine allenamento</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm font-semibold leading-6 text-slate-700">{selectedWorkoutReport.clientNotes || "Nessuna nota."}</p>
                </div>
              </div>
            )}

            <div className="mt-5 space-y-4">
              {selectedWorkoutReport.exercises.map((exercise) => (
                <div key={exercise.key} className="rounded-3xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h4 className="font-black text-slate-950">{exercise.name}</h4>
                    <Pill className="bg-slate-100 text-slate-700">{exercise.sets.length} serie</Pill>
                  </div>

                  <div className="mt-3 overflow-x-auto">
                    <div className="min-w-[580px] space-y-2">
                      <div className="grid grid-cols-6 gap-2 px-3 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <span>Serie</span><span>Kg</span><span>Reps</span><span>RPE</span><span>RIR</span><span>Volume</span>
                      </div>
                      {exercise.sets.map((setLog, index) => (
                        <div key={setLog.id || index} className="grid grid-cols-6 gap-2 rounded-2xl bg-slate-50 px-3 py-3 text-sm font-bold text-slate-700">
                          <span>{setLog.set_number || index + 1}</span>
                          <span>{setLog.load_kg ?? "—"}</span>
                          <span>{setLog.reps_done ?? "—"}</span>
                          <span>{setLog.rpe ?? "—"}</span>
                          <span>{setLog.rir ?? "—"}</span>
                          <span>{formatDecimal((Number(setLog.load_kg) || 0) * (Number(setLog.reps_done) || 0), 0)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <Button
              type="button"
              onClick={() => setSelectedWorkoutReport(null)}
              className="mt-5 w-full bg-[#07111f] text-white"
            >
              Chiudi resoconto
            </Button>
          </div>
        </div>
      )}

      {selectedCheckinDetail && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-slate-950/70 px-3 pb-4 pt-10 backdrop-blur-sm md:items-center md:px-6 md:py-8">
          <button type="button" aria-label="Chiudi dettaglio check-in" onClick={() => setSelectedCheckinDetail(null)} className="absolute inset-0" />
          <div className="relative z-[121] max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-[2rem] border border-white/10 bg-white p-5 shadow-2xl md:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.25em] text-teal-700">Dettaglio check-in</p>
                <h3 className="mt-2 text-2xl font-black text-slate-950">{formatDate(selectedCheckinDetail.checkin_date || selectedCheckinDetail.created_at)}</h3>
                <p className="mt-1 text-sm font-bold text-slate-500">{selectedClient ? fullName(selectedClient) : clientId ? `Cliente #${clientId}` : "Cliente"}</p>
              </div>
              <button type="button" onClick={() => setSelectedCheckinDetail(null)} className="rounded-2xl bg-slate-100 p-3 text-slate-700 transition hover:bg-slate-200"><X size={18} /></button>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {selectedCheckinMetrics.map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">{label}</p>
                  <p className="mt-2 text-xl font-black text-slate-950">{value}</p>
                </div>
              ))}
            </div>

            {(selectedCheckinDetail.diet_difficulty || selectedCheckinDetail.training_difficulty) && (
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">Difficoltà dieta</p>
                  <p className="mt-2 text-sm font-black capitalize text-slate-950">{String(selectedCheckinDetail.diet_difficulty || "—").replaceAll("_", " ")}</p>
                  {selectedCheckinDetail.diet_difficulty_notes && <p className="mt-2 whitespace-pre-wrap text-sm font-semibold leading-6 text-slate-700">{selectedCheckinDetail.diet_difficulty_notes}</p>}
                </div>
                <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">Difficoltà allenamento</p>
                  <p className="mt-2 text-sm font-black capitalize text-slate-950">{String(selectedCheckinDetail.training_difficulty || "—").replaceAll("_", " ")}</p>
                  {selectedCheckinDetail.training_difficulty_notes && <p className="mt-2 whitespace-pre-wrap text-sm font-semibold leading-6 text-slate-700">{selectedCheckinDetail.training_difficulty_notes}</p>}
                </div>
              </div>
            )}

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-3xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">Note cliente</p>
                <p className="mt-3 whitespace-pre-wrap text-sm font-semibold leading-6 text-slate-700">{selectedCheckinDetail.notes || "Nessuna nota inserita dal cliente."}</p>
              </div>
              <div className="rounded-3xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">Feedback coach</p>
                <p className="mt-3 whitespace-pre-wrap text-sm font-semibold leading-6 text-slate-700">{selectedCheckinDetail.coach_feedback || "Nessun feedback salvato su questo check-in."}</p>
              </div>
            </div>

            <Button type="button" onClick={() => setSelectedCheckinDetail(null)} className="mt-5 w-full bg-[#07111f] text-white">Chiudi</Button>
          </div>
        </div>
      )}
    </div>
  );
}



function compactWorkoutRecoveryLabel(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";

  const seconds = Number(raw.replace(",", "."));
  if (!Number.isFinite(seconds)) return raw;

  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;

  if (minutes > 0) return `${minutes}:${String(remaining).padStart(2, "0")}`;
  return `${remaining}s`;
}

function CompactWorkoutDayCard({
  week,
  day,
  dayIndex,
  currentWeek,
  onStart,
  onOpen,
  showStart = true,
  openLabel = "Visualizza scheda",
  startLabel = "Inizia"
}) {
  const exercises = (day?.workout_blocks || []).flatMap(
    (block) => block.workout_exercises || []
  );
  const estimatedMinutes = day?.estimated_minutes || 60;
  const totalSets = exercises.reduce((sum, exercise) => {
    const progression = tmfitWorkoutProgressionForWeek(exercise, currentWeek);
    const rawSets = progression?.target_sets ?? exercise.sets ?? 0;
    const repsSequence = workoutRepsSequence(progression?.target_reps || exercise.reps || "");
    const numericSets =
      repsSequence.length > 1
        ? repsSequence.length
        : Number(String(rawSets).match(/\d+/)?.[0] || 0);
    return sum + numericSets;
  }, 0);
  const previewExercises = exercises.slice(0, 3);

  return (
    <article className="overflow-hidden rounded-[1.8rem] border border-slate-200 bg-white shadow-[0_12px_32px_rgba(15,23,42,0.06)]">
      <div className="h-1.5 bg-teal-300" />

      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#07111f] px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-white">
                Allenamento {dayIndex + 1}
              </span>
              <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-teal-800">
                Settimana {currentWeek}
              </span>
            </div>

            <h4 className="mt-3 text-2xl font-black leading-tight tracking-tight text-slate-950">
              {day?.title || `Allenamento ${dayIndex + 1}`}
            </h4>

            {day?.notes && (
              <p className="mt-2 line-clamp-2 text-sm font-semibold leading-5 text-slate-500">
                {day.notes}
              </p>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-slate-50 px-3 py-3 text-center">
            <p className="text-lg font-black text-slate-950">{exercises.length}</p>
            <p className="mt-0.5 text-[9px] font-black uppercase tracking-wider text-slate-400">
              Esercizi
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 px-3 py-3 text-center">
            <p className="text-lg font-black text-slate-950">{totalSets || "—"}</p>
            <p className="mt-0.5 text-[9px] font-black uppercase tracking-wider text-slate-400">
              Serie
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 px-3 py-3 text-center">
            <p className="text-lg font-black text-slate-950">{estimatedMinutes}</p>
            <p className="mt-0.5 text-[9px] font-black uppercase tracking-wider text-slate-400">
              Minuti
            </p>
          </div>
        </div>

        {previewExercises.length > 0 && (
          <div className="mt-4 space-y-2">
            {previewExercises.map((exercise, exerciseIndex) => {
              const progression = tmfitWorkoutProgressionForWeek(exercise, currentWeek);
              const targetSets = progression?.target_sets || exercise.sets || "—";
              const targetReps = progression?.target_reps || exercise.reps || "—";
              const targetPrescription = workoutProgressionPrescriptionText(progression, exercise);

              return (
                <div
                  key={exercise.id || `${day?.id || "day"}-${exerciseIndex}`}
                  className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white px-3 py-2.5"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[11px] font-black text-slate-700">
                    {exerciseIndex + 1}
                  </span>
                  <p className="min-w-0 flex-1 truncate text-sm font-black text-slate-900">
                    {exercise.exercise_name || "Esercizio"}
                  </p>
                  <span className="shrink-0 text-xs font-black text-slate-500">
                    {targetPrescription || workoutSetsRepsDisplay(targetSets, targetReps)}
                  </span>
                </div>
              );
            })}

            {exercises.length > previewExercises.length && (
              <p className="px-1 text-xs font-bold text-slate-400">
                +{exercises.length - previewExercises.length} esercizi
              </p>
            )}
          </div>
        )}

        <div className={`mt-4 grid ${showStart ? "grid-cols-2" : "grid-cols-1"} gap-2`}>
          <button
            type="button"
            onClick={onOpen}
            className="flex min-h-12 items-center justify-center rounded-2xl border border-slate-200 bg-white px-3 text-sm font-black text-slate-800 transition active:scale-[.98]"
          >
            <FileText size={16} className="mr-2" />
            {openLabel}
          </button>
          {showStart && (
            <button
              type="button"
              onClick={onStart}
              className="flex min-h-12 items-center justify-center rounded-2xl bg-[#07111f] px-3 text-sm font-black text-white transition active:scale-[.98]"
            >
              <Dumbbell size={16} className="mr-2" />
              {startLabel}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

function TrainingPlanNavigatorCard({
  plan,
  trainingDays,
  currentWeek,
  weekNumbers,
  onSelectWeek,
  onOpen,
  onStart
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const trainingSignature = (trainingDays || [])
    .map(({ week, day }, index) =>
      String(day?.id || `${week?.id || week?.week_number || "week"}-${index}`)
    )
    .join("|");

  useEffect(() => {
    setActiveIndex(0);
  }, [trainingSignature, currentWeek, plan?.id]);

  const safeIndex = Math.max(
    0,
    Math.min(activeIndex, Math.max(0, (trainingDays?.length || 1) - 1))
  );
  const selectedTraining = trainingDays?.[safeIndex] || null;
  const selectedDay = selectedTraining?.day || null;
  const exerciseCount =
    selectedDay?.workout_blocks?.reduce(
      (sum, block) => sum + (block.workout_exercises?.length || 0),
      0
    ) || 0;
  const estimatedMinutes = selectedDay?.estimated_minutes || 60;
  const hasMultipleDays = (trainingDays?.length || 0) > 1;

  function moveSelection(direction) {
    setActiveIndex((currentIndex) =>
      Math.max(
        0,
        Math.min(currentIndex + direction, (trainingDays?.length || 1) - 1)
      )
    );
  }

  return (
    <Card className="overflow-hidden border-none !bg-[#07111f] text-white shadow-lg">
      <div className="p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[10px] font-black uppercase tracking-[0.28em] text-teal-300">
            Seleziona allenamento
          </p>
          {hasMultipleDays && (
            <span className="rounded-full border border-white/10 bg-white/[0.07] px-2.5 py-1 text-[10px] font-black text-slate-200">
              {safeIndex + 1}/{trainingDays.length}
            </span>
          )}
        </div>

        <div className="mt-2 flex items-stretch gap-2" aria-live="polite">
          {hasMultipleDays && (
            <button
              type="button"
              onClick={() => moveSelection(-1)}
              disabled={safeIndex === 0}
              className="flex w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.07] text-white transition active:scale-[.96] disabled:cursor-not-allowed disabled:opacity-25"
              aria-label="Allenamento precedente"
            >
              <ChevronLeft size={22} />
            </button>
          )}

          <div className="min-w-0 flex-1 rounded-[1.45rem] border border-white/10 bg-white/[0.04] px-3 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-2xl font-black leading-tight tracking-tight text-white">
                  {selectedDay ? `ALL. ${String.fromCharCode(65 + safeIndex)}` : "Scheda non disponibile"}
                </h2>
                <p className="mt-1 truncate text-xs font-bold text-slate-300">
                  {plan.title}
                  {plan.goal ? ` · ${plan.goal}` : ""}
                </p>
              </div>

              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-300 text-slate-950">
                <Dumbbell size={19} />
              </span>
            </div>
          </div>

          {hasMultipleDays && (
            <button
              type="button"
              onClick={() => moveSelection(1)}
              disabled={safeIndex === trainingDays.length - 1}
              className="flex w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.07] text-white transition active:scale-[.96] disabled:cursor-not-allowed disabled:opacity-25"
              aria-label="Allenamento successivo"
            >
              <ChevronRight size={22} />
            </button>
          )}
        </div>

        {hasMultipleDays && (
          <div className="mt-2 flex items-center justify-center gap-2" aria-label="Posizione allenamento">
            {trainingDays.map(({ day }, index) => (
              <span
                key={`training-position-${day?.id || index}`}
                className={`h-2 rounded-full transition-all ${
                  safeIndex === index ? "w-7 bg-teal-300" : "w-2 bg-white/25"
                }`}
                aria-hidden="true"
              />
            ))}
          </div>
        )}

        {weekNumbers.length > 1 && (
          <div className="mt-3 flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] p-2">
            <span className="shrink-0 pl-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-300">
              Settimana
            </span>
            <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5">
              {weekNumbers.map((weekNumber) => {
                const isActiveWeek = Number(currentWeek) === Number(weekNumber);

                return (
                  <button
                    key={weekNumber}
                    type="button"
                    onClick={() => onSelectWeek(weekNumber)}
                    className={`min-h-9 min-w-10 shrink-0 rounded-xl border px-2 text-sm font-black transition active:scale-[.97] ${
                      isActiveWeek
                        ? "border-teal-300 bg-teal-300 text-slate-950"
                        : "border-white/10 bg-white/[0.06] text-white"
                    }`}
                    aria-pressed={isActiveWeek}
                    aria-label={`Visualizza settimana ${weekNumber}`}
                  >
                    {weekNumber}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold text-slate-300">
          <span className="font-black text-white">{exerciseCount || "—"}</span>
          <span>esercizi</span>
          <span className="text-slate-600">•</span>
          <span className="font-black text-white">{estimatedMinutes || "—"}</span>
          <span>min</span>
          <span className="text-slate-600">•</span>
          <span>settimana</span>
          <span className="font-black text-teal-300">{currentWeek || "—"}</span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button
            type="button"
            disabled={!selectedDay}
            onClick={() => selectedTraining && onOpen(selectedTraining, safeIndex)}
            className="min-h-11 w-full border border-white/15 bg-white px-3 py-2 text-slate-950 hover:bg-slate-100"
          >
            <FileText size={16} className="mr-1.5" />
            Visualizza
          </Button>

          <Button
            type="button"
            disabled={!selectedDay}
            onClick={() => selectedTraining && onStart(selectedTraining)}
            className="min-h-11 w-full bg-teal-300 px-3 py-2 text-slate-950 hover:bg-teal-200"
          >
            <Dumbbell size={16} className="mr-1.5" />
            Inizia
          </Button>
        </div>
      </div>
    </Card>
  );
}

function WorkoutDayPreviewModal({
  preview,
  onClose,
  onStart,
  getExerciseHistory
}) {
  const [openHistoryId, setOpenHistoryId] = useState(null);

  useEffect(() => {
    setOpenHistoryId(null);
  }, [preview?.day?.id, preview?.currentWeek]);

  useEffect(() => {
    if (!preview?.day || typeof window === "undefined" || typeof document === "undefined") {
      return undefined;
    }

    const scrollY = window.scrollY;
    const body = document.body;
    const html = document.documentElement;
    const previousBodyStyles = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow
    };
    const previousHtmlStyles = {
      overflow: html.style.overflow,
      overscrollBehavior: html.style.overscrollBehavior
    };

    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";

    return () => {
      body.style.position = previousBodyStyles.position;
      body.style.top = previousBodyStyles.top;
      body.style.left = previousBodyStyles.left;
      body.style.right = previousBodyStyles.right;
      body.style.width = previousBodyStyles.width;
      body.style.overflow = previousBodyStyles.overflow;
      html.style.overflow = previousHtmlStyles.overflow;
      html.style.overscrollBehavior = previousHtmlStyles.overscrollBehavior;

      window.requestAnimationFrame(() => {
        window.scrollTo({ top: scrollY, left: 0, behavior: "auto" });
      });
    };
  }, [preview?.day?.id]);

  if (!preview?.day || typeof document === "undefined") return null;

  const { plan, week, day, dayIndex = 0, currentWeek } = preview;
  const blocks = day.workout_blocks || [];
  const exercises = blocks.flatMap((block) => block.workout_exercises || []);
  const estimatedMinutes = day.estimated_minutes || 60;

  return createPortal(
    (
      <div className="fixed inset-0 z-[9998] flex h-[100dvh] w-screen items-stretch justify-center overflow-hidden bg-[#f5f7fb] md:items-center md:bg-slate-950/70 md:p-6 md:backdrop-blur-sm">
        <button
          type="button"
          aria-label="Chiudi scheda allenamento"
          onClick={onClose}
          className="absolute inset-0 hidden md:block"
        />

        <section className="relative z-[9999] flex h-[100dvh] max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-[#f5f7fb] shadow-2xl md:h-auto md:max-h-[92dvh] md:rounded-[2rem]">
          <header className="shrink-0 bg-[#07111f] px-5 pb-5 pt-[calc(1rem+env(safe-area-inset-top))] text-white md:pt-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-teal-300 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.18em] text-slate-950">
                  Allenamento {dayIndex + 1}
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-200">
                  Settimana {currentWeek}
                </span>
              </div>

              <h3 className="mt-3 text-3xl font-black leading-tight tracking-tight">
                {day.title || `Allenamento ${dayIndex + 1}`}
              </h3>

              <p className="mt-2 text-sm font-bold text-slate-300">
                {plan?.title || "Scheda allenamento"}
                {plan?.goal ? ` · ${plan.goal}` : ""}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-white transition active:scale-[.96]"
              aria-label="Chiudi"
            >
              <X size={20} />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-white/10 px-3 py-3">
              <p className="text-xl font-black">{exercises.length}</p>
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                Esercizi
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 px-3 py-3">
              <p className="text-xl font-black">{estimatedMinutes}</p>
              <p className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                Minuti stimati
              </p>
            </div>
          </div>
        </header>

        <div className="tmfit-workout-scroll flex-1 overflow-y-auto px-4 py-4">
          {day.notes && (
            <div className="mb-4 rounded-3xl border border-teal-100 bg-teal-50 p-4 text-sm font-semibold leading-6 text-teal-900">
              {day.notes}
            </div>
          )}

          <div className="space-y-5">
            {blocks.map((block, blockIndex) => {
              const blockExercises = block.workout_exercises || [];

              return (
                <section key={block.id || `block-${blockIndex}`}>
                  {(block.title || blocks.length > 1) && (
                    <div className="mb-2 flex items-center gap-3 px-1">
                      <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#07111f] text-[11px] font-black text-white">
                        {blockIndex + 1}
                      </span>
                      <h4 className="text-sm font-black uppercase tracking-[0.18em] text-slate-700">
                        {block.title || `Blocco ${blockIndex + 1}`}
                      </h4>
                    </div>
                  )}

                  <div className="space-y-3">
                    {blockExercises.map((exercise, exerciseIndex) => {
                      const progression = tmfitWorkoutProgressionForWeek(exercise, currentWeek);
                      const targetSets = progression?.target_sets || exercise.sets || "—";
                      const targetReps = progression?.target_reps || exercise.reps || "—";
                      const targetPrescription = workoutProgressionPrescriptionText(progression, exercise);
                      const targetRecovery =
                        progression?.recovery_seconds ??
                        exercise.recovery_seconds ??
                        "";
                      const weeklyTargetDetails = [
                        progression?.target_load_text ||
                          (progression?.target_load_kg ? `${progression.target_load_kg} kg` : ""),
                        progression?.target_rir ? `RIR ${progression.target_rir}` : "",
                        progression?.target_rpe ? `RPE ${progression.target_rpe}` : "",
                        cleanStoredWorkoutProgressionNotes(progression?.notes || "")
                      ]
                        .map((value) => String(value || "").trim())
                        .filter(Boolean);
                      const groupLabel = workoutGroupLabel(exercise);
                      const execution = workoutExerciseExecutionText(exercise);
                      const exerciseHistory = getExerciseHistory?.(exercise) || [];
                      const exerciseHistoryId =
                        exercise.id || `exercise-${blockIndex}-${exerciseIndex}`;
                      const historyIsOpen = openHistoryId === exerciseHistoryId;

                      return (
                        <article
                          key={exerciseHistoryId}
                          className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm"
                        >
                          <div className="p-4">
                            <div className="flex gap-3">
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-xs font-black text-slate-700">
                                {exerciseIndex + 1}
                              </span>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <h5 className="min-w-0 flex-1 text-base font-black leading-5 text-slate-950">
                                    {exercise.exercise_name || "Esercizio"}
                                  </h5>
                                  {groupLabel && (
                                    <span className="rounded-full bg-teal-100 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-teal-800">
                                      {groupLabel}
                                    </span>
                                  )}
                                </div>

                                <div className="mt-3 grid grid-cols-3 gap-2">
                                  <div className="rounded-2xl bg-slate-50 px-2 py-2.5 text-center">
                                    <p className="text-sm font-black text-slate-950">
                                      {targetPrescription || workoutSetsRepsDisplay(targetSets, targetReps)}
                                    </p>
                                    <p className="mt-0.5 text-[9px] font-black uppercase tracking-wider text-slate-400">
                                      Serie / reps
                                    </p>
                                  </div>
                                  <div className="rounded-2xl bg-slate-50 px-2 py-2.5 text-center">
                                    <p className="text-sm font-black text-slate-950">
                                      {compactWorkoutRecoveryLabel(targetRecovery)}
                                    </p>
                                    <p className="mt-0.5 text-[9px] font-black uppercase tracking-wider text-slate-400">
                                      Recupero
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenHistoryId((current) =>
                                        current === exerciseHistoryId
                                          ? null
                                          : exerciseHistoryId
                                      )
                                    }
                                    aria-label={
                                      historyIsOpen
                                        ? "Chiudi storico carichi"
                                        : "Apri storico carichi"
                                    }
                                    aria-expanded={historyIsOpen}
                                    title="Storico carichi"
                                    className={`flex min-h-[62px] flex-col items-center justify-center rounded-2xl border px-2 py-2.5 text-center transition active:scale-[.97] ${
                                      historyIsOpen
                                        ? "border-[#07111f] bg-[#07111f] text-white"
                                        : "border-transparent bg-slate-50 text-slate-950"
                                    }`}
                                  >
                                    <History size={19} aria-hidden="true" />
                                    <span
                                      className={`mt-1 text-[9px] font-black uppercase tracking-wider ${
                                        historyIsOpen ? "text-slate-200" : "text-slate-400"
                                      }`}
                                    >
                                      Storico
                                    </span>
                                  </button>
                                </div>

                                {weeklyTargetDetails.length > 0 && (
                                  <div className="mt-3 rounded-2xl border border-teal-100 bg-teal-50 px-3 py-3">
                                    <p className="text-[9px] font-black uppercase tracking-[0.18em] text-teal-700">
                                      Target settimana {currentWeek}
                                    </p>
                                    <p className="mt-1 text-sm font-black leading-5 text-teal-950">
                                      {Array.from(new Set(weeklyTargetDetails)).join(" · ")}
                                    </p>
                                  </div>
                                )}

                                {execution && (
                                  <div className="mt-3 rounded-2xl border border-slate-200 bg-white px-3 py-3">
                                    <p className="text-[9px] font-black uppercase tracking-[0.18em] text-slate-400">
                                      Esecuzione
                                    </p>
                                    <p className="mt-1 text-sm font-semibold leading-5 text-slate-700">
                                      {execution}
                                    </p>
                                  </div>
                                )}

                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  {exercise.video_url && (
                                    <a
                                      href={exercise.video_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex min-h-9 items-center justify-center rounded-xl bg-[#07111f] px-3 py-2 text-xs font-black text-white"
                                    >
                                      Video
                                    </a>
                                  )}
                                  {exercise.image_url && (
                                    <a
                                      href={exercise.image_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex min-h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-black text-slate-700"
                                    >
                                      Immagine
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>

                            {historyIsOpen && (
                              <ExerciseHistoryBox history={exerciseHistory} />
                            )}
                          </div>
                        </article>
                      );
                    })}

                    {blockExercises.length === 0 && (
                      <p className="rounded-2xl bg-white p-4 text-sm font-semibold text-slate-500">
                        Nessun esercizio inserito.
                      </p>
                    )}
                  </div>
                </section>
              );
            })}

            {exercises.length === 0 && (
              <Empty
                title="Nessun esercizio"
                text="Il coach non ha ancora completato questo allenamento."
              />
            )}
          </div>
        </div>

        <footer className="grid shrink-0 grid-cols-[0.8fr_1.2fr] gap-2 border-t border-slate-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 rounded-2xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-700"
          >
            Chiudi
          </button>
          <button
            type="button"
            onClick={onStart}
            className="flex min-h-12 items-center justify-center rounded-2xl bg-[#07111f] px-4 text-sm font-black text-white"
          >
            <Dumbbell size={17} className="mr-2" />
            Inizia allenamento
          </button>
        </footer>
        </section>
      </div>
    ),
    document.body
  );
}

function WorkoutHistoryCalendar({ sessions = [], logs = [], plans = [], canLoad = true }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDateKey, setSelectedDateKey] = useState("");
  const [selectedDateLogs, setSelectedDateLogs] = useState({});
  const [selectedDateLogsLoading, setSelectedDateLogsLoading] = useState(false);
  const [selectedDateLogsError, setSelectedDateLogsError] = useState("");
  const selectedDateRequestRef = useRef(0);

  // Fetch the requested day's sets directly. Loading all six months at once
  // was truncated by the PostgREST row cap and hid recent, already saved loads.
  async function openWorkoutDate(dateKey) {
    const requestId = ++selectedDateRequestRef.current;
    setSelectedDateKey(dateKey);
    setSelectedDateLogs({});
    setSelectedDateLogsError("");

    const daySessionIds = (sessions || [])
      .filter((item) => String(item.session_date || item.created_at || "").slice(0, 10) === dateKey)
      .map((item) => item.id)
      .filter(Boolean);

    if (!canLoad || !daySessionIds.length) {
      setSelectedDateLogsLoading(false);
      return;
    }

    setSelectedDateLogsLoading(true);
    try {
      const allLogs = [];
      const pageSize = 250;
      for (let offset = 0; offset < 5000; offset += pageSize) {
        const { data, error } = await workoutRequest(supabase
          .from("workout_set_logs")
          .select("*, workout_exercises(exercise_name)")
          .in("session_id", daySessionIds)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + pageSize - 1));

        if (error) throw error;
        const page = data || [];
        allLogs.push(...page);
        if (page.length < pageSize) break;
      }
      if (allLogs.length >= 5000) {
        throw new Error("Lo storico del giorno supera il limite di sicurezza della lettura.");
      }
      if (requestId !== selectedDateRequestRef.current) return;

      const grouped = Object.fromEntries(daySessionIds.map((id) => [String(id), []]));
      allLogs.forEach((log) => {
        const key = String(log.session_id || "");
        if (grouped[key]) grouped[key].push(log);
      });
      setSelectedDateLogs(grouped);
    } catch (error) {
      if (requestId === selectedDateRequestRef.current) {
        console.warn("TMFIT caricamento serie per giornata:", error?.message || error);
        setSelectedDateLogsError("Impossibile caricare i carichi. Riprova: i dati salvati non sono stati cancellati.");
      }
    } finally {
      if (requestId === selectedDateRequestRef.current) {
        setSelectedDateLogsLoading(false);
      }
    }
  }

  function localDateKey(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function parseSessionDate(value) {
    const clean = String(value || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
    const [year, month, day] = clean.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  const todayDate = useMemo(() => {
    const value = new Date();
    value.setHours(0, 0, 0, 0);
    return value;
  }, []);

  const minimumDate = useMemo(() => {
    const value = new Date(todayDate);
    value.setMonth(value.getMonth() - 6);
    value.setHours(0, 0, 0, 0);
    return value;
  }, [todayDate]);

  const dayMetaById = useMemo(() => {
    const map = new Map();
    (plans || []).forEach((plan) => {
      (plan.workout_weeks || []).forEach((week) => {
        (week.workout_days || []).forEach((day) => {
          map.set(String(day.id), { day, week, plan });
        });
      });
    });
    return map;
  }, [plans]);

  const sessionsByDate = useMemo(() => {
    const map = new Map();
    (sessions || []).forEach((sessionItem) => {
      const key = String(sessionItem.session_date || sessionItem.created_at || "").slice(0, 10);
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(sessionItem);
    });
    return map;
  }, [sessions]);

  const logsBySession = useMemo(() => {
    const map = new Map();
    (logs || []).forEach((log) => {
      const sessionId = String(log.session_id || "");
      if (!sessionId) return;
      if (!map.has(sessionId)) map.set(sessionId, []);
      map.get(sessionId).push(log);
    });
    return map;
  }, [logs]);

  const weekDays = useMemo(() => {
    const monday = new Date(todayDate);
    const weekday = monday.getDay() || 7;
    monday.setDate(monday.getDate() - weekday + 1 + weekOffset * 7);

    return Array.from({ length: 7 }).map((_, index) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + index);
      return date;
    });
  }, [todayDate, weekOffset]);

  const firstWeekDate = weekDays[0];
  const lastWeekDate = weekDays[6];
  const canGoPrevious = firstWeekDate.getTime() > minimumDate.getTime();
  const canGoNext = weekOffset < 0;
  const todayKey = localDateKey(todayDate);
  const selectedSessions = selectedDateKey
    ? sessionsByDate.get(selectedDateKey) || []
    : [];
  const selectedDate = selectedDateKey ? parseSessionDate(selectedDateKey) : null;

  function sessionTitle(sessionItem, index) {
    const linked = dayMetaById.get(String(sessionItem?.day_id || ""));
    return (
      linked?.day?.title ||
      linked?.plan?.title ||
      `Allenamento ${index + 1}`
    );
  }

  function formatSelectedDate(date) {
    if (!date) return "Allenamento";
    return date.toLocaleDateString("it-IT", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }

  function exerciseGroupsForSession(sessionItem) {
    const sessionId = String(sessionItem.id);
    const sessionLogs = [...new Map([
      ...(selectedDateLogs[sessionId] || []), ...(logsBySession.get(sessionId) || [])
    ].map((log) => [log.id, log])).values()];
    const groups = new Map();

    sessionLogs.forEach((log) => {
      const name = log.workout_exercises?.exercise_name || "Esercizio";
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(log);
    });

    return Array.from(groups.entries()).map(([name, exerciseLogs]) => ({
      name,
      logs: [...exerciseLogs].sort(
        (a, b) => Number(a.set_number || 0) - Number(b.set_number || 0)
      )
    }));
  }

  return (
    <>
      <Card className="overflow-hidden border-none bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.26em] text-teal-700">
              Diario allenamenti
            </p>
            <h3 className="mt-1 text-xl font-black text-slate-950">
              Ultimi 6 mesi
            </h3>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setWeekOffset((value) => value - 1)}
            disabled={!canGoPrevious}
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-xl font-black text-slate-700 disabled:opacity-30"
            aria-label="Settimana precedente"
          >
            ‹
          </button>

          <p className="text-sm font-black capitalize text-slate-700">
            {firstWeekDate.toLocaleDateString("it-IT", { day: "numeric", month: "short" })}
            {" – "}
            {lastWeekDate.toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" })}
          </p>

          <button
            type="button"
            onClick={() => setWeekOffset((value) => Math.min(0, value + 1))}
            disabled={!canGoNext}
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-100 text-xl font-black text-slate-700 disabled:opacity-30"
            aria-label="Settimana successiva"
          >
            ›
          </button>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-1.5">
          {weekDays.map((date) => {
            const key = localDateKey(date);
            const isToday = key === todayKey;
            const hasWorkout = (sessionsByDate.get(key) || []).length > 0;
            const outsideRange =
              date.getTime() < minimumDate.getTime() ||
              date.getTime() > todayDate.getTime();

            return (
              <button
                key={key}
                type="button"
                disabled={outsideRange}
                onClick={() => openWorkoutDate(key)}
                className="flex min-w-0 flex-col items-center rounded-2xl px-1 py-2 disabled:opacity-30"
              >
                <span className="text-[10px] font-black uppercase text-slate-400">
                  {date
                    .toLocaleDateString("it-IT", { weekday: "short" })
                    .slice(0, 1)}
                </span>
                <span
                  className={`mt-1 flex h-9 w-9 items-center justify-center rounded-full text-sm font-black transition ${
                    isToday
                      ? "bg-teal-400 text-slate-950 shadow-md"
                      : hasWorkout
                      ? "border-2 border-teal-400 bg-teal-50 text-teal-900"
                      : "bg-slate-50 text-slate-700"
                  }`}
                >
                  {date.getDate()}
                </span>
                <span
                  className={`mt-1 h-1.5 w-1.5 rounded-full ${
                    hasWorkout ? "bg-teal-500" : "bg-transparent"
                  }`}
                />
              </button>
            );
          })}
        </div>

        <p className="mt-3 text-center text-[11px] font-bold leading-5 text-slate-400">
          Il cerchio indica oggi. Il punto segnala un allenamento registrato: tocca il giorno per vedere esercizi, carichi e ripetizioni.
        </p>
      </Card>

      {selectedDateKey && (
        <div className="fixed inset-0 z-[175] flex items-end justify-center bg-slate-950/70 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-10 backdrop-blur-sm">
          <button
            type="button"
            aria-label="Chiudi dettaglio allenamento"
            onClick={() => setSelectedDateKey("")}
            className="absolute inset-0"
          />

          <div className="relative z-[176] max-h-[84dvh] w-full max-w-[440px] overflow-y-auto rounded-[2rem] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                  Dettaglio seduta
                </p>
                <h3 className="mt-1 text-xl font-black capitalize text-slate-950">
                  {formatSelectedDate(selectedDate)}
                </h3>
                <p className="mt-1 text-xs font-bold text-slate-500">
                  {selectedSessions.length
                    ? `${selectedSessions.length} allenamento${selectedSessions.length === 1 ? "" : "i"} registrato${selectedSessions.length === 1 ? "" : "i"}`
                    : "Nessun allenamento registrato"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDateKey("")}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700"
                aria-label="Chiudi"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {selectedSessions.length === 0 && (
                <div className="rounded-3xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center">
                  <p className="text-sm font-black text-slate-700">
                    Nessuna seduta in questa data.
                  </p>
                </div>
              )}

              {selectedSessions.map((sessionItem, sessionIndex) => {
                const exerciseGroups = exerciseGroupsForSession(sessionItem);
                const totalSets = exerciseGroups.reduce(
                  (sum, group) => sum + group.logs.length,
                  0
                );

                return (
                  <div
                    key={sessionItem.id || `${selectedDateKey}-${sessionIndex}`}
                    className="rounded-3xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">
                          Seduta {sessionIndex + 1}
                        </p>
                        <h4 className="mt-1 text-lg font-black text-slate-950">
                          {sessionTitle(sessionItem, sessionIndex)}
                        </h4>
                      </div>
                      <Pill className="bg-white text-slate-700">
                        {selectedDateLogsLoading ? "Caricamento..." : selectedDateLogsError ? "Da ricaricare" : `${totalSets} serie`}
                      </Pill>
                    </div>

                    <div className="mt-4 space-y-3">
                      {selectedDateLogsLoading && (
                        <p className="rounded-2xl bg-white p-3 text-sm font-semibold text-slate-500">
                          Recupero delle serie salvate...
                        </p>
                      )}
                      {selectedDateLogsError && (
                        <button
                          type="button"
                          onClick={() => openWorkoutDate(selectedDateKey)}
                          className="w-full rounded-2xl bg-white p-3 text-left text-sm font-semibold text-rose-700"
                        >
                          {selectedDateLogsError} Tocca per riprovare.
                        </button>
                      )}
                      {exerciseGroups.length === 0 && !selectedDateLogsLoading && !selectedDateLogsError && (
                        <p className="rounded-2xl bg-white p-3 text-sm font-semibold text-slate-500">
                          Nessuna serie salvata per questa seduta.
                        </p>
                      )}

                      {exerciseGroups.map((group) => (
                        <div key={group.name} className="rounded-2xl bg-white p-3 shadow-sm">
                          <p className="text-sm font-black text-slate-950">
                            {group.name}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {group.logs.map((log, index) => (
                              <span
                                key={log.id || `${group.name}-${index}`}
                                className="rounded-xl bg-slate-100 px-2.5 py-2 text-xs font-black text-slate-700"
                              >
                                S{log.set_number || index + 1}: {log.load_kg ?? "—"} kg × {log.reps_done ?? "—"}
                                {log.rpe ? ` · RPE ${log.rpe}` : ""}
                                {log.rir ? ` · RIR ${log.rir}` : ""}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function ClientUnassignedServiceCard({ type = "training", included = false, onContact }) {
  const training = type === "training";
  const title = included
    ? training
      ? "La tua scheda è in preparazione"
      : "Il tuo piano nutrizionale è in preparazione"
    : training
    ? "Allenamento non ancora assegnato"
    : "Nutrizione non ancora assegnata";
  const text = included
    ? "Il professionista sta preparando il contenuto previsto dal tuo percorso. Quando sarà pubblicato, comparirà automaticamente qui."
    : training
    ? "Il tuo percorso attuale è focalizzato sulla nutrizione. Se in futuro verrà attivato anche un programma di allenamento personalizzato, lo troverai in questa sezione."
    : "Il tuo percorso attuale è focalizzato sull’allenamento. Se in futuro verrà attivato anche un piano nutrizionale personalizzato, lo troverai in questa sezione.";

  return (
    <Card className="overflow-hidden border-slate-200">
      <div className="bg-[#07111f] p-5 text-white">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-teal-300">
          {training ? <Dumbbell size={22} /> : <FileText size={22} />}
        </div>
        <p className="mt-4 text-[10px] font-black uppercase tracking-[0.25em] text-teal-300">
          {training ? "Allenamento TMFIT" : "Nutrizione TMFIT"}
        </p>
        <h2 className="mt-2 text-2xl font-black">{title}</h2>
        <p className="mt-2 text-sm font-semibold leading-6 text-slate-300">{text}</p>
      </div>
      <div className="p-5">
        {!included && (
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-sm font-black text-slate-950">
              {training
                ? "Programmazione personalizzata, progressioni e storico delle sedute."
                : "Piano alimentare, integrazione e documenti personalizzati."}
            </p>
            <p className="mt-1 text-xs font-semibold leading-5 text-slate-500">
              La sezione resta visibile per mostrarti ciò che può essere aggiunto al percorso, senza attivare nulla automaticamente.
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onContact}
          className="mt-4 min-h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm font-black text-slate-800 transition hover:border-teal-300 hover:bg-teal-50"
        >
          {included ? "Contatta il professionista" : "Parlane con il professionista"}
        </button>
      </div>
    </Card>
  );
}

function ClientDashboard({ session, userProfile, onLogout, onReauthenticate, online, canSync,
  offlineAccount, cacheWorkoutAccess }) {
  const userId = session.user.id;
  const localOnly = !online || !canSync;
  const [selectedTab, setActiveTab] = useState("home");
  const activeTab = localOnly ? "training" : selectedTab;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [client, setClient] = useState(() => offlineAccount?.client || null);
  const [plans, setPlans] = useState(() => offlineAccount?.plans || []);
  const [diets, setDiets] = useState([]);
  const [supplements, setSupplements] = useState([]);
  const [supplementIntakeLogs, setSupplementIntakeLogs] = useState([]);
  const [supplementReminderBusyId, setSupplementReminderBusyId] = useState("");
  const [posts, setPosts] = useState([]);
  const [checkins, setCheckins] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [loadHistory, setLoadHistory] = useState([]);
  const historyLoading = useRef(null);
  const [loadHistoryLoaded, setLoadHistoryLoaded] = useState(false);
  const [remoteWorkoutSessions, setRemoteWorkoutSessions] = useState([]);
  const [workoutCalendarPlans, setWorkoutCalendarPlans] = useState([]);
  const [workoutPlayer, setWorkoutPlayer] = useState(null);
  const [coachView, setCoachView] = useState(false);
  const [coachMobileViewport, setCoachMobileViewport] = useState(false);
  const [coachLinked, setCoachLinked] = useState(false);
  const [compactOfflineEnabled, setCompactOfflineEnabled] = useState(false);
  const [coachNotice, setCoachNotice] = useState(null);
  const coachSeen = useRef(null);
  const canOpenMatteoCoach = canSync && online && coachLinked;
  const previewAllowed = canOpenMatteoCoach && coachMobileViewport;
  const previewToken = previewAllowed ? session.access_token : null;
  useEffect(() => {try {setCompactOfflineEnabled(localStorage.getItem("tmfit_compact_offline_"+userId)==="1");} catch {}},[userId]);
  useEffect(() => {
    let cancelled = false;
    setCoachLinked(false);
    if (!canSync || !online || !coachMobileViewport || !session.access_token) return;
    fetch("/api/coach-workouts/matteo?access=1", {cache:"no-store",headers:{Authorization:"Bearer "+session.access_token}})
      .then(async (res) => res.ok && Boolean((await res.json()).allowed))
      .then((allowed) => {if (!cancelled) {setCoachLinked(Boolean(allowed));setCompactOfflineEnabled(Boolean(allowed));try {localStorage.setItem("tmfit_compact_offline_"+userId,allowed?"1":"0");} catch {}}})
      .catch(() => {});
    return () => {cancelled = true;};
  }, [canSync, online, coachMobileViewport, session.access_token]);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const update = () => setCoachMobileViewport(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (canOpenMatteoCoach && coachMobileViewport && !workoutPlayer &&
        new URLSearchParams(window.location.search).has("coach_session")) setCoachView(true);
  }, [canOpenMatteoCoach, coachMobileViewport, workoutPlayer]);
  // A lightweight foreground notice; no access unless the server authorizes this account.
  useEffect(() => {
    if (!canOpenMatteoCoach || !coachMobileViewport || !session.access_token) {
      setCoachNotice(null);
      coachSeen.current = null;
      return;
    }
    let stopped = false, running = false;
    const seenKey = "tmfit_coach_noticed_" + userId;
    if (coachSeen.current === null) {
      try {
        const stored = JSON.parse(localStorage.getItem(seenKey) || "null");
        if (Array.isArray(stored)) coachSeen.current = new Set(stored);
      } catch {}
    }
    async function checkReports() {
      if (running || stopped || document.visibilityState !== "visible") return;
      running = true;
      try {
        const response = await fetch("/api/coach-workouts/matteo?recent=1", {
          cache: "no-store", headers: {Authorization:"Bearer " + session.access_token}
        });
        if (!response.ok || stopped) return;
        const {reports} = await response.json();
        if (stopped || !Array.isArray(reports)) return;
        const previous = coachSeen.current;
        const fresh = previous === null ? [] : reports.filter(item => !previous.has(String(item.id)));
        const next = new Set([...(previous || []), ...reports.map(item => String(item.id))].slice(-2000));
        coachSeen.current = next;
        try { localStorage.setItem(seenKey, JSON.stringify([...next])); } catch {}
        if (fresh.length) setCoachNotice({report:fresh[0], count:fresh.length});
      } catch {} finally { running = false; }
    }
    void checkReports();
    const timer = setInterval(checkReports, 45000);
    document.addEventListener("visibilitychange", checkReports);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener("visibilitychange", checkReports); };
  }, [canOpenMatteoCoach, coachMobileViewport, session.access_token, userId]);

  function openCoachReports(reportId) {
    if (!canOpenMatteoCoach || !coachMobileViewport || workoutPlayer) return;
    if (reportId) {
      const url = new URL(window.location.href);
      url.searchParams.set("coach_session", reportId);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
    setCoachNotice(null);
    setDrawerOpen(false);
    setCoachView(true);
  }

  const [workoutPlayerVersion, setWorkoutPlayerVersion] = useState(0);
  const [workoutOpenError, setWorkoutOpenError] = useState("");
  const failedWorkoutOpen = useRef(null);
  const [offlineStorageError, setOfflineStorageError] = useState(false);
  const [offlineExpanded, setOfflineExpanded] = useState(false);
  const [shellReady, setShellReady] = useState(false);
  const [preparingOffline, setPreparingOffline] = useState(false);
  const [offlinePreparationIssue, setOfflinePreparationIssue] = useState("");
  const openingWorkout = useRef(false);
  const recoveryChecked = useRef(false);
  const offlinePreparation = useRef(null);
  const [pendingRestAdvance, setPendingRestAdvance] = useState(false);
  const [workoutDayPreview, setWorkoutDayPreview] = useState(null);
  const { records, syncErrors, activeUpload, refresh: refreshWorkouts, retry: retrySync } = useWorkoutSync(supabase, userId, canSync, session.expires_at);
  const workoutRecords = useMemo(() => records.filter((record) => String(record.clientId) === String(client?.id)), [records, client?.id]);
  const workoutActivity = useMemo(() => [...workoutRecords]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .filter((record, index) => index === 0 || !record.receipt?.session?.completed_at || record.revision > record.syncedRevision),
  [workoutRecords]);
  const primaryOfflineActivity = workoutActivity.find(record => !record.summary && !record.receipt?.session?.completed_at) || workoutActivity.find(record => record.revision > record.syncedRevision) || workoutActivity[0];
  const compactOfflineActivity = workoutActivity.filter(record => record.key === primaryOfflineActivity?.key || (record.revision > record.syncedRevision && syncErrors[record.sessionId]));
  const offlineDraftCount = workoutActivity.filter(record=>!record.summary&&!record.receipt?.session?.completed_at).length;
  const offlinePendingCount = workoutActivity.filter(record=>Boolean(record.summary||record.receipt?.session?.completed_at)&&record.revision>record.syncedRevision).length;
  const offlineSyncIssueCount = workoutActivity.filter(record=>record.revision>record.syncedRevision&&syncErrors[record.sessionId]).length;
  const { workoutCalendarSessions, workoutCalendarLogs } = useMemo(() => {
    const sessions = new Map(remoteWorkoutSessions.map((item) => [item.id, item]));
    const logs = [];
    workoutRecords.forEach((record) => {
      const receipt = record.receipt;
      if (!receipt) return;
      const remote = sessions.get(record.sessionId);
      if (!remote || (!remote.completed_at || receipt.session.completed_at) &&
        Number(remote.workout_sync_revision || 0) <= Number(receipt.revision)) {
        sessions.set(record.sessionId, receipt.session);
      }
      const names = new Map((record.day.workout_blocks || [])
        .flatMap((block) => block.workout_exercises || []).map((exercise) => [exercise.id, exercise.exercise_name]));
      receipt.logs.forEach((log) => logs.push({ ...log,
        workout_exercises: { exercise_name: names.get(log.workout_exercise_id) },
        workout_sessions: receipt.session
      }));
    });
    return { workoutCalendarSessions: [...sessions.values()], workoutCalendarLogs: logs };
  }, [remoteWorkoutSessions, workoutRecords]);
  const offlineReady = shellReady && Boolean(offlineAccount?.plans?.length);
  const [lastSeenPostsAt, setLastSeenPostsAt] = useState("");
  const workoutWeekSelectionKey = `tmfit_client_workout_weeks_${session?.user?.id || "guest"}`;
  const checkinDraftKey = `tmfit_client_checkin_draft_${session?.user?.id || "guest"}`;
  const postsSeenKey = `tmfit_client_posts_seen_${session?.user?.id || "guest"}`;
  const [selectedWorkoutWeeks, setSelectedWorkoutWeeks] = useState(() =>
    safeReadLocalJson(workoutWeekSelectionKey, {})
  );

  const [checkinForm, setCheckinForm] = useState({
    checkin_date: today(),
    weight_kg: "",
    energy_level: "",
    sleep_quality: "",
    hunger_level: "",
    stress_level: "",
    digestion_level: "",
    diet_adherence: "",
    training_adherence: "",
    diet_difficulty: "",
    diet_difficulty_notes: "",
    training_difficulty: "",
    training_difficulty_notes: "",
    water_liters: "",
    steps: "",
    notes: ""
  });

  const [photoFile, setPhotoFile] = useState(null);
  const [photoInputKey, setPhotoInputKey] = useState(() => uid());
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoForm, setPhotoForm] = useState({
    photo_date: today(),
    photo_type: "front",
    notes: ""
  });
  const [dietView, setDietView] = usePersistedState(
    "tmfit_client_diet_view",
    "summary"
  );
  const [dietPreview, setDietPreview] = useState({
    dietId: "",
    url: "",
    loading: false,
    error: ""
  });
  const [dietFullscreenOpen, setDietFullscreenOpen] = useState(false);

  useEffect(() => {
    if (dietView === "history") setDietView("integration");
  }, [dietView]);

  useEffect(()=>{if(selectedTab==="library_preview"||(!previewAllowed&&selectedTab==="agenda_preview"))setActiveTab("home");},[previewAllowed,selectedTab]);

  const clientTabs = [
    { id: "home", label: "Home", icon: <HomeIcon size={19} /> },
    { id: "training", label: "Allenamento", icon: <Dumbbell size={19} /> },
    { id: "update", label: "Progressi", icon: <Activity size={19} /> },
    { id: "diet", label: "Nutrizione", icon: <FileText size={19} /> }
  ];

  const clientDrawerTabs = [
    { id: "profile", label: "Profilo", icon: <UserRound size={18} /> },
    { id: "notifications", label: "Notifiche", icon: <BellRing size={18} /> },
    ...(canOpenMatteoCoach && coachMobileViewport ? [{
      id: "coach_reports", label: "REPORT UTENTI", icon: <ClipboardCheck size={18} />
    }] : []),
    {id:"checkin_preview",label:"Check-in",icon:<ClipboardCheck size={18}/>},
    { id: "posts", label: "Bacheca", icon: <Megaphone size={18} /> },
    { id: "support", label: "Assistenza", icon: <LifeBuoy size={18} /> }
  ];

  useEffect(() => {
    if (canSync && online) void loadClientArea();
  }, [userId, canSync, online]);

  function prepareOffline() {
    if (offlinePreparation.current) return offlinePreparation.current;
    setPreparingOffline(online);
    setOfflinePreparationIssue("");
    const preparation = prepareWorkoutShell(online)
      .catch(() => "browser")
      .then((result) => {
        setShellReady(result === "ready");
        setOfflinePreparationIssue(online && result !== "ready" ? result : "");
      })
      .finally(() => {
        offlinePreparation.current = null;
        setPreparingOffline(false);
      });
    offlinePreparation.current = preparation;
    return preparation;
  }

  useEffect(() => {
    if (!offlineAccount) return;
    const prepare = () => { void prepareOffline(); };
    navigator.serviceWorker?.addEventListener("controllerchange", prepare);
    prepare();
    return () => navigator.serviceWorker?.removeEventListener("controllerchange", prepare);
  }, [Boolean(offlineAccount), online]);

  // V5.3: la dieta attiva viene ricontrollata quando la PWA torna in primo piano
  // e in tempo reale quando cambia il record su Supabase. In questo modo una
  // schermata rimasta aperta per ore non continua a mostrare un PDF precedente.
  useEffect(() => {
    if (!client?.id || !supabase || !canSync || !online) return;

    let disposed = false;
    const refresh = async () => {
      if (disposed) return;
      await refreshClientActiveDiet(client.id);
    };
    const onFocus = () => refresh();
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    const channel = supabase
      .channel(`tmfit-client-diet-${client.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "diets",
          filter: `client_id=eq.${Number(client.id)}`
        },
        refresh
      )
      .subscribe();

    return () => {
      disposed = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      supabase.removeChannel(channel);
    };
  }, [client?.id, canSync, online]);

  useEffect(() => {
    setSelectedWorkoutWeeks(safeReadLocalJson(workoutWeekSelectionKey, {}));
  }, [workoutWeekSelectionKey]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try { setLastSeenPostsAt(window.localStorage.getItem(postsSeenKey) || ""); }
    catch { setLastSeenPostsAt(""); }
  }, [postsSeenKey]);

  function openClientPosts() {
    const latestTimestamp = posts[0]?.created_at || new Date().toISOString();
    setLastSeenPostsAt(latestTimestamp);
    if (typeof window !== "undefined") {
      try { window.localStorage.setItem(postsSeenKey, latestTimestamp); } catch { /* optional read marker */ }
    }
    setActiveTab("posts");
    setDrawerOpen(false);
  }

  useEffect(() => {
    if (activeTab !== "posts" || posts.length === 0) return;
    const latestTimestamp = posts[0]?.created_at || new Date().toISOString();
    setLastSeenPostsAt(latestTimestamp);
    if (typeof window !== "undefined") {
      try { window.localStorage.setItem(postsSeenKey, latestTimestamp); } catch { /* optional read marker */ }
    }
  }, [activeTab, posts, postsSeenKey]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const openTraining = params.get("tmfit") === "training";
    const advanceAfterRest = params.get("tmfit_rest_action") === "next";

    if (openTraining || advanceAfterRest) {
      setActiveTab("training");
    }

    if (advanceAfterRest) {
      setPendingRestAdvance(true);
    }

    if (openTraining || advanceAfterRest) {
      params.delete("tmfit");
      params.delete("tmfit_rest_action");
      params.delete("tmfit_rest_job");
      const nextQuery = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}${
          window.location.hash || ""
        }`
      );
    }
  }, []);

  async function refreshClientActiveDiet(clientId = client?.id) {
    if (!clientId || !supabase) return [];

    const numericClientId = Number(clientId);
    const { data, error } = await supabase
      .from("diets")
      .select("*")
      .eq("client_id", numericClientId)
      .eq("status", "active")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(1);

    if (error) {
      console.warn("TMFIT aggiornamento dieta attiva:", error.message);
      return [];
    }

    const next = data || [];
    setDiets(next);

    const activeId = next[0]?.id ? String(next[0].id) : "";
    setDietPreview((current) => {
      if (!current?.dietId) return current;
      if (activeId && String(current.dietId) === activeId) return current;
      return { dietId: "", url: "", loading: false, error: "" };
    });

    return next;
  }

  async function loadClientArea() {
    if (!canSync || !online) return;
    const { data: clientData, error: clientError } = await workoutRequest(supabase
      .from("clients")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle());

    if (clientError) {
      console.warn(clientError.message);
      return;
    }

    setClient(clientData);

    if (!clientData) return;

    const numericClientId = Number(clientData.id);

    const { data: planData, error: planError } = await workoutRequest(supabase
      .from("workout_plans")
      .select(
        `
        *,
        workout_weeks (
          *,
          workout_days (
            *,
            workout_blocks (
              *,
              workout_exercises (
                *,
                exercise_media_library (*),
                workout_exercise_sets (*),
                workout_exercise_progressions (*)
              )
            )
          )
        )
      `
      )
      .eq("client_id", numericClientId)
      .eq("status", "active")
      .order("created_at", { ascending: false }));

    if (!planError) {
      const next = normalizePlans(planData || []);
      setPlans(next);
      void cacheWorkoutAccess(clientData, next).then(() => setOfflineStorageError(false)).catch(() => setOfflineStorageError(true));
    }

    await refreshClientActiveDiet(numericClientId);

    const { data: supplementData, error: supplementError } = await supabase
      .from("client_supplement_assignments")
      .select("*")
      .eq("client_id", numericClientId)
      .eq("status", "active")
      .order("created_at", { ascending: false });

    if (supplementError) {
      console.warn("TMFIT integrazione cliente:", supplementError.message);
      setSupplements([]);
    } else {
      setSupplements(supplementData || []);
    }

    const { data: supplementLogData, error: supplementLogError } = await supabase
      .from("client_supplement_intake_logs")
      .select("*")
      .eq("client_id", numericClientId)
      .eq("intake_date", tmfitLocalDateKey());

    if (supplementLogError) {
      console.warn("TMFIT reminder integrazione:", supplementLogError.message);
      setSupplementIntakeLogs([]);
    } else {
      setSupplementIntakeLogs(supplementLogData || []);
    }

    const { data: postData } = await supabase
      .from("coach_posts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    setPosts(postData || []);

    const { data: checkinData } = await supabase
      .from("client_checkins")
      .select("*")
      .eq("client_id", numericClientId)
      .order("checkin_date", { ascending: false })
      .limit(20);

    setCheckins(checkinData || []);

    const { data: photoData } = await supabase
      .from("progress_photos")
      .select("*")
      .eq("client_id", numericClientId)
      .order("photo_date", { ascending: false });

    setPhotos(photoData || []);

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
    const sixMonthsDate = `${sixMonthsAgo.getFullYear()}-${String(
      sixMonthsAgo.getMonth() + 1
    ).padStart(2, "0")}-${String(sixMonthsAgo.getDate()).padStart(2, "0")}`;

    const [calendarSessionsResult, calendarPlansResult] =
      await Promise.all([
        supabase
          .from("workout_sessions")
          .select("*")
          .eq("client_id", numericClientId)
          .gte("session_date", sixMonthsDate)
          .order("session_date", { ascending: false })
          .limit(500),
        supabase
          .from("workout_plans")
          .select(
            `
            id,
            title,
            status,
            workout_weeks (
              id,
              week_number,
              workout_days (
                id,
                title
              )
            )
          `
          )
          .eq("client_id", numericClientId)
      ]);

    if (calendarSessionsResult.error) {
      console.warn(calendarSessionsResult.error.message);
    }
    if (calendarPlansResult.error) {
      console.warn(calendarPlansResult.error.message);
    }

    if (!calendarSessionsResult.error) setRemoteWorkoutSessions(calendarSessionsResult.data || []);
    setWorkoutCalendarPlans(
      normalizePlans(calendarPlansResult.data || planData || [])
    );
  }

  function findWorkoutPlanDay(planList = [], planId, dayId) {
    for (const planItem of planList) {
      if (String(planItem.id) !== String(planId)) continue;

      const foundDay = (planItem.workout_weeks || [])
        .flatMap((week) => week.workout_days || [])
        .find((dayItem) => String(dayItem.id) === String(dayId));

      if (foundDay) return { plan: planItem, day: foundDay };
    }

    return null;
  }


  function legacyWorkoutFor(plan, day, week) {
    const legacy = recentLegacyWorkout(userId);
    const snapshot = legacy?.snapshot;
    return snapshot?.planId === plan.id && snapshot?.dayId === day.id &&
      (Number(snapshot.selectedWeek) || week) === week ? legacy : null;
  }

  function makeWorkout(plan, day, week, legacy) {
    const startedAt = Number(legacy?.sessionStartedAt) || Date.now();
    const series = {};
    const originalKeys = new Set(legacy?.completedSetKeys || []);
    const completedSetKeys = [];
    for (const exercise of (day.workout_blocks || []).flatMap((block) => block.workout_exercises || [])) {
      for (const set of tmfitPlannedSets(exercise, week)) {
        const key = `${exercise.id}-${set.id || set.temp_id}`;
        const draft = legacy?.drafts?.[key];
        if (!originalKeys.has(key) && !draft?._logId) continue;
        const entry = workoutSeries(exercise, set, draft);
        if (!entry) continue;
        series[workoutSeriesKey(entry)] = { ...entry, draftKey: key };
        if (originalKeys.has(key)) completedSetKeys.push(key);
      }
    }
    return {
      key: workoutKey(userId, client.id, plan.id, day.id, week),
      userId, clientId: Number(client.id),
      sessionId: legacy?.sessionId || workoutUuid(),
      sessionDate: workoutLocalDate(startedAt), startedAt,
      plan: { id: plan.id, title: plan.title }, day, selectedWeek: week,
      progress: {
        planId: plan.id, dayId: day.id, selectedWeek: week,
        drafts: legacy?.drafts || {}, completedSetKeys, feedback: legacy?.feedback || {},
        exerciseIndex: Number(legacy?.exerciseIndex) || 0, setIndex: Number(legacy?.setIndex) || 0,
        resting: Boolean(legacy?.resting), finished: Boolean(legacy?.finished),
        resumeOnLaunch: legacy?.resumeOnLaunch !== false
      },
      series, revision: Object.keys(series).length ? 1 : 0, syncedRevision: 0,
      localVersion: 0, summary: null, updatedAt: Date.now()
    };
  }

  function showWorkout(record) {
    setWorkoutOpenError("");
    setWorkoutDayPreview(null);
    setWorkoutPlayer(record);
    setWorkoutPlayerVersion((value) => value + 1);
  }

  useEffect(() => {
    if (!client?.id || (!plans.length && !offlineAccount) || (recoveryChecked.current && !pendingRestAdvance)) return;
    let cancelled = false;
    (async () => {
      const legacy = recentLegacyWorkout(userId);
      const saved = legacy?.snapshot;
      const match = saved && findWorkoutPlanDay(plans, saved.planId, saved.dayId);
      if (match) {
        const week = tmfitWorkoutResolveWeek(match.plan, Number(saved.selectedWeek) || currentWeekNumber(match.plan));
        await openWorkout(makeWorkout(match.plan, match.day, week, saved));
        safeRemoveLocal(legacy.key);
      }
      const drafts = await readWorkouts(userId);
      let recent = drafts.filter((record) => record.clientId === Number(client.id) && !record.summary &&
        !record.receipt?.session?.completed_at && (record.progress.resumeOnLaunch || pendingRestAdvance))
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (cancelled) return;
      recoveryChecked.current = true;
      if (openingWorkout.current || !recent) return;
      if (pendingRestAdvance && recent.progress.resting) {
        const progress = advanceTmfitWorkoutSnapshot(recent.plan, recent.day, recent.progress);
        recent = await writeWorkout(recent, { progress, revision: recent.revision });
      }
      if (!cancelled && !openingWorkout.current) showWorkout(recent);
    })().catch(() => {
      if (!cancelled) setOfflineStorageError(true);
    }).finally(() => { if (!cancelled) setPendingRestAdvance(false); });
    return () => { cancelled = true; };
  }, [client?.id, plans.length, pendingRestAdvance]);

  function automaticWeekNumber(plan) {
    return tmfitWorkoutWeekForPlan(plan);
  }

  function availableWeekNumbers(plan) {
    return tmfitWorkoutConfiguredWeekNumbers(plan);
  }

  function currentWeekNumber(plan) {
    const options = availableWeekNumbers(plan);
    const stored = Number(selectedWorkoutWeeks?.[String(plan?.id)]);

    if (options.includes(stored)) return stored;
    return automaticWeekNumber(plan);
  }

  function selectWorkoutWeek(plan, weekNumber) {
    if (!plan?.id) return;

    const options = availableWeekNumbers(plan);
    const safeWeek = options.includes(Number(weekNumber))
      ? Number(weekNumber)
      : options[0];
    const next = {
      ...(selectedWorkoutWeeks || {}),
      [String(plan.id)]: safeWeek
    };

    setSelectedWorkoutWeeks(next);
    safeWriteLocalJson(workoutWeekSelectionKey, next);
  }

  function progressionForExercise(plan, exercise) {
    const week = currentWeekNumber(plan);

    return tmfitWorkoutProgressionForWeek(exercise, week);
  }
function normalizeExerciseTitle(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function getExerciseHistory(exercise) {
  const currentId = String(exercise?.id || "");
  const currentName = normalizeExerciseTitle(exercise?.exercise_name);
  const combinedLogs = [...(loadHistory || []), ...(workoutCalendarLogs || [])];
  const uniqueLogs = Array.from(
    new Map(
      combinedLogs.map((log, index) => [
        String(log?.id || `${log?.workout_session_id || "session"}-${log?.workout_exercise_id || "exercise"}-${log?.set_number || index}-${log?.created_at || index}`),
        log
      ])
    ).values()
  );

  return uniqueLogs
    .filter((log) => {
      const logExerciseId = String(log?.workout_exercise_id || "");
      const logExerciseName = normalizeExerciseTitle(
        log?.workout_exercises?.exercise_name
      );
      const sameId = currentId && logExerciseId === currentId;
      const sameName = currentName && logExerciseName === currentName;

      return sameId || sameName;
    })
    .filter((log) => {
      const hasLoad =
        log?.load_kg !== null &&
        log?.load_kg !== undefined &&
        String(log.load_kg) !== "";
      const hasReps =
        log?.reps_done !== null &&
        log?.reps_done !== undefined &&
        String(log.reps_done) !== "";

      return hasLoad || hasReps;
    })
    .sort((a, b) => {
      const dateA = new Date(
        a?.workout_sessions?.session_date || a?.created_at || 0
      ).getTime();
      const dateB = new Date(
        b?.workout_sessions?.session_date || b?.created_at || 0
      ).getTime();
      return (Number.isNaN(dateB) ? 0 : dateB) - (Number.isNaN(dateA) ? 0 : dateA);
    })
    .slice(0, 12);
}

  function loadWorkoutHistoryIfNeeded() {
    if (!client || loadHistoryLoaded || localOnly) return;
    if (historyLoading.current) return historyLoading.current;
    historyLoading.current = workoutRequest(supabase
      .from("workout_set_logs")
      .select("*, workout_exercises(exercise_name), workout_sessions!inner(client_id, session_date)")
      .eq("workout_sessions.client_id", Number(client.id))
      .order("created_at", { ascending: false })
      .limit(250)).then(({ data, error }) => {
        if (!error) {
          setLoadHistory(data || []);
          setLoadHistoryLoaded(true);
        }
      }).catch(() => {}).finally(() => { historyLoading.current = null; });
    return historyLoading.current;
  }

  function openWorkoutDayPreview(plan, week, day, dayIndex, currentWeek) {
    if (!day) return;
    void loadWorkoutHistoryIfNeeded();
    setWorkoutDayPreview({ plan, week, day, dayIndex, currentWeek });
  }

  async function openWorkoutPlayer(plan, day, requestedWeek = null, repeatId = null) {
    if (!day || !client || openingWorkout.current) return;
    primeTmfitTimerAudio();
    openingWorkout.current = true;
    setWorkoutOpenError("");
    failedWorkoutOpen.current = [plan, day, requestedWeek, repeatId];
    try {
      const week = requestedWeek || currentWeekNumber(plan);
      const legacy = legacyWorkoutFor(plan, day, week);
      const record = await resumeWorkout(await openWorkout(makeWorkout(plan, day, week, legacy?.snapshot), repeatId));
      if (legacy) safeRemoveLocal(legacy.key);
      failedWorkoutOpen.current = null;
      showWorkout(record);
      void loadWorkoutHistoryIfNeeded();
      // An upgraded bundle may already control this page before the assets are prepared.
      if (!shellReady && offlineAccount?.plans?.length) void prepareOffline();
    } catch {
      setWorkoutOpenError("Salvataggio sul dispositivo non riuscito. Verifica lo spazio disponibile e riprova ad aprire la seduta.");
    } finally {
      openingWorkout.current = false;
    }
  }

  async function resumeWorkout(record) {
    if (record.progress.resumeOnLaunch || record.summary || record.receipt?.session?.completed_at) return record;
    try {
      return await writeWorkout(record, {
        progress: { ...record.progress, resumeOnLaunch: true }, revision: record.revision
      });
    } catch (error) {
      if (!(error instanceof WorkoutChangedError)) throw error;
      return readWorkout(record.key);
    }
  }

  async function reloadWorkout() {
    try {
      const latest = await readWorkout(workoutPlayer.key);
      if (latest) showWorkout(latest);
    } catch {
      setWorkoutOpenError("Impossibile leggere la seduta sul dispositivo. Riprova.");
    }
  }

  function closeWorkoutPlayer() {
    setWorkoutPlayer(null);
    refreshWorkouts.current();
  }

  async function saveCheckin(event) {
    event?.preventDefault?.();

    if (!client) return false;

    const { error } = await supabase.from("client_checkins").insert({
      client_id: Number(client.id),
      user_id: session.user.id,
      checkin_date: checkinForm.checkin_date || today(),
      weight_kg: numberOrNull(checkinForm.weight_kg),
      energy_level: numberOrNull(checkinForm.energy_level),
      sleep_quality: numberOrNull(checkinForm.sleep_quality),
      hunger_level: numberOrNull(checkinForm.hunger_level),
      stress_level: numberOrNull(checkinForm.stress_level),
      digestion_level: numberOrNull(checkinForm.digestion_level),
      diet_adherence: numberOrNull(checkinForm.diet_adherence),
      training_adherence: numberOrNull(checkinForm.training_adherence),
      diet_difficulty: checkinForm.diet_difficulty || null,
      diet_difficulty_notes: checkinForm.diet_difficulty_notes || null,
      training_difficulty: checkinForm.training_difficulty || null,
      training_difficulty_notes: checkinForm.training_difficulty_notes || null,
      water_liters: numberOrNull(checkinForm.water_liters),
      steps: numberOrNull(checkinForm.steps),
      notes: checkinForm.notes || null
    });

    if (error) {
      alert(error.message);
      return false;
    }

    setCheckinForm({
      checkin_date: today(),
      weight_kg: "",
      energy_level: "",
      sleep_quality: "",
      hunger_level: "",
      stress_level: "",
      digestion_level: "",
      diet_adherence: "",
      training_adherence: "",
      diet_difficulty: "",
      diet_difficulty_notes: "",
      training_difficulty: "",
      training_difficulty_notes: "",
      water_liters: "",
      steps: "",
      notes: ""
    });

    await loadClientArea();
    alert("Check-in salvato.");
    return true;
  }

  async function uploadProgressPhoto(event) {
    event.preventDefault();

    if (previewAllowed || uploadingPhoto) return;

    if (!client || !session?.user?.id) {
      alert("Sessione cliente non valida. Esci e rientra prima di caricare la foto.");
      return;
    }

    if (!photoFile) {
      alert("Seleziona una foto.");
      return;
    }

    if (photoFile.type && !photoFile.type.startsWith("image/")) {
      alert("Il file selezionato non sembra essere un’immagine.");
      return;
    }

    setUploadingPhoto(true);

    let uploadedPath = "";

    try {
      const originalName = photoFile.name || "foto-progressi.jpg";
      const extension = originalName.includes(".")
        ? originalName.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg"
        : "jpg";
      const path = `${client.id}/${session.user.id}/${Date.now()}-${uid()}.${extension}`;
      uploadedPath = path;

      const { error: uploadError } = await supabase.storage
        .from("progress-photos")
        .upload(path, photoFile, {
          cacheControl: "3600",
          contentType: photoFile.type || "image/jpeg",
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { error } = await supabase.from("progress_photos").insert({
        client_id: Number(client.id),
        user_id: session.user.id,
        photo_date: photoForm.photo_date || today(),
        photo_type: photoForm.photo_type,
        file_path: path,
        notes: photoForm.notes || null
      });

      if (error) {
        if (uploadedPath) {
          await supabase.storage.from("progress-photos").remove([uploadedPath]);
        }
        throw error;
      }

      setPhotoFile(null);
      setPhotoInputKey(uid());
      setPhotoForm({
        photo_date: today(),
        photo_type: "front",
        notes: ""
      });

      await loadClientArea();
      alert("Foto caricata correttamente.");
    } catch (error) {
      alert(error.message || "Errore durante il caricamento della foto.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function openStorageFile(bucket, path) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, 120);

    if (error) {
      alert(error.message);
      return;
    }

    window.open(data.signedUrl, "_blank");
  }

  async function downloadStorageFile(bucket, path, fileName = "TMFIT-piano-alimentare.pdf") {
    if (!path) return;

    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, 120);

    if (error) {
      alert(error.message);
      return;
    }

    try {
      const response = await fetch(data.signedUrl);

      if (!response.ok) throw new Error("Download non riuscito.");

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = objectUrl;
      link.download = safePdfDownloadName(fileName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (downloadError) {
      console.warn("Download PDF non riuscito", downloadError?.message || downloadError);
      window.open(data.signedUrl, "_blank");
    }
  }

  async function downloadClientDietPdf(diet) {
    if (!canClientAccessPublishedDietFile(diet, client)) {
      alert("PDF dieta non disponibile.");
      return;
    }

    await downloadStorageFile(
      "diets",
      diet.file_path,
      diet.file_name || dietDisplayTitle(diet)
    );
  }

  async function previewDietInApp(diet) {
    if (!canClientAccessPublishedDietFile(diet, client)) {
      setDietPreview({
        dietId: diet?.id ? String(diet.id) : "",
        url: "",
        loading: false,
        error: "PDF dieta non disponibile."
      });
      return;
    }

    setDietPreview({
      dietId: String(diet.id),
      url: "",
      loading: true,
      error: ""
    });

    const { data, error } = await supabase.storage
      .from("diets")
      .createSignedUrl(diet.file_path, 300);

    if (error) {
      setDietPreview({
        dietId: String(diet.id),
        url: "",
        loading: false,
        error: error.message
      });
      return;
    }

    setDietPreview({
      dietId: String(diet.id),
      url: data.signedUrl,
      loading: false,
      error: ""
    });
  }

  function openDietFullscreen(diet) {
    if (!canClientAccessPublishedDietFile(diet, client)) {
      alert("PDF dieta non disponibile.");
      return;
    }

    setDietFullscreenOpen(true);

    if (dietPreview.dietId === String(diet.id) && dietPreview.url) return;

    previewDietInApp(diet);
  }

  function clientDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatClientDate(value) {
    const date = clientDate(value);
    if (!date) return "non disponibile";
    return date.toLocaleDateString("it-IT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    });
  }

  async function toggleSupplementIntakeReminder(assignment, nextCompleted) {
    if (!client?.id || !assignment?.id || supplementReminderBusyId) return;

    const assignmentId = String(assignment.id);
    const existing = supplementIntakeLogs.find(
      (log) => String(log.assignment_id) === assignmentId
    );

    setSupplementReminderBusyId(assignmentId);

    try {
      if (existing?.id) {
        const { data, error } = await supabase
          .from("client_supplement_intake_logs")
          .update({
            completed: Boolean(nextCompleted),
            completed_at: nextCompleted ? new Date().toISOString() : null,
            updated_at: new Date().toISOString()
          })
          .eq("id", existing.id)
          .eq("client_id", Number(client.id))
          .select()
          .single();

        if (error) throw error;
        setSupplementIntakeLogs((current) =>
          current.map((log) => (String(log.id) === String(data.id) ? data : log))
        );
      } else {
        const { data, error } = await supabase
          .from("client_supplement_intake_logs")
          .insert({
            assignment_id: assignment.id,
            client_id: Number(client.id),
            intake_date: tmfitLocalDateKey(),
            completed: Boolean(nextCompleted),
            completed_at: nextCompleted ? new Date().toISOString() : null
          })
          .select()
          .single();

        if (error) throw error;
        setSupplementIntakeLogs((current) => [...current, data]);
      }
    } catch (error) {
      console.warn("TMFIT reminder integrazione:", error?.message || error);
      alert("Non è stato possibile aggiornare il promemoria. Riprova.");
    } finally {
      setSupplementReminderBusyId("");
    }
  }

  const activePlan = plans[0] || null;
  const clientPublishedDiets = diets.filter(isDietPublished);
  const latestDiet = clientPublishedDiets[0] || null;
  const previewDietForModal =
    clientPublishedDiets.find((diet) => String(diet.id) === String(dietPreview.dietId)) ||
    latestDiet ||
    null;
  const latestCheckin = checkins[0] || null;
  const latestPhoto = photos[0] || null;
  useEffect(() => {
    if (activeTab !== "diet") return;
    if (dietView !== "pdf") return;
    if (!latestDiet?.file_path) return;
    if (dietPreview.dietId === String(latestDiet.id) && dietPreview.url) return;

    previewDietInApp(latestDiet);
  }, [activeTab, dietView, latestDiet?.id]);

  const lastWorkoutLog = [...loadHistory, ...workoutCalendarLogs].sort((a, b) =>
    String(b.workout_sessions?.session_date || b.created_at || "").localeCompare(String(a.workout_sessions?.session_date || a.created_at || "")))[0] || null;
  const lastWorkoutDate =
    lastWorkoutLog?.workout_sessions?.session_date || lastWorkoutLog?.created_at;


  const currentWeekStart = (() => {
    const date = new Date();
    const day = date.getDay() || 7;
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - day + 1);
    return date;
  })();
  const currentWeekEnd = new Date(currentWeekStart);
  currentWeekEnd.setDate(currentWeekEnd.getDate() + 7);

  const activePlanWeekNumber = activePlan ? currentWeekNumber(activePlan) : 1;
  const activePlanWeek = activePlan
    ? tmfitWorkoutMaterializedWeekForSelection(activePlan, activePlanWeekNumber)
    : null;
  const activeWeekDays = activePlanWeek?.workout_days || [];
  const completedWeekDayIds = completedWorkoutDays(workoutCalendarSessions, activePlan, activeWeekDays,
    activePlanWeekNumber, availableWeekNumbers(activePlan).length);
  const pendingWorkoutDay = activeWeekDays.find((day) => !completedWeekDayIds.has(String(day.id))) || null;
  const weekTrainingComplete = activeWeekDays.length > 0 && !pendingWorkoutDay;
  const nextWorkoutDay =
    pendingWorkoutDay ||
    activeWeekDays[0] ||
    activePlan?.workout_weeks?.flatMap((week) => week.workout_days || [])?.[0] ||
    null;
  const latestCoachPost = posts[0] || null;
  const unreadPostCount = posts.filter((post) => {
    if (!post?.created_at) return false;
    if (!lastSeenPostsAt) return true;
    return new Date(post.created_at).getTime() > new Date(lastSeenPostsAt).getTime();
  }).length;
  const checkinCompletedThisWeek = Boolean(
    latestCheckin &&
      clientDate(latestCheckin.checkin_date || latestCheckin.created_at) >= currentWeekStart
  );
  const adherenceValue = latestCheckin?.diet_adherence;
  const adherencePercent =
    checkinCompletedThisWeek &&
    adherenceValue !== null &&
    adherenceValue !== undefined &&
    String(adherenceValue).trim() !== ""
      ? Math.max(0, Math.min(100, Number(adherenceValue) * 10))
      : null;
  const nextWorkoutMinutes = nextWorkoutDay?.estimated_minutes || 60;
  const homeWorkoutOptions = activeWeekDays.map((day, dayIndex) => {
    const dayId = day?.id || `${activePlan?.id || "plan"}-${activePlanWeekNumber}-${dayIndex}`;
    const completed = completedWeekDayIds.has(String(day?.id));

    return {
      id: String(dayId),
      available: Boolean(activePlan && day),
      title: `Allen. ${String.fromCharCode(65 + dayIndex)}`,
      minutes: day?.estimated_minutes || 60,
      week: activePlanWeekNumber,
      planTitle: activePlan?.title || "",
      completed,
      actionLabel: completed ? "Ripeti allenamento" : "Inizia allenamento",
      onStart: () =>
        activePlan && day
          ? openWorkoutPlayer(activePlan, day, activePlanWeekNumber)
          : setActiveTab("training")
    };
  });

  const clientTimelineItems = [
    latestCheckin && {
      id: `timeline-checkin-${latestCheckin.id}`,
      date: latestCheckin.checkin_date || latestCheckin.created_at,
      label: "Check-in inviato",
      text: `Peso ${latestCheckin.weight_kg || "—"} kg · energia ${latestCheckin.energy_level || "—"}/10`,
      tone: "teal"
    },
    latestPhoto && {
      id: `timeline-photo-${latestPhoto.id}`,
      date: latestPhoto.photo_date || latestPhoto.created_at,
      label: "Foto progressi caricata",
      text: latestPhoto.photo_type || "Foto progressi",
      tone: "amber"
    },
    latestDiet && {
      id: `timeline-diet-${latestDiet.id}`,
      date: latestDiet.created_at || latestDiet.start_date,
      label: "Dieta disponibile",
      text: latestDiet.title || latestDiet.file_name || "Piano alimentare",
      tone: "slate"
    },
    lastWorkoutLog && {
      id: `timeline-workout-${lastWorkoutLog.id}`,
      date: lastWorkoutDate,
      label: "Ultimo allenamento registrato",
      text: `${lastWorkoutLog.workout_exercises?.exercise_name || "Serie salvata"}: ${lastWorkoutLog.load_kg || "—"} kg x ${lastWorkoutLog.reps_done || "—"}`,
      tone: "teal"
    }
  ]
    .filter(Boolean)
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

  if (coachView && canOpenMatteoCoach && coachMobileViewport && !workoutPlayer) return <CoachMobile
    database={supabase} session={session} userProfile={userProfile} linked
    onBack={() => {
      const url = new URL(window.location.href);
      url.searchParams.delete("coach_session");
      window.history.replaceState(null, "", url.pathname + url.search);
      setCoachView(false);
    }}
    onPushActivation={() => client?.id ? enableTmfitPushNotifications(userId, client.id) : Promise.resolve({ok:false,status:"client_loading"})} />;
  return (
    <div className="tmfit-client-stage min-h-[100dvh] bg-[#07111f] text-slate-950">
      <style>{`
        html,
        body {
          width: 100%;
          max-width: 100%;
          overflow-x: hidden;
          background: #07111f;
        }

        * {
          box-sizing: border-box;
        }

        input,
        select,
        textarea,
        button {
          font-size: 16px;
        }

        button,
        a,
        input,
        select,
        textarea {
          -webkit-tap-highlight-color: transparent;
        }

        .tmfit-client-stage {
          overscroll-behavior-x: none;
        }

        .tmfit-client-shell,
        .tmfit-client-shell * {
          max-width: 100%;
        }

        .tmfit-client-shell {
          isolation: isolate;
        }

        .tmfit-workout-screen {
          height: 100dvh;
          padding-top: env(safe-area-inset-top);
          padding-bottom: env(safe-area-inset-bottom);
          overscroll-behavior: contain;
          touch-action: manipulation;
        }

        .tmfit-workout-scroll {
          -webkit-overflow-scrolling: touch;
          overscroll-behavior-y: contain;
        }

        @supports not (height: 100dvh) {
          .tmfit-client-stage,
          .tmfit-client-shell,
          .tmfit-workout-screen {
            min-height: 100vh;
            height: 100vh;
          }
        }
      `}</style>
      <div className="tmfit-client-shell mx-auto flex min-h-[100dvh] w-full max-w-[480px] flex-col overflow-x-hidden bg-[#f5f7fb] shadow-2xl">
      <header className="sticky top-0 z-30 bg-[#07111f] px-4 py-2.5 text-white shadow-xl md:relative md:px-6 md:py-4">
        <div className="mx-auto flex w-full max-w-[480px] items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab("home");
              setDrawerOpen(false);
              if (typeof window !== "undefined") {
                window.scrollTo({ top: 0, behavior: "smooth" });
              }
            }}
            className="min-w-0 rounded-2xl px-1 py-1 text-left transition hover:bg-white/5 active:scale-[.98]"
            aria-label="Vai alla Home"
          >
            <p className="text-[10px] font-black uppercase tracking-[0.28em] text-teal-300">Benvenuto</p>
            <p className="mt-0.5 max-w-[220px] truncate text-xl font-black leading-none tracking-tight text-white md:max-w-none">
              {client?.first_name || fullName(client).split(" ")[0] || "Cliente"}
            </p>
          </button>

          <div className="flex items-center gap-2">
            {previewAllowed && (
              <button
                type="button"
                onClick={() => {setActiveTab("agenda_preview");setDrawerOpen(false);}}
                aria-label="Apri Agenda TMFIT"
                title="Agenda TMFIT"
                aria-pressed={activeTab === "agenda_preview"}
                className={"tmfit-tap flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border shadow-lg transition active:scale-[.96] " + (activeTab === "agenda_preview" ? "border-teal-300 bg-teal-300 text-[#07111f]" : "border-white/10 bg-white/10 text-white")}
              >
                <CalendarDays size={19} />
              </button>
            )}
            <button
              type="button"
              onClick={openClientPosts}
              hidden={localOnly}
              className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-white shadow-lg transition active:scale-[.96]"
              aria-label="Apri Bacheca"
            >
              <Bell size={19} />
              {unreadPostCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-black text-white ring-2 ring-[#07111f]">
                  {unreadPostCount > 9 ? "9+" : unreadPostCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="tmfit-tap flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-white shadow-lg transition hover:bg-white/15 active:scale-[.96]"
              aria-label="Apri menu"
            >
              <span className="block h-0.5 w-6 rounded bg-white" />
              <span className="mt-1.5 block h-0.5 w-6 rounded bg-white" />
              <span className="mt-1.5 block h-0.5 w-6 rounded bg-white" />
            </button>
          </div>
        </div>
      </header>

      <TopTabs tabs={localOnly ? clientTabs.filter((tab) => tab.id === "training") : clientTabs} active={activeTab} onChange={setActiveTab} contained />
<SideDrawer
  open={drawerOpen}
  onClose={() => setDrawerOpen(false)}
  tabs={localOnly ? [] : clientDrawerTabs}
  active={activeTab}
  onChange={(id) => id === "coach_reports" ? openCoachReports() : setActiveTab(id)}
  role="client"
  onLogout={onLogout}
  userProfile={userProfile}
  side="right"
/>
      <main className="mx-auto w-full max-w-[480px] flex-1 space-y-4 overflow-x-hidden p-4 pb-[calc(7.25rem+env(safe-area-inset-bottom))] md:p-5">
        {canOpenMatteoCoach && coachMobileViewport && coachNotice && !workoutPlayer && (
          <div role="status" className="flex items-start gap-3 rounded-3xl border border-teal-200 bg-white p-3 shadow-sm">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-teal-100 text-teal-800"><ClipboardCheck size={19}/></span>
            <button type="button" onClick={() => openCoachReports(coachNotice.report.id)} className="min-w-0 flex-1 text-left">
              <p className="text-sm font-black text-slate-950">{coachNotice.report.client_name} ha completato un allenamento</p>
              <p className="mt-1 text-xs font-bold text-teal-700">Apri riepilogo{coachNotice.count > 1 ? " · +" + (coachNotice.count - 1) + " nuovi" : ""}</p>
            </button>
            <button type="button" aria-label="Chiudi avviso" onClick={() => setCoachNotice(null)} className="rounded-xl p-2 text-slate-500"><X size={17}/></button>
          </div>
        )}
        {(activeTab === "home" || activeTab === "training") && (plans.length > 0 || localOnly || workoutRecords.length > 0 || workoutOpenError) && (
          compactOfflineEnabled && coachMobileViewport ? (
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-700">
            <div className="flex items-center justify-between gap-2"><p role="status" className="flex min-w-0 items-center gap-2 text-sm font-bold">{offlineReady && <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-teal-100 text-teal-800"><Check size={14}/></span>}
              {offlineReady ? "Scheda pronta offline" : offlineStorageError ? "Salvataggio sul dispositivo non riuscito"
                : preparingOffline ? "Preparazione offline in corso…" : offlinePreparationIssue ? "Scheda non pronta offline"
                : "Scheda da scaricare per l’uso offline"}
            </p>{workoutActivity.length > 0 && <button type="button" aria-expanded={offlineExpanded} onClick={()=>setOfflineExpanded(value=>!value)} className="shrink-0 rounded-xl bg-slate-100 px-2.5 py-2 font-bold text-slate-700">{offlineExpanded ? "Chiudi" : "Dettagli"}</button>}</div>
            {!offlineReady && !localOnly && offlinePreparationIssue && (
              <p>{offlinePreparationIssue === "browser" ? "Apri TMFIT direttamente in Safari o Chrome e riprova."
                : offlinePreparationIssue === "storage" ? "Il browser non ha salvato i file per l’uso offline."
                : "Il download per l’uso offline non è riuscito. Puoi comunque iniziare la seduta online."}</p>
            )}
            {!offlineReady && localOnly && <p>Collegati a Internet e apri Allenamento per preparare la scheda.</p>}
            {!offlineReady && !localOnly && !preparingOffline && <button type="button" className="font-bold underline" onClick={() => {
              if (offlineStorageError || !offlineAccount?.plans?.length) void loadClientArea();
              else void prepareOffline();
            }}>Riprova preparazione offline</button>}
            {workoutOpenError && <p role="alert" className="text-red-700">{workoutOpenError}{" "}
              {failedWorkoutOpen.current && <button type="button" className="font-bold underline" onClick={() => openWorkoutPlayer(...failedWorkoutOpen.current)}>Riprova</button>}
            </p>}
            {localOnly && online && <button type="button" className="font-bold underline" onClick={onReauthenticate}>Accedi per sincronizzare</button>}
            {workoutActivity.length > 0 && <p className="pl-1 text-[11px] font-semibold text-slate-500">{[offlineDraftCount ? offlineDraftCount+" "+(offlineDraftCount===1?"bozza":"bozze") : "",offlinePendingCount ? offlinePendingCount+" da sincronizzare" : "",offlineSyncIssueCount ? offlineSyncIssueCount+" con problemi di sincronizzazione" : "",!offlineDraftCount&&!offlinePendingCount&&workoutActivity.length ? "Ultima seduta sincronizzata" : ""].filter(Boolean).join(" · ")}</p>}
            {(offlineExpanded ? workoutActivity : compactOfflineActivity.filter(record => record.revision > record.syncedRevision && syncErrors[record.sessionId])).map((record) => {
              const pending = record.revision > record.syncedRevision;
              const confirmed = !pending && Boolean(record.receipt?.session?.completed_at);
              const syncError = syncErrors[record.sessionId];
              return (
                <div key={record.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-slate-50 p-2">
                  <div aria-live="polite" className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-xs font-bold">{record.day.title || "Seduta"}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{confirmed ? "Nello storico" : record.summary ? "Seduta salvata" : "Bozza salvata"}{pending && " · "+workoutUploadLabel(record, activeUpload, online)}</p>
                    {pending && syncError === "migration" && <p>Salvataggio online momentaneamente non disponibile.</p>}
                  </div>
                  <button type="button" className="flex min-h-10 shrink-0 items-center gap-1 rounded-xl bg-white px-2.5 text-[11px] font-black text-slate-800 shadow-sm" onClick={async () => {
                    try {
                      const latest = await readWorkout(record.key);
                      if (latest) showWorkout(await resumeWorkout(latest));
                    } catch { setWorkoutOpenError("Impossibile leggere la seduta sul dispositivo. Riprova."); }
                  }}>{record.summary || confirmed ? "Riepilogo" : "Riprendi"}<ChevronRight size={14}/></button>
                  {pending && online && syncError === "login" && !localOnly && <button type="button" className="font-bold underline" onClick={onReauthenticate}>Accedi per sincronizzare</button>}
                </div>
              );
            })}
          </div>
          ) : (
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
            <p role="status" className="font-bold">
              {offlineReady ? "Scheda pronta offline" : offlineStorageError ? "Salvataggio sul dispositivo non riuscito"
                : preparingOffline ? "Preparazione offline in corso…" : offlinePreparationIssue ? "Scheda non pronta offline"
                : "Scheda da scaricare per l’uso offline"}
            </p>
            {!offlineReady && !localOnly && offlinePreparationIssue && (
              <p>{offlinePreparationIssue === "browser" ? "Apri TMFIT direttamente in Safari o Chrome e riprova."
                : offlinePreparationIssue === "storage" ? "Il browser non ha salvato i file per l’uso offline."
                : "Il download per l’uso offline non è riuscito. Puoi comunque iniziare la seduta online."}</p>
            )}
            {!offlineReady && localOnly && <p>Collegati a Internet e apri Allenamento per preparare la scheda.</p>}
            {!offlineReady && !localOnly && !preparingOffline && <button type="button" className="font-bold underline" onClick={() => {
              if (offlineStorageError || !offlineAccount?.plans?.length) void loadClientArea();
              else void prepareOffline();
            }}>Riprova preparazione offline</button>}
            {workoutOpenError && <p role="alert" className="text-red-700">{workoutOpenError}{" "}
              {failedWorkoutOpen.current && <button type="button" className="font-bold underline" onClick={() => openWorkoutPlayer(...failedWorkoutOpen.current)}>Riprova</button>}
            </p>}
            {localOnly && online && <button type="button" className="font-bold underline" onClick={onReauthenticate}>Accedi per sincronizzare</button>}
            {workoutActivity.map((record) => {
              const pending = record.revision > record.syncedRevision;
              const confirmed = !pending && Boolean(record.receipt?.session?.completed_at);
              const syncError = syncErrors[record.sessionId];
              return (
                <div key={record.key} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                  <div aria-live="polite">
                    <p className="font-bold">{record.day.title || "Seduta"}</p>
                    <p>{confirmed ? "Sincronizzato · Nello storico" : record.summary ? "Seduta salvata sul telefono" : "Bozza salvata sul telefono"}</p>
                    {pending && <p>{workoutUploadLabel(record, activeUpload, online)}</p>}
                    {pending && syncError === "migration" && <p>Salvataggio online momentaneamente non disponibile.</p>}
                  </div>
                  <button type="button" className="font-bold underline" onClick={async () => {
                    try {
                      const latest = await readWorkout(record.key);
                      if (latest) showWorkout(await resumeWorkout(latest));
                    } catch { setWorkoutOpenError("Impossibile leggere la seduta sul dispositivo. Riprova."); }
                  }}>{record.summary || confirmed ? "Apri riepilogo" : "Riprendi seduta"}</button>
                  {pending && online && syncError === "login" && !localOnly && <button type="button" className="font-bold underline" onClick={onReauthenticate}>Accedi per sincronizzare</button>}
                </div>
              );
            })}
          </div>
          )
        )}

        {activeTab === "home" && (
          <div className="space-y-4">
            <ClientHomePanel
            firstName={client?.first_name || fullName(client).split(" ")[0] || "Cliente"}
            nextWorkout={{
              available: Boolean(activePlan && nextWorkoutDay),
              statusLabel: weekTrainingComplete
                ? "Programma settimanale completato"
                : activePlan
                ? "Allenamento programmato"
                : "Il tuo percorso",
              title: weekTrainingComplete
                ? "Settimana completata"
                : nextWorkoutDay?.title || "Nessun allenamento disponibile",
              minutes: weekTrainingComplete ? null : nextWorkoutMinutes,
              week: activePlanWeekNumber,
              planTitle: activePlan?.title || "",
              actionLabel: weekTrainingComplete ? "Apri la scheda" : "Inizia allenamento",
              onStart: () =>
                activePlan && nextWorkoutDay && !weekTrainingComplete
                  ? openWorkoutPlayer(
                      activePlan,
                      nextWorkoutDay,
                      activePlanWeekNumber
                    )
                  : setActiveTab("training")
            }}
            workouts={homeWorkoutOptions}
            initialWorkoutId={nextWorkoutDay?.id || ""}
            weekSelection={{
              value: activePlanWeekNumber,
              options: activePlan ? availableWeekNumbers(activePlan) : [],
              onChange: activePlan
                ? (weekNumber) => selectWorkoutWeek(activePlan, weekNumber)
                : null
            }}
            checkinStatus={{
              completed: checkinCompletedThisWeek,
              label: checkinCompletedThisWeek ? "Completato" : "Da compilare",
              detail: latestCheckin
                ? `Ultimo: ${formatClientDate(latestCheckin.checkin_date || latestCheckin.created_at)}`
                : "Nessun check-in inviato",
              onClick: () => setActiveTab("checkin_preview")
            }}
            dietStatus={{
              active: Boolean(latestDiet),
              label: latestDiet ? "Attiva" : "Non disponibile",
              detail: latestDiet?.title || latestDiet?.file_name || "Il coach non ha ancora pubblicato una dieta",
              onClick: () => setActiveTab("diet")
            }}
            latestMessage={{
              unread: unreadPostCount > 0,
              label: posts.length ? "Apri" : "Vuota",
              title: latestCoachPost?.title || "Nessun messaggio",
              onClick: openClientPosts
            }}
            weeklySummary={{
              completedWorkouts: completedWeekDayIds.size,
              trainingWeek: activePlan ? activePlanWeekNumber : null,
              plannedWorkouts: activeWeekDays.length,
              checkinCompleted: checkinCompletedThisWeek,
              adherencePercent
            }}
          />

            <ClientSupplementReminder
              supplements={supplements}
              logs={supplementIntakeLogs}
              busyId={supplementReminderBusyId}
              onToggle={toggleSupplementIntakeReminder}
            />
          </div>
        )}

        {activeTab === "training" && (
          <div className="space-y-5">
            {plans.length > 0 ? (
              <WorkoutHistoryCalendar
                sessions={workoutCalendarSessions}
                logs={workoutCalendarLogs}
                plans={workoutCalendarPlans.length ? workoutCalendarPlans : plans}
                canLoad={!localOnly}
              />
            ) : (
              <ClientUnassignedServiceCard
                type="training"
                included={clientNeedsTraining(client)}
                onContact={() => setActiveTab("support")}
              />
            )}

            {plans.map((plan) => {
              const currentWeek = currentWeekNumber(plan);
              const displayWeek = tmfitWorkoutMaterializedWeekForSelection(
                plan,
                currentWeek
              );
              const visibleTrainingDays = (displayWeek?.workout_days || []).map(
                (day) => ({ week: displayWeek, day })
              );

              return (
                <div key={plan.id} className="space-y-4">
                  <TrainingPlanNavigatorCard
                    plan={plan}
                    trainingDays={visibleTrainingDays}
                    currentWeek={currentWeek}
                    weekNumbers={availableWeekNumbers(plan)}
                    onSelectWeek={(weekNumber) => selectWorkoutWeek(plan, weekNumber)}
                    onOpen={({ week, day }, dayIndex) =>
                      openWorkoutDayPreview(
                        plan,
                        week,
                        day,
                        dayIndex,
                        currentWeek
                      )
                    }
                    onStart={({ day }) =>
                      openWorkoutPlayer(plan, day, currentWeek)
                    }
                  />

                  <Card className="overflow-hidden border-none bg-transparent p-0 shadow-none">
                    <div className="rounded-[1.8rem] border border-slate-200 bg-white p-4 shadow-sm">
                      <div>
                        <p className="text-xs font-black uppercase tracking-[0.28em] text-teal-700">
                          Scheda
                        </p>
                        <h3 className="mt-1 text-2xl font-black tracking-tight text-slate-950">
                          I tuoi allenamenti
                        </h3>
                        <p className="mt-1 text-sm font-semibold text-slate-500">
                          Apri un allenamento per visualizzare esercizi, target e indicazioni complete.
                        </p>
                      </div>

                      {visibleTrainingDays.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadTmfitTrainingPlanPdf({
                              clientName: fullName(client),
                              plan,
                              trainingDays: visibleTrainingDays,
                              weekNumber: currentWeek
                            })
                          }
                          className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#07111f] px-4 text-sm font-black text-white transition active:scale-[.98]"
                        >
                          <FileText size={17} />
                          Scarica PDF scheda completa
                        </button>
                      )}

                      {plan.notes && (
                        <p className="mt-4 rounded-2xl bg-slate-50 p-3 text-sm font-semibold leading-6 text-slate-500">
                          {plan.notes}
                        </p>
                      )}

                      <div className="mt-4 space-y-3">
                        {visibleTrainingDays.map(({ week, day }, dayIndex) => (
                          <CompactWorkoutDayCard
                            key={`${week?.id || week?.week_number || "week"}-${day.id}`}
                            week={week}
                            day={day}
                            dayIndex={dayIndex}
                            currentWeek={currentWeek}
                            onOpen={() =>
                              openWorkoutDayPreview(
                                plan,
                                week,
                                day,
                                dayIndex,
                                currentWeek
                              )
                            }
                            onStart={() =>
                              openWorkoutPlayer(plan, day, currentWeek)
                            }
                          />
                        ))}

                        {visibleTrainingDays.length === 0 && (
                          <Empty
                            title="Nessun allenamento nella settimana corrente"
                            text="Il programma è attivo, ma non ci sono allenamenti disponibili."
                          />
                        )}
                      </div>
                    </div>
                  </Card>
                </div>
              );
            })}

            {plans.length === 0 && (
              <Empty
                title="Nessuna scheda disponibile"
                text="Il coach non ha ancora assegnato un programma."
              />
            )}
          </div>
        )}

        {activeTab === "update" && <ClientPreview key={userId} mode="progress" token={session.access_token} demoAllowed={previewAllowed}/>}
        {activeTab === "agenda_preview" && previewAllowed && <ClientPreview mode="agenda" token={previewToken}/>}
        {activeTab === "checkin_preview" && (
          <div className="space-y-4">
            <ClientCheckinWizard
              form={checkinForm}
              setForm={setCheckinForm}
              latestCheckin={latestCheckin}
              onSubmit={saveCheckin}
              draftKey={checkinDraftKey}
            />

            <Card className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.28em] text-teal-700">
                    Storico
                  </p>
                  <h2 className="mt-1 text-xl font-black text-slate-950">
                    Check-in inviati
                  </h2>
                </div>
                <Pill className="bg-teal-100 text-teal-700">
                  {checkins.length}
                </Pill>
              </div>

              <div className="max-h-[420px] space-y-3 overflow-y-auto p-5">
                {checkins.map((checkin) => (
                  <div
                    key={checkin.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-black text-slate-950">
                          {formatClientDate(checkin.checkin_date)}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-slate-500">
                          Peso {checkin.weight_kg || "—"} kg · Energia {checkin.energy_level || "—"}/10
                        </p>
                      </div>
                      <Pill className="bg-white text-slate-600">
                        Inviato
                      </Pill>
                    </div>
                    {checkin.notes && (
                      <p className="mt-3 rounded-xl bg-white p-3 text-sm font-semibold leading-6 text-slate-600">
                        {checkin.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

        {activeTab === "checkin_preview" && !previewAllowed && (
          <div className="space-y-5">
            <Card className="p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-700">
                    Timeline progressi
                  </p>
                  <h2 className="mt-2 text-xl font-black text-slate-950">
                    Ultimi aggiornamenti
                  </h2>
                </div>
                <Pill className="bg-teal-100 text-teal-700">
                  {clientTimelineItems.length} eventi
                </Pill>
              </div>

              <div className="mt-4 space-y-3">
                {clientTimelineItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex gap-3 rounded-3xl border border-slate-200 bg-white p-4"
                  >
                    <span
                      className={`mt-1 h-3 w-3 shrink-0 rounded-full ${
                        item.tone === "teal"
                          ? "bg-teal-400"
                          : item.tone === "amber"
                          ? "bg-amber-400"
                          : "bg-slate-300"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-black uppercase tracking-wider text-slate-400">
                        {formatClientDate(item.date)}
                      </p>
                      <p className="mt-1 font-black text-slate-950">
                        {item.label}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-500">
                        {item.text}
                      </p>
                    </div>
                  </div>
                ))}

                {clientTimelineItems.length === 0 && (
                  <Empty
                    title="Timeline vuota"
                    text="Quando invierai check-in, foto o allenamenti, li vedrai qui."
                  />
                )}
              </div>
            </Card>

            <div className="grid gap-5 lg:grid-cols-2">
              <Card className="overflow-hidden">
                <div className="border-b border-slate-200 bg-white px-5 py-4">
                  <p className="text-[11px] font-black uppercase tracking-[0.28em] text-teal-700">
                    Foto progressi
                  </p>
                  <h2 className="mt-1 text-xl font-black text-slate-950">
                    Carica nuova foto
                  </h2>
                </div>

                <form onSubmit={uploadProgressPhoto} className="space-y-3 p-5">
                  <Input
                    type="date"
                    className="text-center appearance-none"
                    value={photoForm.photo_date}
                    onChange={(event) =>
                      setPhotoForm({
                        ...photoForm,
                        photo_date: event.target.value
                      })
                    }
                  />

                  <Select
                    value={photoForm.photo_type}
                    onChange={(event) =>
                      setPhotoForm({
                        ...photoForm,
                        photo_type: event.target.value
                      })
                    }
                  >
                    <option value="front">Frontale</option>
                    <option value="side">Laterale</option>
                    <option value="back">Posteriore</option>
                    <option value="other">Altro</option>
                  </Select>

                  <input
                    key={photoInputKey}
                    type="file"
                    accept="image/*"
                    onChange={(event) =>
                      setPhotoFile(event.target.files?.[0] || null)
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold"
                  />

                  <Textarea
                    placeholder="Note foto"
                    value={photoForm.notes}
                    onChange={(event) =>
                      setPhotoForm({
                        ...photoForm,
                        notes: event.target.value
                      })
                    }
                  />

                  {photoFile && (
                    <div className="rounded-2xl border border-teal-200 bg-teal-50 p-3 text-sm font-bold text-teal-800">
                      File selezionato: {photoFile.name}
                    </div>
                  )}

                  <Button
                    type="submit"
                    disabled={uploadingPhoto}
                    className="w-full bg-[#07111f] text-white"
                  >
                    {uploadingPhoto ? "Caricamento..." : "Carica foto"}
                  </Button>
                </form>
              </Card>

              <Card className="overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.28em] text-teal-700">
                      Archivio
                    </p>
                    <h2 className="mt-1 text-xl font-black text-slate-950">
                      Le tue foto
                    </h2>
                  </div>
                  <Pill className="bg-teal-100 text-teal-700">
                    {photos.length}
                  </Pill>
                </div>

                <div className="grid gap-3 p-5 sm:grid-cols-2">
                  {photos.map((photo) => (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() =>
                        openStorageFile("progress-photos", photo.file_path)
                      }
                      className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:border-teal-200 hover:bg-teal-50"
                    >
                      <Camera className="text-teal-600" />

                      <p className="mt-2 font-black">{photo.photo_type}</p>

                      <p className="text-sm font-semibold text-slate-500">
                        {photo.photo_date}
                      </p>
                    </button>
                  ))}

                  {photos.length === 0 && (
                    <Empty title="Nessuna foto" text="Carica la prima foto." />
                  )}
                </div>
              </Card>
            </div>
          </div>
        )}

        {activeTab === "diet" && (
          <div className="space-y-5">
            <DietPdfFullscreenModal
              open={dietFullscreenOpen}
              title={dietDisplayTitle(previewDietForModal)}
              fileName={previewDietForModal?.file_name || "PDF dieta"}
              preview={dietPreview}
              onClose={() => setDietFullscreenOpen(false)}
              onOpenExternal={() => {
                if (previewDietForModal?.file_path) {
                  downloadClientDietPdf(previewDietForModal);
                }
              }}
            />

            {latestDiet ? (
              <>
                <Card className="overflow-hidden border-slate-200">
                  <div className="bg-[#07111f] p-5 text-white md:p-6">
                    <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                      <div className="min-w-0">
                        <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-300">
                          Dieta attiva
                        </p>
                        <h2 className="mt-2 text-2xl font-black leading-tight tracking-tight md:text-3xl">
                          {dietDisplayTitle(latestDiet)}
                        </h2>
                        <p className="mt-2 text-sm font-semibold leading-6 text-slate-300">
                          {dietPeriodLabel(latestDiet)}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center sm:min-w-[420px]">
                        <div className="rounded-2xl bg-white/10 p-3">
                          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                            Formato
                          </p>
                          <p className="mt-1 truncate text-sm font-black text-white">
                            {dietTypeLabel(latestDiet.diet_type)}
                          </p>
                        </div>
                        <div className="rounded-2xl bg-white/10 p-3">
                          <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                            Kcal
                          </p>
                          <p className="mt-1 truncate text-sm font-black text-white">
                            {dietStructuredInfo(latestDiet).calorieTarget || "Nel PDF"}
                          </p>
                        </div>
                        <div className="rounded-2xl bg-teal-300 p-3 text-slate-950">
                          <p className="text-[10px] font-black uppercase tracking-wider opacity-70">
                            Stato
                          </p>
                          <p className="mt-1 text-sm font-black">
                            Attiva
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>

                <div
                  className={`grid ${
                    dietExtractedInfo(latestDiet) ? "grid-cols-4" : "grid-cols-3"
                  } gap-2 rounded-[1.4rem] border border-slate-200 bg-white p-1 shadow-sm`}
                >
                  {[
                    { id: "summary", label: "Riepilogo" },
                    dietExtractedInfo(latestDiet) ? { id: "meals", label: "Pasti" } : null,
                    { id: "pdf", label: "PDF" },
                    { id: "integration", label: "Integrazione" }
                  ]
                    .filter(Boolean)
                    .map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setDietView(item.id)}
                        className={`min-w-0 rounded-[1rem] px-1.5 py-3 text-center text-[10px] font-black leading-none tracking-tight transition sm:px-2 sm:text-[11px] ${
                          dietView === item.id
                            ? "bg-[#07111f] text-white"
                            : "text-slate-500 hover:bg-slate-50"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                </div>

                {dietView === "summary" && (
                  <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
                    <Card className="overflow-hidden">
                      <div className="border-b border-slate-200 bg-white px-5 py-4">
                        <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                          Indicazioni coach
                        </p>
                        <h3 className="mt-1 text-xl font-black text-slate-950">
                          Come seguire il piano
                        </h3>
                      </div>

                      <div className="space-y-4 p-5">
                        <DietSummaryBox diet={latestDiet} />
                        <DietInfoGrid diet={latestDiet} />
                        <DietCoachNoteBox diet={latestDiet} />

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div className="rounded-2xl border border-teal-100 bg-teal-50 p-4">
                            <p className="text-[10px] font-black uppercase tracking-wider text-teal-700">
                              Idratazione
                            </p>
                            <p className="mt-1 text-sm font-black text-slate-950">
                              Segui le indicazioni del PDF
                            </p>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-white p-4">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Preparazione
                            </p>
                            <p className="mt-1 text-sm font-black text-slate-950">
                              Pesi a crudo
                            </p>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-white p-4">
                            <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              Condimenti
                            </p>
                            <p className="mt-1 text-sm font-black text-slate-950">
                              Olio a crudo
                            </p>
                          </div>
                        </div>
                      </div>
                    </Card>

                    <Card className="overflow-hidden">
                      <div className="border-b border-slate-200 bg-white px-5 py-4">
                        <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                          PDF originale
                        </p>
                        <h3 className="mt-1 text-xl font-black text-slate-950">
                          Piano completo
                        </h3>
                      </div>

                      <div className="space-y-3 p-5">
                        <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5">
                          <FileText className="text-teal-700" />
                          <p className="mt-3 truncate font-black text-slate-950">
                            {latestDiet.file_name || "PDF dieta"}
                          </p>
                          <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                            Puoi consultarlo dentro l’app oppure scaricare il PDF originale.
                          </p>
                        </div>

                        <Button
                          onClick={() => {
                            setDietView("pdf");
                            previewDietInApp(latestDiet);
                          }}
                          className="w-full bg-teal-300 text-slate-950 hover:bg-teal-200"
                        >
                          Visualizza dentro l’app
                        </Button>

                        <Button
                          onClick={() => openDietFullscreen(latestDiet)}
                          className="w-full bg-[#07111f] text-white"
                        >
                          Modalità lettura interna
                        </Button>

                        <Button
                          onClick={() =>
                            downloadClientDietPdf(latestDiet)
                          }
                          className="w-full border border-slate-200 bg-white text-slate-950"
                        >
                          Scarica PDF
                        </Button>
                      </div>
                    </Card>
                  </div>
                )}

                {dietView === "meals" && (
                  <Card className="overflow-hidden">
                    <div className="border-b border-slate-200 bg-white px-5 py-4">
                      <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                        Piano alimentare
                      </p>
                      <h3 className="mt-1 text-xl font-black text-slate-950">
                        Card pasti
                      </h3>
                      <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                        Consulta il piano alimentare organizzato in card. Il PDF completo resta disponibile nella sezione dedicata.
                      </p>
                    </div>

                    <div className="p-4 md:p-5">
                      <DietExtractedPlan diet={latestDiet} />
                    </div>
                  </Card>
                )}

                {dietView === "pdf" && (
                  <Card className="overflow-hidden">
                    <div className="flex flex-col gap-3 border-b border-slate-200 bg-white px-5 py-4 md:flex-row md:items-center md:justify-between">
                      <div>
                        <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-700">
                          Viewer dieta
                        </p>
                        <h3 className="mt-1 text-xl font-black text-slate-950">
                          PDF dentro l’app
                        </h3>
                      </div>
                      <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0">
                        <Button
                          onClick={() => openDietFullscreen(latestDiet)}
                          className="bg-[#07111f] text-white"
                        >
                          Schermo interno
                        </Button>
                        <Button
                          onClick={() =>
                            downloadClientDietPdf(latestDiet)
                          }
                          className="border border-slate-200 bg-white text-slate-950"
                        >
                          Scarica PDF
                        </Button>
                      </div>
                    </div>

                    <div className="p-4 md:p-5">
                      {dietPreview.loading && (
                        <div className="grid min-h-[360px] place-items-center rounded-[1.6rem] border border-slate-200 bg-slate-50 text-sm font-black text-slate-500">
                          Caricamento PDF...
                        </div>
                      )}

                      {!dietPreview.loading && dietPreview.error && (
                        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
                          {dietPreview.error}
                        </div>
                      )}

                      {!dietPreview.loading && dietPreview.url && (
                        <DietPdfInlineViewer
                          url={dietPreview.url}
                          title={latestDiet.file_name || "PDF dieta cliente"}
                          onOpenFull={() => setDietFullscreenOpen(true)}
                          onOpenExternal={() =>
                            downloadClientDietPdf(latestDiet)
                          }
                        />
                      )}

                      {!dietPreview.loading && !dietPreview.url && !dietPreview.error && (
                        <div className="rounded-[1.6rem] border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                          <FileText className="mx-auto text-slate-400" />
                          <p className="mt-3 font-black text-slate-950">
                            Anteprima pronta
                          </p>
                          <p className="mt-1 text-sm font-semibold leading-6 text-slate-500">
                            Tocca il pulsante per caricare il PDF qui oppure aprilo in modalità lettura interna, più comoda su smartphone.
                          </p>
                          <div className="mt-4 grid gap-2 sm:grid-cols-2">
                            <Button
                              onClick={() => previewDietInApp(latestDiet)}
                              className="bg-teal-300 text-slate-950"
                            >
                              Carica PDF
                            </Button>
                            <Button
                              onClick={() => openDietFullscreen(latestDiet)}
                              className="bg-[#07111f] text-white"
                            >
                              Schermo interno
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </Card>
                )}

                {dietView === "integration" && (
                  <ClientSupplementProtocol supplements={supplements} />
                )}
              </>
            ) : supplements.length > 0 ? (
              <ClientSupplementProtocol supplements={supplements} />
            ) : (
              <ClientUnassignedServiceCard
                type="nutrition"
                included={clientNeedsNutrition(client)}
                onContact={() => setActiveTab("support")}
              />
            )}
          </div>
        )}

        {activeTab === "profile" && (
          <Card className="overflow-hidden">
            <div className="bg-[#07111f] p-5 text-white">
              <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-300">Profilo</p>
              <h2 className="mt-2 text-2xl font-black">{client ? fullName(client) : "Cliente"}</h2>
            </div>
            <div className="space-y-3 p-5">
              {[
                ["Email", session?.user?.email || "—"],
                ["Telefono", client?.phone || client?.mobile || "—"],
                ["Percorso", activePlan?.title || "Nessun programma attivo"]
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl bg-slate-50 p-4">
                  <p className="text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</p>
                  <p className="mt-1 break-words text-sm font-black text-slate-950">{value}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {activeTab === "notifications" && (
          <div className="space-y-4">
            <PushNotificationSetup
              userId={session?.user?.id}
              clientId={client?.id}
            />
            <Card className="p-5">
              <p className="text-sm font-black text-slate-950">Gestione notifiche</p>
              <p className="mt-2 text-sm font-semibold leading-6 text-slate-500">
                Le notifiche di recupero funzionano anche a schermo bloccato quando TMFIT è installata come webapp e il sistema consente gli avvisi.
              </p>
            </Card>
          </div>
        )}

        {activeTab === "support" && (
          <Card className="overflow-hidden">
            <div className="bg-[#07111f] p-5 text-white">
              <p className="text-[11px] font-black uppercase tracking-[0.25em] text-teal-300">Assistenza</p>
              <h2 className="mt-2 text-2xl font-black">Contatta TMFIT</h2>
              <p className="mt-2 text-sm font-semibold leading-6 text-slate-300">
                Per dubbi sulla piattaforma o sul percorso puoi scrivere direttamente al professionista.
              </p>
            </div>
            <div className="p-5">
              <a
                href="mailto:info@tmfit.it"
                className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-teal-300 px-4 text-sm font-black text-slate-950"
              >
                Scrivi a info@tmfit.it
              </a>
            </div>
          </Card>
        )}

        {activeTab === "posts" && (
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-200 bg-white px-5 py-4 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.3em] text-teal-700">
                  Comunicazioni
                </p>
                <h2 className="mt-2 text-xl font-black text-slate-950">
                  Bacheca coach
                </h2>
              </div>
              <Pill className="bg-teal-100 text-teal-700">
                {posts.length} messaggi
              </Pill>
            </div>

            <div className="space-y-3 p-5">
              {posts.map((post) => {
                const category = String(post.post_type || "info").toLowerCase();
                const categoryClass =
                  category.includes("mot")
                    ? "bg-teal-100 text-teal-700"
                    : category.includes("avv") || category.includes("alert")
                    ? "bg-amber-100 text-amber-700"
                    : category.includes("mat")
                    ? "bg-sky-100 text-sky-700"
                    : "bg-slate-100 text-slate-700";

                return (
                  <div
                    key={post.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill className={categoryClass}>
                        {post.post_type || "Info"}
                      </Pill>

                      {post.is_pinned && (
                        <Pill className="bg-[#07111f] text-white">Fissato</Pill>
                      )}
                    </div>

                    <p className="mt-3 font-black text-slate-950">{post.title}</p>

                    <p className="mt-2 text-sm font-semibold leading-6 text-slate-600">
                      {post.body}
                    </p>
                  </div>
                );
              })}

              {posts.length === 0 && (
                <Empty title="Nessun messaggio" text="La bacheca è vuota." />
              )}
            </div>
          </Card>
        )}

<WorkoutDayPreviewModal
  preview={workoutDayPreview}
  onClose={() => setWorkoutDayPreview(null)}
  onStart={() => {
    if (!workoutDayPreview?.plan || !workoutDayPreview?.day) return;
    const selectedPlan = workoutDayPreview.plan;
    const selectedDay = workoutDayPreview.day;
    setWorkoutDayPreview(null);
    openWorkoutPlayer(
      selectedPlan,
      selectedDay,
      workoutDayPreview.currentWeek
    );
  }}
  getExerciseHistory={getExerciseHistory}
/>

{workoutPlayer && <WorkoutPlayerModal
  key={`${workoutPlayer.sessionId}-${workoutPlayerVersion}`}
  record={workoutPlayer}
  syncedRecord={workoutRecords.find((item) => item.sessionId === workoutPlayer.sessionId)}
  syncError={syncErrors[workoutPlayer.sessionId]}
  activeUpload={activeUpload}
  onClose={closeWorkoutPlayer}
  onReload={reloadWorkout}
  onRepeat={() => openWorkoutPlayer(workoutPlayer.plan, workoutPlayer.day, workoutPlayer.selectedWeek, workoutPlayer.sessionId)}
  onRetrySync={() => retrySync.current()}
  onReauthenticate={onReauthenticate}
  getExerciseHistory={getExerciseHistory}
  online={online}
  canSync={canSync}
  offlineReady={offlineReady}
/>}
            </main>

      <AppFooter role="client" />
      </div>
    </div>
  );
}
