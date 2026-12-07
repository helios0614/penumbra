import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Bubble } from "@/components/chat/Bubble";
import { presentChatMessage } from "@/components/chat-workspace/presentation/chat-message-presenter";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ToastProvider } from "@/components/ui/toast";
import { mapMessage } from "@/domain/message";
import { readableQuestion } from "@/domain/message/question-mappers";
import type { QuestionReply, QuestionState, QuestionType } from "@/domain/message/question-types";
import { messageWire } from "@/test-fixtures/main-chat-wire";
import { optionIds } from "@/test-fixtures/question-wire";
import "@/index.css";
import "@/components/chat/chat.css";

type Scenario = {
  readonly id: string;
  readonly heading: string;
  readonly type: QuestionType;
  readonly state: QuestionState;
  readonly title: string;
  readonly labels: readonly [string, string];
  readonly before?: string;
  readonly after?: string;
};

const scenarios: readonly Scenario[] = [
  {
    id: "multiple", heading: "多选", type: "multiple", state: "pending",
    title: "周末想安排哪些活动？",
    labels: ["沿着河边慢慢散步，经过小书店时进去选一本书，再找个安静的座位看一会儿 📚", "午后去看一场电影 🎬"],
    before: "周末可以不用赶时间。先留一点空白，再从下面挑几件喜欢的事，就算临时改变计划也没关系 🌿。\n\n",
    after: "\n\n选好以后，可以按天气调整顺序。\n\n| 时间 | 备选安排 |\n| --- | --- |\n| 上午 | 河边散步 |\n| 午后 | 看电影 |",
  },
  { id: "single", heading: "单选", type: "single", state: "pending",
    title: "午饭想吃什么？", labels: ["番茄牛肉面 🍜", "暖蔬菜沙拉 🥗"] },
  { id: "selected", heading: "已选择", type: "multiple", state: "selected",
    title: "想带什么出门？", labels: ["书和水杯", "耳机 🎧"] },
  { id: "skipped", heading: "已跳过", type: "single", state: "skipped",
    title: "要预订座位吗？", labels: ["靠窗", "靠里面"] },
  { id: "continued", heading: "已继续聊天", type: "single", state: "continued_without_selection",
    title: "想先聊哪一项？", labels: ["路线", "餐厅"] },
  { id: "inactive", heading: "已关闭", type: "single", state: "inactive",
    title: "要改到周日吗？", labels: ["改到周日", "保留原计划"] },
];

function scenarioMessage(scenario: Scenario, index: number, answer?: QuestionReply) {
  const state = answer?.action ?? scenario.state;
  const before = scenario.before ?? "";
  const questionText = readableQuestion(scenario.title, scenario.labels);
  const questionId = `10000000-0000-4000-8000-00000000000${index}`;

  return presentChatMessage(mapMessage({
    ...messageWire({ thinking: null, drift: null }),
    id: scenario.id,
    created_at: 1796610000,
    content: before + questionText + (scenario.after ?? ""),
    question_blocks: [{
      question_id: questionId,
      title: scenario.title,
      type: scenario.type,
      options: scenario.labels.map((label, option) => ({ option_id: optionIds[option], label })),
      range_utf16: { start: before.length, end: before.length + questionText.length },
      state,
      ...(state === "pending" || state === "inactive" ? {} : { response_message_id: `reply-${scenario.id}` }),
      ...(state === "selected" ? { selected_option_ids: answer?.action === "selected"
        ? optionIds.filter(id => answer.optionIds.includes(id)) : [optionIds[0]] } : {}),
    }],
  }));
}

function Preview() {
  const [answers, setAnswers] = useState<Readonly<Record<string, QuestionReply>>>({});
  const [resetKey, setResetKey] = useState(0);

  const reply = async (messageId: string, answer: QuestionReply) => {
    setAnswers(current => ({ ...current, [messageId]: answer }));
    return true;
  };

  const scenarioView = (scenario: Scenario) => {
    const index = scenarios.indexOf(scenario);
    const message = scenarioMessage(scenario, index, answers[scenario.id]);
    return <section key={scenario.id} className="min-w-0">
      <h3 className="mb-3 text-sm font-medium text-muted-strong sm:mb-2">{scenario.heading}</h3>
      {message && <Bubble key={resetKey} message={message} showActions={false} onQuestionReply={reply} />}
    </section>;
  };

  return <main className="min-h-dvh bg-background text-foreground">
    <header className="mist-glass sticky top-0 z-10 border-b border-border">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-8">
        <h1 className="text-base font-semibold">QUESTION v1 视觉预览</h1>
        <nav aria-label="预览场景" className="flex items-center gap-1">
          <Button render={<a href="#pending" />} nativeButton={false} variant="ghost" size="comfortable">待回答</Button>
          <Button render={<a href="#ended" />} nativeButton={false} variant="ghost" size="comfortable">结束状态</Button>
          <Button type="button" variant="outline" size="comfortable" onClick={() => {
            setAnswers({});
            setResetKey(key => key + 1);
          }}>重置选择</Button>
        </nav>
      </div>
    </header>
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-5 sm:space-y-5 sm:px-8">
      <section id="pending" className="scroll-mt-28" aria-labelledby="pending-heading">
        <h2 id="pending-heading" className="mb-4 text-lg font-semibold sm:mb-2">待回答</h2>
        <div className="grid gap-6 sm:grid-cols-2">{scenarios.slice(0, 2).map(scenarioView)}</div>
      </section>
      <section id="ended" className="scroll-mt-28 border-t border-border pt-5 sm:pt-3" aria-labelledby="ended-heading">
        <h2 id="ended-heading" className="mb-4 text-lg font-semibold sm:mb-2">结束状态</h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">{scenarios.slice(2).map(scenarioView)}</div>
      </section>
    </div>
  </main>;
}

document.documentElement.classList.toggle("dark", new URLSearchParams(location.search).get("theme") === "dark");
const root = document.getElementById("root");
if (root) createRoot(root).render(<ToastProvider><TooltipProvider><Preview /></TooltipProvider></ToastProvider>);
