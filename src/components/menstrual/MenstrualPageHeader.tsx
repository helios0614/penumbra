import { useEffect, useRef } from "react";
import { ArrowLeft, ChartNoAxesColumnIncreasing, SlidersHorizontal, X } from "lucide-react";
import { PageHeader, PageHeaderAction } from "@/components/ui/page-header";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export type MenstrualPage = "calendar" | "statistics" | "cycles" | "settings";

const pageInfo = {
  calendar: { title: "经期日历", description: "记下每次经期，慢慢了解自己的节奏。" },
  statistics: { title: "经期统计", description: "查看已记录的周期和经期持续时间。" },
  cycles: { title: "周期变化", description: "查看每次经期开始之间的间隔。" },
  settings: { title: "经期设置", description: "调整参考天数和预计结束日期的统计方式。" },
};

export function MenstrualPageHeader({ page, disabled, loginExpired, onNavigate, onBack }: {
  readonly page: MenstrualPage;
  readonly disabled: boolean;
  readonly loginExpired: boolean;
  readonly onNavigate: (page: MenstrualPage) => void;
  readonly onBack: () => void;
}) {
  const previous = useRef(page);
  const title = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (previous.current !== page) title.current?.focus({ preventScroll: true });
    previous.current = page;
  }, [page]);

  const action = (label: string, Icon: typeof X, onClick: () => void, unavailable = false) =>
    <Tooltip>
      <TooltipTrigger render={<PageHeaderAction aria-label={label} disabled={unavailable} onClick={onClick} />}>
        <Icon aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>;

  return <PageHeader title={<span ref={title} tabIndex={-1} className="focus-visible:outline-none!">{pageInfo[page].title}</span>}
    titleId="menstrual-title" eyebrow="CYCLE NOTES" description={pageInfo[page].description} actions={<>
      {page === "cycles" && action(
        loginExpired ? "返回经期日历" : "返回经期统计",
        ArrowLeft,
        () => onNavigate(loginExpired ? "calendar" : "statistics"),
        disabled,
      )}
      {(page === "statistics" || page === "settings") && action("返回经期日历", ArrowLeft, () => onNavigate("calendar"), disabled)}
      {!loginExpired && page !== "statistics" && page !== "cycles" && action("经期统计", ChartNoAxesColumnIncreasing, () => onNavigate("statistics"), disabled)}
      {!loginExpired && page !== "settings" && page !== "cycles" && action("经期设置", SlidersHorizontal, () => onNavigate("settings"), disabled)}
      {page === "calendar" && action("返回桌面", X, onBack)}
    </>} />;
}
