import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type PointerEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Activity, ArrowDownToLine, ArrowLeft, ArrowRight, BookOpenCheck, Bookmark, BookmarkCheck, Check, CheckCircle2, ChevronDown, CircleHelp, Cloud, CloudOff, Flame, LoaderCircle, LogIn, LogOut, Moon, RotateCcw, Sparkles, Sun, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAppAuth } from "@/components/app-auth-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { LegacyBackupSchema, formatLongDate, indiaDateString, parseAnswers, questionTypeLabel, shiftIsoDate, type DailyQuiz, type GsPaper } from "@/lib/quiz-domain";
import { accuracyBreakdown, summarizeAnswers } from "@/lib/scoring";
import { mergeCloudProgress, type DayProgress, type ProgressMap } from "@/lib/progress-sync";
import { generateTodayQuiz, getDailyQuiz } from "@/lib/quiz.functions";
import { PRACTICE_QUESTIONS } from "@/lib/sample-quiz";

type QuizMap = Record<string, DailyQuiz>;
type ViewMode = "practice" | "progress" | "briefing";
const STORAGE_KEY = "upsc-daily-progress-v1";
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function emptyDay(total = 10): DayProgress {
  return { answers: {}, completed: false, completedOn: null, score: 0, answered: 0, total, bookmarks: [] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function restoreLocalProgress(raw: string | null): ProgressMap {
  if (!raw) return {};
  try {
    const decoded: unknown = JSON.parse(raw);
    if (!isRecord(decoded)) return {};
    const restored: ProgressMap = {};
    for (const [date, value] of Object.entries(decoded)) {
      if (!DATE_PATTERN.test(date) || !isRecord(value)) continue;
      const answers = parseAnswers(value["answers"]);
      const bookmarks = Array.isArray(value["bookmarks"])
        ? value["bookmarks"].filter((entry): entry is number => Number.isInteger(entry) && entry >= 0 && entry < 10)
        : [];
      restored[date] = {
        answers,
        completed: value["completed"] === true,
        completedOn: typeof value["completedOn"] === "string" ? value["completedOn"] : null,
        score: typeof value["score"] === "number" ? value["score"] : 0,
        answered: typeof value["answered"] === "number" ? value["answered"] : Object.keys(answers).length,
        total: typeof value["total"] === "number" ? value["total"] : 10,
        bookmarks,
      };
    }
    return restored;
  } catch {
    return {};
  }
}

function streakLength(progress: ProgressMap, today: string): number {
  let date = progress[today]?.completed ? today : shiftIsoDate(today, -1);
  let streak = 0;
  for (let i = 0; i < 370 && progress[date]?.completed; i += 1) {
    streak += 1;
    date = shiftIsoDate(date, -1);
  }
  return streak;
}

function gsTone(gs: GsPaper): string {
  const tones: Record<GsPaper, string> = {
    GS1: "border-chart-1/25 bg-chart-1/10 text-chart-1",
    GS2: "border-chart-2/25 bg-chart-2/10 text-chart-2",
    GS3: "border-chart-3/25 bg-chart-3/10 text-chart-3",
    GS4: "border-chart-4/25 bg-chart-4/10 text-chart-4",
  };
  return tones[gs];
}

function levelFor(day: DayProgress | undefined): string {
  if (day?.completed) return "3";
  if (day && day.answered >= 5) return "2";
  if (day && day.answered > 0) return "1";
  return "0";
}

export function LearningDashboard() {
  const { user, ready: authReady, signOut } = useAppAuth();
  const loadQuiz = useServerFn(getDailyQuiz);
  const generateQuiz = useServerFn(generateTodayQuiz);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [today, setToday] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [progress, setProgress] = useState<ProgressMap>({});
  const [quizzes, setQuizzes] = useState<QuizMap>({});
  const [activeView, setActiveView] = useState<ViewMode>("practice");
  const [questionIndex, setQuestionIndex] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmationNeeded, setConfirmationNeeded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [quizLoading, setQuizLoading] = useState(false);
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const editedDates = useRef(new Set<string>());
  const quizzesRef = useRef(quizzes);
  const saveQueue = useRef(Promise.resolve());
  const userId = user?.id;

  useEffect(() => { quizzesRef.current = quizzes; }, [quizzes]);

  const activeQuiz = quizzes[selectedDate];
  const questions = activeQuiz?.questions ?? PRACTICE_QUESTIONS;
  const isPracticeSet = !activeQuiz || activeQuiz.model === "practice-set";
  const day = progress[selectedDate] ?? emptyDay(questions.length);
  const answers = day.answers;
  const currentQuestion = questions[questionIndex] ?? questions[0];
  const summary = useMemo(() => summarizeAnswers(questions, answers), [answers, questions]);
  const completedDays = Object.values(progress).filter((entry) => entry.completed).length;
  const allAnswered = Object.values(progress).reduce((sum, entry) => sum + entry.answered, 0);
  const allCorrect = Object.entries(progress).reduce((sum, [date, entry]) => sum + (quizzes[date] ? summarizeAnswers(quizzes[date].questions, entry.answers).correct : entry.score), 0);
  const accuracy = allAnswered ? Math.round((allCorrect / allAnswered) * 100) : 0;
  const streak = today ? streakLength(progress, today) : 0;
  const heatmapDates = useMemo(() => today ? Array.from({ length: 84 }, (_, i) => shiftIsoDate(today, i - 83)) : [], [today]);
  const analyticsPapers = useMemo(() => Object.entries(progress).flatMap(([date, entry]) => {
    const paper = quizzes[date];
    return paper ? [{ questions: paper.questions, answers: entry.answers }] : [];
  }), [progress, quizzes]);
  const typeAccuracy = useMemo(() => accuracyBreakdown(analyticsPapers, "type"), [analyticsPapers]);
  const topicAccuracy = useMemo(() => accuracyBreakdown(analyticsPapers, "topic"), [analyticsPapers]);

  useEffect(() => {
    const currentDate = indiaDateString();
    setToday(currentDate);
    setSelectedDate(currentDate);
    setProgress(restoreLocalProgress(window.localStorage.getItem(STORAGE_KEY)));
    setDarkMode(window.localStorage.getItem("upsc-daily-theme") === "dark");
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    if (today) window.localStorage.setItem("upsc-daily-theme", darkMode ? "dark" : "light");
  }, [darkMode, today]);

  useEffect(() => {
    if (!today) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  }, [progress, today]);

  useEffect(() => {
    if (!selectedDate) return;
    let active = true;
    setQuizLoading(true);
    void loadQuiz({ data: { date: selectedDate } }).then((result) => {
      if (!active) return;
      setQuizzes((current) => ({ ...current, ...Object.fromEntries(result.archive.map((paper) => [paper.quiz_date, paper])), [selectedDate]: result.quiz }));
    }).catch(() => {
      if (active) toast.error("Couldn't load the saved paper. The practice set is ready.");
    }).finally(() => {
      if (active) setQuizLoading(false);
    });
    return () => { active = false; };
  }, [loadQuiz, selectedDate]);

  useEffect(() => {
    if (!authReady || !userId) {
      setCloudLoaded(false);
      return;
    }
    let active = true;
    setCloudLoaded(false);
    const loadProgress = async () => {
      const [daily, legacy] = await Promise.all([
        supabase.from("user_daily_progress").select("quiz_date,answers,completed,completed_on,updated_at").order("quiz_date", { ascending: false }),
        supabase.from("user_legacy_progress").select("quiz_date,answers,score,total,completed,completed_on").order("quiz_date", { ascending: false }),
      ]);
      if (!active) return;
      if (daily.error || legacy.error) throw new Error("Cloud progress read failed");
      const remote: ProgressMap = {};
      for (const row of daily.data ?? []) {
        const rowAnswers = parseAnswers(row.answers);
        const quiz = quizzesRef.current[row.quiz_date];
        remote[row.quiz_date] = {
          answers: rowAnswers,
          completed: row.completed,
          completedOn: row.completed_on,
          score: quiz ? summarizeAnswers(quiz.questions, rowAnswers).correct : 0,
          answered: Object.keys(rowAnswers).length,
          total: quiz?.questions.length ?? 10,
          bookmarks: [],
        };
      }
      for (const row of legacy.data ?? []) {
        if (remote[row.quiz_date]) continue;
        const rowAnswers = parseAnswers(row.answers);
        remote[row.quiz_date] = {
          answers: rowAnswers,
          completed: row.completed,
          completedOn: row.completed_on,
          score: row.score,
          answered: Object.keys(rowAnswers).length || row.total,
          total: row.total,
          bookmarks: [],
        };
      }
      setProgress((current) => mergeCloudProgress(current, remote, editedDates.current, quizzesRef.current));
      setCloudLoaded(true);
    };
    void loadProgress().catch(() => {
      if (active) {
        toast.error("Cloud progress could not be loaded. This device's record is still safe.");
      }
    });
    return () => { active = false; };
  }, [authReady, userId]);

  useEffect(() => {
    if (!userId || !cloudLoaded) return;
    const dirty = [...editedDates.current].flatMap((date) => {
      const current = progress[date];
      if (!current || !quizzes[date] || quizzes[date]?.model === "practice-set") return [];
      return [{ user_id: userId, quiz_date: date, answers: current.answers, completed: current.completed, completed_on: current.completedOn, updated_at: new Date().toISOString() }];
    });
    if (!dirty.length) return;
    // Serialize writes so a slower, older answer cannot overwrite a newer choice.
    saveQueue.current = saveQueue.current.then(async () => {
      const { data: session } = await supabase.auth.getSession();
      if (session.session?.user.id !== userId) return;
      const { error } = await supabase.from("user_daily_progress").upsert(dirty, { onConflict: "user_id,quiz_date" });
      if (error) toast.error("Cloud sync paused; your device still has this progress.");
    }).catch(() => { toast.error("Cloud sync paused; your device still has this progress."); });
  }, [cloudLoaded, progress, quizzes, userId]);

  const updateDay = (next: (current: DayProgress) => DayProgress) => {
    if (!selectedDate) return;
    editedDates.current.add(selectedDate);
    setProgress((current) => ({ ...current, [selectedDate]: next(current[selectedDate] ?? emptyDay(questions.length)) }));
  };

  const selectAnswer = (option: number) => {
    if (!currentQuestion) return;
    updateDay((current) => {
      const nextAnswers = { ...current.answers, [String(questionIndex)]: option };
      const nextSummary = summarizeAnswers(questions, nextAnswers);
      return { ...current, answers: nextAnswers, answered: nextSummary.answered, score: nextSummary.correct, total: questions.length };
    });
  };

  const toggleBookmark = () => updateDay((current) => ({
    ...current,
    bookmarks: current.bookmarks.includes(questionIndex) ? current.bookmarks.filter((index) => index !== questionIndex) : [...current.bookmarks, questionIndex],
  }));

  const handleSubmit = () => {
    if (summary.answered === 0) {
      toast.error("Answer at least one question before submitting.");
      return;
    }
    updateDay((current) => ({ ...current, completed: true, completedOn: today || selectedDate, score: summary.correct, answered: summary.answered, total: questions.length }));
    setSubmitted(true);
    setActiveView("practice");
    toast.success("Paper submitted. Your review is ready below.");
  };

  const handleGenerate = async () => {
    if (!user) {
      setAuthMode("signin");
      setAuthOpen(true);
      return;
    }
    setBusy(true);
    try {
      const result = await generateQuiz();
      if (result.status === "ready" && today) {
        const refreshed = await loadQuiz({ data: { date: today } });
        if (!refreshed.isPractice) setQuizzes((current) => ({ ...current, [today]: refreshed.quiz }));
        toast.success("Today's paper is ready.");
      } else {
        toast(result.message);
      }
    } catch {
      toast.error("Couldn't generate a paper just now. Your practice set is still available.");
    } finally {
      setBusy(false);
    }
  };

  const handleAuthSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setConfirmationNeeded(false);
    try {
      if (authMode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
        if (error) throw error;
        if (!data.session) {
          setConfirmationNeeded(true);
          toast.success("Check your email to confirm your account.");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      setAuthOpen(false);
      setPassword("");
      toast.success(authMode === "signup" ? "Account created." : "Welcome back.");
    } catch {
      toast.error(authMode === "signup" ? "Couldn't create the account. Check the email and try again." : "Sign-in failed. Check your email and password.");
    } finally {
      setBusy(false);
    }
  };

  const handleSocialSignIn = async (provider: "google" | "lovable") => {
    setBusy(true);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
      if (result.error) throw result.error;
      setAuthOpen(false);
    } catch {
      toast.error("Sign-in could not be completed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      toast.success("Signed out. Your device record remains available.");
    } catch {
      toast.error("Couldn't sign out. Please try again.");
    }
  };

  const exportBackup = () => {
    const backup: Record<string, { answers: Record<string, number>; score: number; total: number; done: boolean; on?: string }> = {};
    for (const [date, entry] of Object.entries(progress)) {
      backup[date] = { answers: entry.answers, score: Math.max(0, Math.round(entry.score)), total: Math.max(entry.total, entry.answered), done: entry.completed, ...(entry.completedOn ? { on: entry.completedOn } : {}) };
    }
    const file = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const address = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = address;
    link.download = `upsc-daily-progress-${today || "backup"}.json`;
    link.click();
    URL.revokeObjectURL(address);
    toast.success("Progress backup downloaded.");
  };

  const importBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const decoded: unknown = JSON.parse(await file.text());
      const parsed = LegacyBackupSchema.safeParse(decoded);
      if (!parsed.success) {
        toast.error("That backup file doesn't match the supported progress format.");
        return;
      }
      const entries = Object.entries(parsed.data).filter(([date]) => DATE_PATTERN.test(date));
      const restored: ProgressMap = {};
      for (const [date, entry] of entries) {
        restored[date] = { answers: entry.answers, completed: entry.done, completedOn: entry.on ?? null, score: entry.score, answered: Object.keys(entry.answers).length || entry.total, total: entry.total, bookmarks: [] };
      }
      setProgress((current) => ({ ...current, ...restored }));
      for (const [date] of entries) editedDates.current.add(date);
      if (user && entries.length) {
        const rows = entries.map(([date, entry]) => ({ user_id: user.id, quiz_date: date, answers: entry.answers, score: entry.score, total: entry.total, completed: entry.done, completed_on: entry.on ?? null }));
        const { error } = await supabase.from("user_legacy_progress").upsert(rows, { onConflict: "user_id,quiz_date" });
        if (error) toast.error("Restored on this device, but cloud history could not be updated.");
      }
      toast.success(`Restored ${entries.length} day${entries.length === 1 ? "" : "s"}.`);
    } catch {
      toast.error("Couldn't read that backup file.");
    }
  };

  const setSpotlight = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--spotlight-x", `${event.clientX - bounds.left}px`);
    event.currentTarget.style.setProperty("--spotlight-y", `${event.clientY - bounds.top}px`);
  };

  const openDate = (date: string) => {
    if (today && date <= today) {
      setSelectedDate(date);
      setActiveView("practice");
      setQuestionIndex(0);
      setSubmitted(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="app-header sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <div className="brand-mark flex size-10 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground"><BookOpenCheck className="size-5" /></div>
            <div className="min-w-0"><p className="truncate text-sm font-bold uppercase tracking-[0.12em]">UPSC Daily</p><p className="hidden text-xs text-muted-foreground sm:block">Prelims practice journal</p></div>
          </div>
          <nav aria-label="Main views" className="flex items-center gap-1">
            <Button aria-label="Practice" title="Practice" variant={activeView === "practice" ? "secondary" : "ghost"} size="sm" onClick={() => setActiveView("practice")}><BookOpenCheck /><span className="hidden sm:inline">Practice</span></Button>
            <Button aria-label="Progress" title="Progress" variant={activeView === "progress" ? "secondary" : "ghost"} size="sm" onClick={() => setActiveView("progress")}><Activity /><span className="hidden sm:inline">Progress</span></Button>
            <Button aria-label="Daily briefing" title="Daily briefing" variant={activeView === "briefing" ? "secondary" : "ghost"} size="sm" onClick={() => setActiveView("briefing")}><Sparkles /><span className="hidden sm:inline">Briefing</span></Button>
            <Button variant="ghost" size="icon" aria-label={darkMode ? "Switch to light theme" : "Switch to dark theme"} title={darkMode ? "Light theme" : "Dark theme"} onClick={() => setDarkMode((value) => !value)}>{darkMode ? <Sun /> : <Moon />}</Button>
          </nav>
          {user ? <Button variant="outline" size="sm" onClick={() => void handleSignOut()} title="Sign out"><LogOut /><span className="hidden sm:inline">Sign out</span></Button> : <Button size="sm" onClick={() => { setAuthMode("signin"); setAuthOpen(true); }}><LogIn />Sign in</Button>}
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 pb-14 pt-7 sm:px-7 lg:pt-10">
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_300px] xl:gap-12">
          <section className="min-w-0">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-5">
              <div><p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-primary"><span className="size-1.5 rounded-full bg-primary" />{selectedDate === today ? "Today’s paper" : "Paper archive"}</p><h1 className="editorial-title text-3xl leading-tight sm:text-4xl">Your daily edge.</h1><p className="mt-2 text-sm text-muted-foreground">{selectedDate ? formatLongDate(selectedDate) : "Loading today's paper…"}</p></div>
              <div><Label htmlFor="paper-date" className="sr-only">Choose a practice date</Label><Input id="paper-date" type="date" value={selectedDate} max={today || undefined} onChange={(event) => openDate(event.target.value)} className="h-9 w-[142px] text-xs" /></div>
            </div>

            <div className="mb-8 grid grid-cols-3 divide-x divide-border border-y border-border py-4">
              <div className="pr-3 sm:pr-5"><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Flame className="size-3.5 text-chart-1" />Streak</p><p className="mt-1 text-xl font-semibold">{streak}<span className="ml-1 text-xs font-normal text-muted-foreground">days</span></p></div>
              <div className="px-3 sm:px-5"><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><CheckCircle2 className="size-3.5 text-chart-2" />Accuracy</p><p className="mt-1 text-xl font-semibold">{accuracy}<span className="ml-0.5 text-xs font-normal text-muted-foreground">%</span></p></div>
              <div className="pl-3 sm:pl-5"><p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Activity className="size-3.5 text-chart-3" />Papers done</p><p className="mt-1 text-xl font-semibold">{completedDays}</p></div>
            </div>

            {activeView === "practice" ? (
              <div className="grid min-w-0 gap-8 lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-10">
                <div className="min-w-0">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2 text-xs text-muted-foreground">{isPracticeSet ? <CloudOff className="size-4" /> : <Cloud className="size-4 text-chart-2" />}<span>{quizLoading ? "Checking today's paper…" : isPracticeSet ? "Foundation practice" : "Daily paper ready"}</span>{user && <span className="hidden sm:inline">· Cloud sync on</span>}</div>
                    {isPracticeSet && selectedDate === today && <Button variant="outline" size="sm" onClick={() => void handleGenerate()} disabled={busy || !authReady}>{busy ? <LoaderCircle className="animate-spin" /> : <Sparkles />}{user ? "Generate today's paper" : "Sign in to generate"}</Button>}
                  </div>

                  <div className="spotlight-surface question-panel overflow-hidden rounded-lg border border-border bg-card" onPointerMove={setSpotlight}>
                    <div className="relative z-[1] flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6">
                      <div className="flex items-center gap-2">{currentQuestion && <span className={`rounded-sm border px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em] ${gsTone(currentQuestion.gs)}`}>{currentQuestion.gs}</span>}<span className="text-xs text-muted-foreground">Question {String(questionIndex + 1).padStart(2, "0")} <span className="mx-1">/</span> {questions.length}</span></div>
                      <div className="flex items-center gap-1"><span className="mr-2 text-[11px] text-muted-foreground">+2 / −⅔</span><Button variant="ghost" size="icon" aria-label={day.bookmarks.includes(questionIndex) ? "Remove bookmark" : "Bookmark question"} title={day.bookmarks.includes(questionIndex) ? "Remove bookmark" : "Bookmark question"} onClick={toggleBookmark}>{day.bookmarks.includes(questionIndex) ? <BookmarkCheck className="text-primary" /> : <Bookmark />}</Button></div>
                    </div>

                    <div className="relative z-[1] px-4 py-5 sm:px-6 sm:py-7">
                      {currentQuestion && <><div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{currentQuestion.subject}</span><span>·</span><span>{currentQuestion.syllabusTopic ?? currentQuestion.topic}</span></div><div className="mb-4 flex flex-wrap gap-2 text-xs"><span className="rounded-sm border border-border bg-secondary px-2 py-1 text-secondary-foreground">{questionTypeLabel(currentQuestion)}</span>{currentQuestion.cognitiveSkill && <span className="rounded-sm border border-border px-2 py-1 text-muted-foreground">{currentQuestion.cognitiveSkill}</span>}</div><p className="whitespace-pre-line text-[15px] leading-7 sm:text-base">{currentQuestion.question}</p>
                        <div className="mt-6 grid gap-2">{currentQuestion.options.map((option, index) => {
                          const selected = answers[String(questionIndex)] === index;
                          return <Button key={`${questionIndex}-${option}`} variant="outline" aria-pressed={selected} className={`answer-choice h-auto min-h-12 w-full justify-start whitespace-normal px-3 py-3 text-left ${selected ? "answer-choice-selected" : ""}`} onClick={() => selectAnswer(index)}><span className="answer-letter mr-1 flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-xs font-semibold">{String.fromCharCode(65 + index)}</span><span className="leading-5">{option}</span>{selected && <Check className="ml-auto size-4 shrink-0 text-primary" />}</Button>;
                        })}</div>
                      </>}
                      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"><div className="flex items-center gap-2"><Button variant="outline" size="icon" aria-label="Previous question" disabled={questionIndex === 0} onClick={() => setQuestionIndex((index) => Math.max(0, index - 1))}><ArrowLeft /></Button><Button variant="outline" size="icon" aria-label="Next question" disabled={questionIndex >= questions.length - 1} onClick={() => setQuestionIndex((index) => Math.min(questions.length - 1, index + 1))}><ArrowRight /></Button><span className="ml-1 text-xs text-muted-foreground">{summary.answered} answered</span></div><Button onClick={handleSubmit}><CheckCircle2 />Submit paper</Button></div>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">One mark scheme across all papers: +2 correct, −⅔ incorrect.</p>{submitted && <Button variant="ghost" size="sm" onClick={() => { setSubmitted(false); setQuestionIndex(0); }}><RotateCcw />Review answers</Button>}</div>

                  {submitted && <section className="mt-8" aria-label="Answer review"><div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3"><div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">Review</p><h2 className="editorial-title mt-1 text-2xl">A closer look.</h2></div><p className="text-sm font-semibold">{summary.netScore.toFixed(2)} <span className="font-normal text-muted-foreground">net marks</span></p></div><div className="divide-y divide-border">{questions.map((question, index) => {
                    const selected = answers[String(index)];
                    const correct = selected === question.answer;
                    return <article key={`${question.topic}-${index}`} className="py-4"><div className="flex items-start gap-3"><span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs ${selected === undefined ? "bg-muted text-muted-foreground" : correct ? "bg-chart-2/15 text-chart-2" : "bg-destructive/10 text-destructive"}`}>{selected === undefined ? String(index + 1) : correct ? <Check className="size-3.5" /> : "×"}</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{question.gs} · {question.topic}</p><p className="mt-1 line-clamp-2 whitespace-pre-line text-xs leading-5 text-muted-foreground">{question.question}</p><p className="mt-2 text-sm leading-6">{question.explanation}</p><a className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline" href={question.source.url} target="_blank" rel="noreferrer">{question.source.title}<ArrowRight className="size-3" /></a></div></div></article>;
                  })}</div></section>}
                </div>

                <aside className="space-y-7">
                  <section><div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Paper map</h2><span className="text-xs text-muted-foreground">{summary.correct} right · {summary.incorrect} wrong</span></div><div className="grid grid-cols-5 gap-2">{questions.map((question, index) => {
                    const answered = answers[String(index)] !== undefined;
                    const isCurrent = questionIndex === index;
                    return <Button key={`${question.topic}-${index}`} variant={isCurrent ? "default" : answered ? "secondary" : "outline"} size="icon" aria-label={`Question ${index + 1}${answered ? ", answered" : ", unanswered"}`} aria-current={isCurrent ? "step" : undefined} onClick={() => setQuestionIndex(index)} className={`relative h-10 w-full ${day.bookmarks.includes(index) ? "ring-1 ring-primary" : ""}`}>{String(index + 1).padStart(2, "0")}{answered && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-chart-2" />}</Button>;
                  })}</div><div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground"><span>Estimated mark</span><span className="font-semibold text-foreground">{summary.netScore.toFixed(2)} / {questions.length * 2}</span></div></section>
                  <section className="border-t border-border pt-5"><div className="mb-3 flex items-center gap-2"><CircleHelp className="size-4 text-primary" /><h2 className="text-sm font-semibold">Four papers</h2></div><div className="space-y-3">{(["GS1", "GS2", "GS3", "GS4"] as const).map((paper) => {
                    const count = questions.filter((question) => question.gs === paper).length;
                    const labels: Record<GsPaper, { title: string; focus: string }> = {
                      GS1: { title: "Culture, history & geography", focus: "Society and the world around us" },
                      GS2: { title: "Polity & governance", focus: "Constitution, institutions and policy" },
                      GS3: { title: "Economy & environment", focus: "Development, science and security" },
                      GS4: { title: "Ethics & integrity", focus: "Values, aptitude and public service" },
                    };
                    return <div key={paper} className="flex items-start gap-2.5"><span className={`mt-0.5 rounded-sm border px-1.5 py-0.5 text-[9px] font-bold ${gsTone(paper)}`}>{paper}</span><div className="min-w-0"><p className="text-xs font-medium">{labels[paper].title}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{labels[paper].focus}</p></div><span className="ml-auto text-xs text-muted-foreground">{count}</span></div>;
                  })}</div></section>
                </aside>
              </div>
            ) : activeView === "briefing" ? <section aria-label="Daily current affairs briefing"><h2 className="editorial-title mb-5 text-3xl">Daily briefing.</h2>{activeQuiz?.briefing.length ? <div className="divide-y divide-border">{activeQuiz.briefing.map((item) => <article key={item.title} className="py-5"><div className="mb-2 flex flex-wrap gap-2 text-xs text-muted-foreground"><span className="font-semibold text-primary">{item.importance} priority</span><span>{item.subject} · {item.syllabusTopic}</span></div><h3 className="text-lg font-semibold">{item.title}</h3><p className="mt-3 text-sm leading-7">{item.summary}</p><ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6">{item.keyPoints.map((point) => <li key={point}>{point}</li>)}</ul>{item.pyqTheme && <p className="mt-3 text-xs text-muted-foreground">PYQ theme: {item.pyqTheme}</p>}<div className="mt-3 flex flex-wrap gap-3">{item.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="text-xs text-primary underline">{source.title}</a>)}</div></article>)}</div> : <p className="border-y border-border py-8 text-sm text-muted-foreground">No published briefing for this date yet.</p>}</section> : <><ProgressView dates={heatmapDates} progress={progress} completedDays={completedDays} allAnswered={allAnswered} accuracy={accuracy} onExport={exportBackup} onImport={() => fileInput.current?.click()} onDate={openDate} /><div className="mt-8 grid gap-8 md:grid-cols-2"><AccuracyTable title="Accuracy by question type" rows={typeAccuracy} /><AccuracyTable title="Accuracy by syllabus topic" rows={topicAccuracy} /></div></>}
          </section>

          <aside className="min-w-0 border-t border-border pt-6 xl:border-l xl:border-t-0 xl:pl-8 xl:pt-0">
            <div className="flex items-center justify-between"><div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Consistency</p><h2 className="editorial-title mt-1 text-2xl">Show up daily.</h2></div><span className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold">{completedDays} days</span></div>
            <div className="activity-grid mt-5 grid grid-cols-[repeat(12,minmax(0,1fr))] grid-rows-7 gap-1" aria-label="Last twelve weeks of practice activity">{heatmapDates.map((date) => <button key={date} type="button" title={`${date}: ${progress[date]?.completed ? "paper completed" : progress[date]?.answered ? `${progress[date].answered} answered` : "no practice"}`} aria-label={`${date}, ${progress[date]?.completed ? "completed" : progress[date]?.answered ? "in progress" : "no practice"}`} data-level={levelFor(progress[date])} className="activity-square" onClick={() => openDate(date)} />)}</div>
            <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground"><span>12 weeks ago</span><span className="flex items-center gap-1.5">Less <span className="activity-square inline-block" data-level="0" /><span className="activity-square inline-block" data-level="1" /><span className="activity-square inline-block" data-level="2" /><span className="activity-square inline-block" data-level="3" /> More</span></div>
            <div className="mt-7 grid grid-cols-2 gap-4 border-y border-border py-5"><div><p className="text-xs text-muted-foreground">Questions answered</p><p className="mt-1 text-2xl font-semibold">{allAnswered}</p></div><div><p className="text-xs text-muted-foreground">Accuracy</p><p className="mt-1 text-2xl font-semibold">{accuracy}%</p></div></div>
            <div className="mt-6 flex items-start gap-3"><div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-chart-4/15 text-chart-4"><Sparkles className="size-4" /></div><div><p className="text-sm font-semibold">Keep the chain.</p><p className="mt-1 text-xs leading-5 text-muted-foreground">A short, focused paper today beats a perfect plan for tomorrow.</p></div></div>
            <div className="mt-7 flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={exportBackup}><ArrowDownToLine />Back up</Button><Button variant="ghost" size="sm" onClick={() => fileInput.current?.click()}><Upload />Restore</Button></div>
            <div className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">{user ? <span className="inline-flex items-center gap-1.5"><Cloud className="size-3.5 text-chart-2" />Progress is syncing to your account.</span> : <button type="button" className="inline-flex items-center gap-1.5 text-left hover:text-foreground" onClick={() => { setAuthMode("signin"); setAuthOpen(true); }}><CloudOff className="size-3.5" />Sign in to sync across devices<ChevronDown className="size-3.5" /></button>}</div>
          </aside>
        </div>
      </main>

      <input ref={fileInput} type="file" accept="application/json,.json" className="sr-only" onChange={(event) => void importBackup(event)} />
      <Dialog open={authOpen} onOpenChange={setAuthOpen}>
        <DialogContent className="sm:max-w-[430px]">
          <DialogHeader><div className="mx-auto mb-2 flex size-11 items-center justify-center rounded-md bg-primary text-primary-foreground"><BookOpenCheck className="size-5" /></div><DialogTitle className="editorial-title text-2xl">Keep your place.</DialogTitle><DialogDescription>Save your daily record and continue on another device. Only your email is stored.</DialogDescription></DialogHeader>
          <div className="grid grid-cols-2 border-b border-border"><Button variant="ghost" className={`rounded-none ${authMode === "signin" ? "border-b-2 border-primary" : "text-muted-foreground"}`} onClick={() => { setAuthMode("signin"); setConfirmationNeeded(false); }}>Sign in</Button><Button variant="ghost" className={`rounded-none ${authMode === "signup" ? "border-b-2 border-primary" : "text-muted-foreground"}`} onClick={() => { setAuthMode("signup"); setConfirmationNeeded(false); }}>Create account</Button></div>
          {confirmationNeeded ? <div className="space-y-3 py-3 text-center"><CheckCircle2 className="mx-auto size-8 text-chart-2" /><p className="text-sm font-medium">Check your email to confirm your account.</p><p className="text-xs text-muted-foreground">Your record will sync after confirmation.</p></div> : <form onSubmit={(event) => void handleAuthSubmit(event)} className="space-y-4"><div className="space-y-2"><Label htmlFor="learner-email">Email</Label><Input id="learner-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></div><div className="space-y-2"><Label htmlFor="learner-password">Password</Label><Input id="learner-password" type="password" autoComplete={authMode === "signup" ? "new-password" : "current-password"} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /></div><Button type="submit" className="w-full" disabled={busy}>{busy && <LoaderCircle className="animate-spin" />}{authMode === "signup" ? "Create account" : "Sign in"}</Button></form>}
          <div className="grid grid-cols-2 gap-2"><Button type="button" variant="outline" onClick={() => void handleSocialSignIn("google")} disabled={busy}>Google</Button><Button type="button" variant="outline" onClick={() => void handleSocialSignIn("lovable")} disabled={busy}>Sign in with Lovable</Button></div>
          <p className="text-center text-[11px] leading-5 text-muted-foreground">Your account keeps only your email and quiz progress.</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AccuracyTable({ title, rows }: { title: string; rows: ReturnType<typeof accuracyBreakdown> }) {
  return <section className="min-w-0 border-t border-border pt-5"><h3 className="mb-3 text-sm font-semibold">{title}</h3>{rows.length ? <div className="divide-y divide-border">{rows.map((row) => <div key={row.label} className="flex items-center justify-between gap-3 py-3 text-xs"><span className="min-w-0 break-words">{row.label}</span><span className="shrink-0 text-right"><strong className="text-sm">{row.accuracy}%</strong><span className="ml-2 text-muted-foreground">{row.correct}/{row.attempted}</span></span></div>)}</div> : <p className="text-xs text-muted-foreground">No classified attempts yet.</p>}</section>;
}

function ProgressView({ dates, progress, completedDays, allAnswered, accuracy, onExport, onImport, onDate }: {
  dates: string[]; progress: ProgressMap; completedDays: number; allAnswered: number; accuracy: number;
  onExport: () => void; onImport: () => void; onDate: (date: string) => void;
}) {
  const practiced = dates.filter((date) => progress[date]?.answered || progress[date]?.completed);
  return <section aria-label="Progress summary"><div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4"><div><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">The long game</p><h2 className="editorial-title mt-1 text-3xl">Your progress.</h2></div><div className="flex gap-2"><Button variant="outline" size="sm" onClick={onExport}><ArrowDownToLine />Back up</Button><Button variant="outline" size="sm" onClick={onImport}><Upload />Restore</Button></div></div>
    <div className="grid grid-cols-3 divide-x divide-border border-b border-border py-5"><div className="pr-3"><p className="text-xs text-muted-foreground">Completed papers</p><p className="mt-1 text-2xl font-semibold">{completedDays}</p></div><div className="px-3"><p className="text-xs text-muted-foreground">Answered</p><p className="mt-1 text-2xl font-semibold">{allAnswered}</p></div><div className="pl-3"><p className="text-xs text-muted-foreground">Accuracy</p><p className="mt-1 text-2xl font-semibold">{accuracy}%</p></div></div>
    <div className="mt-7"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">Practice activity</h3><span className="text-xs text-muted-foreground">Last 12 weeks</span></div><div className="activity-grid grid grid-cols-12 grid-rows-7 gap-1.5" aria-label="Practice activity over twelve weeks">{dates.map((date) => <button key={date} type="button" className="activity-square" data-level={levelFor(progress[date])} title={`${date} · ${progress[date]?.completed ? "completed" : progress[date]?.answered ? `${progress[date].answered} answered` : "no practice"}`} aria-label={`Open ${date}`} onClick={() => onDate(date)} />)}</div></div>
    <div className="mt-8 border-t border-border pt-5"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold">Recent practice</h3><span className="text-xs text-muted-foreground">{practiced.length} active days</span></div>
      {practiced.length ? <div className="divide-y divide-border">{[...practiced].reverse().map((date) => {
        const entry = progress[date];
        if (!entry) return null;
        return <div key={date} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="text-sm font-medium">{formatLongDate(date)}</p><p className="mt-0.5 text-xs text-muted-foreground">{entry.answered} answered · {entry.completed ? "Submitted" : "In progress"}</p></div><Button variant="outline" size="sm" onClick={() => onDate(date)}>Open <ArrowRight /></Button></div>;
      })}</div> : <div className="border-y border-dashed border-border py-10 text-center"><Activity className="mx-auto size-7 text-muted-foreground" /><p className="mt-3 text-sm font-medium">Your first day starts here.</p><p className="mt-1 text-xs text-muted-foreground">Answer a question and your activity will appear here.</p></div>}
    </div>
  </section>;
}